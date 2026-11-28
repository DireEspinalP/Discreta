import {
  ConfigStore,
  COLOR_PALETTE,
  MAX_M,
  X_EDGE_STYLES,
  X_EDGE_GRAYS,
} from './state/configStore.js';
import { PlaybackStore } from './state/playbackStore.js';
import { validateHypotheses } from './math/validator.js';
import { SimulationEngine } from './math/engine.js';
import { EditorCanvas } from './ui/editorCanvas.js';
import { SimCanvas } from './ui/simCanvas.js';
import { InspectorPanel } from './ui/inspectorPanel.js';
import { ChartsPanel, COLOR_Y_AXIS_MODES } from './ui/chartsPanel.js';
import { EstimatorPanel } from './ui/estimatorPanel.js';

const configStore = new ConfigStore();
const playbackStore = new PlaybackStore();
let engine = null;
let activeLayer = 'croquis';

// --- Referencias DOM ---
const viewEditor = document.getElementById('view-editor');
const viewSim = document.getElementById('view-simulation');
const btnModeEditor = document.getElementById('btn-mode-editor');
const btnModeSim = document.getElementById('btn-mode-sim');
const btnGenerateRun = document.getElementById('btn-generate-run');

// Editor UI
const editorSvg = document.getElementById('editor-svg');
const editorHint = document.getElementById('editor-hint');
const btnEditorHintToggle = document.getElementById('btn-editor-hint-toggle');
const btnLayerCroquis = document.getElementById('btn-layer-croquis');
const btnLayerGraph = document.getElementById('btn-layer-graph');
const croquisControls = document.getElementById('croquis-controls');
const graphControls = document.getElementById('graph-controls');
const inputM = document.getElementById('input-m');
const inputN = document.getElementById('input-n');
const selectPreset = document.getElementById('select-preset');
const selectG0Preset = document.getElementById('select-g0-preset');
const btnSyncLabels = document.getElementById('btn-sync-labels');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');
const editorToolsEl = document.getElementById('editor-tools');
const editorSwatchesEl = document.getElementById('editor-color-swatches');
const chkMapBg = document.getElementById('chk-map-bg');
const rangeMapOpacity = document.getElementById('range-map-opacity');
const selectMapPreset = document.getElementById('select-map-preset');
const optionCustomMap = document.getElementById('option-custom-map');
const inputCustomMap = document.getElementById('input-custom-map');
const btnMapEdit = document.getElementById('btn-map-edit');
const btnMapReset = document.getElementById('btn-map-reset');
const xEdgeControls = document.getElementById('x-edge-controls');
const selectXEdgeStyle = document.getElementById('select-x-edge-style');
const xEdgeColorContainer = document.getElementById('x-edge-color-dropdown');
const editorCountsBadge = document.getElementById('editor-counts-badge');

const selectTerritoryColor = document.getElementById('select-territory-color');
const polePickersEl = document.getElementById('pole-pickers');
const selectG0Color = document.getElementById('select-g0-color');
const g0PolePickersEl = document.getElementById('g0-pole-pickers');
const rangePlaybackSpeed = document.getElementById('range-playback-speed');
const lblPlaybackSpeed = document.getElementById('lbl-playback-speed');
const rangeNumColors = document.getElementById('range-num-colors');
const lblNumColors = document.getElementById('lbl-num-colors');
const rangeK = document.getElementById('range-k');
const lblK = document.getElementById('lbl-k');
const rangeAlpha = document.getElementById('range-alpha');
const lblAlpha = document.getElementById('lbl-alpha');
const inputSteps = document.getElementById('input-steps');
const inputSeed = document.getElementById('input-seed');
const validatorListEl = document.getElementById('validator-list');
const validatorSummaryEl = document.getElementById('validator-summary');

// Simulación UI
const simSvg = document.getElementById('sim-svg');
const simHint = document.getElementById('sim-canvas-hint');
const btnSimHintToggle = document.getElementById('btn-sim-hint-toggle');
const simStepChip = document.getElementById('sim-step-chip');
const simEdgesChip = document.getElementById('sim-edges-chip');
const simColorsChip = document.getElementById('sim-colors-chip');
const btnSubMinus = document.getElementById('btn-subphase-minus');
const btnSubPlus = document.getElementById('btn-subphase-plus');
const btnViewGraph = document.getElementById('btn-view-graph');
const btnViewCroquis = document.getElementById('btn-view-croquis');
const simLegendColors = document.getElementById('sim-legend-colors');

const btnFirst = document.getElementById('btn-first');
const btnBack5 = document.getElementById('btn-back-5');
const btnBack1 = document.getElementById('btn-back-1');
const btnPlayPause = document.getElementById('btn-play-pause');
const btnFwd1 = document.getElementById('btn-fwd-1');
const btnFwd5 = document.getElementById('btn-fwd-5');
const btnLast = document.getElementById('btn-last');
const btnExtend100 = document.getElementById('btn-extend-100');
const simScrubber = document.getElementById('sim-scrubber');
const lblScrubberMax = document.getElementById('lbl-scrubber-max');
const rangeSimSpeed = document.getElementById('range-sim-speed');
const lblSimSpeed = document.getElementById('lbl-sim-speed');
const chkMicrostep = document.getElementById('chk-microstep');
const chkShowDiff = document.getElementById('chk-show-diff');

const btnTabCharts = document.getElementById('btn-tab-charts');
const btnTabInspector = document.getElementById('btn-tab-inspector');
const paneCharts = document.getElementById('pane-charts');
const paneInspector = document.getElementById('pane-inspector');
const chartEdgesEl = document.getElementById('chart-edges');
const chartColorsEl = document.getElementById('chart-colors');
const selectColorYAxis = document.getElementById('select-color-y-axis');
const colorYHint = document.getElementById('color-y-hint');
const stationaryCardEl = document.getElementById('stationary-card');

let isScrubbing = false;

// --- Instancias de Componentes UI ---
const editorCanvas = new EditorCanvas(editorSvg, configStore);

const simCanvas = new SimCanvas(simSvg, (nodeId) => {
  playbackStore.set({ selectedNodeId: nodeId, activeTab: 'inspector' });
});

const inspectorPanel = new InspectorPanel(paneInspector, (nodeId) => {
  playbackStore.set({ selectedNodeId: nodeId });
});

const chartsPanel = new ChartsPanel(chartEdgesEl, chartColorsEl, (targetT) => {
  playbackStore.pause();
  playbackStore.jumpTo(targetT, 'plus');
});

const estimatorPanel = new EstimatorPanel(stationaryCardEl, (partial) =>
  playbackStore.setEstimator(partial)
);

selectColorYAxis.innerHTML = Object.entries(COLOR_Y_AXIS_MODES)
  .map(([id, cfg]) => `<option value="${id}">${cfg.label}</option>`)
  .join('');

// --- Utilidades de formato ----------------------------------------------
const SUBSCRIPTS = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
const sub = (n) => String(n).split('').map((d) => SUBSCRIPTS[d] ?? d).join('');

/** Cuenta las clases Cᵢ con al menos un nodo en el estado mostrado. */
function countActiveColors(colors, numColors) {
  const present = new Set();
  for (const c of colors) {
    if (Number.isInteger(c) && c >= 0 && c < numColors) present.add(c);
  }
  return present.size;
}

function gridKeys(m, p = null, q = null) {
  if (p !== null && q !== null) {
    const keys = [`Gr_${p}_${q}`];
    if (p !== q) keys.push(`Gr_${q}_${p}`);
    return keys;
  }
  const keys = [];
  for (let a = 2; a * a <= m; a++) {
    if (m % a === 0 && m / a >= 2) {
      keys.push(`Gr_${a}_${m / a}`);
      if (a !== m / a) keys.push(`Gr_${m / a}_${a}`);
    }
  }
  return keys;
}

function presetLabel(key) {
  const grid = key.match(/^Gr_(\d+)_(\d+)$/);
  if (grid) return `Gr_{${grid[1]},${grid[2]}}`;
  const simple = key.match(/^([CKWP])_(\d+)$/);
  if (simple) return `${simple[1]}${sub(simple[2])}`;
  const legacy = {
    c6_uni: 'C₆ (default)',
    p6: 'Camino P₆',
    grid2x3: 'Gr_{2,3}',
    wheel6: 'Rueda W₆',
  };
  return legacy[key] || key;
}

/** Al cambiar m se conserva la familia topológica del preset actual. */
function suggestPresetKey(prevKey, m) {
  if (/^Gr_/.test(prevKey) || prevKey === 'grid2x3') {
    const pairs = gridKeys(m);
    return pairs.length ? pairs[0] : `P_${m}`;
  }
  const type = prevKey.toUpperCase().startsWith('W') || prevKey === 'wheel6' ? 'W'
    : prevKey.toUpperCase().startsWith('P') ? 'P'
      : prevKey.toUpperCase().startsWith('K') ? 'K'
        : 'C';
  return `${type}_${m}`;
}

const G0_PRESET_TYPES = {
  empty: 'empty',
  complete: 'complete',
  star: 'star',
  cycle: 'cycle',
  path: 'path',
  sameAsX: 'sameAsX',
};

// --- Navegación de Modos -------------------------------------------------
function switchMode(mode) {
  if (mode === 'editor') {
    playbackStore.pause();
    exitMapEdit();
    viewEditor.classList.add('active');
    viewSim.classList.remove('active');
    btnModeEditor.classList.add('active');
    btnModeSim.classList.remove('active');
    editorCanvas.setLayer(activeLayer);
    updateEditorHint();
  } else {
    if (!engine) generateTrajectory();
    if (!engine) return;
    viewEditor.classList.remove('active');
    viewSim.classList.add('active');
    btnModeEditor.classList.remove('active');
    btnModeSim.classList.add('active');
    renderSimulationView();
    setTimeout(() => {
      chartsPanel.resize();
      estimatorPanel.resize();
    }, 40);
  }
}

function generateTrajectory() {
  const config = configStore.config;
  const val = validateHypotheses(config);
  if (!val.canSimulate) {
    const errs = val.checks.filter((c) => c.severity === 'err' && !c.passed);
    alert(
      errs.length
        ? `No se puede simular: ${errs.map((c) => c.detail).join(' · ')}`
        : 'No se puede simular: p₀ debe ser inyectiva (1 ≤ n ≤ m) y m ≥ 2.'
    );
    return;
  }
  engine = new SimulationEngine(config);
  engine.runSteps(config.params.totalSteps);

  const speed = Math.max(0, Math.min(20, Number(config.params.playbackSpeed) || 0));
  // Con velocidad > 0 las gráficas se revelan con el playback; con 0 se muestran completas.
  playbackStore.reset(engine.getTotalSteps(), 0, { reveal: speed > 0 });
  playbackStore.setSpeed(speed);
  switchMode('simulation');
  // Pasada inicial en tiempo real a la velocidad configurada (0 = sin reproducción automática).
  if (speed > 0) playbackStore.play();
  else playbackStore.pause();
}

btnModeEditor.addEventListener('click', () => switchMode('editor'));
btnModeSim.addEventListener('click', () => switchMode('simulation'));
btnGenerateRun.addEventListener('click', generateTrajectory);

// --- Editor: renderizado -------------------------------------------------
const TOOL_HINTS = {
  croquis: {
    move: 'Croquis X · Clic en xᵢ y escribe dígitos + Enter para renombrar (Esc cancela). Arrastra vértices · Ctrl+clic vacío añade · Ctrl+clic borra · Shift+clic cambia color · Alt+arrastre crea arista.',
    addNode: 'Croquis X · Clic en vacío para añadir un vértice xᵢ con la siguiente etiqueta correlativa.',
    edge: 'Croquis X · Clic en dos vértices para crear/quitar una arista de E(X).',
    paint: 'Croquis X · Clic en un vértice para asignarle el territorio seleccionado.',
    delete: 'Croquis X · Clic en un vértice o arista para eliminarlo.',
  },
  graph: {
    move: 'G₀ · Clic en vᵢ y escribe dígitos + Enter para renombrar (Esc cancela). Arrastra a otra xⱼ para reasignar p₀ · ←/→ cambia color · Alt+arrastre crea arista.',
    addNode: 'G₀ · Clic en un vértice xⱼ libre para añadir un nodo en esa posición.',
    edge: 'G₀ · Clic en dos nodos para crear/quitar una arista inicial en E(G₀).',
    paint: 'G₀ · Clic en un nodo para pintarlo con el color inicial seleccionado.',
    delete: 'G₀ · Clic en un nodo o arista de G₀ para eliminarlo.',
  },
};

function updateEditorHint() {
  editorHint.textContent = editorCanvas.mapEditMode
    ? 'Edit Map activo · arrastra para mover el mapa · rueda para acercar/alejar · el grafo está congelado y semitransparente.'
    : TOOL_HINTS[activeLayer][editorCanvas.activeTool] || '';
}

/** Muestra/oculta una pista del lienzo y sincroniza su botón compacto. */
function setCanvasHint(button, hint, visible) {
  hint.hidden = !visible;
  button.textContent = `Pistas: ${visible ? 'ON' : 'OFF'}`;
  button.setAttribute('aria-pressed', String(visible));
  button.classList.toggle('btn-active', visible);
  button.title = visible ? 'Ocultar pistas del lienzo' : 'Mostrar pistas del lienzo';
}

/** Sale del modo de edición de mapa y restaura las interacciones del grafo. */
function exitMapEdit() {
  if (!editorCanvas.mapEditMode) return;
  editorCanvas.setMapEditMode(false);
  btnMapEdit.classList.remove('btn-active');
  btnMapEdit.setAttribute('aria-pressed', 'false');
  updateEditorHint();
}

function renderColorSwatches(numColors) {
  if (editorCanvas.selectedColor >= numColors) editorCanvas.setSelectedColor(0);
  editorSwatchesEl.innerHTML = '';
  for (let i = 0; i < numColors; i++) {
    const col = COLOR_PALETTE[i];
    const btn = document.createElement('button');
    btn.className = `swatch-btn ${editorCanvas.selectedColor === i ? 'active' : ''}`;
    btn.innerHTML = `<span class="swatch-dot" style="background:${col.hex}"></span>${col.short}`;
    btn.addEventListener('click', () => {
      editorCanvas.setSelectedColor(i);
      renderColorSwatches(numColors);
    });
    editorSwatchesEl.appendChild(btn);
  }
}

let lastXM = null;
let lastGN = null;
let lastColorCount = null;
let lastG0ColorCount = null;
let openColorDropdown = null;
let xEdgeDropdown = null;

const poleState = { x: { key: null }, g0: { key: null } };

function closeColorDropdown() {
  if (!openColorDropdown) return;
  openColorDropdown.querySelector('.color-dropdown-menu').hidden = true;
  openColorDropdown.classList.remove('open');
  openColorDropdown = null;
}

// Cierre limpio al hacer clic fuera de cualquier selector de polos.
document.addEventListener('pointerdown', (event) => {
  if (openColorDropdown && !openColorDropdown.contains(event.target)) closeColorDropdown();
});

/** Selector personalizado: identificador + cuadrado de color + chevron (Cₙ [■] ▽). */
function createColorDropdown(colors, selected, onChange, label) {
  const root = document.createElement('div');
  root.className = 'color-dropdown';
  root.dataset.value = String(selected);
  root.setAttribute('role', 'listbox');
  root.setAttribute('aria-label', label);

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'color-dropdown-trigger';

  const menu = document.createElement('div');
  menu.className = 'color-dropdown-menu';
  menu.hidden = true;

  const optionHtml = (i) => {
    const col = colors[i];
    return `<span class="color-id">${col.short}</span>` +
      `<span class="color-swatch" style="background:${col.hex}"></span>` +
      '<span class="dropdown-chevron">▽</span>';
  };

  const refreshTrigger = () => {
    trigger.innerHTML = optionHtml(Number(root.dataset.value));
  };

  colors.forEach((col, i) => {
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'color-dropdown-option';
    opt.dataset.value = String(i);
    opt.innerHTML = optionHtml(i);
    opt.classList.toggle('selected', i === Number(root.dataset.value));
    opt.addEventListener('click', (event) => {
      event.stopPropagation();
      root.dataset.value = String(i);
      menu.querySelectorAll('.color-dropdown-option').forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      refreshTrigger();
      closeColorDropdown();
      onChange(i);
    });
    menu.appendChild(opt);
  });

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    const shouldOpen = menu.hidden;
    closeColorDropdown();
    if (!shouldOpen) return;
    menu.hidden = false;
    root.classList.add('open');
    openColorDropdown = root;
  });

  root.appendChild(trigger);
  root.appendChild(menu);
  refreshTrigger();
  return root;
}

/** Construye los selectores de polos (2 para bipolar, 3 para tripolar). */
function renderPolePickers(container, state, type, numColors, onChange) {
  const count = type === 'bipolar' ? 2 : type === 'tripolar' ? 3 : 0;
  const key = `${type}|${numColors}`;
  if (state.key === key && container.childElementCount) return;
  state.key = key;
  container.innerHTML = '';
  if (!count) return;

  const apply = () => {
    const poles = [...container.querySelectorAll('.color-dropdown')].map((d) => Number(d.dataset.value));
    onChange(poles);
  };

  for (let k = 0; k < count; k++) {
    const wrap = document.createElement('div');
    wrap.className = 'pole-picker';
    const label = document.createElement('span');
    label.textContent = `Polo ${k + 1}`;
    wrap.appendChild(label);
    wrap.appendChild(
      createColorDropdown(
        COLOR_PALETTE.slice(0, numColors),
        (k + 1) % numColors,
        apply,
        `Color del polo ${k + 1}`
      )
    );
    container.appendChild(wrap);
  }
}

/** Controles de estilo/color de las aristas de X visibles solo en el estado G₀. */
function renderXEdgeControls(config) {
  const style = config.ui.xEdgeStyle || 'dashed-medium';
  const color = Number.isInteger(config.ui.xEdgeColor) ? config.ui.xEdgeColor : 1;
  selectXEdgeStyle.value = style;
  if (!xEdgeDropdown || Number(xEdgeDropdown.dataset.value) !== color) {
    xEdgeColorContainer.innerHTML = '';
    xEdgeDropdown = createColorDropdown(
      X_EDGE_GRAYS,
      color,
      (idx) => configStore.setUiOption('xEdgeColor', idx),
      'Color de las aristas del Croquis X'
    );
    xEdgeColorContainer.appendChild(xEdgeDropdown);
  }
}

selectXEdgeStyle.innerHTML = X_EDGE_STYLES
  .map((s) => `<option value="${s.id}">${s.label}</option>`)
  .join('');

function renderXPresets(config) {
  const m = config.croquis.vertices.length;
  if (lastXM === m && selectPreset.options.length) return;
  const prev = selectPreset.value || (m === 6 ? 'c6_uni' : `C_${m}`);
  const grids = gridKeys(m);
  const keys = [`C_${m}`, `K_${m}`, `W_${m}`, `P_${m}`, ...grids];
  if (!keys.includes(prev)) keys.unshift(prev);
  selectPreset.innerHTML = keys
    .map((k) => `<option value="${k}">${presetLabel(k)}</option>`)
    .join('') + (grids.length === 0 ? '<option disabled>— sin Gr_{p,q} para este m —</option>' : '');
  selectPreset.value = prev;
  lastXM = m;
}

function renderG0Presets(config) {
  const n = config.initialGraph.nodes.length;
  const m = config.croquis.vertices.length;
  if (lastGN === n && selectG0Preset.options.length) return;
  const keys = ['empty', `C_${n}`, `K_${n}`, `P_${n}`, 'star', 'sameAsX']; // 'cycle'
  const prev = selectG0Preset.value || `K_${n}`;
  if (!keys.includes(prev)) keys.unshift(prev);
  const g0Labels = { empty: 'Sin aristas', star: 'K₁,ₙ₋₁ (estrella)', sameAsX: 'X (identidad)' }; //cycle: 'Ciclo Cₙ', path: 'Camino Pₙ'
  selectG0Preset.innerHTML = keys
    .map((k) => `<option value="${k}">${g0Labels[k] || presetLabel(k) || k}</option>`)
    .join('');
  selectG0Preset.value = prev;
  selectG0Preset.title = `Topologías compatibles con n = ${n} (n ≤ m = ${m})`;
  lastGN = n;
}

function coloringOptions(num, includeMatchX = false) {
  const labels = [];
  for (let i = 0; i < num; i++) {
    labels.push(`<option value="unanimous_${i}">Unánime C${sub(i)}${i === 0 ? ' (Neutro)' : ''}</option>`);
  }
  labels.push(`<option value="bipolar"${num < 2 ? ' disabled' : ''}>Bipolar</option>`);
  labels.push(`<option value="tripolar"${num < 3 ? ' disabled' : ''}>Tripolar</option>`);
  labels.push('<option value="alternate">Alternada C₀…C_c</option>');
  if (includeMatchX) labels.push('<option value="matchX">Igual a X</option>');
  return labels.join('');
}

function renderTerritoryOptions(config) {
  const num = config.params.numColors;
  if (lastColorCount !== num || selectTerritoryColor.options.length === 0) {
    selectTerritoryColor.innerHTML = coloringOptions(num);
    lastColorCount = num;
  }
  if (lastG0ColorCount !== num || selectG0Color.options.length === 0) {
    selectG0Color.innerHTML = coloringOptions(num, true);
    lastG0ColorCount = num;
  }

  renderPolePickers(polePickersEl, poleState.x, selectTerritoryColor.value, num, (poles) =>
    configStore.applyTerritoryColoring(selectTerritoryColor.value, poles)
  );
  renderPolePickers(g0PolePickersEl, poleState.g0, selectG0Color.value, num, (poles) =>
    configStore.applyGraphColoring(selectG0Color.value, poles)
  );
}

function renderEditorUI(config) {
  const m = config.croquis.vertices.length;
  const n = config.initialGraph.nodes.length;
  editorCountsBadge.textContent = `m = ${m} · n = ${n}`;

  inputM.max = MAX_M;
  if (document.activeElement !== inputM) inputM.value = m;
  inputN.max = m;
  if (document.activeElement !== inputN) inputN.value = n;

  if (document.activeElement !== rangePlaybackSpeed) rangePlaybackSpeed.value = config.params.playbackSpeed;
  lblPlaybackSpeed.textContent = Number(config.params.playbackSpeed).toFixed(1);
  lblNumColors.textContent = config.params.numColors;
  lblK.textContent = config.params.k.toFixed(2);
  lblAlpha.textContent = config.params.alpha.toFixed(2);

  renderXPresets(config);
  renderG0Presets(config);
  renderTerritoryOptions(config);
  renderXEdgeControls(config);
  renderColorSwatches(config.params.numColors);

  btnSyncLabels.classList.toggle('btn-active', labelsMatch(config));
  btnUndo.disabled = !configStore.canUndo();
  btnRedo.disabled = !configStore.canRedo();

  selectMapPreset.value = config.ui.mapPreset || 'uni';
  optionCustomMap.hidden = !config.ui.customMapDataUrl;
  chkMapBg.checked = config.ui.showMapBg;
  btnMapEdit.classList.toggle('btn-active', editorCanvas.mapEditMode);
  if (document.activeElement !== rangeMapOpacity) rangeMapOpacity.value = config.ui.mapOpacity;

  editorCanvas.render();

  const val = validateHypotheses(config);
  validatorListEl.innerHTML = val.checks
    .map(
      (c) => `
      <div class="val-item ${c.severity}" title="${c.detail.replace(/"/g, '&quot;')}">
        <span>${c.passed ? '✓' : c.severity === 'err' ? '✖' : '⚠'}</span>
        <span>${c.label}</span>
      </div>
    `
    )
    .join('');

  if (!val.canSimulate) {
    const errs = val.checks.filter((c) => c.severity === 'err' && !c.passed);
    validatorSummaryEl.innerHTML = `<strong style="color:#f87171;">● Error de configuración:</strong> ${errs
      .map((c) => c.detail)
      .join(' · ')}`;
  } else if (val.ergodicGuaranteed) {
    validatorSummaryEl.innerHTML = `<strong style="color:#4ade80;">● Escenario válido:</strong> cumple todas las hipótesis del Teorema de Ergodicidad (convergencia garantizada a π*).`;
  } else {
    validatorSummaryEl.innerHTML = `<strong style="color:#fbbf24;">● Advertencia teórica:</strong> se incumple alguna hipótesis del teorema, pero la configuración es coherente: puedes simular para observar el contraejemplo.`;
  }
  btnGenerateRun.disabled = !val.canSimulate;
}

function labelsMatch(config) {
  const byId = new Map(config.croquis.vertices.map((v) => [v.id, v.label ?? `x${v.id}`]));
  return config.initialGraph.nodes.every((nd) => nd.label === (byId.get(nd.posId) ?? `x${nd.posId}`));
}

configStore.subscribe(renderEditorUI);
// Toda edición de configuración (incluida la reindexación) invalida la trayectoria cacheada.
configStore.subscribe(() => {
  engine = null;
});

// --- Editor: eventos -----------------------------------------------------
function setActiveLayer(layer) {
  activeLayer = layer;
  exitMapEdit();
  croquisControls.hidden = layer !== 'croquis';
  graphControls.hidden = layer !== 'graph';
  xEdgeControls.hidden = layer !== 'graph';
  btnLayerCroquis.classList.toggle('active', layer === 'croquis');
  btnLayerGraph.classList.toggle('active', layer === 'graph');
  editorCanvas.setLayer(layer);
  updateEditorHint();
}

btnLayerCroquis.addEventListener('click', () => setActiveLayer('croquis'));
btnLayerGraph.addEventListener('click', () => setActiveLayer('graph'));

editorToolsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tool]');
  if (!btn) return;
  editorToolsEl.querySelectorAll('button').forEach((b) => b.classList.remove('btn-active'));
  btn.classList.add('btn-active');
  editorCanvas.setTool(btn.dataset.tool);
  updateEditorHint();
});

inputM.addEventListener('change', (e) => {
  const m = Math.max(2, Math.min(MAX_M, Number(e.target.value) || 6));
  e.target.value = m;
  configStore.loadPreset(suggestPresetKey(selectPreset.value, m));
});

inputN.addEventListener('change', (e) => {
  const m = configStore.config.croquis.vertices.length;
  const n = Math.max(1, Math.min(m, Number(e.target.value) || 1));
  e.target.value = n;
  configStore.setGraphSize(n);
});

selectPreset.addEventListener('change', (e) => configStore.loadPreset(e.target.value));

selectG0Preset.addEventListener('change', (e) => {
  const key = e.target.value;
  if (G0_PRESET_TYPES[key]) {
    configStore.applyGraphPreset(G0_PRESET_TYPES[key]);
  } else {
    const m = key.match(/^([CKPW])_(\d+)$/);
    if (m) {
      configStore.applyGraphPreset(
        m[1] === 'C' ? 'cycle' : m[1] === 'K' ? 'complete' : m[1] === 'P' ? 'path' : 'star'
      );
    }
  }
});

btnSyncLabels.addEventListener('click', () => configStore.setIdentityPositions());

btnUndo.addEventListener('click', () => {
  editorCanvas.commitLabelEdit();
  configStore.undo();
});
btnRedo.addEventListener('click', () => {
  editorCanvas.commitLabelEdit();
  configStore.redo();
});

selectTerritoryColor.addEventListener('change', () =>
  configStore.applyTerritoryColoring(selectTerritoryColor.value, [])
);
selectG0Color.addEventListener('change', () =>
  configStore.applyGraphColoring(selectG0Color.value, [])
);

selectXEdgeStyle.addEventListener('change', (e) =>
  configStore.setUiOption('xEdgeStyle', e.target.value)
);

inputCustomMap.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    configStore.setUiOption('customMapDataUrl', reader.result);
    configStore.setUiOption('mapPreset', 'custom');
    configStore.setUiOption('showMapBg', true);
  };
  reader.readAsDataURL(file);
});

selectMapPreset.addEventListener('change', (e) => {
  const value = e.target.value;
  if (value === 'custom' && !configStore.config.ui.customMapDataUrl) {
    e.target.value = configStore.config.ui.mapPreset || 'uni';
    return;
  }
  configStore.setUiOption('mapPreset', value);
  if (value !== 'custom') configStore.setUiOption('customMapDataUrl', null);
});

btnMapEdit.addEventListener('click', () => {
  const enabled = !editorCanvas.mapEditMode;
  editorCanvas.setMapEditMode(enabled);
  btnMapEdit.classList.toggle('btn-active', enabled);
  btnMapEdit.setAttribute('aria-pressed', String(enabled));
  updateEditorHint();
});

btnMapReset.addEventListener('click', () => {
  configStore.setUiOption('mapPreset', 'uni');
  configStore.setUiOption('customMapDataUrl', null);
  configStore.setUiOption('showMapBg', true);
  configStore.setUiOption('mapOpacity', 0.45);
  editorCanvas.resetMapView();
});

// Sliders: un único checkpoint por gesto (arrastre) para que Undo sea legible.
function bindRangeHistory(range) {
  range.addEventListener('pointerdown', () => configStore.beginBatch());
  range.addEventListener('change', () => configStore.endBatch());
}
bindRangeHistory(rangePlaybackSpeed);
bindRangeHistory(rangeNumColors);
bindRangeHistory(rangeK);
bindRangeHistory(rangeAlpha);
bindRangeHistory(rangeMapOpacity);

rangePlaybackSpeed.addEventListener('input', (e) =>
  configStore.setParam('playbackSpeed', Number(e.target.value))
);
rangeNumColors.addEventListener('input', (e) => configStore.setParam('numColors', Number(e.target.value)));
rangeK.addEventListener('input', (e) => configStore.setParam('k', Number(e.target.value)));
rangeAlpha.addEventListener('input', (e) =>
  configStore.setParam('alpha', Math.max(0, Math.min(20, Number(e.target.value))))
);
inputSteps.addEventListener('change', (e) => {
  const v = Math.max(10, Math.min(2000, Number(e.target.value) || 200));
  e.target.value = v;
  configStore.setParam('totalSteps', v);
});
inputSeed.addEventListener('change', (e) => configStore.setParam('seed', Number(e.target.value) || 2026));

chkMapBg.addEventListener('change', (e) => configStore.setUiOption('showMapBg', e.target.checked));
rangeMapOpacity.addEventListener('input', (e) => configStore.setUiOption('mapOpacity', Number(e.target.value)));

// --- Simulación: renderizado y controles --------------------------------
function renderSimulationView() {
  if (!engine) return;
  const st = playbackStore.state;
  const frame = engine.getFrame(st.currentStep);
  const isMinus = st.subPhase === 'minus' && frame.t > 0;
  const displayedState = isMinus ? frame.stateMinus : frame.statePlus;

  simStepChip.textContent = `t = ${st.currentStep}${frame.t > 0 ? (isMinus ? '⁻' : '⁺') : ''} / ${st.maxStep}`;
  simEdgesChip.textContent = `|E(G)| = ${displayedState.edges.length}`;
  simColorsChip.textContent = `|C| = ${countActiveColors(displayedState.colors, engine.numColors)}`;

  btnSubMinus.classList.toggle('active', isMinus);
  btnSubPlus.classList.toggle('active', !isMinus);
  btnSubMinus.disabled = frame.t === 0;

  btnViewGraph.classList.toggle('active', st.viewLayer === 'graph');
  btnViewCroquis.classList.toggle('active', st.viewLayer === 'croquis');

  btnPlayPause.textContent = st.isPlaying ? '❚❚ Pausar' : '▶ Reproducir';
  btnPlayPause.disabled = st.stepsPerSec <= 0;
  btnPlayPause.title = st.stepsPerSec <= 0
    ? 'Velocidad 0: avanza con +1 / +5 o la barra de progreso'
    : 'Reproducir / pausar';
  simScrubber.max = st.maxStep;
  if (!isScrubbing) simScrubber.value = st.currentStep;
  lblScrubberMax.textContent = st.maxStep;

  if (document.activeElement !== rangeSimSpeed) rangeSimSpeed.value = st.stepsPerSec;
  lblSimSpeed.textContent = Number(st.stepsPerSec).toFixed(1);

  const yMode = COLOR_Y_AXIS_MODES[st.colorYAxisMode] ? st.colorYAxisMode : 'relative';
  if (document.activeElement !== selectColorYAxis) selectColorYAxis.value = yMode;
  colorYHint.textContent = COLOR_Y_AXIS_MODES[yMode].hint;

  const showCharts = st.activeTab === 'charts';
  btnTabCharts.classList.toggle('active', showCharts);
  btnTabInspector.classList.toggle('active', !showCharts);
  paneCharts.classList.toggle('active', showCharts);
  paneInspector.classList.toggle('active', !showCharts);

  simLegendColors.innerHTML = Array.from({ length: engine.numColors }, (_, i) => {
    const col = COLOR_PALETTE[i];
    return `<span class="legend-item"><span class="swatch-dot" style="background:${col.hex}"></span>${col.short}</span>`;
  }).join('');

  simCanvas.render(engine, st);
  if (showCharts) {
    chartsPanel.render(engine, st);
    estimatorPanel.render(engine, st);
  } else {
    inspectorPanel.render(engine, st);
  }
}

playbackStore.subscribe(renderSimulationView);

btnSubMinus.addEventListener('click', () => playbackStore.set({ subPhase: 'minus' }));
btnSubPlus.addEventListener('click', () => playbackStore.set({ subPhase: 'plus' }));
btnViewGraph.addEventListener('click', () => playbackStore.set({ viewLayer: 'graph' }));
btnViewCroquis.addEventListener('click', () => playbackStore.set({ viewLayer: 'croquis' }));

btnFirst.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.jumpTo(0, 'plus');
});
btnLast.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.jumpTo(playbackStore.state.maxStep, 'plus');
});
btnBack5.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.stepBackward(5);
});
btnBack1.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.stepBackward(1);
});
btnFwd1.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.stepForward(1);
});
btnFwd5.addEventListener('click', () => {
  playbackStore.pause();
  playbackStore.stepForward(5);
});
btnPlayPause.addEventListener('click', () => playbackStore.togglePlay());

btnExtend100.addEventListener('click', () => {
  if (!engine) return;
  const oldMax = playbackStore.state.maxStep;
  engine.runSteps(100);
  const newMax = engine.getTotalSteps();
  if (newMax === oldMax) return;
  // Si está reproduciendo, solo se anima el tramo nuevo; si está pausado, se ve todo.
  if (playbackStore.state.isPlaying) {
    playbackStore.updateMaxStep(newMax, { revealFrom: oldMax });
  } else {
    playbackStore.updateMaxStep(newMax, { revealAll: true });
  }
});

// Arrastre directo: pausa en cuanto empieza el gesto y salta a cualquier frame.
simScrubber.addEventListener('pointerdown', () => {
  isScrubbing = true;
  playbackStore.pause();
});
window.addEventListener('pointerup', () => { isScrubbing = false; });
window.addEventListener('pointercancel', () => { isScrubbing = false; });
simScrubber.addEventListener('keydown', () => playbackStore.pause());
simScrubber.addEventListener('input', (e) => {
  playbackStore.pause();
  playbackStore.jumpTo(Number(e.target.value), 'plus');
});
simScrubber.addEventListener('change', () => { isScrubbing = false; });

selectColorYAxis.addEventListener('change', (e) =>
  playbackStore.set({ colorYAxisMode: e.target.value })
);

btnEditorHintToggle.addEventListener('click', () =>
  setCanvasHint(btnEditorHintToggle, editorHint, editorHint.hidden)
);
btnSimHintToggle.addEventListener('click', () =>
  setCanvasHint(btnSimHintToggle, simHint, simHint.hidden)
);
setCanvasHint(btnEditorHintToggle, editorHint, !editorHint.hidden);
setCanvasHint(btnSimHintToggle, simHint, !simHint.hidden);

rangeSimSpeed.addEventListener('input', (e) => playbackStore.setSpeed(Number(e.target.value)));
chkMicrostep.addEventListener('change', (e) => playbackStore.set({ microStepMode: e.target.checked }));
chkShowDiff.addEventListener('change', (e) => playbackStore.set({ showDiff: e.target.checked }));

btnTabCharts.addEventListener('click', () => {
  playbackStore.set({ activeTab: 'charts' });
  setTimeout(() => {
    chartsPanel.resize();
    estimatorPanel.resize();
  }, 30);
});
btnTabInspector.addEventListener('click', () => playbackStore.set({ activeTab: 'inspector' }));

// --- Atajos globales -----------------------------------------------------
function isEditable(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
}

// Undo / Redo: Ctrl+Z · Ctrl+Y · Ctrl+Shift+Z · Ctrl+X
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || isEditable(e.target)) return;
  const key = e.key.toLowerCase();
  if (key === 'z' && !e.shiftKey) {
    e.preventDefault();
    editorCanvas.commitLabelEdit();
    configStore.undo();
  } else if (key === 'y' || key === 'x' || (key === 'z' && e.shiftKey)) {
    e.preventDefault();
    editorCanvas.commitLabelEdit();
    configStore.redo();
  }
});

// Reproductor: Espacio, ←/→ (±1 o ±5 con Shift).
window.addEventListener('keydown', (e) => {
  if (!viewSim.classList.contains('active')) return;
  if (isEditable(e.target)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    playbackStore.togglePlay();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    playbackStore.pause();
    playbackStore.stepForward(e.shiftKey ? 5 : 1);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    playbackStore.pause();
    playbackStore.stepBackward(e.shiftKey ? 5 : 1);
  }
});

// Inicializar render del editor al cargar
renderEditorUI(configStore.config);
updateEditorHint();
