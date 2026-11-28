export const COLOR_PALETTE = [
  { id: 0, name: 'C₀ (Neutro)', short: 'C₀', hex: '#e5e7eb', text: '#111827' },
  { id: 1, name: 'C₁ (Rojo)', short: 'C₁', hex: '#ef4444', text: '#ffffff' },
  { id: 2, name: 'C₂ (Ámbar)', short: 'C₂', hex: '#f59e0b', text: '#111827' },
  { id: 3, name: 'C₃ (Cian)', short: 'C₃', hex: '#06b6d4', text: '#0f172a' },
  { id: 4, name: 'C₄ (Violeta)', short: 'C₄', hex: '#a855f7', text: '#ffffff' },
];

/** Estilos disponibles para las aristas del Croquis X (6 combinaciones). */
export const X_EDGE_STYLES = [
  { id: 'solid-thin', label: 'Sólida fina', width: 1.5, dash: 'none' },
  { id: 'solid-medium', label: 'Sólida media', width: 3, dash: 'none' },
  { id: 'solid-thick', label: 'Sólida gruesa', width: 5, dash: 'none' },
  { id: 'dashed-thin', label: 'Discontinua fina', width: 1.5, dash: '7 5' },
  { id: 'dashed-medium', label: 'Discontinua media', width: 3, dash: '7 5' },
  { id: 'dashed-thick', label: 'Discontinua gruesa', width: 5, dash: '7 5' },
];

/** Cinco grises distintos para las aristas de X (selector de muestra). */
export const X_EDGE_GRAYS = [
  { short: 'G₁', name: 'Gris 1 · oscuro', hex: '#374151' },
  { short: 'G₂', name: 'Gris 2', hex: '#4b5563' },
  { short: 'G₃', name: 'Gris 3 · medio', hex: '#6b7280' },
  { short: 'G₄', name: 'Gris 4', hex: '#9ca3af' },
  { short: 'G₅', name: 'Gris 5 · claro', hex: '#d1d5db' },
];

export function getXEdgeStyle(key) {
  return X_EDGE_STYLES.find((s) => s.id === key) || X_EDGE_STYLES[4]; // dashed-medium
}

export const MIN_M = 2;
export const MAX_M = 40;

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || lo)));

/** Extrae el número entero de una etiqueta xᵢ / vᵢ (o de un dígito suelto). */
export function parseLabelNumber(label, max = Infinity) {
  const match = String(label ?? '').trim().match(/^(?:[xv])?(\d+)$/);
  if (!match) return NaN;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 0 && num < max ? num : NaN;
}

/** Aristas canónicas: extremos ordenados, sin duplicados ni auto-aristas. */
function canonicalEdges(pairs) {
  const seen = new Set();
  const out = [];
  for (const [u, v] of pairs) {
    if (u === undefined || v === undefined || u === v) continue;
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const key = `${a}-${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([a, b]);
  }
  return out.sort((e1, e2) => e1[0] - e2[0] || e1[1] - e2[1]);
}

function buildCircleLayout(m, cx = 300, cy = 230, r = 155) {
  const vertices = [];
  for (let i = 0; i < m; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / m;
    vertices.push({
      id: i,
      x: Math.round(cx + r * Math.cos(angle)),
      y: Math.round(cy + r * Math.sin(angle)),
      territoryColor: i % 3,
      label: `x${i}`,
    });
  }
  return vertices;
}

function completeEdges(m) {
  const edges = [];
  for (let i = 0; i < m; i++) {
    for (let j = i + 1; j < m; j++) edges.push([i, j]);
  }
  return edges;
}

function cycleEdges(m, offset = 0) {
  if (m < 2) return [];
  const edges = [];
  for (let i = 0; i < m - 1; i++) edges.push([offset + i, offset + i + 1]);
  if (m > 2) edges.push([offset + m - 1, offset]);
  return edges;
}

function labelForX(id) {
  return `x${id}`;
}

function labelForV(id) {
  return `v${id}`;
}

/** Genera un croquis para los presets dinámicos C_m, K_m, W_m, P_m y Gr_{p,q}. */
function buildDynamicPreset(key) {
  let m;
  let vertices = [];
  let edges = [];

  const simple = key.match(/^([CKWP])_(\d+)$/);
  const grid = key.match(/^Gr_(\d+)_(\d+)$/);

  if (simple) {
    const type = simple[1].toUpperCase();
    m = clampInt(simple[2], MIN_M, MAX_M);

    if (type === 'C' || type === 'K') {
      vertices = buildCircleLayout(m);
      edges = type === 'C' ? cycleEdges(m) : completeEdges(m);
    } else if (type === 'W') {
      // 1 centro + (m - 1) vértices exteriores en ciclo.
      vertices.push({ id: 0, x: 300, y: 230, territoryColor: 0, label: labelForX(0) });
      const outer = buildCircleLayout(m - 1);
      for (const vx of outer) {
        vertices.push({
          id: vx.id + 1,
          x: vx.x,
          y: vx.y,
          territoryColor: (vx.id % 2) + 1,
          label: labelForX(vx.id + 1),
        });
      }
      edges = [...cycleEdges(m - 1, 1)];
      for (let i = 1; i < m; i++) edges.push([0, i]);
    } else if (type === 'P') {
      const denom = Math.max(1, m - 1);
      for (let i = 0; i < m; i++) {
        vertices.push({
          id: i,
          x: Math.round(60 + (i * 480) / denom),
          y: 230 + (i % 2 === 0 ? -35 : 35),
          territoryColor: i % 3,
          label: labelForX(i),
        });
      }
      edges = cycleEdges(m).filter(([u, v]) => Math.abs(u - v) === 1);
    }
  } else if (grid) {
    const p = clampInt(grid[1], 2, MAX_M);
    const q = clampInt(grid[2], 2, MAX_M);
    m = Math.min(MAX_M, p * q);
    const dx = q > 1 ? 480 / (q - 1) : 0;
    const dy = p > 1 ? 300 / (p - 1) : 0;
    for (let r = 0; r < p; r++) {
      for (let c = 0; c < q; c++) {
        const id = r * q + c;
        if (id >= m) break;
        vertices.push({
          id,
          x: Math.round(q > 1 ? 60 + c * dx : 300),
          y: Math.round(p > 1 ? 80 + r * dy : 230),
          territoryColor: id % 3,
          label: labelForX(id),
        });
      }
    }
    for (let r = 0; r < p; r++) {
      for (let c = 0; c < q; c++) {
        const id = r * q + c;
        if (id >= m) continue;
        if (c + 1 < q && id + 1 < m) edges.push([id, id + 1]);
        if (r + 1 < p && id + q < m) edges.push([id, id + q]);
      }
    }
  } else {
    return null;
  }

  if (vertices.length !== m) return null;
  return { vertices, edges };
}

export function createPresetConfig(presetName = 'c6_uni') {
  let vertices = [];
  let edges = [];

  const dynamic = buildDynamicPreset(presetName);
  if (dynamic) {
    ({ vertices, edges } = dynamic);
  } else if (presetName === 'c6_uni') {
    vertices = buildCircleLayout(6, 300, 230, 155);
    const cols = [0, 1, 2, 0, 1, 2];
    vertices.forEach((v, i) => (v.territoryColor = cols[i]));
    edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]];
  } else if (presetName === 'p6') {
    for (let i = 0; i < 6; i++) {
      vertices.push({
        id: i,
        x: 75 + i * 90,
        y: 230 + (i % 2 === 0 ? -35 : 35),
        territoryColor: i % 3,
        label: labelForX(i),
      });
    }
    edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]];
  } else if (presetName === 'grid2x3') {
    const coords = [[140, 140], [300, 140], [460, 140], [140, 320], [300, 320], [460, 320]];
    coords.forEach(([x, y], i) => {
      vertices.push({ id: i, x, y, territoryColor: i % 3, label: labelForX(i) });
    });
    edges = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]];
  } else if (presetName === 'wheel6') {
    vertices.push({ id: 0, x: 300, y: 230, territoryColor: 0, label: labelForX(0) });
    const outer = buildCircleLayout(5, 300, 230, 155);
    outer.forEach((v, idx) => {
      vertices.push({
        id: idx + 1,
        x: v.x,
        y: v.y,
        territoryColor: (idx % 2) + 1,
        label: labelForX(idx + 1),
      });
    });
    edges = [
      [1, 2], [2, 3], [3, 4], [4, 5], [5, 1],
      [0, 1], [0, 2], [0, 3], [0, 4], [0, 5],
    ];
  } else {
    return createPresetConfig('c6_uni');
  }

  // G₀ por defecto: todos los nodos sobre X con topología K_n.
  const nodes = vertices.map((vx, i) => ({
    id: i,
    posId: vx.id,
    color: i % 3,
    label: labelForV(i),
  }));
  const gEdges = completeEdges(nodes.length);

  return {
    croquis: { vertices, edges },
    initialGraph: { nodes, edges: gEdges },
    params: {
      numColors: 3,
      k: 0.5,
      alpha: 1.0,
      totalSteps: 200,
      seed: 2026,
      playbackSpeed: 2,
    },
    ui: {
      showMapBg: true,
      mapOpacity: 0.45,
      customMapDataUrl: null,
      mapPreset: 'uni',
      mapTransform: { x: 0, y: 0, scale: 1 },
      xEdgeStyle: 'dashed-medium',
      xEdgeColor: 1,
    },
  };
}

/** Etiquetas duplicadas (colisiones) en X o en G₀. */
export function findLabelCollisions(config) {
  const duplicates = (labels) => {
    const seen = new Set();
    const dup = new Set();
    for (const label of labels) {
      if (seen.has(label)) dup.add(label);
      seen.add(label);
    }
    return [...dup];
  };
  return {
    nodes: duplicates(config.initialGraph.nodes.map((n) => n.label ?? labelForV(n.id))),
    vertices: duplicates(config.croquis.vertices.map((v) => v.label ?? labelForX(v.id))),
  };
}

/** Etiquetas fuera de rango o no enteras (X: 0…m-1, G₀: 0…n-1). */
export function findInvalidLabels(config) {
  const m = config.croquis.vertices.length;
  const n = config.initialGraph.nodes.length;
  const invalid = { vertices: [], nodes: [] };

  config.croquis.vertices.forEach((vx) => {
    const label = vx.label ?? labelForX(vx.id);
    if (!Number.isInteger(parseLabelNumber(label, m))) {
      invalid.vertices.push({ id: vx.id, label, range: `0…${m - 1}` });
    }
  });
  config.initialGraph.nodes.forEach((nd) => {
    const label = nd.label ?? labelForV(nd.id);
    if (!Number.isInteger(parseLabelNumber(label, n))) {
      invalid.nodes.push({ id: nd.id, label, range: `0…${n - 1}` });
    }
  });
  return invalid;
}

/** true cuando cada etiqueta de G₀ coincide con la etiqueta x_i de su posición. */
export function labelsMatchX(config) {
  const byId = new Map(
    config.croquis.vertices.map((v) => [v.id, v.label ?? labelForX(v.id)])
  );
  return config.initialGraph.nodes.every(
    (nd) => nd.label === (byId.get(nd.posId) ?? labelForX(nd.posId))
  );
}

function cleanLabel(raw, prefix, fallback = prefix) {
  const s = String(raw ?? '').replace(/[^\p{L}\p{N}_.,-]/gu, '').slice(0, 14);
  if (!s) return fallback;
  return /^\d+$/.test(s) ? `${prefix}${s}` : s;
}

/** Polos válidos y distintos para bipolar (2) / tripolar (3). */
function resolvePoleColors(type, poleColors, numColors) {
  const count = type === 'bipolar' ? 2 : type === 'tripolar' ? 3 : 0;
  if (!count) return { count: 0, poles: [] };

  const seen = new Set();
  const poles = (poleColors || [])
    .map(Number)
    .filter((c) => Number.isInteger(c) && c >= 0 && c < numColors)
    .filter((c) => !seen.has(c) && seen.add(c))
    .slice(0, count);

  // Completa con colores aún no usados si faltan polos válidos.
  for (let c = 0; c < numColors && poles.length < count; c++) {
    if (!seen.has(c)) {
      poles.push(c);
      seen.add(c);
    }
  }
  return { count, poles };
}

export class ConfigStore {
  constructor() {
    this.config = createPresetConfig('c6_uni');
    this.listeners = new Set();
    this.history = [];
    this.future = [];
    this.maxHistory = 80;
    this._batch = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this.config);
  }

  // --- Historial (Undo / Redo) -----------------------------------------
  _checkpoint() {
    if (this._batch) return;
    this.history.push(structuredClone(this.config));
    if (this.history.length > this.maxHistory) this.history.shift();
    this.future.length = 0;
  }

  beginBatch() {
    if (!this._batch) this._batch = structuredClone(this.config);
  }

  endBatch() {
    if (!this._batch) return;
    const snapshot = this._batch;
    this._batch = null;
    if (JSON.stringify(snapshot) !== JSON.stringify(this.config)) {
      this.history.push(snapshot);
      if (this.history.length > this.maxHistory) this.history.shift();
      this.future.length = 0;
    }
  }

  undo() {
    this.endBatch();
    if (this.history.length === 0) return false;
    this.future.push(structuredClone(this.config));
    this.config = this.history.pop();
    this.notify();
    return true;
  }

  redo() {
    this.endBatch();
    if (this.future.length === 0) return false;
    this.history.push(structuredClone(this.config));
    this.config = this.future.pop();
    this.notify();
    return true;
  }

  canUndo() {
    return this.history.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }

  // --- Presets y parámetros --------------------------------------------
  loadPreset(presetName) {
    this._checkpoint();
    const prevUi = { ...this.config.ui, mapTransform: { ...this.config.ui.mapTransform } };
    const prevParams = { ...this.config.params };
    const prevNodes = this.config.initialGraph.nodes.map((n) => ({ ...n }));

    const cfg = createPresetConfig(presetName);
    const keepN = Math.min(prevNodes.length, cfg.croquis.vertices.length);
    cfg.initialGraph.nodes = cfg.initialGraph.nodes.slice(0, keepN).map((nd, i) => ({
      id: i,
      posId: i,
      color: prevNodes[i] ? prevNodes[i].color : nd.color,
      label: prevNodes[i] ? prevNodes[i].label : labelForV(i),
    }));
    const validIds = new Set(cfg.initialGraph.nodes.map((n) => n.id));
    cfg.initialGraph.edges = cfg.initialGraph.edges.filter(
      ([u, v]) => validIds.has(u) && validIds.has(v)
    );
    cfg.ui = prevUi;
    cfg.params = { ...cfg.params, ...prevParams };
    this.config = cfg;
    this._clampColors();
    this.notify();
  }

  setParam(key, value) {
    this._checkpoint();
    this.config.params[key] = value;
    if (key === 'numColors') this._clampColors();
    this.notify();
  }

  setUiOption(key, value) {
    this._checkpoint();
    this.config.ui[key] = value;
    this.notify();
  }

  setMapTransform(transform) {
    this._checkpoint();
    this.config.ui.mapTransform = {
      x: Number(transform.x) || 0,
      y: Number(transform.y) || 0,
      scale: Math.max(0.4, Math.min(4, Number(transform.scale) || 1)),
    };
    this.notify();
  }

  resetMapTransform() {
    this.setMapTransform({ x: 0, y: 0, scale: 1 });
  }

  _clampColors() {
    const maxC = this.config.params.numColors;
    for (const v of this.config.croquis.vertices) {
      if (v.territoryColor >= maxC) v.territoryColor = v.territoryColor % maxC;
    }
    for (const n of this.config.initialGraph.nodes) {
      if (n.color >= maxC) n.color = n.color % maxC;
    }
  }

  // --- Tamaños de X y G₀ ------------------------------------------------
  /** Cambia m conservando la estructura existente de X y las posiciones válidas. */
  setCroquisSize(rawM) {
    const m = clampInt(rawM, MIN_M, MAX_M);
    const verts = this.config.croquis.vertices;
    if (m === verts.length) return;
    this._checkpoint();

    if (m > verts.length) {
      const layout = buildCircleLayout(m);
      for (let i = verts.length; i < m; i++) {
        verts.push({
          id: i,
          x: layout[i].x,
          y: layout[i].y,
          territoryColor: i % 3,
          label: labelForX(i),
        });
      }
    } else {
      const keep = new Set(Array.from({ length: m }, (_, i) => i));
      this.config.croquis.vertices = verts.filter((v) => keep.has(v.id));
    }

    this._reindexCroquisAndGraph();
    if (this.config.initialGraph.nodes.length > m) {
      this.config.initialGraph.nodes = this.config.initialGraph.nodes.slice(0, m);
      this._reindexGraphNodes();
    }
    this._clampColors();
    this.notify();
  }

  /** Cambia n colocando v_0,...,v_{n-1} en x_0,...,x_{n-1} (en orden). */
  setGraphSize(rawN) {
    const m = this.config.croquis.vertices.length;
    const n = clampInt(rawN, 1, m);
    const old = this.config.initialGraph.nodes;
    if (n === old.length) return;
    this._checkpoint();

    this.config.initialGraph.nodes = Array.from({ length: n }, (_, i) => ({
      id: i,
      posId: i,
      color: old[i] ? old[i].color : i % this.config.params.numColors,
      label: old[i] ? old[i].label : labelForV(i),
    }));
    const validIds = new Set(Array.from({ length: n }, (_, i) => i));
    this.config.initialGraph.edges = this.config.initialGraph.edges
      .filter(([u, v]) => validIds.has(u) && validIds.has(v))
      .map(([u, v]) => (u < v ? [u, v] : [v, u]));
    this.notify();
  }

  // --- Operaciones de edición del Croquis X ---
  addCroquisVertex(x, y, territoryColor = 0) {
    this._checkpoint();
    const verts = this.config.croquis.vertices;
    const newId = verts.length > 0 ? Math.max(...verts.map((v) => v.id)) + 1 : 0;
    verts.push({
      id: newId,
      x: Math.round(x),
      y: Math.round(y),
      territoryColor,
      label: labelForX(newId),
    });
    this._reindexCroquisAndGraph();
    this.notify();
  }

  deleteCroquisVertex(vertexId) {
    if (this.config.croquis.vertices.length <= MIN_M) return;
    this._checkpoint();
    this.config.croquis.vertices = this.config.croquis.vertices.filter((v) => v.id !== vertexId);
    this.config.croquis.edges = this.config.croquis.edges.filter(
      ([u, v]) => u !== vertexId && v !== vertexId
    );
    const remainingIds = new Set(this.config.croquis.vertices.map((v) => v.id));
    this.config.initialGraph.nodes = this.config.initialGraph.nodes.filter((nd) =>
      remainingIds.has(nd.posId)
    );
    this._reindexCroquisAndGraph();
    this.notify();
  }

  addCroquisEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    if (this.config.croquis.edges.some(([u, v]) => u === a && v === b)) return;
    this._checkpoint();
    this.config.croquis.edges.push([a, b]);
    this.notify();
  }

  toggleCroquisEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    const idx = this.config.croquis.edges.findIndex(([u, v]) => u === a && v === b);
    this._checkpoint();
    if (idx >= 0) {
      this.config.croquis.edges.splice(idx, 1);
    } else {
      this.config.croquis.edges.push([a, b]);
    }
    this.notify();
  }

  paintCroquisVertex(vertexId, colorIdx) {
    const v = this.config.croquis.vertices.find((vx) => vx.id === vertexId);
    if (!v || v.territoryColor === colorIdx) return;
    this._checkpoint();
    v.territoryColor = colorIdx;
    this.notify();
  }

  moveCroquisVertex(vertexId, x, y) {
    const v = this.config.croquis.vertices.find((vx) => vx.id === vertexId);
    if (!v) return;
    const nx = Math.max(28, Math.min(572, Math.round(x)));
    const ny = Math.max(28, Math.min(432, Math.round(y)));
    if (v.x === nx && v.y === ny) return;
    this._checkpoint();
    v.x = nx;
    v.y = ny;
    this.notify();
  }

  renameVertexLabel(vertexId, rawLabel) {
    const v = this.config.croquis.vertices.find((vx) => vx.id === vertexId);
    if (!v) return;
    const label = cleanLabel(rawLabel, 'x', labelForX(vertexId));
    if (v.label === label) return;
    this._checkpoint();
    v.label = label;
    this.notify();
  }

  // --- Operaciones de edición de G₀ ---
  addGraphNodeAtVertex(vertexId, colorIdx = 0) {
    const occupied = this.config.initialGraph.nodes.some((nd) => nd.posId === vertexId);
    if (occupied || this.config.initialGraph.nodes.length >= this.config.croquis.vertices.length) return;
    this._checkpoint();
    const newId = this.config.initialGraph.nodes.length;
    this.config.initialGraph.nodes.push({
      id: newId,
      posId: vertexId,
      color: colorIdx,
      label: labelForV(newId),
    });
    this.notify();
  }

  deleteGraphNode(nodeId) {
    if (this.config.initialGraph.nodes.length <= 1) return;
    this._checkpoint();
    this.config.initialGraph.nodes = this.config.initialGraph.nodes.filter((n) => n.id !== nodeId);
    this.config.initialGraph.edges = this.config.initialGraph.edges.filter(
      ([u, v]) => u !== nodeId && v !== nodeId
    );
    this._reindexGraphNodes();
    this.notify();
  }

  addGraphEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    if (this.config.initialGraph.edges.some(([u, v]) => u === a && v === b)) return;
    this._checkpoint();
    this.config.initialGraph.edges.push([a, b]);
    this.notify();
  }

  toggleGraphEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    const idx = this.config.initialGraph.edges.findIndex(([u, v]) => u === a && v === b);
    this._checkpoint();
    if (idx >= 0) {
      this.config.initialGraph.edges.splice(idx, 1);
    } else {
      this.config.initialGraph.edges.push([a, b]);
    }
    this.notify();
  }

  paintGraphNode(nodeId, colorIdx) {
    const nd = this.config.initialGraph.nodes.find((n) => n.id === nodeId);
    if (!nd || nd.color === colorIdx) return;
    this._checkpoint();
    nd.color = colorIdx;
    this.notify();
  }

  renameNodeLabel(nodeId, rawLabel) {
    const nd = this.config.initialGraph.nodes.find((n) => n.id === nodeId);
    if (!nd) return;
    const label = cleanLabel(rawLabel, 'v', labelForV(nodeId));
    if (nd.label === label) return;
    this._checkpoint();
    nd.label = label;
    this.notify();
  }

  assignNodePosition(nodeId, targetVertexId) {
    const nd = this.config.initialGraph.nodes.find((n) => n.id === nodeId);
    if (!nd || nd.posId === targetVertexId) return;
    this._checkpoint();
    const other = this.config.initialGraph.nodes.find((n) => n.posId === targetVertexId);
    if (other && other.id !== nodeId) {
      // Intercambiar posiciones para mantener inyectividad.
      const oldPos = nd.posId;
      nd.posId = targetVertexId;
      other.posId = oldPos;
    } else {
      nd.posId = targetVertexId;
    }
    this.notify();
  }

  /** p₀(vᵢ) = xᵢ: solo renombra etiquetas; NO mueve los nodos. */
  setIdentityPositions() {
    this._checkpoint();
    const byId = new Map(this.config.croquis.vertices.map((v) => [v.id, v]));
    for (const nd of this.config.initialGraph.nodes) {
      const vx = byId.get(nd.posId);
      nd.label = vx ? vx.label ?? labelForX(vx.id) : labelForX(nd.posId);
    }
    this.notify();
  }

  applyGraphTopology(type) {
    const n = this.config.initialGraph.nodes.length;
    const edges = [];
    if (type === 'empty') {
      // sin aristas
    } else if (type === 'complete') {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) edges.push([i, j]);
      }
    } else if (type === 'star') {
      for (let i = 1; i < n; i++) edges.push([0, i]);
    } else if (type === 'cycle') {
      edges.push(...cycleEdges(n));
    } else if (type === 'path') {
      for (let i = 0; i + 1 < n; i++) edges.push([i, i + 1]);
    } else if (type === 'sameAsX') {
      const nodeByPos = new Map(this.config.initialGraph.nodes.map((nd) => [nd.posId, nd.id]));
      for (const [ux, vx] of this.config.croquis.edges) {
        if (nodeByPos.has(ux) && nodeByPos.has(vx)) {
          const a = nodeByPos.get(ux);
          const b = nodeByPos.get(vx);
          edges.push(a < b ? [a, b] : [b, a]);
        }
      }
    }
    this._checkpoint();
    this.config.initialGraph.edges = edges;
    this.notify();
  }

  applyGraphPreset(type) {
    this.applyGraphTopology(type);
  }

  /** Coloración inicial de G₀: mismas opciones que X, más "Igual a X" (matchX). */
  applyGraphColoring(type, poleColors = []) {
    const cCount = this.config.params.numColors;
    const vxMap = new Map(this.config.croquis.vertices.map((v) => [v.id, v]));
    const unanimous = type.match(/^unanimous_(\d+)$/);
    const legacyUnanimous = type.match(/^all(\d+)$/); // retrocompatibilidad
    const { count, poles } = resolvePoleColors(type, poleColors, cCount);

    this._checkpoint();
    this.config.initialGraph.nodes.forEach((nd, i) => {
      if (unanimous) nd.color = Number(unanimous[1]) % cCount;
      else if (legacyUnanimous) nd.color = Number(legacyUnanimous[1]) % cCount;
      else if (type === 'alternate') nd.color = i % cCount;
      else if (type === 'bipolar' || type === 'tripolar') nd.color = poles[i % count];
      else if (type === 'matchX' || type === 'sameAsX') {
        const vx = vxMap.get(nd.posId);
        nd.color = vx ? vx.territoryColor : 0;
      }
    });
    this.notify();
  }

  /** Coloración territorial de X: unánime, bipolar, tripolar o alternada. */
  applyTerritoryColoring(type, poleColors = []) {
    const num = this.config.params.numColors;
    const verts = this.config.croquis.vertices;
    this._checkpoint();

    const unanimous = type.match(/^unanimous_(\d+)$/);
    if (unanimous) {
      const col = Number(unanimous[1]) % num;
      for (const vx of verts) vx.territoryColor = col;
    } else if (type === 'alternate') {
      verts.forEach((vx, i) => (vx.territoryColor = i % num));
    } else if (type === 'bipolar' || type === 'tripolar') {
      const { count, poles } = resolvePoleColors(type, poleColors, num);
      verts.forEach((vx, i) => (vx.territoryColor = poles[i % count]));
    }
    this.notify();
  }

  /**
   * Reindexación estructural: si todas las etiquetas son válidas y únicas, los ids
   * pasan a ser el número de su etiqueta y se remapan aristas y referencias posId.
   * Devuelve { x, g } con los mapas id antiguo → id nuevo, o null si aún hay conflictos.
   */
  reindexFromLabels({ notify = true } = {}) {
    const cfg = this.config;
    const collisions = findLabelCollisions(cfg);
    const invalid = findInvalidLabels(cfg);
    if (
      collisions.vertices.length || collisions.nodes.length ||
      invalid.vertices.length || invalid.nodes.length
    ) {
      return null;
    }

    this._checkpoint();
    const verts = cfg.croquis.vertices;
    const nodes = cfg.initialGraph.nodes;

    const oldToNewX = new Map();
    verts.forEach((vx) =>
      oldToNewX.set(vx.id, parseLabelNumber(vx.label ?? labelForX(vx.id), verts.length))
    );
    const oldToNewG = new Map();
    nodes.forEach((nd) =>
      oldToNewG.set(nd.id, parseLabelNumber(nd.label ?? labelForV(nd.id), nodes.length))
    );

    verts.forEach((vx) => (vx.id = oldToNewX.get(vx.id)));
    verts.sort((a, b) => a.id - b.id);
    cfg.croquis.edges = canonicalEdges(
      cfg.croquis.edges.map(([u, v]) => [oldToNewX.get(u), oldToNewX.get(v)])
    );

    nodes.forEach((nd) => {
      const newPos = oldToNewX.get(nd.posId);
      if (newPos !== undefined) nd.posId = newPos;
      nd.id = oldToNewG.get(nd.id);
    });
    nodes.sort((a, b) => a.id - b.id);
    cfg.initialGraph.edges = canonicalEdges(
      cfg.initialGraph.edges.map(([u, v]) => [oldToNewG.get(u), oldToNewG.get(v)])
    );

    if (notify) this.notify();
    return { x: oldToNewX, g: oldToNewG };
  }

  _reindexCroquisAndGraph() {
    const oldToNewX = new Map();
    this.config.croquis.vertices.forEach((v, idx) => {
      oldToNewX.set(v.id, idx);
      v.id = idx;
      if (!v.label) v.label = labelForX(idx);
    });
    this.config.croquis.edges = this.config.croquis.edges
      .map(([u, v]) => [oldToNewX.get(u), oldToNewX.get(v)])
      .filter(([u, v]) => u !== undefined && v !== undefined && u !== v)
      .map(([u, v]) => (u < v ? [u, v] : [v, u]));

    for (const nd of this.config.initialGraph.nodes) {
      nd.posId = oldToNewX.get(nd.posId);
    }
    this.config.initialGraph.nodes = this.config.initialGraph.nodes.filter(
      (nd) => nd.posId !== undefined
    );
    this._reindexGraphNodes();
  }

  _reindexGraphNodes() {
    const oldToNewG = new Map();
    this.config.initialGraph.nodes.forEach((nd, idx) => {
      oldToNewG.set(nd.id, idx);
      nd.id = idx;
      if (!nd.label) nd.label = labelForV(idx);
    });
    this.config.initialGraph.edges = this.config.initialGraph.edges
      .map(([u, v]) => [oldToNewG.get(u), oldToNewG.get(v)])
      .filter(([u, v]) => u !== undefined && v !== undefined && u !== v)
      .map(([u, v]) => (u < v ? [u, v] : [v, u]));
  }
}
