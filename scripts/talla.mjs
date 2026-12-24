// La silueta del Stand: más alto y delgado que el modelo original y con el pantalón largo. Se cambia
// hueso a hueso, para que cabeza, manos y botas conserven su forma.
import { BELLY, FINGERS, GROIN, HEAD, HINGE, JOINTS, LAST, LEGS, NECK, THUMB, TOES, WAIST } from './esqueleto.mjs';

const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const ease = (a, b, x) => {
  const k = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return k * k * (3 - 2 * k);
};
const mix = (a, b, k) => a + (b - a) * k;

/** El bajo cae por delante hasta el empeine y por detrás hasta el tacón; la bota no se mueve. */
export function hem(p) {
  if (p[1] > -0.45) return p;
  const [, knee, ankle] = LEGS[p[0] > 0.045 ? 0 : 1];
  const t = Math.min((p[1] - knee[1]) / (ankle[1] - knee[1]), 1);
  const [cx, cz] = [mix(knee[0], ankle[0], t), mix(knee[2], ankle[2], t)];
  const [x, z] = [p[0] - cx, p[2] - cz];
  const r = Math.hypot(x, z);
  const front = z / (r || 1);
  if (p[1] < -0.985 && front > 0.3 && (r < 0.155 || p[1] < -1.03)) return p;
  // Por detrás, los flecos cuelgan alrededor de la caña, sin pasar de la suela.
  const free = p[1] < -0.985 ? ease(0.125, 0.165, r) : 1;
  const drop = 0.115 - 0.05 * ease(0.1, 0.95, front);
  const wide = 1 + 0.16 * ease(-0.78, -1, p[1]);
  const low = p[1] - drop * ease(-0.45, -0.76, p[1]);
  const moved = [cx + x * wide, Math.max(low, Math.min(p[1], -1.15 + (low + 1.15) * 0.15)), cz + z * wide];
  return p.map((v, i) => mix(v, moved[i], free));
}

const BODY = 0.84;
const LIMB = 0.8;
const CAP = 0.88;
const SKULL = 0.93;
const FLOOR = 0.12;
const high = (y) => FLOOR + (y - FLOOR) * (y > FLOOR ? 1.06 : 1.24);
const torso = (p) => [p[0] * BODY, high(p[1]), p[2] * BODY];
const about = (from, to, k) => (p) => to.map((v, i) => v + (p[i] - from[i]) * k);
const stretch = (a, b, start) => {
  const d = plus(b, a, -1);
  const size = Math.hypot(...d);
  const u = d.map((v) => v / size);
  return (p) => {
    const q = plus(p, a, -1);
    const t = q.reduce((sum, v, i) => sum + v * u[i], 0);
    return plus(plus(start, u, t * 1.16), plus(q, u, -t), LIMB);
  };
};
const { shoulder, elbow, wrist, knuckle } = JOINTS;
const upper = stretch(shoulder, elbow, torso(shoulder));
const fore = stretch(elbow, wrist, upper(elbow));
const hand = about(wrist, fore(wrist), 0.93);
const cap = about(shoulder, torso(shoulder), CAP);
const head = about(HEAD, torso(HEAD), SKULL);
const legs = LEGS.map(([hip, , ankle]) => {
  const shape = (p) => {
    const t = Math.min(Math.max((p[1] - hip[1]) / (ankle[1] - hip[1]), 0), 1);
    const [x, z] = [mix(hip[0], ankle[0], t), mix(hip[2], ankle[2], t)];
    return [x * 0.86 + (p[0] - x) * LIMB, high(p[1]), z * 0.86 + (p[2] - z) * LIMB];
  };
  return [shape, shape, about(ankle, shape(ankle), 0.92)];
});
const flip = (f, side) => (p) => {
  const q = f([p[0] * side, p[1], p[2]]);
  return [q[0] * side, q[1], q[2]];
};
const arm = [cap, upper, fore, fore, ...Array(11).fill(hand)];
/** Cómo cambia lo que sujeta cada hueso, en el orden de scripts/modelo.mjs. */
const MAPS = [torso, head, ...arm.map((f) => flip(f, 1)), ...arm.map((f) => flip(f, -1)), torso, ...legs.flat(), legs[0][1], legs[1][1], legs[0][2], legs[1][2], torso, torso, ...[1, -1].map((s) => flip(hand, s)), ...Array(5).fill(flip(hand, 1)), ...Array(5).fill(flip(hand, -1))];

/** Un punto del modelo, con sus cuatro huesos y sus pesos de 0 a 255. */
export function reshape(p, joints, weights) {
  const onLeg = joints.reduce((sum, b, i) => sum + (b >= 33 && b <= 42 ? weights[i] : 0), 0);
  const q = onLeg > 127 && p[1] < -0.45 ? hem(p) : p;
  return joints.reduce((sum, b, i) => (weights[i] ? plus(sum, MAPS[b](q), weights[i] / 255) : sum), [0, 0, 0]);
}

const tidy = (p) => p.map((v) => +v.toFixed(4));
export const SHAPED = {
  JOINTS: { shoulder: tidy(torso(shoulder)), elbow: tidy(upper(elbow)), wrist: tidy(fore(wrist)), knuckle: tidy(hand(knuckle)) },
  HEAD: tidy(torso(HEAD)),
  CHAINS: [...FINGERS, THUMB].map(([a, b, c]) => [a, b, b.map((v, k) => mix(v, c[k], LAST)), c].map((p) => tidy(hand(p)))),
  WAIST: tidy(torso(WAIST)),
  LEGS: LEGS.map((leg, i) => leg.map((p) => tidy(legs[i][0](p)))),
  HINGES: LEGS.map(([hip, knee, ankle], i) =>
    [
      [hip, HINGE],
      [ankle, -HINGE],
    ].map(([end, up]) => tidy(legs[i][0](knee.map((v, k) => v + ((end[k] - v) / (end[1] - knee[1])) * up)))),
  ),
  TOES: TOES.map((p, i) => tidy(legs[i][2](p))),
  GROIN: GROIN.map((p) => tidy(torso(p))),
  BELLY: tidy(torso(BELLY)),
  NECK: tidy(torso(NECK)),
  /** Para volver al sitio original, que es donde se fotografió el primer plano: escala y desplazamiento. */
  BACK: Object.fromEntries([
    ['head', [SKULL, SKULL, SKULL], head],
    ['cap', [CAP, CAP, CAP], cap],
    ['body', [BODY, 1.06, BODY], torso],
  ].map(([name, scale, f]) => [name, { scale: tidy(scale.map((k) => 1 / k)), from: tidy(f([0, 1, 0]).map((v, i) => [0, 1, 0][i] - v / scale[i])) }])),
};
