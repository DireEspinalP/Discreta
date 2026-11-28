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
