// Convierte el modelo del Stand (un .glb enorme, con cuatro figuras y sin huesos) en lo que usa la web:
//   public/modelo/stand.bin          malla con pesos de huesos y oclusión, comprimida con gzip
//   public/modelo/stand-ligero.bin   la misma con menos triángulos, para móviles
//   public/modelo/{color,relieve}.avif
//   public/modelo/frente.avif        cabeza y hombros vistos de frente, redibujados para el primer plano
// Solo hace falta al cambiar el modelo. En una carpeta aparte: npm i meshoptimizer
//   node scripts/modelo.mjs <modelo.glb> <esa carpeta>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { flatten, redraw } from './nitido.mjs';
import { BELLY, FINGERS, HEAD, HINGE, JOINTS, LAST, LEGS, THUMB, TOES, toScene, WAIST } from './esqueleto.mjs';
import { reshape, SHAPED } from './talla.mjs';
import { drape } from './telas.mjs';

const [file, tools] = process.argv.slice(2);
const { MeshoptSimplifier, MeshoptEncoder } = await import(pathToFileURL(createRequire(pathToFileURL(`${tools}/package.json`)).resolve('meshoptimizer')));
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

const glb = readFileSync(file);
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
const body = glb.subarray(28 + glb.readUInt32LE(12));
const view = (i) => {
  const v = json.bufferViews[i];
  return body.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
};
const read = (i, Kind, n) => {
  const a = json.accessors[i];
  const from = view(a.bufferView).subarray(a.byteOffset ?? 0);
  return new Kind(from.buffer.slice(from.byteOffset, from.byteOffset + a.count * n * 4));
};
const part = json.meshes[0].primitives[0];
const P = read(part.attributes.POSITION, Float32Array, 3);
const N = read(part.attributes.NORMAL, Float32Array, 3);
const U = read(part.attributes.TEXCOORD_0, Float32Array, 2);
const all = read(part.indices, Uint32Array, 1);

// 1. Solo la primera figura, puesta de pie y a la escala de la escena.
const RIGHT = -0.267;
const index = all.filter((_, i) => P[all[i - (i % 3)] * 3] < RIGHT);
const map = new Map();
const pos = [], nor = [], tex = [];
const own = index.map((i) => {
  if (!map.has(i)) {
    map.set(i, map.size);
    pos.push(...toScene(P[i * 3], -P[i * 3 + 2], P[i * 3 + 1]));
    nor.push(N[i * 3], -N[i * 3 + 2], N[i * 3 + 1]);
    tex.push(U[i * 2], U[i * 2 + 1]);
  }
  return map.get(i);
});
const position = new Float32Array(pos);
const total = pos.length / 3;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// 2. Las islas de textura de esta figura ocupan el 13 % del atlas: se juntan en uno pequeño.
const T = 4096;
const WIDE = 2048;
const PAD = 5;
const chief = Int32Array.from({ length: total }, (_, i) => i);
const find = (i) => {
  while (chief[i] !== i) i = chief[i] = chief[chief[i]];
  return i;
};
for (let t = 0; t < own.length; t += 3) {
  chief[find(own[t])] = find(own[t + 1]);
  chief[find(own[t + 1])] = find(own[t + 2]);
}
const isles = new Map();
for (let i = 0; i < total; i++) {
  const root = find(i);
  const [x, y] = [tex[i * 2] * T, tex[i * 2 + 1] * T];
  const b = isles.get(root) ?? { x0: 1e9, y0: 1e9, x1: 0, y1: 0 };
  isles.set(root, { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) });
}
const list = [...isles.values()].map((b) => Object.assign(b, { left: Math.floor(b.x0) - PAD, top: Math.floor(b.y0) - PAD, w: Math.ceil(b.x1) - Math.floor(b.x0) + PAD * 2, h: Math.ceil(b.y1) - Math.floor(b.y0) + PAD * 2 }));
list.sort((a, b) => b.h - a.h);
// Cada isla cae en el hueco más bajo del perfil.
const sky = new Int32Array(WIDE / 4);
for (const b of list) {
  const need = Math.ceil(b.w / 4);
  let best = 1e9;
  let spot = 0;
  for (let c = 0; c + need <= sky.length; c++) {
    let top = 0;
    for (let k = 0; k < need && top < best; k++) top = Math.max(top, sky[c + k]);
    if (top < best) (best = top), (spot = c);
  }
  b.x = spot * 4;
  b.y = best;
  sky.fill(best + b.h, spot, spot + need);
}
const TALL = Math.ceil(Math.max(...sky) / 256) * 256;
console.log('islas', list.length, 'atlas', WIDE, 'x', TALL);
const uv = new Float32Array(total * 2);
for (let i = 0; i < total; i++) {
  const b = isles.get(find(i));
  uv[i * 2] = (tex[i * 2] * T - b.left + b.x) / WIDE;
  uv[i * 2 + 1] = (tex[i * 2 + 1] * T - b.top + b.y) / TALL;
}

// 3. Oclusión: cuánto cielo ve cada punto, lanzando rayos contra la figura entera.
const RAYS = 64;
const REACH = 0.4;
const tris = own.length / 3;
const order = Uint32Array.from({ length: tris }, (_, i) => i);
const middle = new Float32Array(tris * 3);
for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) middle[t * 3 + k] = (position[own[t * 3] * 3 + k] + position[own[t * 3 + 1] * 3 + k] + position[own[t * 3 + 2] * 3 + k]) / 3;
const boxes = [];
const nodes = [];
const grow = (from, to) => {
  const me = nodes.length;
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = from; i < to; i++)
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) {
        const v = position[own[order[i] * 3 + c] * 3 + k];
        box[k] = Math.min(box[k], v);
        box[k + 3] = Math.max(box[k + 3], v);
      }
  boxes.push(...box);
  nodes.push([from, to, 0]);
  if (to - from > 6) {
    const size = [0, 1, 2].map((k) => box[k + 3] - box[k]);
    const axis = size.indexOf(Math.max(...size));
    order.subarray(from, to).sort((x, y) => middle[x * 3 + axis] - middle[y * 3 + axis]);
    const half = (from + to) >> 1;
    grow(from, half);
    nodes[me][2] = nodes.length;
    grow(half, to);
  }
  return me;
};
grow(0, tris);
const tree = Float64Array.from(boxes);
const plan = Uint32Array.from(nodes.flat());
const stack = new Uint32Array(64);
/** Distancia al primer triángulo, o REACH si no hay ninguno cerca. */
const hit = (ox, oy, oz, dx, dy, dz) => {
  let best = REACH;
  let n = 1;
  stack[0] = 0;
  const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
  while (n) {
    const me = stack[--n];
    const b = me * 6;
    const x0 = (tree[b] - ox) * ix, x1 = (tree[b + 3] - ox) * ix;
    const y0 = (tree[b + 1] - oy) * iy, y1 = (tree[b + 4] - oy) * iy;
    const z0 = (tree[b + 2] - oz) * iz, z1 = (tree[b + 5] - oz) * iz;
    const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
    if (near > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best)) continue;
    const right = plan[me * 3 + 2];
    if (right) {
      stack[n++] = me + 1;
      stack[n++] = right;
      continue;
    }
    for (let i = plan[me * 3]; i < plan[me * 3 + 1]; i++) {
      const t = order[i] * 3;
      const [a, b2, c] = [own[t] * 3, own[t + 1] * 3, own[t + 2] * 3];
      const ax = position[a], ay = position[a + 1], az = position[a + 2];
      const ex = position[b2] - ax, ey = position[b2 + 1] - ay, ez = position[b2 + 2] - az;
      const fx = position[c] - ax, fy = position[c + 1] - ay, fz = position[c + 2] - az;
      const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx;
      const det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-14) continue;
      const tx = ox - ax, ty = oy - ay, tz = oz - az;
      const u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const d = (fx * qx + fy * qy + fz * qz) / det;
      if (d > 0 && d < best) best = d;
    }
  }
  return best;
};
/** Qué es máquina (1) y qué es ropa (0), con el Stand en reposo y visto de frente. Lo dorado lo reconoce la web por su color. */
const SASH = [[-0.3, 0.6], [-0.2, 0.65], [-0.12, 0.76], [-0.06, 0.86], [0.1, 0.93], [0.24, 1.0]];
const machine = (x, y, z, arm) => {
  if (arm) return 1;
  // Casco y cuernos; el cuello de tela queda a los lados de la barbilla.
  if (y > 1.28 || (y > 1.09 && z > 0.02 && Math.abs(x - 0.02) < (y - 1.09) * 0.62 + 0.02)) return 1;
  if (x > 0.22 && x < 0.55 && y > 0.97 && y < 1.24) return 1;
  if (Math.abs(x) < 0.3 && y > 0.6 && y < 1) {
    const n = Math.max(1, SASH.findIndex((p) => p[0] > x));
    const [a, b] = [SASH[n - 1], SASH[n]];
    if (y < a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]) - 0.015) return 1;
  }
  return LEGS.some(([, knee]) => Math.hypot(x - knee[0], y - knee[1] - 0.03) < 0.13) ? 1 : 0;
};
const seenSky = new Map();
const sky3 = (i) => {
  const p = [0, 1, 2].map((k) => position[i * 3 + k]);
  const raw = [0, 1, 2].map((k) => nor[i * 3 + k]);
  const size = Math.hypot(...raw) || 1;
  const n = raw.map((v) => v / size);
  const key = [...p, ...n.map((v) => v.toFixed(2))].join();
  if (seenSky.has(key)) return seenSky.get(key);
  const t = Math.abs(n[0]) > 0.7 ? [0, 1, 0] : [1, 0, 0];
  const a = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const la = Math.hypot(...a);
  const u = a.map((v) => v / la);
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  let open = 0;
  for (let r = 0; r < RAYS; r++) {
    const rad = Math.sqrt((r + 0.5) / RAYS);
    const turn = r * 2.399963;
    const [x, y, z] = [rad * Math.cos(turn), rad * Math.sin(turn), Math.sqrt(1 - rad * rad)];
    const d = [0, 1, 2].map((k) => u[k] * x + w[k] * y + n[k] * z);
    open += Math.sqrt(hit(p[0] + n[0] * 0.006, p[1] + n[1] * 0.006, p[2] + n[2] * 0.006, ...d) / REACH);
  }
  seenSky.set(key, open / RAYS);
  return open / RAYS;
};

mkdirSync('public/modelo', { recursive: true });
let chains;
for (const [name, goal] of process.env.SOLO ? [] : [['stand', 200_000], ['stand-ligero', 80_000]]) {
const [thin, error] = MeshoptSimplifier.simplifyWithAttributes(own, position, 3, new Float32Array(nor), 3, [0.4, 0.4, 0.4], null, goal * 3, 0.02);
console.log(name, 'triángulos', own.length / 3, '->', thin.length / 3, 'error', error.toFixed(4));
// Triángulos vecinos juntos: se dibuja y se comprime mejor.
const kept = new Map();
const loose = thin.map((i) => {
  if (!kept.has(i)) kept.set(i, kept.size);
  return kept.get(i);
});
const count = kept.size;
const [moved] = MeshoptEncoder.reorderMesh(loose, true, true); // reordena `loose` y dice a dónde va cada vértice
const faces = loose;
const old = [];
[...kept.keys()].forEach((v, i) => (old[moved[i]] = v));
const at = (i) => [pos[old[i] * 3], pos[old[i] * 3 + 1], pos[old[i] * 3 + 2]];
console.log('vértices', count);

// 2. Antebrazos y manos: lo que se alcanza desde la muñeca sin subir del codo.
const weld = new Map();
const spot = Array.from({ length: count }, (_, i) => {
  const key = at(i).join();
  if (!weld.has(key)) weld.set(key, i);
  return weld.get(key);
});
const links = Array.from({ length: count }, () => new Set());
for (let t = 0; t < faces.length; t += 3)
  for (let a = 0; a < 3; a++) {
    const [i, j] = [spot[faces[t + a]], spot[faces[t + ((a + 1) % 3)]]];
    links[i].add(j);
    links[j].add(i);
  }
const { shoulder, elbow, wrist } = JOINTS;
const side = new Int8Array(count);
const leg = new Int8Array(count);
const flood = (goal, top, mark, value) => {
  let seed = 0;
  for (let i = 0; i < count; i++) if (dist(at(i), goal) < dist(at(seed), goal)) seed = i;
  const queue = [spot[seed]];
  const seen = new Set(queue);
  while (queue.length) {
    const i = queue.pop();
    mark[i] = value;
    for (const j of links[i]) if (!seen.has(j) && at(j)[1] < top) seen.add(j), queue.push(j);
  }
  const box = [...seen].map(at);
  console.log('tramo', value, seen.size, [0, 1, 2].map((k) => `${Math.min(...box.map((p) => p[k])).toFixed(2)}..${Math.max(...box.map((p) => p[k])).toFixed(2)}`).join('  '));
};
for (const s of [1, -1]) {
  flood([wrist[0] * s, wrist[1], wrist[2]], elbow[1] + 0.02, side, s);
  flood(LEGS[s > 0 ? 0 : 1][2], 0.05, leg, s);
}
for (let i = 0; i < count; i++) (side[i] = side[spot[i]]), (leg[i] = leg[spot[i]]);

// 3. Pesos. Huesos: 0 cadera, 1 cabeza; por lado, hombro, brazo, antebrazo, giro, mano y diez falanges;
// 32 pecho; por lado, muslo, pierna y pie; 39 y 40 rodillas, 41 y 42 punteras, 43 vientre y 44 cuello;
// 45 y 46 muñecas, 47 a 56 puntas de los dedos, y desde 57 la ropa suelta. De paso se afilan las puntas de los dedos.
const ease = (a, b, x) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const along = (p, a, b) => {
  const d = b.map((v, k) => v - a[k]);
  const k = d.reduce((sum, v, n) => sum + v * (p[n] - a[n]), 0) / d.reduce((sum, v) => sum + v * v, 0);
  return [k, dist(p, a.map((v, n) => v + d[n] * Math.min(Math.max(k, 0), 1)))];
};
// El pliegue de la ingle sube en diagonal, de la entrepierna a la cadera; por debajo, el muslo se mueve entero.
const lifted = (p) => {
  const inward = Math.abs(p[0] - WAIST[0]);
  const fold = 0.1 + 0.14 * ease(0.02, 0.2, inward);
  return ease(fold + 0.075, fold - 0.075, p[1]) * ease(0, 0.03, inward + Math.max(0.12 - p[1], 0));
};
// La cadera y la capa están soldadas: cada punto es de la que le quede más cerca siguiendo la superficie.
const spread = (from, most = 0.4) => {
  const far = new Float32Array(count).fill(9);
  let edge = [];
  for (let i = 0; i < count; i++) if (spot[i] === i && from(i)) (far[i] = 0), edge.push(i);
  while (edge.length) {
    const next = new Set();
    for (const i of edge)
      for (const j of links[i]) {
        const d = far[i] + dist(at(i), at(j));
        if (d < far[j] - 1e-5 && d < most) (far[j] = d), next.add(j);
      }
    edge = [...next];
  }
  for (let i = 0; i < count; i++) far[i] = far[spot[i]];
  return far;
};
const [toLeg, toCape] = [spread((i) => leg[i] !== 0), spread((i) => leg[i] === 0 && side[i] === 0 && at(i)[1] < 0.05)];
const armDistance = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]];
  return Math.min(along(q, shoulder, elbow)[1], along(q, elbow, wrist)[1]);
};
const flesh = (i) => ease(-0.06, 0.05, toCape[spot[i]] - toLeg[spot[i]]);
const outfit = drape({ count, at, leg, side, flesh, spread, armDistance });
chains ??= outfit.chains;
const dressed = { joints: new Uint8Array(count * 4), weights: new Uint8Array(count * 4) };
const joints = new Uint8Array(count * 4);
const weights = new Uint8Array(count * 4);
const cloth = new Uint8Array(count);
const shaped = Array.from({ length: count }, (_, i) => at(i));
for (let i = 0; i < count; i++) {
  const p = at(i);
  const s = side[i] || Math.sign(p[0]) || 1;
  const q = [p[0] * s, p[1], p[2]];
  const bone = s > 0 ? 2 : 17;
  const w = new Map();
  const add = (b, v) => v > 0.004 && w.set(b, (w.get(b) ?? 0) + v);
  const [k, r] = along(q, shoulder, elbow);
  if (side[i]) {
    // De codo a muñeca, repartiendo el giro; luego la mano y sus dedos.
    const bend = ease(elbow[1] - 0.05, elbow[1] + 0.05, q[1]);
    const [t] = along(q, elbow, wrist);
    // La muñeca reparte el doblez en un hueso intermedio.
    const heel = ease(0.88, 0.98, t);
    const hand = ease(1, 1.12, t);
    add(bone + 1, bend);
    add(s > 0 ? 45 : 46, heel - hand);
    add(bone + 2, (1 - bend) * (1 - heel) * (1 - ease(0.12, 0.95, t)));
    add(bone + 3, (1 - bend) * (1 - heel) * ease(0.12, 0.95, t));
    if (hand > 0) {
      let best = null;
      const chains = [...FINGERS, THUMB];
      chains.forEach((c, n) => {
        const d = Math.min(along(q, c[0], c[1])[1], along(q, c[1], c[2])[1]);
        if (!best || d < best.d) best = { d, n, c };
      });
      const { n, c } = best;
      const [a] = along(q, c[0], c[1]);
      const [b] = along(q, c[1], c[2]);
      const first = ease(n === 4 ? -0.1 : -0.35, 0.4, a) * ease(0.05, 0.028, best.d);
      const second = ease(-0.18, 0.22, b) * first;
      add(bone + 4, hand * (1 - first));
      add(bone + 5 + n * 2, hand * (first - second));
      const third = ease(LAST - 0.11, LAST + 0.11, b) * second;
      add(bone + 6 + n * 2, hand * (second - third));
      add((s > 0 ? 47 : 52) + n, hand * third);
      const tip = Math.min(Math.max((b - 0.12) / 0.88, 0), 1) * (best.d < 0.06 ? 1 : 0) * hand;
      if (tip > 0) {
        const way = c[2].map((v, m) => v - c[1][m]);
        const size = Math.hypot(...way);
        const thin = 1 - 0.93 * tip ** 1.25;
        const reach = (n === 4 ? 0.05 : 0.085) * tip ** 1.4;
        const claw = q.map((v, m) => {
          const axis = c[1][m] + way[m] * b;
          return axis + (v - axis) * thin + (way[m] / size) * reach;
        });
        claw[0] -= 0.018 * tip * tip;
        shaped[i] = [claw[0] * s, claw[1], claw[2]];
      }
    }
  } else if (leg[i]) {
    const n = leg[i] > 0 ? 0 : 1;
    const [, knee, ankle] = LEGS[n];
    const free = lifted(p) * flesh(i);
    // La rodilla es una pieza aparte: por delante, la rodillera entera, que no se dobla; por detrás, solo la corva.
    const t = Math.min(Math.max((knee[1] - p[1]) / (knee[1] - ankle[1]), -0.4), 1);
    const [cx, cz] = [knee[0] + (ankle[0] - knee[0]) * t, knee[2] + (ankle[2] - knee[2]) * t];
    const front = ease(-0.1, 0.45, (p[2] - cz) / (Math.hypot(p[0] - cx, p[2] - cz) || 1));
    const tall = HINGE + 0.075 * front;
    const soft = 0.045 - 0.012 * front;
    const below = ease(knee[1] + tall + soft, knee[1] + tall - soft, p[1]);
    const shin = ease(knee[1] - tall + soft, knee[1] - tall - soft, p[1]);
    const foot = ease(ankle[1] + 0.06, ankle[1] - 0.06, p[1]);
    add(0, 1 - free);
    add(33 + n * 3, free * (1 - below));
    add(39 + n, free * (below - shin));
    add(34 + n * 3, free * shin * (1 - foot));
    const toes = ease(TOES[n][2] - 0.05, TOES[n][2] + 0.05, p[2]) * foot;
    add(35 + n * 3, free * shin * (foot - toes));
    add(41 + n, free * shin * toes);
  } else {
    // Cerca del codo, la tela que roza el brazo va con él; si no, se estiraría entre los dos.
    const near = ease(0.5, 0.8, k);
    const arm = ease(0.145 + 0.035 * near, 0.1 + 0.035 * near, r) * ease(-0.05, 0.42, k) * (q[1] > elbow[1] - 0.12 ? 1 : 0);
    const cap = ease(0.24, 0.34, q[0]) * ease(elbow[1] + 0.02, elbow[1] + 0.22, q[1]) * ease(HEAD[1] - 0.02, HEAD[1] - 0.16, q[1]);
    const head = ease(HEAD[1] - 0.05, HEAD[1] + 0.05, q[1] + Math.max(q[2] - HEAD[2] - 0.12, 0) * 0.9) * ease(0.6, 0.5, q[0]);
    add(bone + 1, arm);
    add(bone, (1 - arm) * cap * (1 - head));
    // Dentro del cuello de la chaqueta, el del Stand acompaña a la cabeza.
    const neck = (1 - head) * (1 - cap) * ease(0.13, 0.09, Math.hypot(q[0], q[2])) * ease(HEAD[1] - 0.2, HEAD[1] - 0.12, q[1]);
    add(44, (1 - arm) * neck);
    add(1, (1 - arm) * head);
    const rest = (1 - arm) * (1 - cap * (1 - head) - head - neck);
    const belly = ease(WAIST[1] - 0.12, WAIST[1] + 0.05, q[1]);
    const chest = ease(BELLY[1] - 0.07, BELLY[1] + 0.07, q[1]);
    add(32, rest * chest);
    // La ingle, y la tela de la capa que la toca, acompañan al muslo.
    const n = p[0] > WAIST[0] ? 0 : 1;
    const thigh = q[1] < 0.4 ? lifted(p) * flesh(i) : 0;
    add(43, rest * (belly - chest));
    add(33 + n * 3, rest * (1 - belly) * thigh);
    add(0, rest * (1 - belly) * (1 - thigh));
    // Capa y cinta: ondean más cuanto más lejos de las piernas.
    const off = Math.hypot(q[0] - 0.24, q[2] - 0.02);
    cloth[i] = Math.round(255 * Math.max(ease(0.19, 0.5, off) * ease(0.1, -0.7, q[1]), ease(-0.42, -1.3, q[2]) * ease(0.5, 0.2, q[1])));
  }
  const store = (from, to) => {
    const top = [...from].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((a, b) => a + b[1], 0) || 1;
    let rest = 255;
    top.forEach(([b, v], n) => {
      to.joints[i * 4 + n] = b;
      to.weights[i * 4 + n] = n === top.length - 1 ? rest : Math.min(Math.round((v / sum) * 255), rest);
      rest -= to.weights[i * 4 + n];
    });
  };
  store(w, { joints, weights });
  // La ropa suelta cambia esos huesos por los suyos.
  const cut = outfit.of(i);
  if (cut && !leg[i]) cut.loose *= 1 - (w.get(3) ?? 0) - (w.get(18) ?? 0);
  const worn = new Map([...w].map(([b, v]) => [b, v * (1 - (cut?.loose ?? 0))]));
  cut?.bones.forEach(([b, v]) => worn.set(b, (worn.get(b) ?? 0) + v * cut.loose));
  store(worn, dressed);
}

// 5. Un solo archivo: cabecera, vértices de 24 bytes e índices. Se guardan las diferencias con el
// anterior, y los bytes bajos y altos por separado: gzip lo deja en mucho menos.
const RANGE = 2.2;
const rows = Buffer.alloc(count * 24);
let shade = 0;
for (let i = 0; i < count; i++) {
  const o = i * 24;
  const place = reshape(shaped[i], [...joints.subarray(i * 4, i * 4 + 4)], [...weights.subarray(i * 4, i * 4 + 4)]);
  for (let k = 0; k < 3; k++) rows.writeInt16LE(Math.round((place[k] / RANGE) * 32767), o + k * 2);
  const open = sky3(old[i]);
  shade += open;
  rows[o + 6] = Math.round(open * 255);
  rows[o + 7] = cloth[i];
  const n = [0, 1, 2].map((k) => nor[old[i] * 3 + k]);
  const size = Math.hypot(...n) || 1;
  const [x, y, z] = n.map((v) => Math.round((v / size) * 511) & 1023);
  rows.writeUInt32LE((x | (y << 10) | (z << 20) | (machine(...at(i), side[i] !== 0) << 30)) >>> 0, o + 8);
  for (let k = 0; k < 2; k++) rows.writeUInt16LE(Math.round(uv[old[i] * 2 + k] * 65535), o + 12 + k * 2);
  for (let k = 0; k < 4; k++) (rows[o + 16 + k] = dressed.joints[i * 4 + k]), (rows[o + 20 + k] = dressed.weights[i * 4 + k]);
}
const planes = [];
const pack = (length, size, value) => {
  const out = Array.from({ length: size }, () => Buffer.alloc(length));
  let before = 0;
  for (let i = 0; i < length; i++) {
    const now = value(i);
    const step = size === 2 ? ((now - before) << 16) >> 16 : now - before;
    const code = ((step << 1) ^ (step >> 31)) >>> 0;
    for (let k = 0; k < size; k++) out[k][i] = (code >>> (k * 8)) & 255;
    before = now;
  }
  planes.push(...out);
};
for (let k = 0; k < 12; k++) pack(count, 2, (i) => rows.readUInt16LE(i * 24 + k * 2));
pack(faces.length, 4, (i) => faces[i]);
const top = Buffer.alloc(16);
top.writeUInt32LE(count, 0);
top.writeUInt32LE(faces.length, 4);
top.writeFloatLE(RANGE, 8);
const packed = gzipSync(Buffer.concat([top, ...planes]), { level: 9 });
writeFileSync(`public/modelo/${name}.bin`, packed);
console.log(name, 'malla', (packed.length / 1024).toFixed(0), 'kB, luz media', (shade / count).toFixed(2));
}

/** Las telas, con sus puntos ya en la nueva silueta. */
if (chains) {
const cloths = chains.map(({ kind, points, parents, first }) => ({
  kind,
  first,
  parents,
  points: points.map((p) => reshape(p, parents.map(([b]) => b), parents.map(([, v]) => v * 255)).map((v) => +v.toFixed(4))),
}));
writeFileSync(
  'src/data/esqueleto.ts',
  `// Generado por scripts/modelo.mjs. Lado izquierdo del Stand; el derecho es su reflejo.
export type Vec = [number, number, number];
export const JOINTS: Record<'shoulder' | 'elbow' | 'wrist' | 'knuckle', Vec> = ${JSON.stringify(SHAPED.JOINTS)};
export const HEAD: Vec = ${JSON.stringify(SHAPED.HEAD)};
/** Índice, corazón, anular, meñique y pulgar: nudillo, dos articulaciones y punta. */
export const CHAINS: Vec[][] = ${JSON.stringify(SHAPED.CHAINS)};
export const WAIST: Vec = ${JSON.stringify(SHAPED.WAIST)};
/** Cadera, rodilla y tobillo: izquierda y derecha. */
export const LEGS: Vec[][] = ${JSON.stringify(SHAPED.LEGS)};
/** Las dos bisagras de cada rodilla, y dónde se doblan puntera, vientre y cuello. */
export const HINGES: Vec[][] = ${JSON.stringify(SHAPED.HINGES)};
export const TOES: Vec[] = ${JSON.stringify(SHAPED.TOES)};
/** Dónde gira cada pierna. */
export const GROIN: Vec[] = ${JSON.stringify(SHAPED.GROIN)};
export const BELLY: Vec = ${JSON.stringify(SHAPED.BELLY)};
export const NECK: Vec = ${JSON.stringify(SHAPED.NECK)};
/** La ropa suelta: puntos de cada cadena, huesos de los que cuelga y número de su primer hueso. */
export const CLOTHS: { kind: 'cinta' | 'capa' | 'fleco' | 'campana'; first: number; parents: [number, number][]; points: Vec[] }[] = ${JSON.stringify(cloths)};
/** Escala y desplazamiento que devuelven cabeza, hombreras y cuerpo a donde se hizo frente.avif. */
export const BACK: Record<'head' | 'cap' | 'body', { scale: Vec; from: Vec }> = ${JSON.stringify(SHAPED.BACK)};
`,
);
}
// Con MALLA=1 no se rehacen las texturas.
if (process.env.MALLA) process.exit();

// 6. Texturas: se borra lo que era de las otras tres figuras.
const image = (slot) => view(json.images[json.textures[slot].source].bufferView);
const used = Buffer.alloc(T * T);
for (let t = 0; t < own.length; t += 3) {
  const [a, b, c] = [own[t], own[t + 1], own[t + 2]].map((i) => [tex[i * 2] * T, tex[i * 2 + 1] * T]);
  const steps = Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(a[0] - c[0], a[1] - c[1])) * 1.5) + 1;
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= steps - i; j++) {
      const [u, v] = [i / steps, j / steps];
      const x = Math.floor(a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v);
      const y = Math.floor(a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v);
      if (x >= 0 && y >= 0 && x < T && y < T) used[y * T + x] = 255;
    }
}
const material = json.materials[0];
const load = (slot) => sharp(image(slot)).removeAlpha().raw().toBuffer();
const [colour, normal, metal] = await Promise.all([
  load(material.pbrMetallicRoughness.baseColorTexture.index),
  load(material.normalTexture.index),
  load(material.pbrMetallicRoughness.metallicRoughnessTexture.index),
]);
// En el azul de las normales va el brillo: metal pulido alto, tela y hueso bajo.
for (let i = 0; i < T * T; i++) normal[i * 3 + 2] = Math.round(Math.min((metal[i * 3 + 2] / 255) * (1.15 - metal[i * 3 + 1] / 255) + (1 - metal[i * 3 + 1] / 255) * 0.35, 1) * 255);
// Se extiende el borde de cada isla para que no asome el fondo al reducir.
const spread = (data) => {
  const seen = Buffer.from(used);
  let ring = [];
  for (let i = 0; i < seen.length; i++) if (seen[i]) for (const d of [1, -1, T, -T]) if (seen[i + d] === 0) ring.push(i);
  for (let step = 0; step < 12; step++) {
    const next = [];
    for (const i of ring)
      for (const d of [1, -1, T, -T]) {
        const j = i + d;
        if (j < 0 || j >= seen.length || seen[j]) continue;
        seen[j] = 1;
        data.copyWithin(j * 3, i * 3, i * 3 + 3);
        next.push(j);
      }
    ring = next;
  }
  for (let i = 0; i < seen.length; i++) if (!seen[i]) data.fill(data === normal ? 128 : 60, i * 3, i * 3 + 3);
};
spread(colour);
spread(normal);
// 7. El primer plano: se fotografía la cabeza de frente, se redibujan los bordes en esa imagen, que no
// tiene costuras, y la web la proyecta encima. En la transparencia va la profundidad de lo que se ve.
const FRONT = { x: -0.85, y: 0.62, w: 1.7, h: 1.4275 };
{
  const W = 2048;
  const H = Math.round((W * FRONT.h) / FRONT.w);
  const depth = new Float32Array(W * H).fill(-9);
  const photo = Buffer.alloc(W * H * 3);
  const px = (i) => ((position[i * 3] - FRONT.x) / FRONT.w) * W;
  const py = (i) => (1 - (position[i * 3 + 1] - FRONT.y) / FRONT.h) * H;
  for (let t = 0; t < own.length; t += 3) {
    const [a, b, c] = [own[t], own[t + 1], own[t + 2]];
    const [ax, ay, bx, by, cx, cy] = [px(a), py(a), px(b), py(b), px(c), py(c)];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const [qx, qy] = [x + 0.5, y + 0.5];
        const v = ((qx - ax) * (cy - ay) - (cx - ax) * (qy - ay)) / area;
        const w = ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay)) / area;
        const u = 1 - v - w;
        if (u < 0 || v < 0 || w < 0) continue;
        const z = position[a * 3 + 2] * u + position[b * 3 + 2] * v + position[c * 3 + 2] * w;
        const i = y * W + x;
        if (z <= depth[i]) continue;
        depth[i] = z;
        const [sx, sy] = [0, 1].map((k) => (tex[a * 2 + k] * u + tex[b * 2 + k] * v + tex[c * 2 + k] * w) * T - 0.5);
        const [fx, fy] = [Math.floor(sx), Math.floor(sy)];
        const o = (fy * T + fx) * 3;
        for (let k = 0; k < 3; k++) {
          const up = colour[o + k] + (colour[o + 3 + k] - colour[o + k]) * (sx - fx);
          const down = colour[o + T * 3 + k] + (colour[o + T * 3 + 3 + k] - colour[o + T * 3 + k]) * (sx - fx);
          photo[i * 3 + k] = up + (down - up) * (sy - fy);
        }
      }
  }
  // El fondo toma el color de lo que tiene al lado, para que el contorno no se oscurezca.
  const filled = Uint8Array.from(depth, (z) => (z > -9 ? 1 : 0));
  let ring = [];
  for (let i = 0; i < filled.length; i++) if (filled[i]) ring.push(i);
  for (let step = 0; step < 24; step++) {
    const next = [];
    for (const i of ring)
      for (const d of [1, -1, W, -W]) {
        const j = i + d;
        if (j < 0 || j >= filled.length || filled[j]) continue;
        filled[j] = 1;
        photo.copyWithin(j * 3, i * 3, i * 3 + 3);
        next.push(j);
      }
    ring = next;
  }
  // La máquina, en paneles limpios de borde definido; la ropa conserva su dibujo.
  const crisp = redraw(flatten(photo, W, H, 40), W, H, 0.9);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const [sx, sy] = [FRONT.x + ((x + 0.5) / W) * FRONT.w, FRONT.y + (1 - (y + 0.5) / H) * FRONT.h];
      const limb = Math.abs(sx) > 0.32 && sy < 0.93 && depth[i] > -0.12;
      const gold = photo[i * 3 + 1] - photo[i * 3 + 2] > 45 && photo[i * 3] > 120;
      if (!gold && !machine(sx, sy, depth[i], limb)) photo.copy(crisp, i * 3, i * 3, i * 3 + 3);
    }
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    crisp.copy(out, i * 4, i * 3, i * 3 + 3);
    out[i * 4 + 3] = depth[i] > -9 ? Math.round(Math.min(Math.max((depth[i] + 0.8) / 1.6, 0), 1) * 254) + 1 : 0;
  }
  const info = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).avif({ quality: 72, chromaSubsampling: '4:4:4', effort: 4 }).toFile('public/modelo/frente.avif');
  console.log('frente', W, 'x', H, (info.size / 1024).toFixed(0), 'kB');
  if (process.env.VER) await sharp({ create: { width: 1800, height: 900, channels: 3, background: '#000' } }).composite(await Promise.all([photo, crisp].map(async (one, k) => ({ input: await sharp(one, { raw: { width: W, height: H, channels: 3 } }).extract({ left: 700, top: 500, width: 700, height: 700 }).resize(896, 896).png().toBuffer(), left: k * 904, top: 0 })))).png().toFile(process.env.VER);
}
if (process.env.SOLO) process.exit();
for (const [name, data, quality] of [['color', colour, 80], ['relieve', normal, 80]]) {
  const out = Buffer.alloc(WIDE * TALL * 3, name === 'color' ? 60 : 128);
  for (const b of list)
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const from = (b.top + y) * T + b.left + x;
        if (b.top + y < 0 || b.top + y >= T || b.left + x < 0 || b.left + x >= T) continue;
        data.copy(out, ((b.y + y) * WIDE + b.x + x) * 3, from * 3, from * 3 + 3);
      }
  const info = await sharp(out, { raw: { width: WIDE, height: TALL, channels: 3 } }).avif({ quality, chromaSubsampling: '4:4:4', effort: 4 }).toFile(`public/modelo/${name}.avif`);
  console.log(name, (info.size / 1024).toFixed(0), 'kB');
}
