import { COLOR_PALETTE } from '../state/configStore.js';

/** Modos del eje Y de la gráfica de frecuencias (compartido con main.js). */
export const COLOR_Y_AXIS_MODES = {
  relative: {
    label: 'Relativa [0:1]',
    hint: 'Proporción en [0, 1]',
    max: () => 1,
    interval: 0.25,
    format: (v) => Number(v).toFixed(2),
  },
  absolute: {
    label: 'Absoluta [0:n]',
    hint: 'Nodos en [0, n] · ticks enteros',
    max: (n) => Math.max(1, n),
    interval: 1,
    format: (v) => String(Math.round(v)),
  },
  percentage: {
    label: 'Porcentaje [0:100%]',
    hint: 'Porcentaje en [0, 100%]',
    max: () => 100,
    interval: 25,
    format: (v) => `${Math.round(v)}%`,
  },
};

/**
 * Panel derecho (Pestaña 1): Gráficas interactivas sincronizadas con ECharts
 * (con respaldo nativo en Canvas 2D si no hay internet).
 */
export class ChartsPanel {
  constructor(edgesChartEl, colorsChartEl, onJumpToStep) {
    this.edgesEl = edgesChartEl;
    this.colorsEl = colorsChartEl;
    this.onJumpToStep = onJumpToStep;

    this.edgesChart = null;
    this.colorsChart = null;
    this.lastEngineRef = null;
    this.lastTotalSteps = -1;
    this.lastVisibleLength = -1;
    this.lastYMode = null;
    this._resizeRaf = null;

    window.addEventListener('resize', () => this._requestResize());
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._requestResize());
      this._resizeObserver.observe(edgesChartEl);
      this._resizeObserver.observe(colorsChartEl);
    }
  }

  /** Resize diferido a RAF para medir el contenedor ya con el layout aplicado. */
  _requestResize() {
    if (typeof requestAnimationFrame !== 'function') {
      this.resize();
      return;
    }
    if (this._resizeRaf !== null) return;
    this._resizeRaf = requestAnimationFrame(() => {
      this._resizeRaf = null;
      this.resize();
    });
  }

  resize() {
    this._resizeChart(this.edgesChart);
    this._resizeChart(this.colorsChart);
  }

  _resizeChart(chart) {
    if (!chart || typeof chart.resize !== 'function') return;
    const dom = typeof chart.getDom === 'function' ? chart.getDom() : null;
    if (dom && (dom.clientWidth === 0 || dom.clientHeight === 0)) return;
    chart.resize();
  }

  render(engine, playbackState) {
    if (!engine) return;
    const full = engine.getMetricsSeries();
    const mode = COLOR_Y_AXIS_MODES[playbackState.colorYAxisMode]
      ? playbackState.colorYAxisMode
      : 'relative';
    const axis = {
      max: COLOR_Y_AXIS_MODES[mode].max(engine.n),
      interval: COLOR_Y_AXIS_MODES[mode].interval,
      format: COLOR_Y_AXIS_MODES[mode].format,
    };

    // Durante la reproducción inicial (o el tramo añadido) solo se dibuja lo revelado.
    const visibleLen = this._visibleLength(full, playbackState.revealedStep);
    const visible = {
      steps: full.steps.slice(0, visibleLen),
      edgeCounts: full.edgeCounts.slice(0, visibleLen),
      colorSeries: full.colorSeries.map((arr) => arr.slice(0, visibleLen)),
      colorCountsSeries: full.colorCountsSeries.map((arr) => arr.slice(0, visibleLen)),
      maxPossibleEdges: full.maxPossibleEdges,
    };
    const colorData = this._colorDataForMode(visible, mode);
    const currentT = Math.max(0, Math.min(playbackState.currentStep, full.steps.length - 1));

    if (typeof window !== 'undefined' && window.echarts) {
      this._renderECharts(engine, visible, colorData, currentT, axis, mode);
    } else {
      const edgeAxis = {
        max: Math.max(1, visible.maxPossibleEdges),
        interval: Math.max(1, Math.ceil(visible.maxPossibleEdges / 5)),
        format: (v) => String(Math.round(v)),
      };
      this._renderFallbackCanvas(
        this.edgesEl, visible.edgeCounts, edgeAxis, visible.steps.length,
        currentT, ['#f43f5e'], true
      );
      const cPalette = Array.from({ length: engine.numColors }, (_, i) => COLOR_PALETTE[i].hex);
      this._renderFallbackCanvas(
        this.colorsEl, colorData, axis, visible.steps.length, currentT, cPalette, false
      );
    }

    this.lastVisibleLength = visibleLen;
  }

  _visibleLength(series, revealedStep) {
    const fullLen = series.steps.length;
    if (revealedStep === null || revealedStep === undefined) return fullLen;
    return Math.max(1, Math.min(fullLen, revealedStep + 1));
  }

  _colorDataForMode(series, mode) {
    if (mode === 'absolute') return series.colorCountsSeries;
    if (mode === 'percentage') {
      return series.colorSeries.map((arr) => arr.map((v) => Number((v * 100).toFixed(2))));
    }
    return series.colorSeries;
  }

  _renderECharts(engine, series, colorData, currentT, colorAxis, mode) {
    const totalSteps = engine.getTotalSteps();
    const needsRebuild =
      this.lastEngineRef !== engine ||
      this.lastTotalSteps !== totalSteps ||
      this.lastYMode !== mode ||
      this.lastVisibleLength < 0 ||
      series.steps.length < this.lastVisibleLength;
    let chartCreated = false;

    if (!this.edgesChart) {
      chartCreated = true;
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
      chartCreated = true;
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
        position: 'insideEndTop',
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
      this.lastTotalSteps = totalSteps;
      this.lastYMode = mode;

      const edgeInterval = Math.max(1, Math.ceil(series.maxPossibleEdges / 5));
      this.edgesChart.setOption({
        backgroundColor: 'transparent',
        animation: false,
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: '#151821',
          borderColor: '#3c465e',
          textStyle: { color: '#f3f4f6', fontSize: 13 },
        },
        grid: { top: 18, left: 8, right: 12, bottom: 20, containLabel: true },
        dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
        xAxis: {
          type: 'category',
          data: series.steps,
          axisLine: { lineStyle: { color: '#3c465e' } },
          axisLabel: { color: '#94a3b8', fontSize: 12, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: Math.max(1, series.maxPossibleEdges),
          interval: edgeInterval,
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

      const colorSeriesCfg = colorData.map((dataArr, idx) => {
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
          confine: true,
          backgroundColor: '#151821',
          borderColor: '#3c465e',
          textStyle: { color: '#f3f4f6', fontSize: 13 },
        },
        legend: {
          type: 'scroll',
          top: 0,
          left: 44,
          right: 12,
          itemWidth: 12,
          itemHeight: 8,
          itemGap: 8,
          pageIconSize: 10,
          pageIconColor: '#94a3b8',
          pageIconInactiveColor: '#3c465e',
          pageTextStyle: { color: '#94a3b8', fontSize: 11 },
          textStyle: { color: '#cbd5e1', fontSize: 11, overflow: 'truncate' },
        },
        grid: { top: 34, left: 8, right: 12, bottom: 20, containLabel: true },
        dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
        xAxis: {
          type: 'category',
          data: series.steps,
          axisLine: { lineStyle: { color: '#3c465e' } },
          axisLabel: { color: '#94a3b8', fontSize: 12, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: colorAxis.max,
          interval: colorAxis.interval,
          splitLine: { lineStyle: { color: '#242b3d' } },
          axisLabel: { color: '#94a3b8', fontSize: 12, formatter: colorAxis.format },
        },
        series: colorSeriesCfg,
      }, true);
    } else {
      // Revelación progresiva: amplía la serie sin perder zoom ni interacción.
      this.edgesChart.setOption({
        xAxis: { data: series.steps },
        series: [{ data: series.edgeCounts, markLine: markLineObj }],
      });
      this.colorsChart.setOption({
        xAxis: { data: series.steps },
        series: colorData.map((dataArr, idx) => ({
          data: dataArr,
          ...(idx === 0 ? { markLine: markLineObj } : {}),
        })),
      });
    }

    if (chartCreated) this._requestResize();
  }

  _renderFallbackCanvas(container, dataOrMulti, axis, pointCount, currentT, colors, isSingle) {
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.width = container.clientWidth || 460;
    canvas.height = container.clientHeight || 165;
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const pad = { l: 42, r: 12, t: 12, b: 22 };
    const w = canvas.width - pad.l - pad.r;
    const h = canvas.height - pad.t - pad.b;

    const multi = isSingle ? [dataOrMulti] : dataOrMulti;
    const total = Math.max(1, pointCount - 1);

    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = 0; v <= axis.max + 1e-9; v += axis.interval) {
      const y = pad.t + h - (v / axis.max) * h;
      if (v > 0) {
        ctx.beginPath();
        ctx.strokeStyle = '#1c2230';
        ctx.moveTo(pad.l, y);
        ctx.lineTo(pad.l + w, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(axis.format(v), pad.l - 5, y);
    }

    ctx.strokeStyle = '#242b3d';
    ctx.strokeRect(pad.l, pad.t, w, h);

    multi.forEach((arr, idx) => {
      ctx.beginPath();
      ctx.strokeStyle = colors[idx] || '#fff';
      ctx.lineWidth = 2;
      arr.forEach((val, i) => {
        const x = pad.l + (i / total) * w;
        const y = pad.t + h - (val / axis.max) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    const px = pad.l + (Math.min(currentT, total) / total) * w;
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#ef4444';
    ctx.moveTo(px, pad.t);
    ctx.lineTo(px, pad.t + h);
    ctx.stroke();
  }
}
