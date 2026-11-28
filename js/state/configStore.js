export const COLOR_PALETTE = [
  { id: 0, name: 'C₀ (Neutro)', short: 'C₀', hex: '#e5e7eb', text: '#111827' },
  { id: 1, name: 'C₁ (Rojo)', short: 'C₁', hex: '#ef4444', text: '#ffffff' },
  { id: 2, name: 'C₂ (Ámbar)', short: 'C₂', hex: '#f59e0b', text: '#111827' },
  { id: 3, name: 'C₃ (Cian)', short: 'C₃', hex: '#06b6d4', text: '#0f172a' },
  { id: 4, name: 'C₄ (Violeta)', short: 'C₄', hex: '#a855f7', text: '#ffffff' },
];

function buildCircleLayout(m, cx = 300, cy = 230, r = 155) {
  const vertices = [];
  for (let i = 0; i < m; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / m;
    vertices.push({
      id: i,
      x: Math.round(cx + r * Math.cos(angle)),
      y: Math.round(cy + r * Math.sin(angle)),
      territoryColor: i % 3,
    });
  }
  return vertices;
}

export function createPresetConfig(presetName = 'c6_uni') {
  let vertices = [];
  let edges = [];

  if (presetName === 'c6_uni') {
    vertices = buildCircleLayout(6, 300, 230, 155);
    // Colores equilibrados C0, C1, C2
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
      });
    }
    edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]];
  } else if (presetName === 'grid2x3') {
    const coords = [
      [140, 140], [300, 140], [460, 140],
      [140, 320], [300, 320], [460, 320],
    ];
    coords.forEach(([x, y], i) => {
      vertices.push({ id: i, x, y, territoryColor: i % 3 });
    });
    edges = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]];
  } else if (presetName === 'wheel6') {
    vertices.push({ id: 0, x: 300, y: 230, territoryColor: 0 });
    const outer = buildCircleLayout(5, 300, 230, 155);
    outer.forEach((v, idx) => {
      vertices.push({ id: idx + 1, x: v.x, y: v.y, territoryColor: (idx % 2) + 1 });
    });
    edges = [
      [1, 2], [2, 3], [3, 4], [4, 5], [5, 1],
      [0, 1], [0, 2], [0, 3], [0, 4], [0, 5],
    ];
  } else {
    return createPresetConfig('c6_uni');
  }

  const nodes = vertices.map((vx, i) => ({
    id: i,
    posId: vx.id,
    color: i % 3,
  }));

  // Grafo inicial por defecto: K_6 (como en el póster)
  const gEdges = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      gEdges.push([i, j]);
    }
  }

  return {
    croquis: { vertices, edges },
    initialGraph: { nodes, edges: gEdges },
    params: {
      numColors: 3,
      k: 0.5,
      alpha: 1.0,
      totalSteps: 200,
      seed: 2026,
    },
    ui: {
      showMapBg: true,
      mapOpacity: 0.45,
      customMapDataUrl: null,
    },
  };
}

export class ConfigStore {
  constructor() {
    this.config = createPresetConfig('c6_uni');
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this.config);
  }

  loadPreset(presetName) {
    const prevUi = { ...this.config.ui };
    const prevParams = { ...this.config.params };
    this.config = createPresetConfig(presetName);
    this.config.ui = prevUi;
    this.config.params = { ...this.config.params, ...prevParams };
    this._clampColors();
    this.notify();
  }

  setParam(key, value) {
    this.config.params[key] = value;
    if (key === 'numColors') this._clampColors();
    this.notify();
  }

  setUiOption(key, value) {
    this.config.ui[key] = value;
    this.notify();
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

  // --- Operaciones de edición del Croquis X ---
  addCroquisVertex(x, y, territoryColor = 0) {
    const verts = this.config.croquis.vertices;
    const newId = verts.length > 0 ? Math.max(...verts.map((v) => v.id)) + 1 : 0;
    verts.push({ id: newId, x: Math.round(x), y: Math.round(y), territoryColor });
    this._reindexCroquisAndGraph();
    this.notify();
  }

  deleteCroquisVertex(vertexId) {
    if (this.config.croquis.vertices.length <= 2) return;
    this.config.croquis.vertices = this.config.croquis.vertices.filter((v) => v.id !== vertexId);
    this.config.croquis.edges = this.config.croquis.edges.filter(
      ([u, v]) => u !== vertexId && v !== vertexId
    );
    // Eliminar nodo de G_0 que estuviera en ese vértice si excede m
    const remainingIds = new Set(this.config.croquis.vertices.map((v) => v.id));
    this.config.initialGraph.nodes = this.config.initialGraph.nodes.filter((nd) =>
      remainingIds.has(nd.posId)
    );
    this._reindexCroquisAndGraph();
    this.notify();
  }

  toggleCroquisEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    const idx = this.config.croquis.edges.findIndex(([u, v]) => u === a && v === b);
    if (idx >= 0) {
      this.config.croquis.edges.splice(idx, 1);
    } else {
      this.config.croquis.edges.push([a, b]);
    }
    this.notify();
  }

  paintCroquisVertex(vertexId, colorIdx) {
    const v = this.config.croquis.vertices.find((vx) => vx.id === vertexId);
    if (v) {
      v.territoryColor = colorIdx;
      this.notify();
    }
  }

  moveCroquisVertex(vertexId, x, y) {
    const v = this.config.croquis.vertices.find((vx) => vx.id === vertexId);
    if (v) {
      v.x = Math.max(28, Math.min(572, Math.round(x)));
      v.y = Math.max(28, Math.min(432, Math.round(y)));
      this.notify();
    }
  }

  // --- Operaciones de edición de G_0 ---
  addGraphNodeAtVertex(vertexId, colorIdx = 0) {
    const occupied = this.config.initialGraph.nodes.some((nd) => nd.posId === vertexId);
    if (occupied) return;
    const newId = this.config.initialGraph.nodes.length;
    this.config.initialGraph.nodes.push({ id: newId, posId: vertexId, color: colorIdx });
    this.notify();
  }

  deleteGraphNode(nodeId) {
    if (this.config.initialGraph.nodes.length <= 1) return;
    this.config.initialGraph.nodes = this.config.initialGraph.nodes.filter((n) => n.id !== nodeId);
    this.config.initialGraph.edges = this.config.initialGraph.edges.filter(
      ([u, v]) => u !== nodeId && v !== nodeId
    );
    this._reindexGraphNodes();
    this.notify();
  }

  toggleGraphEdge(uId, vId) {
    if (uId === vId) return;
    const a = Math.min(uId, vId);
    const b = Math.max(uId, vId);
    const idx = this.config.initialGraph.edges.findIndex(([u, v]) => u === a && v === b);
    if (idx >= 0) {
      this.config.initialGraph.edges.splice(idx, 1);
    } else {
      this.config.initialGraph.edges.push([a, b]);
    }
    this.notify();
  }

  paintGraphNode(nodeId, colorIdx) {
    const nd = this.config.initialGraph.nodes.find((n) => n.id === nodeId);
    if (nd) {
      nd.color = colorIdx;
      this.notify();
    }
  }

  assignNodePosition(nodeId, targetVertexId) {
    const nd = this.config.initialGraph.nodes.find((n) => n.id === nodeId);
    if (!nd) return;
    const other = this.config.initialGraph.nodes.find((n) => n.posId === targetVertexId);
    if (other && other.id !== nodeId) {
      // Intercambiar posiciones para mantener inyectividad
      const oldPos = nd.posId;
      nd.posId = targetVertexId;
      other.posId = oldPos;
    } else {
      nd.posId = targetVertexId;
    }
    this.notify();
  }

  /** Acción rápida: p_0(v_i) = x_i para todos los vértices del croquis. */
  setIdentityPositions() {
    const verts = this.config.croquis.vertices;
    const oldNodes = this.config.initialGraph.nodes;
    const newNodes = verts.map((vx, i) => ({
      id: i,
      posId: vx.id,
      color: oldNodes[i] ? oldNodes[i].color : i % this.config.params.numColors,
    }));
    const validIds = new Set(newNodes.map((n) => n.id));
    this.config.initialGraph.nodes = newNodes;
    this.config.initialGraph.edges = this.config.initialGraph.edges.filter(
      ([u, v]) => validIds.has(u) && validIds.has(v)
    );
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
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        if (i !== next) edges.push(i < next ? [i, next] : [next, i]);
      }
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
    this.config.initialGraph.edges = edges;
    this.notify();
  }

  applyGraphColoring(type) {
    const cCount = this.config.params.numColors;
    const vxMap = new Map(this.config.croquis.vertices.map((v) => [v.id, v]));
    this.config.initialGraph.nodes.forEach((nd, i) => {
      if (type === 'all0') nd.color = 0;
      else if (type === 'all1') nd.color = Math.min(1, cCount - 1);
      else if (type === 'alternate') nd.color = i % cCount;
      else if (type === 'matchX') {
        const vx = vxMap.get(nd.posId);
        nd.color = vx ? vx.territoryColor : 0;
      }
    });
    this.notify();
  }

  _reindexCroquisAndGraph() {
    const oldToNewX = new Map();
    this.config.croquis.vertices.forEach((v, idx) => {
      oldToNewX.set(v.id, idx);
      v.id = idx;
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
    });
    this.config.initialGraph.edges = this.config.initialGraph.edges
      .map(([u, v]) => [oldToNewG.get(u), oldToNewG.get(v)])
      .filter(([u, v]) => u !== undefined && v !== undefined && u !== v)
      .map(([u, v]) => (u < v ? [u, v] : [v, u]));
  }
}
