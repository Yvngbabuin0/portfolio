// Genera src/data/mapa.ts a partir de Natural Earth y del censo de EE. UU. (dominio público).
// Solo hace falta para rehacer el mapa. En una carpeta aparte:
//   npm i us-atlas world-atlas topojson-client d3-geo
//   node <portfolio>/scripts/mapa.mjs <esa carpeta> <portfolio>/src/data/mapa.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { place } from './proyeccion.mjs';

const [from, to] = process.argv.slice(2);
const require = createRequire(pathToFileURL(`${from}/package.json`));
const load = (name) => JSON.parse(readFileSync(require.resolve(name), 'utf8'));
const { feature, mesh } = await import(pathToFileURL(require.resolve('topojson-client')));
const d3 = require('d3-geo');

const states = load('us-atlas/states-10m.json');
const world = load('world-atlas/countries-50m.json');
const outside = new Set(['02', '15', '60', '66', '69', '72', '78']);
const lower48 = { ...states.objects.states, geometries: states.objects.states.geometries.filter((g) => !outside.has(g.id)) };

// Estados Unidos queda a la izquierda: el Atlántico es el sitio de las ventanas.
const projection = place(d3);
projection.clipExtent([[-60, -200], [2100, 1200]]);
const path = d3.geoPath(projection);

/** Quita puntos que no se notan a este tamaño. */
const thin = (d, gap) =>
  (d ?? '')
    .split('M')
    .filter(Boolean)
    .map((ring) => {
      const closed = ring.endsWith('Z');
      const points = ring.replace('Z', '').split('L').map((p) => p.split(',').map(Number));
      const kept = points.filter((p, i, all) => {
        if (i === 0 || i === all.length - 1) return (all.last = p), true;
        if (Math.hypot(p[0] - all.last[0], p[1] - all.last[1]) < gap) return false;
        return (all.last = p), true;
      });
      if (closed && kept.length < 4) return '';
      return `M${kept.map((p) => p.map((n) => +n.toFixed(1)).join(' ')).join('L')}${closed ? 'Z' : ''}`;
    })
    .join('');

const near = new Set(['124', '484', '192', '044', '320', '084', '304', '340', '222', '558', '188', '591', '170', '862', '332', '214', '388', '630', '328', '076']);
const neighbours = feature(world, world.objects.countries).features.filter((one) => near.has(one.id));
const f = (n) => +n.toFixed(1);
const stops = [
  ['San Diego', -117.16, 32.72],
  ['Monument Valley', -110.17, 36.98],
  ['Cañon City', -105.24, 38.44],
  ['Kansas City', -94.58, 39.1],
  ['Chicago', -87.63, 41.88],
  ['Mackinaw City', -84.73, 45.78],
  ['Philadelphia', -75.17, 39.95],
  ['New York', -74.0, 40.71],
].map(([name, lon, lat]) => {
  const [x, y] = projection([lon, lat]);
  return { name, x: f(x), y: f(y) };
});

const data = {
  LAND: thin(path(feature(states, lower48).features.length ? { type: 'FeatureCollection', features: feature(states, lower48).features } : null), 1.6),
  NEIGHBOURS: thin(path({ type: 'FeatureCollection', features: neighbours }), 1.6),
  STATES: thin(path(mesh(states, lower48, (a, b) => a !== b)), 2.2),
  COAST: thin(path(mesh(states, lower48, (a, b) => a === b)), 1.6),
};
writeFileSync(
  to,
  `// Generado por scripts/mapa.mjs. Datos: Natural Earth y censo de EE. UU., dominio público.\n` +
    Object.entries(data).map(([k, v]) => `export const ${k} =\n  '${v}';\n`).join('') +
    `\n/** Paradas de la carrera, en coordenadas del dibujo (1600 x 1000). */\nexport const STOPS = ${JSON.stringify(stops, null, 2)};\n`,
);
console.log(Object.entries(data).map(([k, v]) => `${k} ${(v.length / 1024).toFixed(0)}k`).join(', '), stops.map((s) => `${s.name} ${s.x},${s.y}`).join(' | '));
