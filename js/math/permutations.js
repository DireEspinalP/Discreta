/**
 * Operaciones en el grupo simétrico S_m sobre los vértices de X.
 */

/**
 * Compone una lista de transposiciones σ_{0,t}, σ_{1,t}, ..., σ_{n-1,t}
 * en el orden σ_t = σ_{n-1,t} ∘ ... ∘ σ_{1,t} ∘ σ_{0,t} (de derecha a izquierda).
 *
 * @param {number} m - Cantidad de vértices del croquis X (|V(X)|).
 * @param {Array<[number, number]>} transpositions - Pares [a, b] de índices en {0..m-1}.
 * @returns {{ perm: number[], cycles: number[][] }}
 *   perm[x] indica la posición destino de la casilla x tras aplicar σ_t.
 */
export function composeTranspositions(m, transpositions) {
  const perm = Array.from({ length: m }, (_, idx) => idx);

  for (const [a, b] of transpositions) {
    if (a === b) continue;
    // Aplicar transposición (a b) por la izquierda:
    // todo x cuya imagen actual sea a pasa a b, y viceversa.
    for (let x = 0; x < m; x++) {
      if (perm[x] === a) {
        perm[x] = b;
      } else if (perm[x] === b) {
        perm[x] = a;
      }
    }
  }

  const cycles = toDisjointCycles(perm);
  return { perm, cycles };
}

/**
 * Descompone una permutación en ciclos disjuntos de longitud >= 2.
 * @param {number[]} perm
 * @returns {number[][]}
 */
export function toDisjointCycles(perm) {
  const m = perm.length;
  const visited = new Array(m).fill(false);
  const cycles = [];

  for (let i = 0; i < m; i++) {
    if (visited[i]) continue;
    const cycle = [];
    let curr = i;
    while (!visited[curr]) {
      visited[curr] = true;
      cycle.push(curr);
      curr = perm[curr];
    }
    if (cycle.length >= 2) {
      cycles.push(cycle);
    }
  }
  return cycles;
}

/**
 * Formatea una descomposición en ciclos disjuntos a LaTeX usando etiquetas x_k.
 */
export function cyclesToLatex(cycles) {
  if (!cycles || cycles.length === 0) {
    return '\\mathrm{id}';
  }
  return cycles
    .map((cyc) => '(' + cyc.map((idx) => `x_{${idx}}`).join('\\; ') + ')')
    .join('');
}

/**
 * Formatea una transposición individual [a, b] a LaTeX.
 */
export function transpositionToLatex([a, b]) {
  if (a === b) {
    return `(x_{${a}}\\; x_{${a}}) = \\mathrm{id}`;
  }
  return `(x_{${a}}\\; x_{${b}})`;
}
