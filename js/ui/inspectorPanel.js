import { COLOR_PALETTE } from '../state/configStore.js';
import { cyclesToLatex, transpositionToLatex } from '../math/permutations.js';
import { mathToHtml } from './katexHelper.js';

/**
 * Panel derecho (Pestaña 2): Inspector algebraico y probabilístico del paso t.
 */
export class InspectorPanel {
  constructor(containerEl, onSelectNode) {
    this.container = containerEl;
    this.onSelectNode = onSelectNode;
  }

  render(engine, playbackState) {
    if (!engine) return;
    const frame = engine.getFrame(playbackState.currentStep);
    const t = frame.t;

    if (t === 0) {
      this.container.innerHTML = `
        <div class="inspector-section">
          <h4>Estado Inicial (t = 0)</h4>
          <p style="color: var(--text-secondary); font-size: 14px;">
            En ${mathToHtml('t = 0')} se muestra la configuración inicial ${mathToHtml('G_0')} sobre el croquis ${mathToHtml('X')}.
            Avanza al paso ${mathToHtml('t = 1')} (o activa <strong>Micro-pasos</strong>) para auditar las transposiciones ${mathToHtml('\\sigma_{i,t}')}, la composición ${mathToHtml('\\sigma_t')} y los cálculos de probabilidad de conexión, desconexión y coloración.
          </p>
        </div>
      `;
      return;
    }

    const { displacement, updates } = frame;
    const m = engine.m;
    const n = engine.n;

    // 1. Transposiciones individuales
    const transpChips = displacement.rawChoices
      .map((ch) => {
        const latex = `\\sigma_{${ch.nodeId},${t}} = ${transpositionToLatex([ch.originIdx, ch.destIdx])}`;
        return `
          <div class="transp-chip">
            <span>${mathToHtml(latex)}</span>
            <span style="font-size:12px; color:var(--text-muted)">v<sub>${ch.nodeId}</sub></span>
          </div>
        `;
      })
      .join('');

    const composedLatex = `\\sigma_{${t}} = \\sigma_{${n - 1},${t}} \\circ \\dots \\circ \\sigma_{0,${t}} = ${cyclesToLatex(displacement.cycles)} \\in S_{${m}}`;

    const mappingChips = displacement.nodeMapping
      .map((mp) => {
        const moved = mp.beforeIdx !== mp.afterIdx;
        return `
          <div class="transp-chip" style="${moved ? 'border-color: rgba(56,189,248,0.45);' : ''}">
            <span>${mathToHtml(`v_{${mp.nodeId}}: x_{${mp.beforeIdx}} \\to x_{${mp.afterIdx}}`)}</span>
          </div>
        `;
      })
      .join('');

    // 2. Eventos de aristas (conexión / desconexión)
    let edgesHtml = '';
    if (updates.edgeEvents.length === 0) {
      edgesHtml = `<p style="color:var(--text-muted); font-size:13px;">Ningún par cumplió condición de conexión o desconexión en este paso.</p>`;
    } else {
      edgesHtml = updates.edgeEvents
        .map((ev) => {
          if (ev.type === 'connect_try') {
            const badge =
              ev.outcome === 'added'
                ? `<span class="badge-event badge-added">Se conectó</span>`
                : `<span class="badge-event badge-kept">No conectó</span>`;
            const eq = `\\mathbb{P}[\\{v_{${ev.u}},v_{${ev.v}}\\} \\in E(G_{${t}}^{+})] = ${ev.prob.toFixed(3)}`;
            return `<div class="event-row"><span>${mathToHtml(eq)}</span>${badge}</div>`;
          } else {
            const badge =
              ev.outcome === 'removed'
                ? `<span class="badge-event badge-removed">Se desconectó</span>`
                : `<span class="badge-event badge-kept">Mantuvo enlace</span>`;
            const eq = `\\mathbb{P}_{\\text{mantener}}(\\{v_{${ev.u}},v_{${ev.v}}\\}) = ${ev.probKeep.toFixed(3)}`;
            return `<div class="event-row"><span>${mathToHtml(eq)}</span>${badge}</div>`;
          }
        })
        .join('');
    }

    // 3. Coloración del nodo seleccionado
    const selId = Math.min(playbackState.selectedNodeId, n - 1);
    const detail = updates.nodeColorDetails[selId];
    const nodeOptions = Array.from({ length: n }, (_, i) => {
      const sel = i === selId ? 'selected' : '';
      return `<option value="${i}" ${sel}>Nodo v${i}</option>`;
    }).join('');

    const weightsRows = detail.weights
      .map((w, colIdx) => {
        const colInfo = COLOR_PALETTE[colIdx] || COLOR_PALETTE[0];
        const prob = detail.probs[colIdx];
        const terrNote = detail.territoryTerms[colIdx] > 0 ? ` + ${engine.alpha.toFixed(2)} (\\alpha)` : '';
        const wLatex = `w_{${colIdx}}^{${t}}(v_{${selId}}) = ${detail.socialTerms[colIdx].toFixed(2)}${terrNote} = ${w.toFixed(2)}`;
        const pLatex = `\\mathbb{P}(C_{${colIdx}}) = ${(prob * 100).toFixed(1)}\\%`;
        const isChosen = detail.newColor === colIdx;
        return `
          <div class="event-row" style="${isChosen ? 'border-color: var(--accent-uni-bright); background: rgba(155,28,46,0.16);' : ''}">
            <span style="display:flex;align-items:center;gap:7px;">
              <span class="swatch-dot" style="background:${colInfo.hex}"></span>
              ${mathToHtml(wLatex)}
            </span>
            <span style="font-weight:700;">${mathToHtml(pLatex)} ${isChosen ? '✓' : ''}</span>
          </div>
        `;
      })
      .join('');

    const chosenColor = COLOR_PALETTE[detail.newColor] || COLOR_PALETTE[0];

    this.container.innerHTML = `
      <div class="inspector-section">
        <h4>1. Desplazamiento ${mathToHtml(`(${t - 1})^+ \\to ${t}^-`)}</h4>
        <div style="font-size:13px; color:var(--text-secondary);">Transposiciones individuales propuestas por cada nodo:</div>
        <div class="transp-grid">${transpChips}</div>
        <div style="font-size:13px; color:var(--text-secondary); margin-top:4px;">Composición ordenada (ciclos disjuntos):</div>
        <div class="math-block">${mathToHtml(composedLatex, true)}</div>
        <div style="font-size:13px; color:var(--text-secondary);">Mapeo de posiciones ${mathToHtml(`p_{${t}} = \\sigma_{${t}} \\circ p_{${t - 1}}`)}:</div>
        <div class="mapping-grid">${mappingChips}</div>
      </div>

      <div class="inspector-section">
        <h4>2. Actualización de Aristas ${mathToHtml(`${t}^- \\to ${t}^+`)}</h4>
        <div class="event-list">${edgesHtml}</div>
      </div>

      <div class="inspector-section">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <h4 style="border:none; padding:0; margin:0;">3. Coloración y Pesos ${mathToHtml(`w_i^{${t}}(v)`)}</h4>
          <select id="inspector-node-select" style="padding:4px 8px; font-size:13px;">${nodeOptions}</select>
        </div>
        <div style="font-size:13px; color:var(--text-secondary);">
          Posición: ${mathToHtml(`p_{${t}}(v_{${selId}}) = x_{${detail.posIdx}}`)} (territorio ${mathToHtml(`C_{${detail.territoryColor}}^X`)}) ·
          Grado previo: ${mathToHtml(`d_{${t}}^-(v_{${selId}}) = ${detail.degMinus}`)} ·
          ${mathToHtml(`k = ${engine.k.toFixed(2)}`)}
        </div>
        <div class="event-list" style="max-height:none;">${weightsRows}</div>
        <div style="font-size:13px; color:var(--text-primary); display:flex; align-items:center; gap:6px;">
          Resultado sorteado: ${mathToHtml(`v_{${selId}} \\in C_{${detail.newColor}}^{${t}^+}`)}
          <span class="swatch-dot" style="background:${chosenColor.hex}"></span>
          <strong>${chosenColor.name}</strong>
        </div>
      </div>
    `;

    const selEl = this.container.querySelector('#inspector-node-select');
    if (selEl) {
      selEl.addEventListener('change', (e) => {
        if (this.onSelectNode) this.onSelectNode(Number(e.target.value));
      });
    }
  }
}
