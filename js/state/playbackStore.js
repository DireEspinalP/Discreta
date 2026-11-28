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

  reset(maxStep, selectedNodeId = 0) {
    this.pause();
    this.state.currentStep = 0;
    this.state.maxStep = maxStep;
    this.state.subPhase = 'plus';
    this.state.selectedNodeId = selectedNodeId;
    this.notify();
  }

  updateMaxStep(maxStep) {
    this.state.maxStep = maxStep;
    this.notify();
  }

  set(partial) {
    Object.assign(this.state, partial);
    if (this.state.currentStep === 0 && this.state.subPhase === 'minus') {
      this.state.subPhase = 'plus';
    }
    this.notify();
  }

  jumpTo(t, subPhase = null) {
    const clamped = Math.max(0, Math.min(this.state.maxStep, Number(t)));
    this.state.currentStep = clamped;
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
    this.state.stepsPerSec = Number(stepsPerSec);
    if (this.state.isPlaying) this._restartTimer();
    this.notify();
  }

  _restartTimer() {
    if (this.timerId !== null) clearInterval(this.timerId);
    const intervalMs = Math.max(60, Math.round(1000 / this.state.stepsPerSec));
    this.timerId = setInterval(() => {
      this.stepForward(1);
    }, intervalMs);
  }
}
