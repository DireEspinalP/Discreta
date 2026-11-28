import { COLOR_PALETTE } from '../state/configStore.js';
import { mathToHtml } from './katexHelper.js';

/**
 * Panel derecho (Pestaña 1): Gráficas interactivas sincronizadas con ECharts
 * (con respaldo nativo en Canvas 2D si no hay internet).
 */
export class ChartsPanel {
  constructor(edgesChartEl, colorsChartEl, stationaryEl, onJumpToStep) {
    this.edgesEl = edgesChartEl;
    this.colorsEl = colorsChartEl;
    this.stationaryEl = stationaryEl;
    this.onJumpToStep = onJumpToStep;

    this.edgesChart = null;
    this.colorsChart = null;
    this.lastEngineRef = null;
    this.lastTotalSteps = -1;

    window.addEventListener('resize', () => {
      if (this.edgesChart) this.edgesChart.resize();
      if (this.colorsChart) this.colorsChart.resize();
    });
  }

  resize() {
    if (this.edgesChart) this.edgesChart.resize();
    if (this.colorsChart) this.colorsChart.resize();
  }

  render(engine, playbackState) {
    if (!engine) return;
    const series = engine.getMetricsSeries();
    const currentT = playbackState.currentStep;

    this._renderStationaryCard(engine, series, currentT);

    if (typeof window !== 'undefined' && window.echarts) {
      this._renderECharts(engine, series, currentT);
    } else {
      this._renderFallbackCanvas(this.edgesEl, series.edgeCounts, series.maxPossibleEdges, currentT, ['#f43f5e'], true);
      const cPalette = Array.from({ length: engine.numColors }, (_, i) => COLOR_PALETTE[i].hex);
      this._renderFallbackCanvas(this.colorsEl, series.colorSeries, 1, currentT, cPalette, false);
    }
  }

  _renderECharts(engine, series, currentT) {
    const needsRebuild =
      this.lastEngineRef !== engine || this.lastTotalSteps !== engine.getTotalSteps();

    if (!this.edgesChart) {
      this.edgesChart = window.echarts.init(this.edgesEl);
      this.edgesChart.getZr().on('click', (params) => {
        const pointInPixel = [params.offsetX, params.offsetY];
        if (this.edgesChart.containPixel('grid', pointInPixel)) {
          const pointInGrid = this.edgesChart.convertFromPixel({ seriesIndex: 0 }, pointInPixel);
          if (pointInGrid && !Number.isNaN(pointInGrid[0])) {
            this.onJumpToStep(Math.round(pointInGrid[0]));
          }
        }
      });
    }

    if (!this.colorsChart) {
      this.colorsChart = window.echarts.init(this.colorsEl);
      this.colorsChart.getZr().on('click', (params) => {
        const pointInPixel = [params.offsetX, params.offsetY];
        if (this.colorsChart.containPixel('grid', pointInPixel)) {
          const pointInGrid = this.colorsChart.convertFromPixel({ seriesIndex: 0 }, pointInPixel);
          if (pointInGrid && !Number.isNaN(pointInGrid[0])) {
            this.onJumpToStep(Math.round(pointInGrid[0]));
          }
        }
      });
    }

    const markLineObj = {
      silent: true,
      symbol: ['none', 'none'],
      animation: false,
      lineStyle: { color: '#ef4444', type: 'dashed', width: 2 },
      label: {
        show: true,
        formatter: `t=${currentT}`,
        color: '#fff',
        backgroundColor: '#9b1c2e',
        padding: [2, 6],
        borderRadius: 4,
        fontSize: 11,
      },
      data: [{ xAxis: currentT }],
    };

    if (needsRebuild) {
      this.lastEngineRef = engine;
      this.lastTotalSteps = engine.getTotalSteps();

      this.edgesChart.setOption({
        backgroundColor: 'transparent',
        animation: false,
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#151821',
          borderColor: '#3c465e',
          textStyle: { color: '#f3f4f6', fontSize: 13 },
        },
        grid: { top: 24, left: 42, right: 16, bottom: 26 },
        dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
        xAxis: {
          type: 'category',
          data: series.steps,
          axisLine: { lineStyle: { color: '#3c465e' } },
          axisLabel: { color: '#94a3b8', fontSize: 12 },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: Math.max(1, series.maxPossibleEdges),
          minInterval: 1,
          splitLine: { lineStyle: { color: '#242b3d' } },
          axisLabel: { color: '#94a3b8', fontSize: 12 },
        },
        series: [
          {
            name: '|E(G_t)|',
            type: 'line',
            showSymbol: false,
            smooth: false,
            lineStyle: { color: '#f43f5e', width: 2.2 },
            areaStyle: { color: 'rgba(244, 63, 94, 0.12)' },
            data: series.edgeCounts,
            markLine: markLineObj,
          },
        ],
      }, true);

      const colorSeriesCfg = series.colorSeries.map((dataArr, idx) => {
        const col = COLOR_PALETTE[idx] || COLOR_PALETTE[0];
        return {
          name: col.short,
          type: 'line',
          showSymbol: false,
          lineStyle: { color: col.hex, width: 2.2 },
          itemStyle: { color: col.hex },
          data: dataArr,
          markLine: idx === 0 ? markLineObj : undefined,
        };
      });

      this.colorsChart.setOption({
        backgroundColor: 'transparent',
        animation: false,
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#151821',
          borderColor: '#3c465e',
          textStyle: { color: '#f3f4f6', fontSize: 13 },
        },
        legend: {
          top: 0,
          right: 8,
          textStyle: { color: '#cbd5e1', fontSize: 12 },
          itemWidth: 14,
          itemHeight: 8,
        },
        grid: { top: 28, left: 42, right: 16, bottom: 26 },
        dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
        xAxis: {
          type: 'category',
          data: series.steps,
          axisLine: { lineStyle: { color: '#3c465e' } },
          axisLabel: { color: '#94a3b8', fontSize: 12 },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: 1,
          interval: 0.25,
          splitLine: { lineStyle: { color: '#242b3d' } },
          axisLabel: { color: '#94a3b8', fontSize: 12 },
        },
        series: colorSeriesCfg,
      }, true);
    } else {
      // Solo mover el playhead sin perder el zoom del usuario
      this.edgesChart.setOption({ series: [{ markLine: markLineObj }] });
      this.colorsChart.setOption({ series: [{ markLine: markLineObj }] });
    }
  }

  _renderStationaryCard(engine, series, currentT) {
    const frame = engine.getFrame(currentT);
    const estChips = series.avgColorFreqs
      .map((val, idx) => {
        const col = COLOR_PALETTE[idx] || COLOR_PALETTE[0];
        return `<span class="legend-item"><span class="swatch-dot" style="background:${col.hex}"></span><strong>${col.short}:</strong> <span class="mono-num">${(val * 100).toFixed(1)}%</span></span>`;
      })
      .join('');

    this.stationaryEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <span style="font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#fda4af;">
          Estimación empírica de ${mathToHtml('\\pi^*')} (desde t = ${series.burnInStart} hasta ${engine.getTotalSteps()})
        </span>
        <span class="mono-num" style="font-size:13px; color:var(--text-secondary);">
          Prom. |E(G)|: <strong>${series.avgEdges.toFixed(2)}</strong> · Actual: <strong>${frame.metrics.edgeCount}</strong>
        </span>
      </div>
      <div class="legend-group" style="font-size:13px;">${estChips}</div>
    `;
  }

  _renderFallbackCanvas(container, dataOrMulti, yMax, currentT, colors, isSingle) {
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.width = container.clientWidth || 460;
    canvas.height = container.clientHeight || 165;
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const pad = { l: 36, r: 12, t: 12, b: 22 };
    const w = canvas.width - pad.l - pad.r;
    const h = canvas.height - pad.t - pad.b;

    const multi = isSingle ? [dataOrMulti] : dataOrMulti;
    const total = Math.max(1, multi[0].length - 1);

    ctx.strokeStyle = '#242b3d';
    ctx.strokeRect(pad.l, pad.t, w, h);

    multi.forEach((arr, idx) => {
      ctx.beginPath();
      ctx.strokeStyle = colors[idx] || '#fff';
      ctx.lineWidth = 2;
      arr.forEach((val, i) => {
        const x = pad.l + (i / total) * w;
        const y = pad.t + h - (val / Math.max(1e-6, yMax)) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    const px = pad.l + (currentT / total) * w;
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#ef4444';
    ctx.moveTo(px, pad.t);
    ctx.lineTo(px, pad.t + h);
    ctx.stroke();
  }
}
