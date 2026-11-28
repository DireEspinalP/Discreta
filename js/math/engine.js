import { SeededRNG } from './prng.js';
import { composeTranspositions } from './permutations.js';

function edgeKey(u, v) {
  return u < v ? `${u}-${v}` : `${v}-${u}`;
}

/**
 * Motor matemático puro de la Cadena de Markov espacio-temporal.
 * Precalcula y almacena una trayectoria reproducible de frames [0..T].
 */
export class SimulationEngine {
  constructor(config) {
    // Copia profunda ligera para inmutabilidad de la trayectoria
    this.config = structuredClone(config);
    this.rng = new SeededRNG(this.config.params.seed);

    this.m = this.config.croquis.vertices.length;
    this.n = this.config.initialGraph.nodes.length;
    this.numColors = this.config.params.numColors;
    this.k = this.config.params.k;
    this.alpha = this.config.params.alpha;

    // Mapear IDs de vértices de X a índices 0..m-1 y viceversa
    this.xIndexById = new Map();
    this.xIdByIndex = [];
    this.territoryByIndex = [];
    this.config.croquis.vertices.forEach((vx, idx) => {
      this.xIndexById.set(vx.id, idx);
      this.xIdByIndex.push(vx.id);
      this.territoryByIndex.push(vx.territoryColor);
    });

    // Adyacencia de X por índices 0..m-1
    this.adjX = Array.from({ length: this.m }, () => []);
    this.edgeSetX = new Set();
    for (const [uId, vId] of this.config.croquis.edges) {
      const u = this.xIndexById.get(uId);
      const v = this.xIndexById.get(vId);
      if (u !== undefined && v !== undefined && u !== v) {
        if (!this.edgeSetX.has(edgeKey(u, v))) {
          this.edgeSetX.add(edgeKey(u, v));
          this.adjX[u].push(v);
          this.adjX[v].push(u);
        }
      }
    }

    // Estado inicial t = 0
    const initPos = this.config.initialGraph.nodes.map((nd) => this.xIndexById.get(nd.posId));
    const initColors = this.config.initialGraph.nodes.map((nd) => nd.color);
    const initEdges = this.config.initialGraph.edges.map(([u, v]) => (u < v ? [u, v] : [v, u]));

    const state0 = {
      positions: initPos,
      colors: initColors,
      edges: initEdges,
    };

    const frame0 = {
      t: 0,
      displacement: null,
      stateMinus: state0,
      updates: {
        edgeEvents: [],
        addedEdges: [],
        removedEdges: [],
        candidateAdd: [],
        candidateRemove: [],
        nodeColorDetails: [],
      },
      statePlus: state0,
      metrics: this._computeMetrics(state0),
    };

    this.frames = [frame0];
  }

  /** Avanza la cadena `count` pasos adicionales y los añade a la caché. */
  runSteps(count) {
    for (let s = 0; s < count; s++) {
      const prevFrame = this.frames[this.frames.length - 1];
      const nextFrame = this._stepOne(prevFrame);
      this.frames.push(nextFrame);
    }
  }

  getFrame(t) {
    const clamped = Math.max(0, Math.min(t, this.frames.length - 1));
    return this.frames[clamped];
  }

  getTotalSteps() {
    return this.frames.length - 1;
  }

  _stepOne(prevFrame) {
    const t = prevFrame.t + 1;
    const prev = prevFrame.statePlus;
    const n = this.n;

    // =========================================================
    // FASE A: DESPLAZAMIENTO (t-1)^+ -> t^-
    // =========================================================
    const transpositions = [];
    const rawChoices = [];

    for (let i = 0; i < n; i++) {
      const originIdx = prev.positions[i];
      const options = [...this.adjX[originIdx], originIdx];
      const destIdx = this.rng.choice(options);
      transpositions.push([originIdx, destIdx]);
      rawChoices.push({ nodeId: i, originIdx, destIdx });
    }

    const { perm, cycles } = composeTranspositions(this.m, transpositions);
    const newPositions = prev.positions.map((posIdx) => perm[posIdx]);

    const nodeMapping = prev.positions.map((beforeIdx, nodeId) => ({
      nodeId,
      beforeIdx,
      afterIdx: newPositions[nodeId],
    }));

    const stateMinus = {
      positions: newPositions,
      colors: [...prev.colors],
      edges: prev.edges.map((e) => [...e]),
    };

    // =========================================================
    // FASE B: ACTUALIZACIÓN t^- -> t^+
    // =========================================================
    // Grados y vecinos en G_t^-
    const adjMinus = Array.from({ length: n }, () => []);
    const edgeSetMinus = new Set();
    for (const [u, v] of stateMinus.edges) {
      adjMinus[u].push(v);
      adjMinus[v].push(u);
      edgeSetMinus.add(edgeKey(u, v));
    }
    const degMinus = adjMinus.map((lst) => lst.length);

    // B.1 Conexión y desconexión
    const newEdges = [];
    const addedEdges = [];
    const removedEdges = [];
    const candidateAdd = [];
    const candidateRemove = [];
    const edgeEvents = [];

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const key = edgeKey(i, j);
        const connectedInMinus = edgeSetMinus.has(key);
        const posKey = edgeKey(newPositions[i], newPositions[j]);
        const adjacentInX = this.edgeSetX.has(posKey);

        if (!connectedInMinus && adjacentInX) {
          // Regla de conexión
          candidateAdd.push([i, j]);
          const probConnect = ((degMinus[i] + 1) * (degMinus[j] + 1)) / ((n + 1) * (n + 1));
          const roll = this.rng.next();
          const connected = roll < probConnect;
          if (connected) {
            newEdges.push([i, j]);
            addedEdges.push([i, j]);
          }
          edgeEvents.push({
            u: i,
            v: j,
            type: 'connect_try',
            prob: probConnect,
            outcome: connected ? 'added' : 'not_added',
          });
        } else if (connectedInMinus && !adjacentInX) {
          // Regla de permanencia / desconexión
          candidateRemove.push([i, j]);
          const probKeep = 1 - (degMinus[i] * degMinus[j]) / (n * n);
          const roll = this.rng.next();
          const kept = roll < probKeep;
          if (kept) {
            newEdges.push([i, j]);
          } else {
            removedEdges.push([i, j]);
          }
          edgeEvents.push({
            u: i,
            v: j,
            type: 'disconnect_try',
            probKeep,
            probDisconnect: 1 - probKeep,
            outcome: kept ? 'kept' : 'removed',
          });
        } else if (connectedInMinus) {
          // Conectados y vecinos en X -> permanecen conectados
          newEdges.push([i, j]);
        }
      }
    }

    // B.2 Coloración
    const newColors = new Array(n);
    const nodeColorDetails = [];

    for (let v = 0; v < n; v++) {
      const deg = degMinus[v];
      const posIdx = newPositions[v];
      const territoryColor = this.territoryByIndex[posIdx];

      const socialCounts = new Array(this.numColors).fill(0);
      for (const nb of adjMinus[v]) {
        socialCounts[stateMinus.colors[nb]]++;
      }

      const weights = new Array(this.numColors).fill(0);
      const socialTerms = new Array(this.numColors).fill(0);
      const territoryTerms = new Array(this.numColors).fill(0);
      let weightSum = 0;

      for (let col = 0; col < this.numColors; col++) {
        const social = deg > 0 ? socialCounts[col] / deg : 0;
        const terr = territoryColor === col ? this.alpha : 0;
        socialTerms[col] = social;
        territoryTerms[col] = terr;
        weights[col] = social + terr;
        weightSum += weights[col];
      }

      const probs = new Array(this.numColors).fill(0);
      for (let col = 0; col < this.numColors; col++) {
        const baseNeutral = col === 0 ? this.k : 0;
        if (weightSum > 0) {
          probs[col] = baseNeutral + (1 - this.k) * (weights[col] / weightSum);
        } else {
          // Respaldo seguro si alpha = 0 y nodo aislado
          probs[col] = baseNeutral + (1 - this.k) / this.numColors;
        }
      }

      const sampledColor = this.rng.sampleCategorical(probs);
      newColors[v] = sampledColor;

      nodeColorDetails.push({
        nodeId: v,
        prevColor: stateMinus.colors[v],
        newColor: sampledColor,
        degMinus: deg,
        posIdx,
        territoryColor,
        socialTerms,
        territoryTerms,
        weights,
        weightSum,
        probs,
      });
    }

    const statePlus = {
      positions: newPositions,
      colors: newColors,
      edges: newEdges,
    };

    return {
      t,
      displacement: {
        transpositions,
        rawChoices,
        perm,
        cycles,
        nodeMapping,
      },
      stateMinus,
      updates: {
        edgeEvents,
        addedEdges,
        removedEdges,
        candidateAdd,
        candidateRemove,
        nodeColorDetails,
      },
      statePlus,
      metrics: this._computeMetrics(statePlus),
    };
  }

  _computeMetrics(state) {
    const counts = new Array(this.numColors).fill(0);
    for (const c of state.colors) {
      if (c >= 0 && c < this.numColors) counts[c]++;
    }
    const freqs = counts.map((cnt) => (this.n > 0 ? cnt / this.n : 0));
    return {
      edgeCount: state.edges.length,
      colorCounts: counts,
      colorFreqs: freqs,
    };
  }

  getMetricsSeries() {
    const steps = [];
    const edgeCounts = [];
    const colorSeries = Array.from({ length: this.numColors }, () => []);
    const colorCountsSeries = Array.from({ length: this.numColors }, () => []);

    for (const f of this.frames) {
      steps.push(f.t);
      edgeCounts.push(f.metrics.edgeCount);
      for (let c = 0; c < this.numColors; c++) {
        colorSeries[c].push(Number(f.metrics.colorFreqs[c].toFixed(4)));
        colorCountsSeries[c].push(f.metrics.colorCounts[c]);
      }
    }

    // Estimación empírica de distribución estacionaria usando segunda mitad (descarta burn-in)
    const startIdx = Math.floor(this.frames.length / 2);
    const slice = this.frames.slice(startIdx);
    const len = Math.max(1, slice.length);

    let sumEdges = 0;
    const sumFreqs = new Array(this.numColors).fill(0);
    for (const f of slice) {
      sumEdges += f.metrics.edgeCount;
      for (let c = 0; c < this.numColors; c++) {
        sumFreqs[c] += f.metrics.colorFreqs[c];
      }
    }

    return {
      steps,
      edgeCounts,
      colorSeries,
      colorCountsSeries,
      maxPossibleEdges: (this.n * (this.n - 1)) / 2,
      avgEdges: sumEdges / len,
      avgColorFreqs: sumFreqs.map((s) => s / len),
      burnInStart: startIdx,
    };
  }
}
