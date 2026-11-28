import {
  COLOR_PALETTE,
  X_EDGE_GRAYS,
  getXEdgeStyle,
  parseLabelNumber,
  findInvalidLabels,
} from '../state/configStore.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAP_CX = 300;
const MAP_CY = 230;

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

function duplicateSet(labels) {
  const seen = new Set();
  const dup = new Set();
  for (const label of labels) {
    if (seen.has(label)) dup.add(label);
    seen.add(label);
  }
  return dup;
}

function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
}

/** Insignia de aviso (!) sobre etiquetas duplicadas o fuera de rango. */
function appendWarningBadge(parent, x, y) {
  const badge = el('g', { transform: `translate(${x},${y})`, 'pointer-events': 'none' });
  badge.appendChild(
    el('circle', { r: 9, fill: '#ef4444', stroke: '#0d0f14', 'stroke-width': 2 })
  );
  const txt = el('text', {
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    fill: '#ffffff',
    'font-size': 13,
    'font-weight': 900,
  });
  txt.textContent = '!';
  badge.appendChild(txt);
  parent.appendChild(badge);
}

/**
 * Lienzo SVG interactivo para editar el Croquis X y el Grafo Inicial G₀.
 * Incluye pan/zoom del grafo, transformación independiente del mapa,
 * atajos con modifier keys y edición de etiquetas con resaltado de colisiones.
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
    this.pan = null; // { mode: 'graph'|'map', start, orig }
    this.altDrag = null; // { id, kind, point }
    this.spaceHeld = false;

    this.selectedId = null;
    this.selectedKind = null; // 'vertex' | 'node'
    this.labelEdit = null; // { kind, id, original, buffer }

    this.view = { x: 0, y: 0, scale: 1 };

    // Modo "Edit Map": arrastre/rueda mueven y escalan solo el mapa de fondo.
    this.mapEditMode = false;

    this._bindSvgEvents();
    this._bindKeyboard();
  }

  // --- API pública (botones de la UI) -----------------------------------
  setLayer(layer) {
    this.activeLayer = layer;
    this.edgeStartId = null;
    this.selectedId = null;
    this.selectedKind = null;
    this.commitLabelEdit(true);
    this.view = { x: 0, y: 0, scale: 1 };
    this.render();
  }

  setTool(tool) {
    this.activeTool = tool;
    this.edgeStartId = null;
    this.render();
  }

  /** Activa/desactiva el modo de alineación del mapa (grafo congelado). */
  setMapEditMode(enabled) {
    this.mapEditMode = !!enabled;
    this.commitLabelEdit(true);
    this.store.endBatch();
    this.edgeStartId = null;
    this.draggingId = null;
    this.altDrag = null;
    this.pan = null;
    this.spaceHeld = false;
    this._clearSelection();
    this.svg.style.cursor = this.mapEditMode ? 'grab' : '';
    this.render();
  }

  setSelectedColor(colorIdx) {
    this.selectedColor = colorIdx;
  }

  zoomGraph(factor = 1.15, center = { x: MAP_CX, y: MAP_CY }) {
    const old = this.view.scale;
    const next = Math.max(0.4, Math.min(3.5, old * factor));
    if (next === old) return;
    this.view.x = center.x - (center.x - this.view.x) * (next / old);
    this.view.y = center.y - (center.y - this.view.y) * (next / old);
    this.view.scale = next;
    this.render();
  }

  resetGraphView() {
    this.view = { x: 0, y: 0, scale: 1 };
    this.render();
  }

  getMapTransform() {
    return { ...(this.store.config.ui.mapTransform || { x: 0, y: 0, scale: 1 }) };
  }

  zoomMap(factor = 1.15, center = { x: MAP_CX, y: MAP_CY }) {
    const t = this.getMapTransform();
    const old = t.scale;
    const next = Math.max(0.4, Math.min(4, old * factor));
    if (next === old) return;
    this.store.setMapTransform({
      x: center.x - (center.x - t.x) * (next / old),
      y: center.y - (center.y - t.y) * (next / old),
      scale: next,
    });
    this.render();
  }

  panMapBy(dx, dy) {
    const t = this.getMapTransform();
    this.store.setMapTransform({ ...t, x: t.x + dx, y: t.y + dy });
    this.render();
  }

  resetMapView() {
    this.store.setMapTransform({ x: 0, y: 0, scale: 1 });
    this.render();
  }

  /**
   * Cierra la edición inline. `reindex` se usa solo en el commit explícito con Enter:
   * reindexa ids/aristas/posId cuando las etiquetas son válidas y únicas.
   */
  commitLabelEdit(silent = false, reindex = false) {
    if (!this.labelEdit) return;
    const { kind, id } = this.labelEdit;
    this.labelEdit = null;

    const remap = reindex ? this.store.reindexFromLabels({ notify: false }) : null;
    this.store.endBatch();
    if (remap) {
      const map = kind === 'node' ? remap.g : remap.x;
      if (map.has(id)) this.selectedId = map.get(id);
    }
    this.store.notify();
  }

  // --- Conversiones de coordenadas --------------------------------------
  _isEditorActive() {
    const view = document.getElementById('view-editor');
    return !!view && view.classList.contains('active');
  }

  _svgPoint(evt) {
    const pt = this.svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: MAP_CX, y: MAP_CY };
    return pt.matrixTransform(ctm.inverse());
  }

  _toModel(pt) {
    return {
      x: (pt.x - this.view.x) / this.view.scale,
      y: (pt.y - this.view.y) / this.view.scale,
    };
  }

  _toMap(pt) {
    const t = this.getMapTransform();
    return {
      x: MAP_CX + (pt.x - MAP_CX - t.x) / t.scale,
      y: MAP_CY + (pt.y - MAP_CY - t.y) / t.scale,
    };
  }

  // --- Eventos de puntero ------------------------------------------------
  _bindSvgEvents() {
    this.svg.addEventListener('contextmenu', (evt) => evt.preventDefault());

    this.svg.addEventListener('pointerdown', (evt) => {
      if (!this._isEditorActive()) return;
      const rawTarget = evt.target.closest?.('[data-kind]');
      const target = rawTarget && this.svg.contains(rawTarget) ? rawTarget : null;
      const kind = target?.dataset.kind;
      const id = target ? Number(target.dataset.id) : null;
      const pt = this._svgPoint(evt);

      // Edit Map: cualquier clic arrastra el mapa; el grafo no recibe eventos.
      if (this.mapEditMode) {
        evt.preventDefault();
        this.commitLabelEdit(true);
        this.store.beginBatch();
        this.pan = { mode: 'map', start: pt, orig: this.getMapTransform() };
        this.svg.style.cursor = 'grabbing';
        return;
      }

      // Pan con botón central (rueda) / Espacio + arrastre.
      if (evt.button === 1 || (this.spaceHeld && evt.button === 0)) {
        evt.preventDefault();
        if (evt.button === 1 && evt.shiftKey) {
          this.store.beginBatch();
          this.pan = { mode: 'map', start: pt, orig: this.getMapTransform() };
        } else {
          this.pan = { mode: 'graph', start: pt, orig: { ...this.view } };
        }
        return;
      }
      if (evt.button !== 0) return;

      // Ctrl/Cmd + clic: añadir en vacío, borrar sobre nodo/vértice/arista.
      if (evt.ctrlKey || evt.metaKey) {
        evt.preventDefault();
        this.commitLabelEdit(true);
        this.edgeStartId = null;
        if (!target) {
          const p = this._toModel(pt);
          if (this.activeLayer === 'croquis') {
            this.store.addCroquisVertex(p.x, p.y, this.selectedColor);
          } else {
            this._addNodeNear(p);
          }
        } else if (kind === 'x-edge') {
          const [u, v] = target.dataset.pair.split('-').map(Number);
          this.store.toggleCroquisEdge(u, v);
        } else if (kind === 'g-edge') {
          const [u, v] = target.dataset.pair.split('-').map(Number);
          this.store.toggleGraphEdge(u, v);
        } else if (kind === 'g-node') {
          this.store.deleteGraphNode(id);
          this._clearSelection();
        } else if (kind === 'x-vertex') {
          const occupied = this.store.config.initialGraph.nodes.find((n) => n.posId === id);
          if (this.activeLayer === 'graph' && occupied) {
            this.store.deleteGraphNode(occupied.id);
            this._clearSelection();
          } else {
            this.store.deleteCroquisVertex(id);
            this._clearSelection();
          }
        }
        this.render();
        return;
      }

      // Alt + arrastre de nodo a nodo: crear arista al soltar.
      if (evt.altKey && (kind === 'g-node' || kind === 'x-vertex')) {
        evt.preventDefault();
        this.altDrag = { id, kind, point: this._toModel(pt) };
        this.render();
        return;
      }

      // Shift + clic sobre nodo/vértice: siguiente color correlativo.
      if (evt.shiftKey && (kind === 'g-node' || kind === 'x-vertex')) {
        evt.preventDefault();
        this._cycleColor(id, kind, 1);
        return;
      }

      // Shift + arrastre en vacío: desplazar el mapa de fondo.
      if (evt.shiftKey && !target) {
        this.store.beginBatch();
        this.pan = { mode: 'map', start: pt, orig: this.getMapTransform() };
        return;
      }

      this._handleNormalDown(target, kind, id, pt);
    });

    this.svg.addEventListener('pointermove', (evt) => {
      const pt = this._svgPoint(evt);

      if (this.pan) {
        const dx = pt.x - this.pan.start.x;
        const dy = pt.y - this.pan.start.y;
        if (this.pan.mode === 'map') {
          this.store.setMapTransform({
            ...this.pan.orig,
            x: this.pan.orig.x + dx,
            y: this.pan.orig.y + dy,
          });
        } else {
          this.view.x = this.pan.orig.x + dx;
          this.view.y = this.pan.orig.y + dy;
        }
        this.render();
        return;
      }

      if (this.altDrag) {
        this.altDrag.point = this._toModel(pt);
        this.render();
        return;
      }

      if (this.draggingId !== null) {
        const p = this._toModel(pt);
        if (this.activeLayer === 'croquis') {
          this.store.moveCroquisVertex(this.draggingId, p.x, p.y);
        }
      }
    });

    window.addEventListener('pointerup', (evt) => {
      if (this.pan) {
        if (this.pan.mode === 'map') this.store.endBatch();
        this.pan = null;
        if (this.mapEditMode) this.svg.style.cursor = 'grab';
      }

      if (this.altDrag) {
        const src = this.altDrag;
        this.altDrag = null;
        const under = document.elementFromPoint(evt.clientX, evt.clientY);
        const target = under?.closest?.('[data-kind]');
        if (target && this.svg.contains(target)) {
          const kind = target.dataset.kind;
          const id = Number(target.dataset.id);
          if (src.kind === 'g-node' && kind === 'g-node' && this.activeLayer === 'graph') {
            this.store.addGraphEdge(src.id, id);
          } else if (src.kind === 'x-vertex' && kind === 'x-vertex' && this.activeLayer === 'croquis') {
            this.store.addCroquisEdge(src.id, id);
          }
        }
        this.render();
      }

      if (this.draggingId !== null) {
        const movingNode = this.activeLayer === 'graph';
        if (movingNode) {
          const p = this._toModel(this._svgPoint(evt));
          let bestId = null;
          let bestDist = 48;
          for (const vx of this.store.config.croquis.vertices) {
            const d = Math.hypot(vx.x - p.x, vx.y - p.y);
            if (d < bestDist) {
              bestDist = d;
              bestId = vx.id;
            }
          }
          if (bestId !== null) this.store.assignNodePosition(this.draggingId, bestId);
        }
        this.draggingId = null;
        this.store.endBatch();
        if (movingNode) this.render();
      }
    });

    this.svg.addEventListener(
      'wheel',
      (evt) => {
        if (!this._isEditorActive()) return;
        evt.preventDefault();
        const factor = Math.exp(-evt.deltaY * 0.0015);
        const pt = this._svgPoint(evt);
        if (this.mapEditMode || evt.shiftKey) this.zoomMap(factor, pt);
        else this.zoomGraph(factor, pt);
      },
      { passive: false }
    );
  }

  _clearSelection() {
    this.selectedId = null;
    this.selectedKind = null;
    this.labelEdit = null;
  }

  _select(kind, id) {
    if (this.selectedId === id && this.selectedKind === kind) return;
    this.commitLabelEdit(true);
    this.selectedKind = kind;
    this.selectedId = id;
    this.render();
  }

  _addNodeNear(point) {
    const verts = this.store.config.croquis.vertices;
    const occupied = new Set(this.store.config.initialGraph.nodes.map((n) => n.posId));
    const free = verts.filter((v) => !occupied.has(v.id));
    if (free.length === 0) return;
    let best = free[0];
    let bestDist = Infinity;
    for (const vx of free) {
      const d = Math.hypot(vx.x - point.x, vx.y - point.y);
      if (d < bestDist) {
        bestDist = d;
        best = vx;
      }
    }
    this.store.addGraphNodeAtVertex(best.id, this.selectedColor);
  }

  _handleNormalDown(target, kind, id, pt) {
    if (!target) {
      this.commitLabelEdit(true);
      this._clearSelection();
      this.edgeStartId = null;
      this.render();
      return;
    }

    if (kind === 'x-edge' || kind === 'g-edge') {
      const [u, v] = target.dataset.pair.split('-').map(Number);
      if (this.activeTool === 'delete') {
        if (kind === 'x-edge') this.store.toggleCroquisEdge(u, v);
        else this.store.toggleGraphEdge(u, v);
      } else if (this.activeTool === 'edge') {
        // Las aristas ya existen: clic sobre ellas alterna su existencia.
        if (kind === 'x-edge') this.store.toggleCroquisEdge(u, v);
        else this.store.toggleGraphEdge(u, v);
      }
      return;
    }

    if (kind === 'x-vertex') {
      if (this.activeLayer === 'croquis') {
        this._select('vertex', id);
        if (this.activeTool === 'move') {
          this.draggingId = id;
          this.store.beginBatch();
        } else if (this.activeTool === 'paint') {
          this.store.paintCroquisVertex(id, this.selectedColor);
        } else if (this.activeTool === 'delete') {
          this.store.deleteCroquisVertex(id);
          this._clearSelection();
        } else if (this.activeTool === 'edge') {
          if (this.edgeStartId === null) {
            this.edgeStartId = id;
            this.render();
          } else {
            this.store.toggleCroquisEdge(this.edgeStartId, id);
            this.edgeStartId = null;
          }
        }
      } else if (this.activeTool === 'addNode') {
        this.store.addGraphNodeAtVertex(id, this.selectedColor);
      } else {
        this._select('vertex', id);
      }
      return;
    }

    if (kind === 'g-node') {
      this._select('node', id);
      if (this.activeTool === 'move') {
        this.draggingId = id;
        this.store.beginBatch();
      } else if (this.activeTool === 'paint') {
        this.store.paintGraphNode(id, this.selectedColor);
      } else if (this.activeTool === 'delete') {
        this.store.deleteGraphNode(id);
        this._clearSelection();
      } else if (this.activeTool === 'edge') {
        if (this.edgeStartId === null) {
          this.edgeStartId = id;
          this.render();
        } else {
          this.store.toggleGraphEdge(this.edgeStartId, id);
          this.edgeStartId = null;
        }
      }
    }
  }

  // --- Atajos de teclado del lienzo -------------------------------------
  _bindKeyboard() {
    window.addEventListener('keydown', (evt) => {
      if (!this._isEditorActive() || isEditableTarget(evt.target)) return;
      if (this.mapEditMode) return; // Modo mapa: atajos del grafo suspendidos.
      if (evt.ctrlKey || evt.metaKey) return; // Undo/Redo lo gestiona main.js

      // Edición inline: solo dígitos 0-9, Backspace, Enter y Escape.
      if (this.labelEdit) {
        if (/^\d$/.test(evt.key)) {
          evt.preventDefault();
          this.labelEdit.buffer += evt.key;
          this._applyLabelBuffer();
        } else if (evt.key === 'Backspace') {
          evt.preventDefault();
          this.labelEdit.buffer = this.labelEdit.buffer.slice(0, -1);
          this._applyLabelBuffer();
        } else if (evt.key === 'Enter') {
          evt.preventDefault();
          this.commitLabelEdit(false, true);
        } else if (evt.key === 'Escape') {
          evt.preventDefault();
          this.cancelLabelEdit();
        } else if (evt.key.length === 1) {
          // Entradas no enteras se ignoran (no se crean etiquetas inválidas).
          evt.preventDefault();
        }
        return;
      }

      if (evt.code === 'Space') {
        evt.preventDefault();
        this.spaceHeld = true;
        return;
      }
      if (evt.key === '+' || evt.key === '=') {
        evt.preventDefault();
        this.zoomGraph(1.15);
      } else if (evt.key === '-' || evt.key === '_') {
        evt.preventDefault();
        this.zoomGraph(1 / 1.15);
      } else if (evt.key === '0' && this.selectedId === null) {
        evt.preventDefault();
        this.resetGraphView();
      } else if (evt.key === '[') {
        evt.preventDefault();
        this.zoomMap(1 / 1.15);
      } else if (evt.key === ']') {
        evt.preventDefault();
        this.zoomMap(1.15);
      } else if (evt.key === 'ArrowRight' || evt.key === 'ArrowLeft') {
        if (evt.shiftKey) {
          evt.preventDefault();
          this.panMapBy(evt.key === 'ArrowRight' ? 18 : -18, 0);
        } else if (this.selectedId !== null) {
          evt.preventDefault();
          this._cycleColor(this.selectedId, this.selectedKind, evt.key === 'ArrowRight' ? 1 : -1);
        }
      } else if (/^\d$/.test(evt.key)) {
        evt.preventDefault();
        this._startLabelEdit(evt.key);
      }
    });

    window.addEventListener('keyup', (evt) => {
      if (evt.code === 'Space') this.spaceHeld = false;
    });
  }

  _cycleColor(id, kind, delta) {
    const numColors = this.store.config.params.numColors;
    if (kind === 'node') {
      const nd = this.store.config.initialGraph.nodes.find((n) => n.id === id);
      if (nd) this.store.paintGraphNode(id, (nd.color + delta + numColors) % numColors);
    } else {
      const vx = this.store.config.croquis.vertices.find((v) => v.id === id);
      if (vx) this.store.paintCroquisVertex(id, (vx.territoryColor + delta + numColors) % numColors);
    }
  }

  _startLabelEdit(digit) {
    if (this.selectedId === null) return;
    if (!this.labelEdit) {
      const isNode = this.selectedKind === 'node';
      const item = isNode
        ? this.store.config.initialGraph.nodes.find((n) => n.id === this.selectedId)
        : this.store.config.croquis.vertices.find((v) => v.id === this.selectedId);
      if (!item) return;
      this.labelEdit = {
        kind: this.selectedKind,
        id: this.selectedId,
        original: item.label ?? (isNode ? `v${item.id}` : `x${item.id}`),
        buffer: '',
      };
      this.store.beginBatch();
    }
    this.labelEdit.buffer += digit;
    this._applyLabelBuffer();
  }

  _applyLabelBuffer() {
    if (!this.labelEdit) return;
    const { kind, id, buffer } = this.labelEdit;
    if (kind === 'node') this.store.renameNodeLabel(id, buffer || `v${id}`);
    else this.store.renameVertexLabel(id, buffer || `x${id}`);
  }

  cancelLabelEdit() {
    if (!this.labelEdit) return;
    const { kind, id, original } = this.labelEdit;
    if (kind === 'node') this.store.renameNodeLabel(id, original);
    else this.store.renameVertexLabel(id, original);
    this.labelEdit = null;
    this.store.endBatch();
    this.render();
  }

  // --- Render ------------------------------------------------------------
  render() {
    const { croquis, initialGraph, ui } = this.store.config;
    this.svg.innerHTML = '';

    const mapT = ui.mapTransform || { x: 0, y: 0, scale: 1 };

    // 1. Fondo del mapa: transformación propia, NO sigue al pan del grafo.
    if (ui.showMapBg) {
      const imgHref = ui.customMapDataUrl || this._mapHref(ui.mapPreset);
      const bgImg = el('image', {
        href: imgHref,
        x: 0,
        y: 0,
        width: 600,
        height: 460,
        preserveAspectRatio: 'xMidYMid slice',
        opacity: this.mapEditMode ? Math.min(1, ui.mapOpacity + 0.35) : ui.mapOpacity,
        transform: `translate(${mapT.x},${mapT.y}) translate(${MAP_CX},${MAP_CY}) scale(${mapT.scale}) translate(${-MAP_CX},${-MAP_CY})`,
        'pointer-events': 'none',
      });
      this.svg.appendChild(bgImg);
    }

    // Todo lo demás comparte viewport (pan/zoom del grafo).
    const viewport = el('g', {
      transform: `translate(${this.view.x},${this.view.y}) scale(${this.view.scale})`,
      opacity: this.mapEditMode ? 0.16 : 1,
      'pointer-events': this.mapEditMode ? 'none' : 'auto',
    });
    this.svg.appendChild(viewport);

    if (this.mapEditMode) {
      const badge = el('g', { 'pointer-events': 'none' });
      badge.appendChild(
        el('rect', {
          x: 12,
          y: 12,
          width: 226,
          height: 30,
          rx: 8,
          fill: 'rgba(13,15,20,0.9)',
          stroke: '#38bdf8',
          'stroke-width': 1,
        })
      );
      const badgeText = el('text', {
        x: 24,
        y: 32,
        fill: '#7dd3fc',
        'font-size': 13,
        'font-weight': 700,
      });
      badgeText.textContent = 'EDIT MAP · arrastra / rueda';
      badge.appendChild(badgeText);
      this.svg.appendChild(badge);
    }

    const vxMap = new Map(croquis.vertices.map((v) => [v.id, v]));
    const dupVertices = duplicateSet(croquis.vertices.map((v) => v.label ?? `x${v.id}`));
    const dupNodes = duplicateSet(initialGraph.nodes.map((n) => n.label ?? `v${n.id}`));
    const invalidLabels = findInvalidLabels(this.store.config);
    const invalidVertexLabels = new Set(invalidLabels.vertices.map((i) => i.label));
    const invalidNodeLabels = new Set(invalidLabels.nodes.map((i) => i.label));
    // Duplicados y fuera de rango comparten aviso visual; se permiten mientras se renombra.
    const warnVertices = new Set([...dupVertices, ...invalidVertexLabels]);
    const warnNodes = new Set([...dupNodes, ...invalidNodeLabels]);

    // 2. Aristas del Croquis X. En G₀ se aplican estilo/color configurables.
    const isGraphLayer = this.activeLayer === 'graph';
    const xStyle = getXEdgeStyle(ui.xEdgeStyle);
    const xGray = X_EDGE_GRAYS[ui.xEdgeColor] || X_EDGE_GRAYS[2];
    const xEdgeAttrs = isGraphLayer
      ? {
        stroke: xGray.hex,
        'stroke-width': xStyle.width,
        'stroke-dasharray': xStyle.dash,
        opacity: 0.7,
      }
      : {
        stroke: '#94a3b8',
        'stroke-width': 4,
        'stroke-dasharray': 'none',
        opacity: 0.85,
      };
    const xEdgesGroup = el('g');
    for (const [uId, vId] of croquis.edges) {
      const u = vxMap.get(uId);
      const v = vxMap.get(vId);
      if (!u || !v) continue;
      xEdgesGroup.appendChild(
        el('line', {
          x1: u.x,
          y1: u.y,
          x2: v.x,
          y2: v.y,
          ...xEdgeAttrs,
          'data-kind': 'x-edge',
          'data-pair': `${uId}-${vId}`,
          style: 'cursor:pointer',
        })
      );
    }
    viewport.appendChild(xEdgesGroup);

    // 3. Aristas de G₀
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
        gEdgesGroup.appendChild(
          el('line', {
            x1: u.x,
            y1: u.y,
            x2: v.x,
            y2: v.y,
            stroke: '#f43f5e',
            'stroke-width': 4,
            opacity: 0.9,
            'data-kind': 'g-edge',
            'data-pair': `${uId}-${vId}`,
            style: 'cursor:pointer',
          })
        );
      }
      viewport.appendChild(gEdgesGroup);
    }

    // Línea temporal de Alt+arrastre.
    if (this.altDrag) {
      const src =
        this.altDrag.kind === 'node'
          ? nodePosMap.get(this.altDrag.id)
          : vxMap.get(this.altDrag.id);
      if (src) {
        viewport.appendChild(
          el('line', {
            x1: src.x,
            y1: src.y,
            x2: this.altDrag.point.x,
            y2: this.altDrag.point.y,
            stroke: '#38bdf8',
            'stroke-width': 3,
            'stroke-dasharray': '6 4',
            opacity: 0.9,
            'pointer-events': 'none',
          })
        );
      }
    }

    const cx = croquis.vertices.reduce((s, v) => s + v.x, 0) / Math.max(1, croquis.vertices.length);
    const cy = croquis.vertices.reduce((s, v) => s + v.y, 0) / Math.max(1, croquis.vertices.length);

    // 4. Vértices de X
    const xNodesGroup = el('g');
    for (const vx of croquis.vertices) {
      const col = COLOR_PALETTE[vx.territoryColor] || COLOR_PALETTE[0];
      const label = vx.label ?? `x${vx.id}`;
      const isSelected = this.selectedKind === 'vertex' && this.selectedId === vx.id;
      const isEditing = this.labelEdit?.kind === 'vertex' && this.labelEdit.id === vx.id;
      const warning = warnVertices.has(label);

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
          stroke: isSelected ? '#38bdf8' : warning ? '#ef4444' : col.hex,
          'stroke-width': isSelected ? 5 : warning ? 5 : 4.5,
          'stroke-dasharray': warning ? '5 3' : 'none',
        })
      );

      if (this.activeLayer === 'croquis') {
        const txt = el('text', {
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: warning ? '#fecaca' : col.text,
          'font-size': 14,
          'font-weight': 800,
        });
        txt.textContent = isEditing ? `${this.labelEdit.buffer}▌` : label;
        g.appendChild(txt);
        if (warning) appendWarningBadge(g, outerR * 0.7, -outerR * 0.7);
      } else {
        const dx = vx.x - cx;
        const dy = vx.y - cy;
        const norm = Math.hypot(dx, dy) || 1;
        const ox = (dx / norm) * 40;
        const oy = (dy / norm) * 40;
        g.appendChild(
          el('rect', {
            x: ox - 20,
            y: oy - 10,
            width: 40,
            height: 20,
            rx: 10,
            fill: '#0d0f14',
            stroke: warning ? '#ef4444' : col.hex,
            'stroke-width': warning ? 2.5 : 1.5,
            'stroke-dasharray': warning ? '4 2' : 'none',
          })
        );
        const txt = el('text', {
          x: ox,
          y: oy + 1,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: warning ? '#fca5a5' : '#f3f4f6',
          'font-size': 11,
          'font-weight': 700,
        });
        txt.textContent = isEditing ? `${this.labelEdit.buffer}▌` : label;
        g.appendChild(txt);
        if (warning) appendWarningBadge(g, ox + 20, oy - 10);
      }
      xNodesGroup.appendChild(g);
    }
    viewport.appendChild(xNodesGroup);

    // 5. Nodos de G₀
    if (this.activeLayer === 'graph') {
      const gNodesGroup = el('g');
      for (const nd of initialGraph.nodes) {
        const vx = vxMap.get(nd.posId);
        if (!vx) continue;
        const col = COLOR_PALETTE[nd.color] || COLOR_PALETTE[0];
        const label = nd.label ?? `v${nd.id}`;
        const isSelected = this.selectedKind === 'node' && this.selectedId === nd.id;
        const isEditing = this.labelEdit?.kind === 'node' && this.labelEdit.id === nd.id;
        const warning = warnNodes.has(label);

        const g = el('g', {
          transform: `translate(${vx.x}, ${vx.y})`,
          'data-kind': 'g-node',
          'data-id': nd.id,
          style: 'cursor:pointer',
        });

        if (isSelected) {
          g.appendChild(
            el('circle', {
              r: 29,
              fill: 'none',
              stroke: '#38bdf8',
              'stroke-width': 2.5,
              'stroke-dasharray': '5 3',
              'pointer-events': 'none',
            })
          );
        }
        g.appendChild(
          el('circle', {
            r: 20,
            fill: col.hex,
            stroke: warning ? '#ef4444' : isSelected ? '#38bdf8' : '#0f172a',
            'stroke-width': warning ? 4.5 : isSelected ? 4 : 2.5,
            'stroke-dasharray': warning ? '5 3' : 'none',
          })
        );
        const txt = el('text', {
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: warning ? '#fecaca' : col.text,
          'font-size': 13,
          'font-weight': 800,
        });
        txt.textContent = isEditing ? `${this.labelEdit.buffer}▌` : label;
        g.appendChild(txt);
        if (warning) appendWarningBadge(g, 16, -16);
        gNodesGroup.appendChild(g);
      }
      viewport.appendChild(gNodesGroup);
    }
  }

  _mapHref(mapPreset) {
    if (mapPreset === 'city') return 'assets/sample-map-city.svg';
    if (mapPreset === 'river') return 'assets/sample-map-river.svg';
    return 'assets/uni-map-placeholder.svg';
  }
}
