# Spatio-Temporal Network Simulator — VI CIMM-UNI 2026

**Technical Architecture & Implementation Reference (for OpenCode / AI Agents)**

## 1. Project Overview

This project is a zero-build, modular web application built with **HTML5, CSS3, and Vanilla JavaScript (ES Modules)**[cite: 7]. It simulates, visualizes, and audits a discrete-time Markov Chain modeling opinion/color contagion and dynamic link evolution over a fixed spatial map (*"Ergodicidad y convergencia en redes espacio-temporales"* — VI CIMM-UNI 2026)[cite: 1, 7, 23].

### External Dependencies (Loaded via CDN in `index.html`)

* **KaTeX (`0.16.11`)**: Renders algebraic expressions ($\sigma_{i,t}$, $\sigma_t$, $w_i^t(v)$, $G_t^-$) in the Step Inspector[cite: 18, 23]. Includes a pure-HTML fallback in `js/ui/katexHelper.js` if offline[cite: 21].
* **Apache ECharts (`5.5.1`)**: Renders interactive time-series charts with zoom, pan, click-to-seek, and a synchronized vertical playhead[cite: 17, 23]. Includes an HTML5 Canvas 2D fallback in `js/ui/chartsPanel.js` if offline[cite: 17].
* **Google Fonts**: `Inter` (UI labels, high-contrast projector readability) and `JetBrains Mono` (`tabular-nums` for counters and probabilities)[cite: 10, 23].

---

## 2. Directory Tree & Module Responsibilities

```text
simulador-cimm-uni/
├── index.html                  # Main 16:9 shell: Mode 1 (Editor) & Mode 2 (Simulation/Analysis)
├── README.md                   # Quickstart local server instructions (python -m http.server)
├── assets/
│   └── uni-map-placeholder.svg # Stylized UNI campus vector background (600x460 viewBox)
├── css/
│   ├── theme.css               # CSS custom properties (UNI crimson/dark palette), typography, buttons
│   └── layout.css              # 2-mode grid layouts, SVG canvas wrappers, playback bar, inspector cards
└── js/
    ├── main.js                 # App entry point: wires DOM events, stores, and UI views + keyboard shortcuts
    ├── math/
    │   ├── prng.js             # Deterministic Mulberry32 seeded PRNG (`SeededRNG`)
    │   ├── permutations.js     # Symmetric group S_m transposition composition & disjoint cycle decomposition
    │   ├── validator.js        # Real-time Theorem 1 hypothesis checker (BFS connectivity, X != K_m, etc.)
    │   └── engine.js           # Pure mathematical Markov Chain engine & trajectory frame generator
    ├── state/
    │   ├── configStore.js      # Reactive store for croquis X, initial graph G_0, presets, and parameters
    │   └── playbackStore.js    # Reactive store for video-like playback (t, subPhase, fps, micro-steps, diff)
    └── ui/
        ├── katexHelper.js      # Safe KaTeX rendering wrapper with offline HTML fallback
        ├── editorCanvas.js     # Interactive SVG editor for X (vertices/edges/territories) & G_0 (nodes/edges/positions)
        ├── simCanvas.js        # SVG trajectory renderer supporting t^-, t^+, Croquis view, and visual diffs
        ├── chartsPanel.js      # Synchronized ECharts plots (|E(G_t)|, color freqs) + empirical π* estimator
        └── inspectorPanel.js   # Step-by-step KaTeX algebraic & probabilistic auditor for frame t

```[cite: 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24]

---

## 3. Exact Mathematical Specification (`js/math/`)

The system models two coupled layers:

1. **Static Spatial Croquis $X = (V(X), E(X))$**: Simple undirected graph with $m = |V(X)|$ vertices and a fixed territorial partition $\{C_i^X\}_{i=0}^c$ (where $C_0$ is the neutral class)[cite: 1, 12, 14].
2. **Dynamic Social Graph $G_t = (V(G), E(G_t))$**: $n = |V(G)| \le m$ labeled nodes with an **injective** position map $p_t: V(G) \to V(X)$ (zero spatial collisions) and dynamic color partition $\{C_i^t\}_{i=0}^c$[cite: 1, 14, 26].
3. **Parameters**: Neutrality $k \in [0, 1]$ (theoretically $k \in (0, 1)$), territorial bias $\alpha \ge 0$ (theoretically $\alpha > 0$), total steps $T$, and integer PRNG seed[cite: 1, 12, 23].

Each discrete step $(t-1)^+ \to t^+$ is strictly divided into **two synchronous sub-phases**[cite: 1, 26]:

### Sub-Phase A: Spatial Displacement $(t-1)^+ \to t^-$ (`engine.js` & `permutations.js`)

1. **Independent Target Sampling**: Iterating through nodes $i = 0, \dots, n-1$ in canonical order using **previous positions** $p_{t-1}(v_i)$ (never *in-place*), each node uniformly samples a destination vertex $x_j \in N_X(p_{t-1}(v_i)) \cup \{p_{t-1}(v_i)\}$ and defines the transposition $\sigma_{i,t} = (p_{t-1}(v_i)\; x_j) \in S_m$[cite: 13, 15, 26].
2. **Ordered Permutation Composition**: Compose right-to-left:
   $\sigma_t = \sigma_{n-1,t} \circ \dots \circ \sigma_{1,t} \circ \sigma_{0,t} \in S_m$   
3. **Left Group Action**: Update all node positions simultaneously via $p_t(v_i) = \sigma_t(p_{t-1}(v_i))$[cite: 13, 26]. Because $\sigma_t$ is a bijection on $V(X)$ and $p_{t-1}$ is injective, $p_t$ is guaranteed injective[cite: 26].
4. **Intermediate Snapshot ($G_t^-$ / `stateMinus`)**: Stores updated positions $p_t$, while preserving $E(G_t^-) = E(G_{t-1}^+)$ and $C_i^{t^-} = C_i^{(t-1)^+}$[cite: 13].

### Sub-Phase B: Synchronous Graph & Color Update $t^- \to t^+$ (`engine.js`)

All degrees $d_t^-(v)$ and neighborhoods $N_G^{t^-}(v)$ are frozen and measured on **$G_t^-$**[cite: 13, 26]:

1. **Edge Creation & Deletion** (evaluated over all unordered pairs $\{v_i, v_j\}$ with $i < j$)[cite: 13, 26]:
   * **Connect**: If $\{v_i, v_j\} \notin E(G_t^-)$ AND $\{p_t(v_i), p_t(v_j)\} \in E(X)$:
     $$\mathbb{P}[\{v_i, v_j\} \in E(G_t^+)] = \frac{(d_t^-(v_i) + 1)(d_t^-(v_j) + 1)}{(n + 1)^2}$$[cite: 1, 13]
   * **Keep / Disconnect**: If $\{v_i, v_j\} \in E(G_t^-)$ AND $\{p_t(v_i), p_t(v_j)\} \notin E(X)$:
     $$\mathbb{P}[\{v_i, v_j\} \in E(G_t^+)] = 1 - \frac{d_t^-(v_i)\, d_t^-(v_j)}{n^2}$$[cite: 1, 13]
   * **Unchanged**: Non-edges whose endpoints are non-adjacent in $X$ stay disconnected ($p=0$); existing edges whose endpoints remain adjacent in $X$ stay connected ($p=1$)[cite: 13].
2. **Node Coloring** (evaluated synchronously for each $v \in V(G)$ using $G_t^-$ neighbors and colors)[cite: 13, 26]:
   * **Color Weight** for $i \in \{0, \dots, c\}$:
     $$w_i^t(v) = \begin{cases} \dfrac{|N_G^{t^-}(v) \cap C_i^{t^-}|}{d_t^-(v)} + \alpha\,\mathbf{1}_{\{p_t(v) \in C_i^X\}} & \text{if } d_t^-(v) > 0 \\[8pt] \alpha\,\mathbf{1}_{\{p_t(v) \in C_i^X\}} & \text{if } d_t^-(v) = 0 \end{cases}$$[cite: 13]
   * **Transition Probability**: Let $W(v) = \sum_{j=0}^c w_j^t(v)$.
     $$\mathbb{P}[v \in C_i^{t^+}] = \begin{cases} k \cdot \mathbf{1}_{\{i=0\}} + (1 - k)\dfrac{w_i^t(v)}{W(v)} & \text{if } W(v) > 0 \\[8pt] k \cdot \mathbf{1}_{\{i=0\}} + \dfrac{1 - k}{c + 1} & \text{if } W(v) = 0 \end{cases}$$[cite: 13]
3. **Consolidated Snapshot ($G_t^+$ / `statePlus`)**: Final state for step $t$ ($G_t^+ = G_t$)[cite: 13].

### Theorem 1 Ergodicity Validator (`validator.js`)

Real-time checks executed on `configStore` updates:

1. $X$ is finite ($m \ge 2$) and connected (via BFS)[cite: 14].
2. $X \neq K_m$ ($|E(X)| < \binom{m}{2}$)[cite: 14].
3. $k \in (0, 1)$ and $\alpha > 0$[cite: 14].
4. Every non-neutral territory is non-empty: $C_i^X \neq \emptyset$ for all $i \in \{1, \dots, c\}$[cite: 14].
5. $p_0$ is injective ($1 \le n \le m$ and no two nodes share a vertex in $V(X)$) — *hard requirement to enable simulation*[cite: 14].

---

## 4. Data Structures & State Contracts

### `ConfigStore` (`js/state/configStore.js`)

```js
{
  croquis: {
    vertices: [{ id: 0, x: 300, y: 75, territoryColor: 0 }, ...], // 600x460 SVG space
    edges: [[0, 1], [1, 2], ...]
  },
  initialGraph: {
    nodes: [{ id: 0, posId: 0, color: 0 }, ...],
    edges: [[0, 1], ...]
  },
  params: { numColors: 3, k: 0.5, alpha: 1.0, totalSteps: 200, seed: 2026 },
  ui: { showMapBg: true, mapOpacity: 0.45, customMapDataUrl: null }
}

```[cite: 12]

### Precomputed Trajectory Frame (`SimulationEngine.frames[t]`)

`SimulationEngine` precomputes the entire trajectory `[0..T]` upfront (and supports incremental extension via `engine.runSteps(100)`)[cite: 13, 24]:

```js
{
  t: 14,
  displacement: {
    transpositions: [[0, 1], [1, 2], ...], // Raw [originIdx, destIdx] per node
    rawChoices: [{ nodeId, originIdx, destIdx }, ...],
    perm: [1, 2, 0, ...],                  // Bijection array on 0..m-1
    cycles: [[0, 1, 2]],                   // Disjoint cycles of length >= 2
    nodeMapping: [{ nodeId, beforeIdx, afterIdx }, ...]
  },
  stateMinus: { positions: [...], colors: [...], edges: [...] },
  updates: {
    edgeEvents: [{ u, v, type: 'connect_try'|'disconnect_try', prob, probKeep, outcome }, ...],
    addedEdges: [[u, v], ...],
    removedEdges: [[u, v], ...],
    candidateAdd: [[u, v], ...],
    candidateRemove: [[u, v], ...],
    nodeColorDetails: [{ nodeId, prevColor, newColor, degMinus, posIdx, territoryColor, socialTerms, territoryTerms, weights, weightSum, probs }, ...]
  },
  statePlus: { positions: [...], colors: [...], edges: [...] },
  metrics: { edgeCount: 4, colorCounts: [3, 2, 1], colorFreqs: [0.5, 0.3333, 0.1667] }
}

```[cite: 13]

### `PlaybackStore` (`js/state/playbackStore.js`)

```js
{
  currentStep: 0,          // Integer in [0, maxStep]
  maxStep: 200,
  subPhase: 'plus',        // 'minus' (t^-) | 'plus' (t^+)
  isPlaying: false,
  stepsPerSec: 2,          // 0.5 | 1 | 2 | 5 | 10
  microStepMode: false,    // If true, +1 / Play steps through t^- then t^+
  showDiff: true,          // Highlights added/removed/candidate edges
  viewLayer: 'graph',      // 'graph' | 'croquis'
  activeTab: 'charts',     // 'charts' | 'inspector'
  selectedNodeId: 0        // Node audited in Inspector section 3
}

```[cite: 11]

---

## 5. UI Architecture & User Workflows

### Mode 1: Scenario Editor (`#view-editor`, `editorCanvas.js`)

* **Layer Toggle**: Switch between editing **Croquis $X$** and **Initial Graph $G_0$**[cite: 20, 23].
* **Interactive Tools**: `move` (drag vertices in $X$, or drag nodes in $G_0$ onto target $x_j$ to reassign $p_0$), `addNode`, `edge` (2-click toggle), `paint` (assign $C_i^X$ or $C_i^0$), and `delete`[cite: 20, 23].
* **Quick Actions**: Presets (`c6_uni`, `p6`, `grid2x3`, `wheel6`), one-click **`p₀(vᵢ) = xᵢ` (Identity Positions)**, $G_0$ topology generators (Empty, $K_n$, Star, Cycle, Same as $X$), $G_0$ color presets, and custom background image upload[cite: 12, 23].

### Mode 2: Simulation & Analysis (`#view-simulation`)

* **Left Panel (`simCanvas.js` + Transport Controls)**:
  * Renders outer territorial ring ($C_i^X$), radial pill badge (`x_j`), inner dynamic node ($C_i^t$), and graph edges[cite: 19].
  * Video-style scrubber (`0..T`), transport buttons (`|◀`, `« -5`, `‹ -1`, `▶/❚❚`, `+1 ›`, `+5 »`, `▶|`), `+100 pasos` extension button, sub-phase toggle (`t⁻` vs `t⁺`), `Micro-pasos` checkbox, and `Diff` overlay[cite: 19, 23, 24].
  * Keyboard shortcuts: `Space` (play/pause), `ArrowLeft` / `ArrowRight` (±1 step, hold `Shift` for ±5)[cite: 24].
* **Right Panel (Tabbed)**:
  * **Tab 1 — `Gráficas de Evolución` (`chartsPanel.js`)**: Two ECharts time-series plots (`|E(G_t)|` with integer Y-axis, and color frequencies in `[0, 1]`) with zoom, click-to-seek, vertical dashed playhead at `currentStep`, and an empirical $\pi^*$ card averaging frames from `burnInStart = floor((T+1)/2)` to `T`[cite: 13, 17].
  * **Tab 2 — `Inspector de Paso t` (`inspectorPanel.js`)**: Displays KaTeX-rendered $\sigma_{i,t}$, disjoint cycle decomposition of $\sigma_t$, position mappings $v_i: x_{\text{before}} \to x_{\text{after}}$, evaluated edge transition probabilities, and full weight/probability breakdown $w_i^t(v)$ for the clicked node[cite: 18, 24].

---

## 6. How to Run Locally

Because ES Modules (`type="module"`) are blocked over `file://` due to browser CORS policies, serve the directory with any static HTTP server[cite: 7]:

```bash
cd simulador-cimm-uni
python -m http.server 8000

Open http://localhost:8000


