import { COLOR_PALETTE } from '../state/configStore.js';
import {
  computeEstimator,
  ESTIMATOR_MODES,
  ESTIMATOR_WINDOWS,
} from '../math/estimator.js';
import { mathToHtml } from './katexHelper.js';

const NEUTRAL = '#64748b';
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

function hexToRgb(hex) {
  const clean = String(hex).replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function mixHex(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t,
  });
}

function paletteHex(index, numColors) {
  const safe = Math.max(0, Math.min(numColors - 1, Number(index) || 0));
  return COLOR_PALETTE[safe]?.hex || COLOR_PALETTE[0].hex;
}

/** Color plano representativo de un descriptor (para leyendas y fallback). */
function descriptorHex(desc, numColors) {
  if (!desc) return NEUTRAL;
  if (desc.kind === 'solid') return paletteHex(desc.index, numColors);
  if (desc.kind === 'gradient' || desc.kind === 'multi') {
    return paletteHex(desc.indices?.[0] ?? 0, numColors);
  }
  if (desc.kind === 'ramp') {
    const maxIdx = Math.max(0, numColors - 1);
    const scaled = clamp01(desc.t) * maxIdx;
    const i = Math.floor(scaled);
    return i >= maxIdx
      ? paletteHex(maxIdx, numColors)
      : mixHex(paletteHex(i, numColors), paletteHex(i + 1, numColors), scaled - i);
  }
  return NEUTRAL;
}

function stopsFor(desc, numColors) {
  if (desc?.kind === 'gradient' || desc?.kind === 'multi') {
    const indices = desc.indices || [];
    if (indices.length >= 2) {
      return indices.map((idx, i) => ({
        offset: i / (indices.length - 1),
        color: paletteHex(idx, numColors),
      }));
    }
  }
  const hex = descriptorHex(desc, numColors);
  return [{ offset: 0, color: hex }, { offset: 1, color: hex }];
}

function descriptorEChartsColor(desc, numColors) {
  const stops = stopsFor(desc, numColors);
  const needsGradient = desc?.kind === 'gradient' || desc?.kind === 'multi';
  if (!needsGradient) return stops[0].color;
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 1,
    y2: 0,
    colorStops: stops,
  };
}

function descriptorCanvasColor(ctx, x, w, desc, numColors) {
  const stops = stopsFor(desc, numColors);
  const needsGradient = desc?.kind === 'gradient' || desc?.kind === 'multi';
  if (!needsGradient) return stops[0].color;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  stops.forEach((stop) => grad.addColorStop(stop.offset, stop.color));
  return grad;
}

/**
 * Tarjeta «Estimación empírica de π» del Panel de Análisis.
 * Controles estables + bar chart (ECharts o Canvas) para los tres modos de distribución.
 */
export class EstimatorPanel {
  constructor(containerEl, onChange) {
    this.container = containerEl;
    this.onChange = onChange;
    this.chart = null;
    this.lastEst = null;
    this.numColors = 1;
    this._buildDom();
    this._bindEvents();
    window.addEventListener('resize', () => this.resize());
  }

  _buildDom() {
    const modeOptions = ESTIMATOR_MODES
      .map((m) => `<option value="${m.id}">${m.label}</option>`)
      .join('');
    const windowButtons = ESTIMATOR_WINDOWS
      .map((w) => `<button type="button" data-est-window="${w.id}">${w.label}</button>`)
      .join('');

    this.container.innerHTML = `
      <div class="estimator-head">
        <span class="estimator-title">Estimación empírica de ${mathToHtml('\\pi^*')}</span>
        <span class="estimator-summary mono-num"></span>
      </div>
      <div class="estimator-controls">
        <div class="segmented estimator-window" role="group" aria-label="Ventana del estimador">
          ${windowButtons}
        </div>
        <label class="estimator-mode-label">
          <span>Distribución</span>
          <select class="estimator-mode-select" title="Distribución representada en el bar chart">${modeOptions}</select>
        </label>
        <div class="estimator-range" hidden>
          <label>Desde <input type="number" class="estimator-from" min="0" step="1" /></label>
          <label>Hasta <input type="number" class="estimator-to" min="0" step="1" /></label>
        </div>
      </div>
      <div class="estimator-chart"></div>
      <div class="estimator-foot"></div>
    `;

    this.windowButtons = [...this.container.querySelectorAll('[data-est-window]')];
    this.modeSelect = this.container.querySelector('.estimator-mode-select');
    this.rangeEl = this.container.querySelector('.estimator-range');
    this.fromInput = this.container.querySelector('.estimator-from');
    this.toInput = this.container.querySelector('.estimator-to');
    this.summaryEl = this.container.querySelector('.estimator-summary');
    this.footEl = this.container.querySelector('.estimator-foot');
    this.chartEl = this.container.querySelector('.estimator-chart');
  }

  _bindEvents() {
    this.windowButtons.forEach((btn) => {
      btn.addEventListener('click', () => this.onChange?.({ estimatorWindow: btn.dataset.estWindow }));
    });
    this.modeSelect.addEventListener('change', (e) =>
      this.onChange?.({ estimatorMode: e.target.value })
    );
    this.fromInput.addEventListener('change', (e) =>
      this.onChange?.({ estimatorFrom: Number(e.target.value) })
    );
    this.toInput.addEventListener('change', (e) =>
      this.onChange?.({ estimatorTo: Number(e.target.value) })
    );
  }

  render(engine, playbackState) {
    if (!engine) return;
    const est = computeEstimator(engine, playbackState);
    const series = engine.getMetricsSeries();
    this.lastEst = est;
    this.numColors = engine.numColors;

    this._syncControls(playbackState, engine);
    const rangeLabel = est.window === 'cumulative'
      ? `Acumulada [0, ${est.end}]`
      : `Ventana [${est.start}, ${est.end}]`;
    this.summaryEl.innerHTML =
      `${rangeLabel} · ${est.frameCount} muestras · Prom. |E(G)|: <strong>${series.avgEdges.toFixed(2)}</strong>`;

    const modeLabel = ESTIMATOR_MODES.find((m) => m.id === est.mode)?.label || est.mode;
    this.footEl.innerHTML =
      `Moda empírica: <strong>${est.labels[est.peakIndex]}</strong> ` +
      `· ${(est.values[est.peakIndex] * 100).toFixed(1)}% · ${modeLabel}`;

    this._renderChart(est);
  }

  _syncControls(state, engine) {
    const windowMode = state.estimatorWindow === 'window' ? 'window' : 'cumulative';
    this.windowButtons.forEach((btn) =>
      btn.classList.toggle('active', btn.dataset.estWindow === windowMode)
    );
    this.rangeEl.hidden = windowMode !== 'window';

    const mode = ESTIMATOR_MODES.some((m) => m.id === state.estimatorMode)
      ? state.estimatorMode
      : 'colors';
    if (document.activeElement !== this.modeSelect) this.modeSelect.value = mode;

    const max = engine.getTotalSteps();
    this.fromInput.min = '0';
    this.toInput.min = '0';
    this.fromInput.max = String(max);
    this.toInput.max = String(max);
    const from = Math.max(0, Math.min(max, Number(state.estimatorFrom) || 0));
    const to = Math.max(0, Math.min(max, Number(state.estimatorTo) || 0));
    if (document.activeElement !== this.fromInput) this.fromInput.value = String(from);
    if (document.activeElement !== this.toInput) this.toInput.value = String(to);
  }

  _renderChart(est) {
    if (typeof window !== 'undefined' && window.echarts) {
      if (!this.chart) this.chart = window.echarts.init(this.chartEl);
      const rotate = est.mode === 'majority' ? 35 : 0;
      this.chart.setOption({
        backgroundColor: 'transparent',
        animation: false,
        grid: { top: 16, left: 44, right: 12, bottom: est.mode === 'majority' ? 74 : 34 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          backgroundColor: '#151821',
          borderColor: '#3c465e',
          textStyle: { color: '#f3f4f6', fontSize: 12 },
          formatter: (params) => {
            const p = Array.isArray(params) ? params[0] : params;
            return `${p.axisValue}<br/>π̂ = <strong>${(Number(p.value) * 100).toFixed(2)}%</strong>`;
          },
        },
        xAxis: {
          type: 'category',
          data: est.labels,
          axisLine: { lineStyle: { color: '#3c465e' } },
          axisLabel: {
            color: '#94a3b8',
            fontSize: 10,
            rotate,
            interval: 0,
            hideOverlap: true,
          },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: 1,
          interval: 0.25,
          splitLine: { lineStyle: { color: '#242b3d' } },
          axisLabel: {
            color: '#94a3b8',
            fontSize: 10,
            formatter: (v) => `${Math.round(v * 100)}%`,
          },
        },
        series: [{
          name: 'π̂',
          type: 'bar',
          barMaxWidth: 26,
          data: est.values.map((v, i) => ({
            value: Number(v.toFixed(4)),
            itemStyle: { color: descriptorEChartsColor(est.colors[i], this.numColors) },
          })),
          label: {
            show: est.labels.length <= 12,
            position: 'top',
            color: '#cbd5e1',
            fontSize: 10,
            formatter: (p) => `${(Number(p.value) * 100).toFixed(0)}%`,
          },
        }],
      }, true);
    } else {
      this._renderFallback(est);
    }
  }

  _renderFallback(est) {
    this.chartEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.width = this.chartEl.clientWidth || 460;
    canvas.height = this.chartEl.clientHeight || 160;
    this.chartEl.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const pad = { l: 42, r: 12, t: 14, b: est.mode === 'majority' ? 72 : 34 };
    const w = canvas.width - pad.l - pad.r;
    const h = canvas.height - pad.t - pad.b;

    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = 0; v <= 1.0001; v += 0.25) {
      const y = pad.t + h - v * h;
      if (v > 0) {
        ctx.beginPath();
        ctx.strokeStyle = '#1c2230';
        ctx.moveTo(pad.l, y);
        ctx.lineTo(pad.l + w, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${Math.round(v * 100)}%`, pad.l - 5, y);
    }
    ctx.strokeStyle = '#242b3d';
    ctx.strokeRect(pad.l, pad.t, w, h);

    const slot = w / Math.max(1, est.labels.length);
    const barW = Math.max(2, slot * 0.72);
    const rotate = est.mode === 'majority';

    est.labels.forEach((label, i) => {
      const x = pad.l + i * slot + (slot - barW) / 2;
      const barH = clamp01(est.values[i]) * h;
      ctx.fillStyle = descriptorCanvasColor(ctx, x, barW, est.colors[i], this.numColors);
      ctx.fillRect(x, pad.t + h - barH, barW, barH);

      ctx.save();
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = rotate ? 'right' : 'center';
      ctx.textBaseline = 'top';
      const labelX = pad.l + i * slot + slot / 2;
      if (rotate) {
        ctx.translate(labelX, pad.t + h + 12);
        ctx.rotate(-Math.PI / 4);
        ctx.fillText(label, 0, 0);
      } else {
        ctx.fillText(label, labelX, pad.t + h + 6);
      }
      ctx.restore();

      if (slot >= 26) {
        ctx.fillStyle = '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${Math.round(est.values[i] * 100)}%`, labelX, pad.t + h - barH - 2);
      }
    });
  }

  resize() {
    if (this.chart) this.chart.resize();
    else if (this.lastEst) this._renderFallback(this.lastEst);
  }
}
