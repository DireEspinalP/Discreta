export class PlaybackStore {
  constructor() {
    this.state = {
      currentStep: 0,
      maxStep: 0,
      subPhase: 'plus', // 'minus' (t^-) | 'plus' (t^+)
      isPlaying: false,
      stepsPerSec: 2,
      microStepMode: false,
      showDiff: true,
      viewLayer: 'graph', // 'graph' | 'croquis'
      activeTab: 'charts', // 'charts' | 'inspector'
      selectedNodeId: 0,
      // null = todas las muestras ya reveladas; número = gráficas visibles hasta ese t.
      revealedStep: null,
      colorYAxisMode: 'relative', // 'relative' | 'absolute' | 'percentage'
      estimatorMode: 'colors', // 'colors' | 'majority' | 'alignment'
      estimatorWindow: 'cumulative', // 'cumulative' | 'window'
      estimatorFrom: 0,
      estimatorTo: 0,
    };
    this.timerId = null;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this.state);
  }

  reset(maxStep, selectedNodeId = 0, { reveal = false } = {}) {
    this.pause();
    this.state.currentStep = 0;
    this.state.maxStep = maxStep;
    this.state.subPhase = 'plus';
    this.state.selectedNodeId = selectedNodeId;
    this.state.revealedStep = reveal && maxStep > 0 ? 0 : null;
    this.state.estimatorFrom = 0;
    this.state.estimatorTo = maxStep;
    this.notify();
  }

  /**
   * Al anexar pasos se puede animar solo el nuevo tramo (revealFrom) o mostrar
   * toda la serie (revealAll / ninguna opción).
   */
  updateMaxStep(maxStep, { revealFrom = null, revealAll = false } = {}) {
    const oldMax = this.state.maxStep;
    this.state.maxStep = maxStep;
    if (revealFrom !== null && maxStep > oldMax) {
      this.state.revealedStep = Math.max(0, Math.min(oldMax, revealFrom));
    } else if (revealAll) {
      this.state.revealedStep = null;
    } else if (this.state.revealedStep !== null && this.state.revealedStep >= maxStep) {
      this.state.revealedStep = null;
    }
    // La ventana del estimador sigue al final de la trayectoria si estaba completa.
    const windowWasFull = this.state.estimatorTo >= oldMax;
    this.state.estimatorFrom = Math.min(this.state.estimatorFrom, maxStep);
    this.state.estimatorTo = windowWasFull
      ? maxStep
      : Math.min(this.state.estimatorTo, maxStep);
    this.state.estimatorFrom = Math.min(this.state.estimatorFrom, this.state.estimatorTo);
    this.notify();
  }

  set(partial) {
    Object.assign(this.state, partial);
    if (this.state.currentStep === 0 && this.state.subPhase === 'minus') {
      this.state.subPhase = 'plus';
    }
    if (Object.prototype.hasOwnProperty.call(partial, 'currentStep')) {
      this._advanceReveal(this.state.currentStep);
    }
    this.notify();
  }

  /** Opciones del estimador: enteros en [0, maxStep] y siempre desde <= hasta. */
  setEstimator(partial) {
    const max = this.state.maxStep;
    const clampStep = (value, fallback) => {
      const num = Math.round(Number(value));
      return Number.isFinite(num) ? Math.max(0, Math.min(max, num)) : fallback;
    };
    let from = clampStep(
      partial.estimatorFrom ?? this.state.estimatorFrom,
      this.state.estimatorFrom
    );
    let to = clampStep(
      partial.estimatorTo ?? this.state.estimatorTo,
      this.state.estimatorTo
    );

    if (from > to) {
      if (partial.estimatorFrom !== undefined && partial.estimatorTo === undefined) {
        to = from;
      } else if (partial.estimatorTo !== undefined && partial.estimatorFrom === undefined) {
        from = to;
      } else {
        [from, to] = [to, from];
      }
    }

    Object.assign(this.state, partial, { estimatorFrom: from, estimatorTo: to });
    this.notify();
  }

  /** Las gráficas nunca retroceden: solo revelan muestras nuevas. */
  _advanceReveal(step) {
    if (this.state.revealedStep === null) return;
    this.state.revealedStep = Math.max(this.state.revealedStep, step);
    if (this.state.revealedStep >= this.state.maxStep) this.state.revealedStep = null;
  }

  jumpTo(t, subPhase = null) {
    const clamped = Math.max(0, Math.min(this.state.maxStep, Number(t)));
    this.state.currentStep = clamped;
    this._advanceReveal(clamped);
    if (subPhase) {
      this.state.subPhase = clamped === 0 ? 'plus' : subPhase;
    } else if (clamped === 0) {
      this.state.subPhase = 'plus';
    }
    this.notify();
  }

  stepForward(delta = 1) {
    if (delta === 1 && this.state.microStepMode) {
      if (this.state.subPhase === 'plus') {
        if (this.state.currentStep < this.state.maxStep) {
          this.state.currentStep += 1;
          this._advanceReveal(this.state.currentStep);
          this.state.subPhase = 'minus';
        } else {
          this.pause();
        }
      } else {
        this.state.subPhase = 'plus';
      }
    } else {
      const next = Math.min(this.state.maxStep, this.state.currentStep + delta);
      this.state.currentStep = next;
      this._advanceReveal(next);
      this.state.subPhase = 'plus';
      if (next >= this.state.maxStep) this.pause();
    }
    this.notify();
  }

  stepBackward(delta = 1) {
    if (delta === 1 && this.state.microStepMode) {
      if (this.state.subPhase === 'plus' && this.state.currentStep > 0) {
        this.state.subPhase = 'minus';
      } else if (this.state.subPhase === 'minus') {
        this.state.currentStep = Math.max(0, this.state.currentStep - 1);
        this.state.subPhase = 'plus';
      }
    } else {
      this.state.currentStep = Math.max(0, this.state.currentStep - delta);
      this.state.subPhase = 'plus';
    }
    this.notify();
  }

  togglePlay() {
    if (this.state.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  play() {
    // Velocidad 0 = reproducción desactivada: se avanza solo con los controles paso a paso.
    if (this.state.stepsPerSec <= 0) {
      this.pause();
      return;
    }
    if (this.state.currentStep >= this.state.maxStep && this.state.subPhase === 'plus') {
      this.state.currentStep = 0;
      this.state.subPhase = 'plus';
    }
    this.state.isPlaying = true;
    this._restartTimer();
    this.notify();
  }

  pause() {
    this.state.isPlaying = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.notify();
  }

  setSpeed(stepsPerSec) {
    const value = Number(stepsPerSec);
    this.state.stepsPerSec = Number.isFinite(value) ? Math.max(0, Math.min(20, value)) : 0;
    if (this.state.stepsPerSec <= 0) {
      this.pause();
    } else if (this.state.isPlaying) {
      this._restartTimer();
    }
    this.notify();
  }

  _restartTimer() {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (!this.state.isPlaying || this.state.stepsPerSec <= 0) return;
    // 20 pasos/s => 50 ms; se admite cualquier valor fraccionario del slider.
    const intervalMs = Math.max(16, Math.round(1000 / this.state.stepsPerSec));
    this.timerId = setInterval(() => {
      this.stepForward(1);
    }, intervalMs);
  }
}
