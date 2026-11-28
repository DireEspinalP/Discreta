import { ConfigStore, COLOR_PALETTE } from './state/configStore.js';
import { PlaybackStore } from './state/playbackStore.js';
import { validateHypotheses } from './math/validator.js';
import { SimulationEngine } from './math/engine.js';
import { EditorCanvas } from './ui/editorCanvas.js';
import { SimCanvas } from './ui/simCanvas.js';
import { InspectorPanel } from './ui/inspectorPanel.js';
import { ChartsPanel } from './ui/chartsPanel.js';

const configStore = new ConfigStore();
const playbackStore = new PlaybackStore();
let engine = null;

// --- Referencias DOM ---
const viewEditor = document.getElementById('view-editor');
const viewSim = document.getElementById('view-simulation');
const btnModeEditor = document.getElementById('btn-mode-editor');
const btnModeSim = document.getElementById('btn-mode-sim');
const btnGenerateRun = document.getElementById('btn-generate-run');

// Editor UI
const editorSvg = document.getElementById('editor-svg');
const editorHint = document.getElementById('editor-hint');
const btnLayerCroquis = document.getElementById('btn-layer-croquis');
const btnLayerGraph = document.getElementById('btn-layer-graph');
const selectPreset = document.getElementById('select-preset');
const editorToolsEl = document.getElementById('editor-tools');
const editorSwatchesEl = document.getElementById('editor-color-swatches');
const chkMapBg = document.getElementById('chk-map-bg');
const rangeMapOpacity = document.getElementById('range-map-opacity');
const inputCustomMap = document.getElementById('input-custom-map');
const editorCountsBadge = document.getElementById('editor-counts-badge');

const btnIdentityPos = document.getElementById('btn-identity-pos');
const selectG0Topo = document.getElementById('select-g0-topo');
const selectG0Color = document.getElementById('select-g0-color');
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
const simStepChip = document.getElementById('sim-step-chip');
const simEdgesChip = document.getElementById('sim-edges-chip');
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
const selectSpeed = document.getElementById('select-speed');
const chkMicrostep = document.getElementById('chk-microstep');
const chkShowDiff = document.getElementById('chk-show-diff');

const btnTabCharts = document.getElementById('btn-tab-charts');
const btnTabInspector = document.getElementById('btn-tab-inspector');
const paneCharts = document.getElementById('pane-charts');
const paneInspector = document.getElementById('pane-inspector');
const chartEdgesEl = document.getElementById('chart-edges');
const chartColorsEl = document.getElementById('chart-colors');
const stationaryCardEl = document.getElementById('stationary-card');

// --- Instancias de Componentes UI ---
const editorCanvas = new EditorCanvas(editorSvg, configStore);

const simCanvas = new SimCanvas(simSvg, (nodeId) => {
  playbackStore.set({ selectedNodeId: nodeId, activeTab: 'inspector' });
});

const inspectorPanel = new InspectorPanel(paneInspector, (nodeId) => {
  playbackStore.set({ selectedNodeId: nodeId });
});

const chartsPanel = new ChartsPanel(chartEdgesEl, chartColorsEl, stationaryCardEl, (targetT) => {
  playbackStore.pause();
  playbackStore.jumpTo(targetT, 'plus');
});

// --- Navegación de Modos ---
function switchMode(mode) {
  if (mode === 'editor') {
    playbackStore.pause();
    viewEditor.classList.add('active');
    viewSim.classList.remove('active');
    btnModeEditor.classList.add('active');
    btnModeSim.classList.remove('active');
    editorCanvas.render();
  } else {
    if (!engine) generateTrajectory();
    viewEditor.classList.remove('active');
    viewSim.classList.add('active');
    btnModeEditor.classList.remove('active');
    btnModeSim.classList.add('active');
    renderSimulationView();
    setTimeout(() => chartsPanel.resize(), 40);
  }
}

function generateTrajectory() {
  const val = validateHypotheses(configStore.config);
  if (!val.canSimulate) {
    alert('No se puede simular: asegúrate de que p₀ sea inyectiva (usa "p₀(vᵢ) = xᵢ") y m ≥ 2.');
    return;
  }
  engine = new SimulationEngine(configStore.config);
  engine.runSteps(configStore.config.params.totalSteps);
  playbackStore.reset(engine.getTotalSteps(), 0);
  switchMode('simulation');
}

btnModeEditor.addEventListener('click', () => switchMode('editor'));
btnModeSim.addEventListener('click', () => switchMode('simulation'));
btnGenerateRun.addEventListener('click', generateTrajectory);

// --- Renderizado del Editor y Validador ---
const TOOL_HINTS = {
  croquis: {
    move: 'Modo Croquis X · Arrastra los vértices xᵢ para reubicarlos sobre el mapa.',
    addNode: 'Modo Croquis X · Haz clic en el espacio vacío para añadir un nuevo vértice xᵢ.',
    edge: 'Modo Croquis X · Haz clic en dos vértices consecutivos para crear o quitar una arista de E(X).',
    paint: 'Modo Croquis X · Haz clic en un vértice xᵢ para asignarle el territorio seleccionado.',
    delete: 'Modo Croquis X · Haz clic en un vértice o arista de X para eliminarlo.',
  },
  graph: {
    move: 'Modo Grafo G₀ · Arrastra un nodo vᵢ hacia otro vértice xⱼ para reasignar su posición inicial p₀(vᵢ).',
    addNode: 'Modo Grafo G₀ · Haz clic en un vértice vacío xⱼ para añadir un nuevo nodo vᵢ en esa posición.',
    edge: 'Modo Grafo G₀ · Haz clic en dos nodos vᵢ, vⱼ para crear o quitar una arista inicial en E(G₀).',
    paint: 'Modo Grafo G₀ · Haz clic en un nodo vᵢ para pintarlo con el color inicial seleccionado.',
    delete: 'Modo Grafo G₀ · Haz clic en un nodo o arista de G₀ para eliminarlo.',
  },
};

function updateEditorHint() {
  editorHint.textContent = TOOL_HINTS[editorCanvas.activeLayer][editorCanvas.activeTool] || '';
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

function renderEditorUI(config) {
  const m = config.croquis.vertices.length;
  const n = config.initialGraph.nodes.length;
  editorCountsBadge.textContent = `m = ${m} · n = ${n}`;

  lblNumColors.textContent = config.params.numColors;
  lblK.textContent = config.params.k.toFixed(2);
  lblAlpha.textContent = config.params.alpha.toFixed(2);

  renderColorSwatches(config.params.numColors);
  editorCanvas.render();

  const val = validateHypotheses(config);
  validatorListEl.innerHTML = val.checks
    .map(
      (c) => `
      <div class="val-item ${c.severity}" title="${c.detail}">
        <span>${c.passed ? '✓' : '⚠'}</span>
        <span>${c.label}</span>
      </div>
    `
    )
    .join('');

  if (val.ergodicGuaranteed) {
    validatorSummaryEl.innerHTML = `<strong style="color:#4ade80;">● Escenario válido:</strong> cumple todas las hipótesis del Teorema de Ergodicidad (convergencia garantizada a π*).`;
  } else if (val.canSimulate) {
    validatorSummaryEl.innerHTML = `<strong style="color:#fbbf24;">● Advertencia teórica:</strong> se incumple alguna hipótesis del teorema. Aun así puedes simularlo para observar el contraejemplo.`;
  } else {
    validatorSummaryEl.innerHTML = `<strong style="color:#f87171;">● Error estructural:</strong> revisa que p₀ sea inyectiva y que existan al menos 2 vértices en X.`;
  }
  btnGenerateRun.disabled = !val.canSimulate;
}

configStore.subscribe(renderEditorUI);

// Eventos Editor
btnLayerCroquis.addEventListener('click', () => {
  btnLayerCroquis.classList.add('active');
  btnLayerGraph.classList.remove('active');
  editorCanvas.setLayer('croquis');
  updateEditorHint();
});

btnLayerGraph.addEventListener('click', () => {
  btnLayerGraph.classList.add('active');
  btnLayerCroquis.classList.remove('active');
  editorCanvas.setLayer('graph');
  updateEditorHint();
});

editorToolsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tool]');
  if (!btn) return;
  editorToolsEl.querySelectorAll('button').forEach((b) => b.classList.remove('btn-active'));
  btn.classList.add('btn-active');
  editorCanvas.setTool(btn.dataset.tool);
  updateEditorHint();
});

selectPreset.addEventListener('change', (e) => {
  configStore.loadPreset(e.target.value);
});

btnIdentityPos.addEventListener('click', () => configStore.setIdentityPositions());

selectG0Topo.addEventListener('change', (e) => {
  if (!e.target.value) return;
  configStore.applyGraphTopology(e.target.value);
  e.target.value = '';
});

selectG0Color.addEventListener('change', (e) => {
  if (!e.target.value) return;
  configStore.applyGraphColoring(e.target.value);
  e.target.value = '';
});

rangeNumColors.addEventListener('input', (e) => configStore.setParam('numColors', Number(e.target.value)));
rangeK.addEventListener('input', (e) => configStore.setParam('k', Number(e.target.value)));
rangeAlpha.addEventListener('input', (e) => configStore.setParam('alpha', Number(e.target.value)));
inputSteps.addEventListener('change', (e) => {
  const v = Math.max(10, Math.min(2000, Number(e.target.value) || 200));
  e.target.value = v;
  configStore.setParam('totalSteps', v);
});
inputSeed.addEventListener('change', (e) => configStore.setParam('seed', Number(e.target.value) || 2026));

chkMapBg.addEventListener('change', (e) => configStore.setUiOption('showMapBg', e.target.checked));
rangeMapOpacity.addEventListener('input', (e) => configStore.setUiOption('mapOpacity', Number(e.target.value)));

inputCustomMap.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    configStore.setUiOption('customMapDataUrl', reader.result);
    configStore.setUiOption('showMapBg', true);
    chkMapBg.checked = true;
  };
  reader.readAsDataURL(file);
});

// --- Renderizado de Simulación y Controles ---
function renderSimulationView() {
  if (!engine) return;
  const st = playbackStore.state;
  const frame = engine.getFrame(st.currentStep);
  const isMinus = st.subPhase === 'minus' && frame.t > 0;
  const curEdges = isMinus ? frame.stateMinus.edges.length : frame.statePlus.edges.length;

  simStepChip.textContent = `t = ${st.currentStep}${frame.t > 0 ? (isMinus ? '⁻' : '⁺') : ''} / ${st.maxStep}`;
  simEdgesChip.textContent = `|E(G)| = ${curEdges}`;

  btnSubMinus.classList.toggle('active', isMinus);
  btnSubPlus.classList.toggle('active', !isMinus);
  btnSubMinus.disabled = frame.t === 0;

  btnViewGraph.classList.toggle('active', st.viewLayer === 'graph');
  btnViewCroquis.classList.toggle('active', st.viewLayer === 'croquis');

  btnPlayPause.textContent = st.isPlaying ? '❚❚ Pausar' : '▶ Reproducir';
  simScrubber.max = st.maxStep;
  simScrubber.value = st.currentStep;
  lblScrubberMax.textContent = st.maxStep;

  // Tabs
  const showCharts = st.activeTab === 'charts';
  btnTabCharts.classList.toggle('active', showCharts);
  btnTabInspector.classList.toggle('active', !showCharts);
  paneCharts.classList.toggle('active', showCharts);
  paneInspector.classList.toggle('active', !showCharts);

  // Leyenda de colores activa
  simLegendColors.innerHTML = Array.from({ length: engine.numColors }, (_, i) => {
    const col = COLOR_PALETTE[i];
    return `<span class="legend-item"><span class="swatch-dot" style="background:${col.hex}"></span>${col.short}</span>`;
  }).join('');

  simCanvas.render(engine, st);
  if (showCharts) {
    chartsPanel.render(engine, st);
  } else {
    inspectorPanel.render(engine, st);
  }
}

playbackStore.subscribe(renderSimulationView);

// Eventos Simulación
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
  engine.runSteps(100);
  playbackStore.updateMaxStep(engine.getTotalSteps());
});

simScrubber.addEventListener('input', (e) => {
  playbackStore.pause();
  playbackStore.jumpTo(Number(e.target.value), 'plus');
});

selectSpeed.addEventListener('change', (e) => playbackStore.setSpeed(Number(e.target.value)));
chkMicrostep.addEventListener('change', (e) => playbackStore.set({ microStepMode: e.target.checked }));
chkShowDiff.addEventListener('change', (e) => playbackStore.set({ showDiff: e.target.checked }));

btnTabCharts.addEventListener('click', () => {
  playbackStore.set({ activeTab: 'charts' });
  setTimeout(() => chartsPanel.resize(), 30);
});
btnTabInspector.addEventListener('click', () => playbackStore.set({ activeTab: 'inspector' }));

// Atajos de teclado útiles durante la exposición
window.addEventListener('keydown', (e) => {
  if (!viewSim.classList.contains('active')) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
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
