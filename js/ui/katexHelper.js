/**
 * Envoltorio seguro para KaTeX con respaldo limpio en HTML si no hay conexión a internet.
 */
export function mathToHtml(latex, displayMode = false) {
  if (typeof window !== 'undefined' && window.katex) {
    try {
      return window.katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      // Fallback below
    }
  }
  const clean = latex
    .replace(/\\;/g, ' ')
    .replace(/\\circ/g, '∘')
    // π explícitamente upright: evita caer en el π itálico de math mode.
    .replace(/\\mathrm\{\\pi\}/g, 'π')
    .replace(/\\mathrm\{id\}/g, 'id')
    .replace(/\\in/g, '∈')
    .replace(/\\notin/g, '∉')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\pi/g, 'π')
    .replace(/\\to/g, '→')
    .replace(/\\mathbb\{P\}/g, 'P')
    .replace(/\\mathbf\{1\}/g, '1')
    .replace(/_\{([^}]+)\}/g, '<sub>$1</sub>')
    .replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>')
    .replace(/_([a-zA-Z0-9])/g, '<sub>$1</sub>')
    .replace(/\^([a-zA-Z0-9*+-])/g, '<sup>$1</sup>');
  return `<span class="mono-num">${clean}</span>`;
}
