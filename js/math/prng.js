/**
 * Generador pseudoaleatorio determinista Mulberry32.
 * Permite reproducibilidad exacta de la cadena de Markov dada una semilla entera.
 */
export class SeededRNG {
  constructor(seed = 2026) {
    this.initialSeed = Number(seed) >>> 0;
    this.state = this.initialSeed;
  }

  /** Devuelve un número flotante uniforme en [0, 1). */
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Elige un elemento uniformemente al azar de un arreglo no vacío. */
  choice(arr) {
    if (!arr || arr.length === 0) return undefined;
    const idx = Math.floor(this.next() * arr.length);
    return arr[idx];
  }

  /** Muestra un índice según un vector de probabilidades (que suma ~1). */
  sampleCategorical(probs) {
    const u = this.next();
    let acc = 0;
    for (let i = 0; i < probs.length; i++) {
      acc += probs[i];
      if (u <= acc) return i;
    }
    return probs.length - 1;
  }
}
