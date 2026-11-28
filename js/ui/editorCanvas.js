import { COLOR_PALETTE } from '../state/configStore.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

/**
 * Lienzo SVG interactivo para editar el Croquis X y el Grafo Inicial G_0.
 */
export class EditorCanvas {
  constructor(svgElement, configStore) {
    this.svg = svgElement;
    this.store = configStore;

    this.activeLayer = 'croquis'; // 'croquis' | 'graph'
    this.activeTool = 'move'; // 'addNode' | 'edge' | 'paint' | 'move' | 'delete'
    this.selectedColor = 1;
    this.edgeStartId = null;
    this.draggingId = null;

    this._bindSvgEvents();
  }

  setLayer(layer) {
    this.activeLayer = layer;
    this.edgeStartId = null;
    this.render();
  }

  setTool(tool) {
    this.activeTool = tool;
    this.edgeStartId = null;
    this.render();
  }

  setSelectedColor(colorIdx) {
    this.selectedColor = colorIdx;
  }

  _svgPoint(evt) {
    const pt = this.svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: 300, y: 230 };
    return pt.matrixTransform(ctm.inverse());
  }

  _bindSvgEvents() {
    this.svg.addEventListener('pointerdown', (evt) => {
      const target = evt.target.closest('[data-kind]');
      const pt = this._svgPoint(evt);

      if (!target) {
        // Clic en espacio vacío
        if (this.activeLayer === 'croquis' && this.activeTool === 'addNode') {
          this.store.addCroquisVertex(pt.x, pt.y, this.selectedColor);
        } else {
          this.edgeStartId = null;
          this.render();
        }
        return;
      }

      const kind = target.dataset.kind;
      const id = Number(target.dataset.id);

      if (this.activeLayer === 'croquis' && kind === 'x-vertex') {
        this._handleCroquisVertexDown(id, evt);
      } else if (this.activeLayer === 'croquis' && kind === 'x-edge' && this.activeTool === 'delete') {
        const [u, v] = target.dataset.pair.split('-').map(Number);
        this.store.toggleCroquisEdge(u, v);
      } else if (this.activeLayer === 'graph') {
        if (kind === 'g-node') {
          this._handleGraphNodeDown(id, evt);
        } else if (kind === 'x-vertex') {
          this._handleCroquisSlotInGraphMode(id);
        } else if (kind === 'g-edge' && this.activeTool === 'delete') {
          const [u, v] = target.dataset.pair.split('-').map(Number);
          this.store.toggleGraphEdge(u, v);
        }
      }
    });

    this.svg.addEventListener('pointermove', (evt) => {
      if (this.draggingId === null) return;
      const pt = this._svgPoint(evt);
      if (this.activeLayer === 'croquis') {
        this.store.moveCroquisVertex(this.draggingId, pt.x, pt.y);
      }
    });

    window.addEventListener('pointerup', (evt) => {
      if (this.draggingId === null) return;
      if (this.activeLayer === 'graph') {
        // Detectar vértice de X más cercano para asignar p_0(v_i)
        const pt = this._svgPoint(evt);
        let bestId = null;
        let bestDist = 48;
        for (const vx of this.store.config.croquis.vertices) {
          const d = Math.hypot(vx.x - pt.x, vx.y - pt.y);
          if (d < bestDist) {
            bestDist = d;
            bestId = vx.id;
          }
        }
        if (bestId !== null) {
          this.store.assignNodePosition(this.draggingId, bestId);
        }
      }
      this.draggingId = null;
    });
  }

  _handleCroquisVertexDown(vertexId) {
    if (this.activeTool === 'move') {
      this.draggingId = vertexId;
    } else if (this.activeTool === 'paint') {
      this.store.paintCroquisVertex(vertexId, this.selectedColor);
    } else if (this.activeTool === 'delete') {
      this.store.deleteCroquisVertex(vertexId);
    } else if (this.activeTool === 'edge') {
      if (this.edgeStartId === null) {
        this.edgeStartId = vertexId;
        this.render();
      } else {
        this.store.toggleCroquisEdge(this.edgeStartId, vertexId);
        this.edgeStartId = null;
      }
    }
  }

  _handleGraphNodeDown(nodeId) {
    if (this.activeTool === 'move') {
      this.draggingId = nodeId;
    } else if (this.activeTool === 'paint') {
      this.store.paintGraphNode(nodeId, this.selectedColor);
    } else if (this.activeTool === 'delete') {
      this.store.deleteGraphNode(nodeId);
    } else if (this.activeTool === 'edge') {
      if (this.edgeStartId === null) {
        this.edgeStartId = nodeId;
        this.render();
      } else {
        this.store.toggleGraphEdge(this.edgeStartId, nodeId);
        this.edgeStartId = null;
      }
    }
  }

  _handleCroquisSlotInGraphMode(vertexId) {
    if (this.activeTool === 'addNode') {
      this.store.addGraphNodeAtVertex(vertexId, this.selectedColor);
    }
  }

  render() {
    const { croquis, initialGraph, ui } = this.store.config;
    this.svg.innerHTML = '';

    // 1. Fondo del mapa UNI opcional
    if (ui.showMapBg) {
      const imgHref = ui.customMapDataUrl || 'assets/uni-map-placeholder.svg';
      const bgImg = el('image', {
        href: imgHref,
        x: 0,
        y: 0,
        width: 600,
        height: 460,
        preserveAspectRatio: 'xMidYMid slice',
        opacity: ui.mapOpacity,
      });
      this.svg.appendChild(bgImg);
    }

    const vxMap = new Map(croquis.vertices.map((v) => [v.id, v]));

    // 2. Aristas del Croquis X
    const xEdgesGroup = el('g');
    for (const [uId, vId] of croquis.edges) {
      const u = vxMap.get(uId);
      const v = vxMap.get(vId);
      if (!u || !v) continue;
      const line = el('line', {
        x1: u.x,
        y1: u.y,
        x2: v.x,
        y2: v.y,
        stroke: this.activeLayer === 'croquis' ? '#94a3b8' : '#475569',
        'stroke-width': this.activeLayer === 'croquis' ? 4 : 2.5,
        'stroke-dasharray': this.activeLayer === 'croquis' ? 'none' : '6 5',
        opacity: this.activeLayer === 'croquis' ? 0.85 : 0.55,
        'data-kind': 'x-edge',
        'data-pair': `${uId}-${vId}`,
        style: this.activeTool === 'delete' && this.activeLayer === 'croquis' ? 'cursor:pointer' : '',
      });
      xEdgesGroup.appendChild(line);
    }
    this.svg.appendChild(xEdgesGroup);

    // 3. Aristas del Grafo Inicial G_0 (solo visibles en modo G_0 o tenues en X)
    const nodePosMap = new Map();
    for (const nd of initialGraph.nodes) {
      const vx = vxMap.get(nd.posId);
      if (vx) nodePosMap.set(nd.id, vx);
    }

    if (this.activeLayer === 'graph') {
      const gEdgesGroup = el('g');
      for (const [uId, vId] of initialGraph.edges) {
        const u = nodePosMap.get(uId);
        const v = nodePosMap.get(vId);
        if (!u || !v) continue;
        const line = el('line', {
          x1: u.x,
          y1: u.y,
          x2: v.x,
          y2: v.y,
          stroke: '#f43f5e',
          'stroke-width': 4,
          opacity: 0.9,
          'data-kind': 'g-edge',
          'data-pair': `${uId}-${vId}`,
          style: this.activeTool === 'delete' ? 'cursor:pointer' : '',
        });
        gEdgesGroup.appendChild(line);
      }
      this.svg.appendChild(gEdgesGroup);
    }

    // Centro geométrico para ubicar etiquetas x_i hacia afuera
    const cx = croquis.vertices.reduce((s, v) => s + v.x, 0) / Math.max(1, croquis.vertices.length);
    const cy = croquis.vertices.reduce((s, v) => s + v.y, 0) / Math.max(1, croquis.vertices.length);

    // 4. Vértices del Croquis X
    const xNodesGroup = el('g');
    for (const vx of croquis.vertices) {
      const col = COLOR_PALETTE[vx.territoryColor] || COLOR_PALETTE[0];
      const isSelected = this.activeLayer === 'croquis' && this.edgeStartId === vx.id;

      const g = el('g', {
        transform: `translate(${vx.x}, ${vx.y})`,
        'data-kind': 'x-vertex',
        'data-id': vx.id,
        style: 'cursor:pointer',
      });

      const outerR = this.activeLayer === 'croquis' ? 24 : 27;
      g.appendChild(
        el('circle', {
          r: outerR,
          fill: this.activeLayer === 'croquis' ? col.hex : 'rgba(15, 23, 42, 0.75)',
          stroke: isSelected ? '#38bdf8' : col.hex,
          'stroke-width': isSelected ? 5 : 4.5,
        })
      );

      if (this.activeLayer === 'croquis') {
        const label = el('text', {
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: col.text,
          'font-size': 15,
          'font-weight': 800,
        });
        label.textContent = `x${vx.id}`;
        g.appendChild(label);
      } else {
        // Etiqueta cápsula radial para x_i
        const dx = vx.x - cx;
        const dy = vx.y - cy;
        const norm = Math.hypot(dx, dy) || 1;
        const ox = (dx / norm) * 40;
        const oy = (dy / norm) * 40;
        const pill = el('rect', {
          x: ox - 15,
          y: oy - 10,
          width: 30,
          height: 20,
          rx: 10,
          fill: '#0d0f14',
          stroke: col.hex,
          'stroke-width': 1.5,
        });
        const txt = el('text', {
          x: ox,
          y: oy + 1,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: '#f3f4f6',
          'font-size': 11,
          'font-weight': 700,
        });
        txt.textContent = `x${vx.id}`;
        g.appendChild(pill);
        g.appendChild(txt);
      }

      xNodesGroup.appendChild(g);
    }
    this.svg.appendChild(xNodesGroup);

    // 5. Nodos de G_0 (en modo Grafo Inicial)
    if (this.activeLayer === 'graph') {
      const gNodesGroup = el('g');
      for (const nd of initialGraph.nodes) {
        const vx = vxMap.get(nd.posId);
        if (!vx) continue;
        const col = COLOR_PALETTE[nd.color] || COLOR_PALETTE[0];
        const isSelected = this.edgeStartId === nd.id;

        const g = el('g', {
          transform: `translate(${vx.x}, ${vx.y})`,
          'data-kind': 'g-node',
          'data-id': nd.id,
          style: 'cursor:pointer',
        });

        g.appendChild(
          el('circle', {
            r: 20,
            fill: col.hex,
            stroke: isSelected ? '#38bdf8' : '#0f172a',
            'stroke-width': isSelected ? 4 : 2.5,
          })
        );

        const label = el('text', {
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: col.text,
          'font-size': 16,
          'font-weight': 800,
        });
        label.textContent = `${nd.id}`;
        g.appendChild(label);

        gNodesGroup.appendChild(g);
      }
      this.svg.appendChild(gNodesGroup);
    }
  }
}
