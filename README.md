# Simulador de Redes Espacio-Temporales — VI CIMM-UNI 2026

Aplicación web modular para configurar, simular y auditar paso a paso la cadena de Markov de **Ergodicidad y convergencia en redes espacio-temporales**.

## Cómo ejecutarlo localmente

Como el proyecto usa **ES Modules nativos** (`type="module"`), los navegadores bloquean las importaciones si se abre `index.html` con doble clic (`file://`). Levanta un servidor local en 5 segundos con cualquiera de estas opciones:

1. **Python (recomendado):**
   ```bash
   cd simulador-cimm-uni
   python -m http.server 8000
   ```
   Luego abre `http://localhost:8000` en tu navegador.

2. **VS Code:** Instala la extensión **Live Server**, haz clic derecho en `index.html` y selecciona *Open with Live Server*.

## Estructura modular

- `index.html`: Maquetación de ambos modos (`1. Configurar Escenario` y `2. Simular y Analizar`).
- `css/theme.css` y `css/layout.css`: Paleta UNI (carmesí/oscuro), tipografía de alto contraste para proyector y grid 16:9.
- `js/math/`: Motor matemático puro (`prng.js`, `permutations.js`, `validator.js`, `engine.js`).
- `js/state/`: Tiendas de estado (`configStore.js`, `playbackStore.js`).
- `js/ui/`: Componentes visuales (`editorCanvas.js`, `simCanvas.js`, `inspectorPanel.js`, `chartsPanel.js`, `katexHelper.js`).
- `assets/uni-map-placeholder.svg`: Mapa estilizado del campus UNI (puedes cargar tu propia imagen desde la interfaz).
- `assets/sample-map-city.svg` y `assets/sample-map-river.svg`: mapas de ejemplo incluidos además del campus UNI.

## Configuración del escenario (atajos de mouse y teclado)

Barra superior del lienzo: el selector `m` (2–40) cambia el número de vértices de `X` y regenera los presets `C_m`, `K_m`, `W_m`, `P_m` y `Gr_{p,q}` (solo cuando `p·q = m`, `p,q ≥ 2`). En la capa `G₀`, el selector `n` (1 ≤ `n` ≤ `m`) coloca `v₀,…,v_{n-1}` sobre `x₀,…,x_{n-1}` y ofrece presets compatibles (`C_n`, `K_n`, `P_n`, vacío, estrella, igual a X). El botón `p₀(vᵢ) = xᵢ` solo renombra etiquetas: no mueve los nodos; se muestra activo mientras las etiquetas coincidan con las de `X`.

| Acción | Atajo |
| --- | --- |
| Añadir vértice/nodo en el vacío (siguiente etiqueta correlativa) | `Ctrl + clic` en el vacío |
| Borrar nodo (con sus aristas), vértice o arista | `Ctrl + clic` sobre él |
| Siguiente color correlativo | `Shift + clic` sobre nodo/vértice |
| Color anterior / siguiente del nodo seleccionado | `←` / `→` |
| Crear arista soltando sobre otro nodo | `Alt + clic y arrastrar` |
| Renombrar etiqueta del nodo/vértice seleccionado | clic + dígitos (Confirmar: `Enter`, Cancelar: `Esc`) |
| Deshacer | `Ctrl + Z` (botón `undo`) |
| Rehacer | `Ctrl + Y`, `Ctrl + Shift + Z` o `Ctrl + X` (botón `redo`) |
| Mover el grafo (el mapa se queda fijo) | botón central del mouse + arrastre, o `Espacio + arrastre` |
| Zoom del grafo / restaurar vista | rueda del mouse · `+` / `-` · `0` |
| Mover el mapa de fondo | botón **Edit Map**: clic izquierdo + arrastre (el grafo queda congelado y semitransparente) |
| Zoom del mapa | rueda en modo **Edit Map**; en modo normal, `Shift + rueda` o `[` / `]` |
| Restaurar mapa | botón **Reset** junto a **Edit Map** (vista UNI original) |
| Reproducir / pausar (modo simulación) | `Espacio` |
| Avanzar / retroceder un paso (±5 con `Shift`) | `→` / `←` |

La tarjeta **COLORACIÓN** tiene dos columnas independientes: **Coloración de X** y **Coloración inicial de G₀**. Ambas ofrecen *Unánime Cᵢ*, *Bipolar* (2 polos), *Tripolar* (3 polos) y *Alternada C₀…C_c*; G₀ añade además *Igual a X*, que copia en cada `vᵢ` el color territorial de la posición `p₀(vᵢ)`. Los selectores de polos son desplegables propios con el identificador `Cₙ`, un cuadrado del color y un chevron (`Cₙ [■] ▽`); se cierran al hacer clic fuera y aplican el color de inmediato. El parámetro `Sesgo territorial α` admite valores de `0.0` a `20.0` (paso `0.1`).

Las colisiones de etiquetas **no se bloquean mientras se edita** (se resaltan en rojo), pero impiden generar la trayectoria hasta que se resuelvan. Las hipótesis teóricas del Teorema 1 incumplidas se muestran como advertencias y **no impiden** simular. Con velocidad `0 pasos/s` no hay reproducción automática: se navega paso a paso con los botones, la barra o el teclado.
