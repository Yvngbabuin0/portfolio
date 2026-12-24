# Portfolio de Jordan Varas

**https://portfolio-jordan-varas.vercel.app**

Un viaje con el scroll. El Stand 「Like You Do」 rompe una barrera de energía dorada y, detrás, una carrera de San
Diego a Nueva York recorre los proyectos: en cada etapa el Stand rasga el mapa y el proyecto se lee dentro de la
grieta. Inspirado en Steel Ball Run, con personajes originales. Español en `/`, inglés en `/en/`.

Cada parada tiene su enlace: `/#sobre-mi`, `/#star-music`, `/#contacto`…

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Abre la web en `http://localhost:4321` |
| `npm run build` | Genera la versión para Vercel |
| `npm run check` | Comprueba los tipos |
| `npm test` | Prueba la lectura de GitHub |
| `npm run test:rust` | Prueba la física de la barrera |
| `npm run build:wasm` | Recompila Rust. Úsalo después de tocar `crates/telon` y guarda el `.wasm` en el commit |

## Dónde está cada cosa

- `src/data/content.ts`: todos los textos en los dos idiomas, proyectos, habilidades, correo y LinkedIn.
- `src/components/Carrera.astro`: la página. `src/styles/carrera.css`: los estilos y los colores de cada etapa.
- `src/scripts/carrera/main.ts`: dirige la escena y los colores del Stand.
- `src/scripts/carrera/viaje.ts`: el recorrido, la cámara y el ritmo de cada parada.
- `src/scripts/carrera/poses.ts`: las poses del Stand. `brazo.ts`: los límites de codos y muñecas.
- `src/scripts/carrera/stand.ts` y `barrera.ts`: el dibujo con WebGL. `crates/telon`: la física de la barrera, en Rust.
- `src/lib/github.ts`: lee los repos públicos. Si GitHub falla, usa `src/data/repos.snapshot.json`.
- `scripts/`: preparan el modelo 3D, el mapa, el relieve y el grabado. Solo hacen falta si cambia el original.

Un repo público nuevo aparece solo en el periódico. Para ocultarlo, añádelo a `HIDDEN_REPOS`.
Con el repo conectado a Vercel, cada push a `main` publica la web.
En Vercel las páginas se regeneran como máximo una vez por hora. `GITHUB_TOKEN` es opcional.

Relieve del mapa: Terrain Tiles (USGS, NASA, NOAA, Gobierno de Canadá). El crédito debe seguir visible.

## Licencia

Código con licencia MIT; textos, diseño y modelo 3D con CC BY 4.0. Lo que es de terceros queda fuera. Detalle en `LICENSE`, que se sirve también en `/licencia.txt` (si cambias uno, cambia el otro).
