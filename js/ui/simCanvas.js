import { COLOR_PALETTE, X_EDGE_GRAYS, getXEdgeStyle } from '../state/configStore.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

function edgeKey(u, v) {
  return u < v ? `${u}-${v}` : `${v}-${u}`;
}

/**
 * Visor SVG para la trayectoria precalculada (G_t^-, G_t^+, o Croquis X).
 */
export class SimCanvas {
  constructor(svgElement, onSelectNode) {
    this.svg = svgElement;
    this.onSelectNode = onSelectNode;
  }

  render(engine, playbackState) {
    if (!engine) return;
    const { croquis, ui } = engine.config;
    const frame = engine.getFrame(playbackState.currentStep);
    const isMinus = playbackState.subPhase === 'minus' && frame.t > 0;
    const state = isMinus ? frame.stateMinus : frame.statePlus;

    this.svg.innerHTML = '';

    // 1. Mapa de fondo opcional
    if (ui.showMapBg) {
      const mapT = ui.mapTransform || { x: 0, y: 0, scale: 1 };
      const imgHref = ui.customMapDataUrl || this._mapHref(ui.mapPreset);
      this.svg.appendChild(
        el('image', {
          href: imgHref,
          x: 0,
          y: 0,
          width: 600,
          height: 460,
          preserveAspectRatio: 'xMidYMid slice',
          opacity: playbackState.viewLayer === 'croquis' ? Math.min(0.85, ui.mapOpacity + 0.2) : ui.mapOpacity * 0.7,
          transform: `translate(${mapT.x},${mapT.y}) translate(300,230) scale(${mapT.scale}) translate(-300,-230)`,
          'pointer-events': 'none',
        })
      );
    }

    const verts = croquis.vertices;
    const cx = verts.reduce((s, v) => s + v.x, 0) / Math.max(1, verts.length);
    const cy = verts.reduce((s, v) => s + v.y, 0) / Math.max(1, verts.length);

    // 2. Aristas del Croquis X (fondo): mismo estilo/color configurado en G₀.
    const xStyle = getXEdgeStyle(ui.xEdgeStyle);
    const xGray = X_EDGE_GRAYS[ui.xEdgeColor] || X_EDGE_GRAYS[2];
    const isCroquisView = playbackState.viewLayer === 'croquis';
    const xEdgesGroup = el('g');
    for (const [uId, vId] of croquis.edges) {
      const uIdx = engine.xIndexById.get(uId);
      const vIdx = engine.xIndexById.get(vId);
      const u = verts[uIdx];
      const v = verts[vIdx];
      if (!u || !v) continue;
      xEdgesGroup.appendChild(
        el('line', {
          x1: u.x,
          y1: u.y,
          x2: v.x,
          y2: v.y,
          stroke: xGray.hex,
          'stroke-width': xStyle.width,
          'stroke-dasharray': xStyle.dash,
          opacity: isCroquisView ? 0.8 : 0.45,
        })
      );
    }
    this.svg.appendChild(xEdgesGroup);

    // Si solo estamos viendo el Croquis X
    if (playbackState.viewLayer === 'croquis') {
      const gX = el('g');
      verts.forEach((vx, idx) => {
        const col = COLOR_PALETTE[vx.territoryColor] || COLOR_PALETTE[0];
        const grp = el('g', { transform: `translate(${vx.x}, ${vx.y})` });
        grp.appendChild(
          el('circle', { r: 24, fill: col.hex, stroke: '#0f172a', 'stroke-width': 3 })
        );
        const txt = el('text', {
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: col.text,
          'font-size': 15,
          'font-weight': 800,
        });
        txt.textContent = vx.label || `x${idx}`;
        grp.appendChild(txt);
        gX.appendChild(grp);
      });
      this.svg.appendChild(gX);
      return;
    }

    // 3. Aristas del Grafo G_t (y resaltado diff si está activo)
    const addedSet = new Set(frame.updates.addedEdges.map(([u, v]) => edgeKey(u, v)));
    const removedList = frame.updates.removedEdges;
    const candAddList = frame.updates.candidateAdd;
    const candRemSet = new Set(frame.updates.candidateRemove.map(([u, v]) => edgeKey(u, v)));

    const edgesGroup = el('g');

    // En t^-, mostrar candidatos a conexión en cian punteado si showDiff está activo
    if (isMinus && playbackState.showDiff) {
      for (const [u, v] of candAddList) {
        const pu = verts[state.positions[u]];
        const pv = verts[state.positions[v]];
        if (!pu || !pv) continue;
        edgesGroup.appendChild(
          el('line', {
            x1: pu.x,
            y1: pu.y,
            x2: pv.x,
            y2: pv.y,
            stroke: '#38bdf8',
            'stroke-width': 3,
            'stroke-dasharray': '5 5',
            opacity: 0.75,
          })
        );
      }
    }

    // En t^+, mostrar aristas recién eliminadas en rojo punteado tenue si showDiff está activo
    if (!isMinus && playbackState.showDiff && frame.t > 0) {
      for (const [u, v] of removedList) {
        const pu = verts[state.positions[u]];
        const pv = verts[state.positions[v]];
        if (!pu || !pv) continue;
        edgesGroup.appendChild(
          el('line', {
            x1: pu.x,
            y1: pu.y,
            x2: pv.x,
            y2: pv.y,
            stroke: '#ef4444',
            'stroke-width': 3,
            'stroke-dasharray': '4 6',
            opacity: 0.7,
          })
        );
      }
    }

    // Aristas presentes en el estado actual (t^- o t^+)
    for (const [u, v] of state.edges) {
      const pu = verts[state.positions[u]];
      const pv = verts[state.positions[v]];
      if (!pu || !pv) continue;
      const key = edgeKey(u, v);

      let stroke = '#e2e8f0';
      let width = 4;
      if (playbackState.showDiff && frame.t > 0) {
        if (!isMinus && addedSet.has(key)) {
          stroke = '#22c55e';
          width = 5;
        } else if (isMinus && candRemSet.has(key)) {
          stroke = '#f59e0b';
          width = 4.5;
        }
      }

      edgesGroup.appendChild(
        el('line', {
          x1: pu.x,
          y1: pu.y,
          x2: pv.x,
          y2: pv.y,
          stroke,
          'stroke-width': width,
          opacity: 0.92,
          class: 'sim-edge-line',
        })
      );
    }
    this.svg.appendChild(edgesGroup);

    // 4. Anillos territoriales fijos + etiquetas cápsula x_j
    const terrGroup = el('g');
    verts.forEach((vx, idx) => {
      const tCol = COLOR_PALETTE[vx.territoryColor] || COLOR_PALETTE[0];
      const grp = el('g', { transform: `translate(${vx.x}, ${vx.y})` });
      grp.appendChild(
        el('circle', {
          r: 28,
          fill: 'rgba(13, 15, 20, 0.72)',
          stroke: tCol.hex,
          'stroke-width': 4.5,
        })
      );

      const dx = vx.x - cx;
      const dy = vx.y - cy;
      const norm = Math.hypot(dx, dy) || 1;
      const ox = (dx / norm) * 41;
      const oy = (dy / norm) * 41;

      grp.appendChild(
        el('rect', {
          x: ox - 15,
          y: oy - 10,
          width: 30,
          height: 20,
          rx: 10,
          fill: '#0d0f14',
          stroke: tCol.hex,
          'stroke-width': 1.5,
        })
      );
      const txt = el('text', {
        x: ox,
        y: oy + 1,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: '#f3f4f6',
        'font-size': 11,
        'font-weight': 700,
      });
      txt.textContent = vx.label || `x${idx}`;
      grp.appendChild(txt);
      terrGroup.appendChild(grp);
    });
    this.svg.appendChild(terrGroup);

    // 5. Nodos dinámicos v_i
    const nodesGroup = el('g');
    state.positions.forEach((posIdx, nodeId) => {
      const vx = verts[posIdx];
      if (!vx) return;
      const nCol = COLOR_PALETTE[state.colors[nodeId]] || COLOR_PALETTE[0];
      const isSelected = playbackState.selectedNodeId === nodeId;

      const grp = el('g', {
        transform: `translate(${vx.x}, ${vx.y})`,
        class: 'sim-node-group',
      });
      grp.addEventListener('click', () => {
        if (this.onSelectNode) this.onSelectNode(nodeId);
      });

      if (isSelected) {
        grp.appendChild(
          el('circle', {
            r: 33,
            fill: 'none',
            stroke: '#38bdf8',
            'stroke-width': 2.5,
            'stroke-dasharray': '5 3',
          })
        );
      }

      grp.appendChild(
        el('circle', {
          r: 20,
          fill: nCol.hex,
          stroke: '#0f172a',
          'stroke-width': 2.5,
        })
      );

      const label = el('text', {
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: nCol.text,
        'font-size': 16,
        'font-weight': 800,
      });
      const dynamicNode = engine.config.initialGraph.nodes[nodeId];
      label.textContent = dynamicNode?.label || `${nodeId}`;
      grp.appendChild(label);

      nodesGroup.appendChild(grp);
    });
    this.svg.appendChild(nodesGroup);
  }

  _mapHref(mapPreset) {
    if (mapPreset === 'city') return 'assets/sample-map-city.svg';
    if (mapPreset === 'river') return 'assets/sample-map-river.svg';
    return 'assets/uni-map-placeholder.svg';
  }
}
