import { findLabelCollisions, findInvalidLabels } from '../state/configStore.js';

/**
 * Valida en tiempo real las hipótesis del Teorema de Ergodicidad (Teorema 1).
 * Las hipótesis teóricas son ADVERTENCIAS; solo las contradicciones estructurales
 * (posiciones, etiquetas, m/n) bloquean la simulación.
 */
export function validateHypotheses(config) {
  const { croquis, initialGraph, params } = config;
  const m = croquis.vertices.length;
  const n = initialGraph.nodes.length;
  const cPlus1 = params.numColors; // C_0, C_1, ..., C_c

  // 1. Conexidad de X (BFS) y finitud (m >= 2)
  let connected = false;
  if (m >= 2) {
    const adj = new Map(croquis.vertices.map((v) => [v.id, []]));
    for (const [u, v] of croquis.edges) {
      if (adj.has(u) && adj.has(v)) {
        adj.get(u).push(v);
        adj.get(v).push(u);
      }
    }
    const visited = new Set();
    const queue = [croquis.vertices[0].id];
    visited.add(croquis.vertices[0].id);
    while (queue.length > 0) {
      const curr = queue.shift();
      for (const nb of adj.get(curr) || []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    connected = visited.size === m;
  }

  // 2. X != K_m (no completo)
  const maxEdgesX = (m * (m - 1)) / 2;
  const notComplete = m >= 3 && croquis.edges.length < maxEdgesX;

  // 3. Parámetros k in (0, 1) y alpha > 0
  const paramsValid = params.k > 0 && params.k < 1 && params.alpha > 0;

  // 4. C_i^X != vacío para todo i in {1, ..., c}
  const colorCountsX = new Array(cPlus1).fill(0);
  for (const vx of croquis.vertices) {
    if (vx.territoryColor >= 0 && vx.territoryColor < cPlus1) {
      colorCountsX[vx.territoryColor]++;
    }
  }
  const missingColors = [];
  for (let i = 1; i < cPlus1; i++) {
    if (colorCountsX[i] === 0) missingColors.push(`C_${i}^X`);
  }
  const territoriesValid = missingColors.length === 0;

  // 5. p_0 inyectiva (sin colisiones y todo nodo ubicado en V(X))
  const validVertexIds = new Set(croquis.vertices.map((v) => v.id));
  const usedPos = new Set();
  let injective = n >= 1 && n <= m;
  for (const node of initialGraph.nodes) {
    if (!validVertexIds.has(node.posId) || usedPos.has(node.posId)) {
      injective = false;
      break;
    }
    usedPos.add(node.posId);
  }

  // 6. Etiquetas: colisiones y valores fuera de rango se permiten al editar,
  //    pero bloquean la corrida hasta que X: 0…m-1 y G₀: 0…n-1 sean únicos.
  const collisions = findLabelCollisions(config);
  const invalid = findInvalidLabels(config);
  const duplicateLabels = [...collisions.vertices, ...collisions.nodes];
  const invalidLabels = [
    ...invalid.vertices.map((i) => `${i.label} (rango ${i.range})`),
    ...invalid.nodes.map((i) => `${i.label} (rango ${i.range})`),
  ];
  const collisionsValid = duplicateLabels.length === 0;
  const rangeValid = invalidLabels.length === 0;
  const labelsValid = collisionsValid && rangeValid;

  const checks = [
    {
      id: 'connected',
      label: 'X es finito y conexo',
      passed: connected,
      severity: connected ? 'ok' : 'warn',
      detail: connected ? `m = ${m} vértices conectados` : 'X está desconectado o m < 2',
    },
    {
      id: 'notComplete',
      label: 'X ≠ Kₘ (no completo)',
      passed: notComplete,
      severity: notComplete ? 'ok' : 'warn',
      detail: notComplete
        ? `${croquis.edges.length} < ${maxEdgesX} aristas`
        : 'Si X = Kₘ nunca hay desconexión',
    },
    {
      id: 'params',
      label: 'k ∈ (0,1) y α > 0',
      passed: paramsValid,
      severity: paramsValid ? 'ok' : 'warn',
      detail: `k = ${params.k.toFixed(2)}, α = ${params.alpha.toFixed(2)}`,
    },
    {
      id: 'territories',
      label: 'Cᵢˣ ≠ ∅ (i = 1…c)',
      passed: territoriesValid,
      severity: territoriesValid ? 'ok' : 'warn',
      detail: territoriesValid
        ? 'Todos los colores tienen territorio'
        : `Faltan: ${missingColors.join(', ')}`,
    },
    {
      id: 'injective',
      label: 'p₀ inyectiva (sin choques)',
      passed: injective,
      severity: injective ? 'ok' : 'err',
      detail: injective ? `n = ${n} ≤ m = ${m}` : 'Hay nodos sin posición válida o repetida',
    },
    {
      id: 'labels',
      label: 'Etiquetas únicas (sin colisiones)',
      passed: collisionsValid,
      severity: collisionsValid ? 'ok' : 'err',
      detail: collisionsValid
        ? 'Todas las etiquetas de X y G₀ son distintas'
        : `Etiquetas repetidas: ${duplicateLabels.join(', ')} — resuélvelas para simular`,
    },
    {
      id: 'labelRange',
      label: 'Etiquetas en rango (X: 0…m−1, G₀: 0…n−1)',
      passed: rangeValid,
      severity: rangeValid ? 'ok' : 'err',
      detail: rangeValid
        ? 'Todas las etiquetas son enteros dentro del rango permitido'
        : `Etiquetas no válidas: ${invalidLabels.join(', ')} — usa solo enteros en rango`,
    },
  ];

  return {
    canSimulate: injective && labelsValid && m >= 2 && n >= 1,
    ergodicGuaranteed: checks.every((c) => c.passed),
    checks,
  };
}
