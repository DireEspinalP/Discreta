const SUBSCRIPTS = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
const sub = (n) => String(n).split('').map((d) => SUBSCRIPTS[d] ?? d).join('');

export const ESTIMATOR_MODES = [
  { id: 'colors', label: 'Colores' },
  { id: 'majority', label: 'Mayoría electoral' },
  { id: 'alignment', label: 'Alineación territorial' },
];

export const ESTIMATOR_WINDOWS = [
  { id: 'cumulative', label: 'Acumulada' },
  { id: 'window', label: 'Ventana' },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

/** Rango de frames usado por el estimador, normalizado y siempre válido. */
export function resolveEstimatorRange(playbackState, maxStep) {
  const source = playbackState?.state ?? playbackState ?? {};
  const mode = source.estimatorWindow === 'window' ? 'window' : 'cumulative';
  const endMax = Math.max(0, maxStep);
  if (mode === 'cumulative') {
    const end = clamp(source.currentStep, 0, endMax);
    return { start: 0, end, frameCount: end + 1, mode };
  }
  const requestedFrom = clamp(source.estimatorFrom, 0, endMax);
  const requestedTo = clamp(source.estimatorTo, 0, endMax);
  const start = Math.min(requestedFrom, requestedTo);
  const end = Math.max(requestedFrom, requestedTo);
  return { start, end, frameCount: end - start + 1, mode };
}

/** Catálogo estable de barras para el modo Colores. */
function colorsCatalog(numColors) {
  return Array.from({ length: numColors }, (_, i) => ({
    key: `color-${i}`,
    label: `C${sub(i)}`,
    color: { kind: 'solid', index: i },
  }));
}

/** Catálogo estable de barras para Mayoría electoral (índices 1…c). */
function majorityCatalog(numColors) {
  const cats = [];
  for (let i = 1; i < numColors; i++) {
    cats.push({
      key: `majority-${i}`,
      label: `Mayoría C${sub(i)}`,
      color: { kind: 'solid', index: i },
    });
  }
  for (let i = 1; i < numColors; i++) {
    for (let j = i + 1; j < numColors; j++) {
      cats.push({
        key: `tie-${i}-${j}`,
        label: `Empate C${sub(i)} - C${sub(j)}`,
        color: { kind: 'gradient', indices: [i, j] },
      });
    }
  }
  cats.push({
    key: 'equiparticion',
    label: 'Equipartición',
    color: { kind: 'multi', indices: Array.from({ length: numColors }, (_, i) => i) },
  });
  cats.push({ key: 'otro', label: 'Otro', color: { kind: 'neutral' } });
  return cats;
}

/** Catálogo de barras 0…n para Alineación territorial. */
function alignmentCatalog(n) {
  return Array.from({ length: n + 1 }, (_, k) => ({
    key: k,
    label: String(k),
    color: { kind: 'ramp', t: n > 0 ? k / n : 0 },
  }));
}

/**
 * Clasifica una distribución de colores según la definición de mayoría electoral.
 * Las mayorías y empates consideran solo C₁…C_c; la equipartición usa todas las clases.
 */
export function classifyMajority(counts, numColors, n) {
  const isEquipartition =
    numColors > 0 && n % numColors === 0 && counts.every((v) => v === n / numColors);
  if (isEquipartition) return 'equiparticion';

  const max = Math.max(...counts);
  const maxima = counts.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);

  if (maxima.length === 1) {
    const i = maxima[0];
    return i >= 1 ? `majority-${i}` : 'otro';
  }

  if (maxima.length === 2) {
    const [i, j] = maxima;
    const onlyThoseAreMax = counts.every(
      (v, k) => k === i || k === j || v < max
    );
    if (i >= 1 && j >= 1 && onlyThoseAreMax) return `tie-${i}-${j}`;
  }

  return 'otro';
}

/** Número de nodos cuyo color coincide con el territorio de su posición actual. */
export function alignmentCount(engine, frame) {
  const state = frame.statePlus;
  let aligned = 0;
  for (let v = 0; v < engine.n; v++) {
    const posIdx = state.positions[v];
    if (posIdx === undefined) continue;
    if (state.colors[v] === engine.territoryByIndex[posIdx]) aligned++;
  }
  return aligned;
}

/**
 * Estima π̂ como frecuencia relativa media sobre el rango indicado.
 * Devuelve etiquetas, valores y descriptores de color listos para el componente de barras.
 */
export function computeEstimator(engine, playbackState) {
  const source = playbackState?.state ?? playbackState ?? {};
  const maxStep = engine.getTotalSteps();
  const range = resolveEstimatorRange(source, maxStep);
  const frames = engine.frames.slice(range.start, range.end + 1);
  const denom = Math.max(1, frames.length);
  const mode = ESTIMATOR_MODES.some((m) => m.id === source.estimatorMode)
    ? source.estimatorMode
    : 'colors';

  let catalog;
  const hits = new Map();

  if (mode === 'majority') {
    catalog = majorityCatalog(engine.numColors);
    for (const frame of frames) {
      const key = classifyMajority(frame.metrics.colorCounts, engine.numColors, engine.n);
      hits.set(key, (hits.get(key) || 0) + 1);
    }
  } else if (mode === 'alignment') {
    catalog = alignmentCatalog(engine.n);
    for (const frame of frames) {
      const k = clamp(alignmentCount(engine, frame), 0, engine.n);
      hits.set(k, (hits.get(k) || 0) + 1);
    }
  } else {
    catalog = colorsCatalog(engine.numColors);
    for (const frame of frames) {
      frame.metrics.colorCounts.forEach((cnt, i) => {
        hits.set(i, (hits.get(i) || 0) + cnt);
      });
    }
  }

  const labels = catalog.map((c) => c.label);
  const colors = catalog.map((c) => c.color);
  const values = catalog.map((c, idx) => {
    if (mode === 'colors') return (hits.get(idx) || 0) / (denom * Math.max(1, engine.n));
    return (hits.get(c.key) || 0) / denom;
  });

  const peak = values.indexOf(Math.max(...values));
  return {
    mode,
    window: range.mode,
    start: range.start,
    end: range.end,
    frameCount: frames.length,
    labels,
    values,
    colors,
    peakIndex: peak >= 0 ? peak : 0,
  };
}
