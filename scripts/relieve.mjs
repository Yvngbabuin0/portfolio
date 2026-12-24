// Dibuja public/img/relieve.webp: las luces y sombras del relieve real de Norteamérica, en gris.
// El color lo pone la web, que cambia con cada etapa: gris medio lo deja igual.
// Solo hace falta para rehacer el mapa. Usa la misma carpeta aparte que scripts/mapa.mjs:
//   node scripts/relieve.mjs <esa carpeta>
// Alturas: Terrain Tiles en AWS (USGS 3DEP, SRTM y GMTED2010, NOAA ETOPO1, Canadá CDEM).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { place } from './proyeccion.mjs';

const from = process.argv[2];
const d3 = createRequire(pathToFileURL(`${from}/package.json`))('d3-geo');
const projection = place(d3);

// El dibujo mide 1600 x 1000; la imagen sobra 150 por arriba y por abajo para el móvil.
const W = 2400;
const K = W / 1600;
const TOP = 150;
const H = Math.round((1000 + TOP * 2) * K);
const ZOOM = 5;
const N = 2 ** ZOOM * 256;

// 1. Dónde cae cada punto en la cuadrícula de teselas.
const mx = new Float32Array(W * H);
const my = new Float32Array(W * H);
const needed = new Set();
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const [lon, lat] = projection.invert([x / K, y / K - TOP]);
    const s = Math.sin((lat * Math.PI) / 180);
    const u = ((lon + 180) / 360) * N;
    const v = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N;
    mx[y * W + x] = u;
    my[y * W + x] = v;
    needed.add(`${Math.floor(u / 256)}/${Math.floor(v / 256)}`);
  }
console.log('teselas', needed.size);
if (process.argv[3] === 'contar') process.exit();

// 2. Descarga, de ocho en ocho, y guarda copia.
const cache = `${from}/teselas`;
mkdirSync(cache, { recursive: true });
const tiles = new Map();
const queue = [...needed];
let bytes = 0;
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let id = queue.pop(); id; id = queue.pop()) {
      const file = `${cache}/${id.replace('/', '-')}.png`;
      if (!existsSync(file)) {
        const answer = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${id}.png`);
        if (!answer.ok) throw new Error(`${id}: ${answer.status}`);
        writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
      }
      const png = readFileSync(file);
      bytes += png.length;
      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const heights = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) {
        const p = i * info.channels;
        heights[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
      }
      tiles.set(id, heights);
    }
  }),
);
console.log('MB', (bytes / 1e6).toFixed(1));

const pixel = (u, v) => tiles.get(`${u >> 8}/${v >> 8}`)?.[(v & 255) * 256 + (u & 255)] ?? 0;
const h = new Float32Array(W * H);
for (let i = 0; i < h.length; i++) {
  const u = mx[i] - 0.5;
  const v = my[i] - 0.5;
  const a = Math.floor(u);
  const b = Math.floor(v);
  const s = u - a;
  const t = v - b;
  h[i] = (pixel(a, b) * (1 - s) + pixel(a + 1, b) * s) * (1 - t) + (pixel(a, b + 1) * (1 - s) + pixel(a + 1, b + 1) * s) * t;
}

// Los Grandes Lagos traen la altura del fondo: aquí se les devuelve el agua.
const LAKES = [
  [-92.3, -84.3, 46.3, 49.1, 183.5],
  [-88.2, -80.6, 41.5, 46.4, 176.5],
  [-80.6, -79.6, 44.4, 46, 176.5],
  [-83.6, -78.8, 41.3, 42.95, 174.5],
  [-79.9, -76, 43.1, 44.3, 75.2],
];
const lake = new Float32Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const [lon, lat] = projection.invert([x / K, y / K - TOP]);
    const i = y * W + x;
    for (const [w, e, s, n, level] of LAKES) if (lon > w && lon < e && lat > s && lat < n && h[i] < level) lake[i] = level;
  }

/** Desenfoque de caja, tres veces: casi gaussiano y rápido. */
function blur(source, r) {
  let a = Float32Array.from(source);
  let b = new Float32Array(a.length);
  const pass = (from, to, n, m, step, jump) => {
    for (let j = 0; j < m; j++) {
      const o = j * jump;
      const at = (i) => from[o + Math.min(Math.max(i, 0), n - 1) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        to[o + i * step] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
  };
  for (let i = 0; i < 3; i++) {
    pass(a, b, W, H, 1, W);
    pass(b, a, H, W, W, 1);
  }
  return a;
}

// 3. Luz. El relieve se exagera, menos cuanto más alto, para que las llanuras también cuenten.
const lift = Float32Array.from(h, (depth, i) => {
  const m = lake[i] || depth;
  return m >= 0 ? Math.pow(m, 0.82) * 0.072 : -Math.pow(-m, 0.8) * 0.034;
});
const wide = blur(lift, 5);
const broad = blur(lift, 26);
const sun = [-0.62, -0.58, 0.53];
const SUN = Math.hypot(...sun);
const flat = Math.hypot(sun[0], sun[1]);
const [dx, dy, climb] = [sun[0] / flat, sun[1] / flat, sun[2] / flat];

const flatLight = sun[2] / SUN;
const out = Buffer.alloc(W * H);
let seed = 11;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const l = i - (x > 0);
    const r = i + (x < W - 1);
    const u = i - (y > 0 ? W : 0);
    const d = i + (y < H - 1 ? W : 0);
    const gx = (lift[r] - lift[l]) * 0.5 * 0.45 + (wide[r] - wide[l]) * 0.5 * 1.1;
    const gy = (lift[d] - lift[u]) * 0.5 * 0.45 + (wide[d] - wide[u]) * 0.5 * 1.1;
    const lambert = Math.max((-gx * sun[0] - gy * sun[1] + sun[2]) / (Math.hypot(gx, gy, 1) * SUN), 0);
    // Sombra proyectada: camina hacia el sol y mira si algo lo tapa.
    let hidden = 0;
    for (let s = 2; s < 46; s += 2) {
      const a = Math.round(x + dx * s);
      const b = Math.round(y + dy * s);
      if (a < 0 || b < 0 || a >= W || b >= H) break;
      hidden = Math.max(hidden, lift[b * W + a] - lift[i] - s * climb * 0.5);
    }
    const shade = 1 - 0.62 * Math.min(hidden / 2.4, 1);
    const cavity = Math.min(Math.max(1 + (lift[i] - broad[i]) * 0.045, 0.55), 1.3);
    const sea = lake[i] > 0 || h[i] < 0;
    const grain = (random() - 0.5) * 0.004;
    let tone = 0.5 * Math.pow((lambert * shade) / flatLight, sea ? 0.36 : 0.56) * (0.5 + 0.5 * cavity);
    if (sea) tone *= 1.04 - 0.5 * Math.min((lake[i] ? 60 : -h[i]) / 5200, 1) ** 0.5;
    else tone += Math.min(Math.max(h[i] - 1500, 0) / 2600, 1) * 0.07;
    out[i] = Math.round(255 * Math.min(Math.max(tone + grain, 0.17), 0.84));
  }
const picture = sharp(out, { raw: { width: W, height: H, channels: 1 } });
const info = await picture.webp({ quality: 78, effort: 5 }).toFile('public/img/relieve.webp');
console.log(info.width, info.height, `${(info.size / 1024).toFixed(0)} kB`);
