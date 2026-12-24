// La ropa suelta del Stand: dónde cuelga cada pedazo y qué parte de la malla mueve. Cada tela es una
// cadena de puntos; la web los mueve con física (src/scripts/carrera/telas.ts) y la malla los sigue.
import { JOINTS, LEGS, WAIST } from './esqueleto.mjs';
import { hem } from './talla.mjs';

/** El primer hueso de tela: antes van los 45 del cuerpo, dos de muñeca y diez de puntas de dedos. */
export const FIRST = 57;
const ease = (a, b, x) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mean = (list) => list.reduce((a, p) => a.map((v, k) => v + p[k] / list.length), [0, 0, 0]);
const RAD = Math.PI / 180;

/** `at` da un punto; `leg` y `side` dicen si es pierna o antebrazo; `flesh`, de 0 capa a 1 cuerpo; `spread` mide por la superficie. */
export function drape({ count, at, leg, side, flesh, spread, armDistance }) {
  const chains = [];
  const hang = (kind, points, parents) => {
    chains.push({ kind, points, parents, first: chains.reduce((sum, c) => sum + c.points.length - 1, FIRST) });
    return chains.length - 1;
  };
  /** Reparte entre los dos huesos más cercanos de una cadena; `s` va de 0 al número de tramos. */
  const share = (n, s, k, out) => {
    const { first, points } = chains[n];
    const x = Math.min(Math.max(s - 0.5, 0), points.length - 2);
    const i = Math.min(Math.floor(x), points.length - 3 < 0 ? 0 : points.length - 3);
    out.push([first + i, k * (1 - (x - i))]);
    if (points.length > 2) out.push([first + i + 1, k * (x - i)]);
  };
  const all = Array.from({ length: count }, (_, i) => i);

  // La cinta larga de la espalda, desde su punta.
  const tip = all.reduce((a, b) => (at(b)[2] < at(a)[2] ? b : a));
  const back = spread((i) => i === tip || at(i).every((v, k) => v === at(tip)[k]), 1.45);
  const STOPS = [1.3, 1.04, 0.78, 0.52, 0.26, 0.03];
  const tail = hang('cinta', STOPS.map((d) => mean(all.filter((i) => Math.abs(back[i] - d) < 0.035).map(at))), [[0, 1]]);

  // La capa: seis paños alrededor de la cintura, abierta por delante y con una raja detrás.
  const turn = (p) => ((Math.atan2(p[0] - WAIST[0], p[2] + 0.02) / RAD + 360) % 360);
  const ribbon = (i) => back[i] < 1.36;
  const cape = (i) => {
    const p = at(i);
    if (leg[i] || side[i] || ribbon(i) || p[1] > 0.36) return 0;
    const open = Math.min(turn(p), 360 - turn(p));
    return p[1] < 0.05 ? 1 : ease(0.36, 0.12, p[1]) * (1 - flesh(i)) * ease(20, 32, open);
  };
  const PANELS = [62, 105, 150, 218, 257, 300];
  const SLIT = 185;
  const TOP = 0.32;
  const panels = PANELS.map((angle) => {
    const mine = all.filter((i) => cape(i) > 0.5 && Math.abs(turn(at(i)) - angle) < 16);
    const heights = mine.map((i) => at(i)[1]).sort((a, b) => a - b);
    const low = heights[Math.floor(heights.length * 0.03)];
    const points = [0, 1, 2, 3].map((k) => {
      const y = TOP + ((low - TOP) * k) / 3;
      const near = all.filter((i) => !leg[i] && !side[i] && !ribbon(i) && Math.abs(turn(at(i)) - angle) < 16 && Math.abs(at(i)[1] - y) < 0.05 && (y > 0.15 || cape(i) > 0.5));
      // Lo de fuera es la capa; lo de dentro, la cadera.
      const far = near.map((i) => Math.hypot(at(i)[0] - WAIST[0], at(i)[2] + 0.02)).sort((a, b) => a - b);
      const r = far[Math.floor(far.length * 0.7)];
      return [WAIST[0] + Math.sin(angle * RAD) * r, y, -0.02 + Math.cos(angle * RAD) * r];
    });
    return { chain: hang('capa', points, [[0, 1]]), low };
  });

  // Los flecos de cada hombro: delante, por fuera y detrás del brazo.
  const { shoulder, elbow } = JOINTS;
  const toFore = spread((i) => side[i] !== 0 && at(i)[1] < 0.48, 0.5);
  const toStrip = spread((i) => side[i] === 0 && at(i)[1] < 0.88 && at(i)[1] > 0.66 && Math.abs(at(i)[0]) > 0.3 && armDistance(at(i)) > 0.13, 0.5);
  const swing = (p) => {
    const t = (p[1] - shoulder[1]) / (elbow[1] - shoulder[1]);
    return Math.atan2(p[2], Math.max(Math.abs(p[0]) - (shoulder[0] + (elbow[0] - shoulder[0]) * t), 0.02)) / RAD;
  };
  const strip = (i) => {
    const p = at(i);
    if (leg[i] || p[1] > 0.9 || p[1] < (side[i] ? 0.5 : 0.6)) return 0;
    if (side[i]) return armDistance(p) > 0.075 && toStrip[i] < toFore[i] ? 1 : 0;
    // La estrella y la hombrera son rígidas.
    if (p[0] < 0 && p[2] > 0.05) return 0;
    const top = p[0] > 0 ? 0.89 : 0.84;
    const clear = ease(0.28, 0.37, Math.abs(p[0]) + 0.07 * ease(-0.08, -0.16, p[2])); // ni costillas ni corsé
    return ease(top, top - 0.17, p[1]) * ease(0.1, 0.15, armDistance(p)) * clear;
  };
  const SIDES = [68, 5, -68];
  const shawls = [1, -1].map((s) =>
    SIDES.map((angle) => {
      const half = all.filter((i) => strip(i) > 0.3 && at(i)[0] * s > 0);
      const close = half.filter((i) => Math.abs(swing(at(i)) - angle) < 36);
      // Por delante del hombro derecho va la estrella: ahí vale lo que haya más cerca.
      const mine = (close.length > 40 ? close : half).map(at);
      const heights = mine.map((p) => p[1]).sort((a, b) => a - b);
      const low = heights[Math.floor(heights.length * 0.04)];
      const middle = mean(mine);
      const points = [0.88, (0.88 + low) / 2, low].map((y) => {
        const near = mine.filter((p) => Math.abs(p[1] - y) < 0.06);
        const m = near.length > 5 ? mean(near) : middle;
        return [m[0], y, m[2]];
      });
      return { low, chain: hang('fleco', points, [[s > 0 ? 2 : 17, 0.6], [32, 0.4]]) };
    }),
  );

  // Las campanas del pantalón, por delante y por detrás.
  const bells = LEGS.map(([, knee, ankle], n) =>
    [1, -1].map((face) => {
      const spot = (y, r) => {
        const t = (y - knee[1]) / (ankle[1] - knee[1]);
        return [knee[0] + (ankle[0] - knee[0]) * t, y, knee[2] + (ankle[2] - knee[2]) * t + r * face];
      };
      return hang('campana', [spot(-0.66, 0.07), spot(-1.06, 0.15)], [[34 + n * 3, 1]]);
    }),
  );

  /** Cuánto de un punto es tela, y los huesos que lo llevan. */
  const of = (i) => {
    const p = at(i);
    const out = [];
    if (ribbon(i)) {
      const d = back[i];
      let s = STOPS.findIndex((stop) => d > stop);
      s = s < 0 ? 5 : s === 0 ? 0 : s - 1 + (STOPS[s - 1] - d) / (STOPS[s - 1] - STOPS[s]);
      share(tail, s, 1, out);
      return { loose: ease(1.36, 1.2, d), bones: out };
    }
    if (leg[i]) {
      const n = leg[i] > 0 ? 0 : 1;
      const dropped = p[1] < -0.6 ? (p[1] - hem(p)[1]) / 0.115 : 0;
      const loose = ease(-0.68, -1.02, p[1]) * ease(0.1, 0.5, dropped);
      if (!loose) return null;
      const [, knee, ankle] = LEGS[n];
      const t = (p[1] - knee[1]) / (ankle[1] - knee[1]);
      const z = p[2] - (knee[2] + (ankle[2] - knee[2]) * t);
      const front = ease(-0.1, 0.1, z);
      share(bells[n][0], 1, front, out);
      share(bells[n][1], 1, 1 - front, out);
      return { loose, bones: out };
    }
    const fringe = strip(i);
    if (fringe) {
      const mine = shawls[p[0] > 0 ? 0 : 1];
      const x = Math.min(Math.max((SIDES[0] - swing(p)) / 68.0, 0), 2);
      const a = Math.min(Math.floor(x), 1);
      for (const [n, k] of [[a, 1 - (x - a)], [a + 1, x - a]]) if (k > 0.01) share(mine[n].chain, ((0.88 - p[1]) / (0.88 - mine[n].low)) * 2, k, out);
      return { loose: fringe, bones: out };
    }
    const loose = cape(i);
    if (!loose) return null;
    const angle = turn(p);
    let a = PANELS.findIndex((v) => v > angle);
    a = a < 0 ? 4 : Math.max(a - 1, 0);
    let k = Math.min(Math.max((angle - PANELS[a]) / (PANELS[a + 1] - PANELS[a]), 0), 1);
    // Por debajo de donde empieza la raja, cada lado va por su cuenta.
    if (a === 2) k += ((angle > SLIT ? 1 : 0) - k) * ease(-0.1, -0.3, p[1]);
    for (const [n, w] of [[a, 1 - k], [a + 1, k]]) if (w > 0.01) share(panels[n].chain, ((TOP - p[1]) / (TOP - panels[n].low)) * 3, w, out);
    return { loose, bones: out };
  };
  return { chains, of };
}
