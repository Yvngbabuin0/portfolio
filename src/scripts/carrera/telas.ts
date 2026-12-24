// La ropa suelta: cada tela es una cadena de puntos que cuelga de un hueso, tira de vuelta a su
// caída natural y se retrasa, ondea y rebota cuando el Stand se mueve. Las piernas la apartan.
import { CLOTHS, GROIN, HINGES, LEGS, type Vec } from '../../data/esqueleto';
import { add, cross, dot, unit } from './mates';

/** Giro y desplazamiento, como los da `dual`. */
export type Dual = [number[], number[]];

/** Muelle hacia su sitio, peso, freno, cuánto la mueve el aire y cuánto se puede apartar (radianes). */
const FEEL = {
  capa: { spring: 20, weight: 1.8, drag: 2.2, wind: 1, most: 0.8 },
  cinta: { spring: 13, weight: 1.6, drag: 1.9, wind: 1.7, most: 1.25 },
  fleco: { spring: 34, weight: 4.2, drag: 2.4, wind: 0.9, most: 0.95 },
  campana: { spring: 80, weight: 4, drag: 2.6, wind: 0.42, most: 0.16 },
};
const STEP = 1 / 120;

const rotate = (q: number[], p: Vec): Vec => {
  const v: Vec = [q[0], q[1], q[2]];
  return add(p, cross(v, add(cross(v, p), p, q[3])), 2);
};
const place = ([q, d]: Dual, p: Vec): Vec => {
  const [v, t]: Vec[] = [[q[0], q[1], q[2]], [d[0], d[1], d[2]]];
  return add(add(add(rotate(q, p), t, 2 * q[3]), v, -2 * d[3]), cross(v, t), 2);
};
/** Mezcla de huesos, igual que en el sombreado. */
function mix(bones: Dual[], parents: [number, number][]): Dual {
  const [first] = bones[parents[0][0]];
  const out: Dual = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (const [b, w] of parents) {
    const [q, d] = bones[b];
    const k = q[0] * first[0] + q[1] * first[1] + q[2] * first[2] + q[3] * first[3] < 0 ? -w : w;
    for (let i = 0; i < 4; i++) (out[0][i] += q[i] * k), (out[1][i] += d[i] * k);
  }
  const size = 1 / Math.hypot(...out[0]);
  return [out[0].map((v) => v * size), out[1].map((v) => v * size)];
}
/** Primero gira `q` y después lo más corto de `from` a `to`. */
function swing(from: Vec, to: Vec, q: number[]) {
  const c = cross(from, to);
  const w = 1 + dot(from, to);
  const k = 1 / (Math.hypot(...c, w) || 1);
  const [a, aw] = [[c[0] * k, c[1] * k, c[2] * k] as Vec, w * k];
  const b: Vec = [q[0], q[1], q[2]];
  const v = add(add(cross(a, b), b, aw), a, q[3]);
  return [...v, aw * q[3] - dot(a, b)];
}

export interface Air {
  time: number;
  /** 0 en calma, 1 la brisa de siempre. */
  wind: number;
  /** El aire del viaje: hacia la izquierda si avanza. */
  gust: number;
  /** Sin animación: la ropa ya aparece en su sitio. */
  settle: boolean;
}

export function createCloth() {
  const chains = CLOTHS.map((one, n) => ({
    ...one,
    ...FEEL[one.kind],
    phase: n * 1.7,
    now: one.points.map((p) => [...p] as Vec),
    speed: one.points.map(() => [0, 0, 0] as Vec),
    goal: one.points.map((p) => [...p] as Vec),
    from: one.points.map((p) => [...p] as Vec),
    size: one.points.map((p, i) => (i ? Math.hypot(...add(p, one.points[i - 1], -1)) : 0)),
  }));
  let last = -1;

  /** Añade a los huesos del cuerpo los de la ropa. */
  return (bones: Dual[], air: Air): Dual[] => {
    const parents = chains.map((one) => mix(bones, one.parents));
    chains.forEach((one, n) => {
      one.from = one.goal;
      one.goal = one.points.map((p) => place(parents[n], p));
    });
    const fresh = last < 0 || air.settle;
    const passed = Math.min(Math.max(air.time - last, 0), 0.05);
    last = air.time;
    if (fresh)
      for (const one of chains) {
        one.from = one.goal;
        one.now = one.goal.map((p) => [...p] as Vec);
        one.speed = one.goal.map(() => [0, 0, 0] as Vec);
      }
    const steps = fresh ? 150 : Math.ceil(passed / STEP);
    const h = fresh ? STEP : passed / Math.max(steps, 1);

    // Muslos y pantorrillas, para que la capa no los atraviese.
    const limbs = LEGS.flatMap(([, , ankle], n) => {
      const [thigh, shin] = [bones[33 + n * 3], bones[34 + n * 3]];
      return [
        { a: place(thigh, GROIN[n]), b: place(thigh, HINGES[n][0]), r: 0.125 },
        { a: place(shin, HINGES[n][1]), b: place(shin, ankle), r: 0.125 },
      ];
    });
    const drift = Math.max(-1.5, Math.min(air.gust, 1.5));
    for (let step = 1; step <= steps; step++) {
      const k = step / steps;
      const t = air.time - (fresh ? 0 : (1 - k) * passed);
      for (const one of chains) {
        const damp = 1 - (fresh ? 14 : one.drag) * h;
        const root = add(one.from[0], add(one.goal[0], one.from[0], -1), k);
        one.now[0] = root;
        let was = one.from[0];
        const p = one.phase;
        for (let i = 1; i < one.now.length; i++) {
          const goal = add(one.from[i], add(one.goal[i], one.from[i], -1), k);
          const far = i / (one.now.length - 1);
          // Ráfagas lentas con una onda que baja por la tela.
          const gusty = 0.6 + 0.4 * Math.sin(t * 0.7 + p * 0.3);
          const air3: Vec = [
            (Math.sin(t * 1.9 + p - i * 0.9) * 1.1 * gusty * air.wind - drift * 9) * one.wind * far,
            (Math.sin(t * 2.7 + p * 1.3 - i) * 0.5 * air.wind + Math.abs(drift) * 3.5) * one.wind * far,
            (Math.sin(t * 1.5 + p * 0.8 - i * 1.1) * 1.5 * gusty * air.wind - Math.abs(drift) * 4) * one.wind * far,
          ];
          const now = one.now[i];
          let next = add(now, one.speed[i], damp * h);
          next = add(next, add(goal, now, -1), one.spring * h * h);
          next = add(next, add(air3, [0, -one.weight, 0]), h * h);
          if (one.kind === 'capa')
            for (const { a, b, r } of limbs) {
              const way = add(b, a, -1);
              const s = Math.min(Math.max(dot(add(next, a, -1), way) / dot(way, way), 0), 1);
              const off = add(next, add(a, way, s), -1);
              const d = Math.hypot(...off);
              if (d < r && d > 1e-4) next = add(next, off, ((r - d) / d) * 0.35);
            }
          // Ni se estira ni se dobla más de la cuenta.
          const up = one.now[i - 1];
          const straight = unit(add(goal, was, -1));
          let way = unit(add(next, up, -1));
          const turned = Math.acos(Math.max(-1, Math.min(dot(way, straight), 1)));
          if (turned > one.most) {
            const side = unit(add(way, straight, -dot(way, straight)));
            way = add([straight[0] * Math.cos(one.most), straight[1] * Math.cos(one.most), straight[2] * Math.cos(one.most)], side, Math.sin(one.most));
          }
          one.now[i] = add(up, way, one.size[i]);
          one.speed[i] = add(one.now[i], now, -1).map((v) => v / h) as Vec;
          was = goal;
        }
      }
    }

    const out = [...bones];
    chains.forEach((one, n) => {
      const [q] = parents[n];
      if (!steps) one.now[0] = one.goal[0];
      for (let i = 0; i + 1 < one.now.length; i++) {
        const rest = unit(rotate(q, add(one.points[i + 1], one.points[i], -1)));
        const turn = swing(rest, unit(add(one.now[i + 1], one.now[i], -1)), q);
        const t = add(one.now[i], rotate(turn, one.points[i]), -1);
        const v: Vec = [turn[0], turn[1], turn[2]];
        const half = add([t[0] * turn[3], t[1] * turn[3], t[2] * turn[3]], cross(t, v));
        out[one.first + i] = [turn, [half[0] / 2, half[1] / 2, half[2] / 2, -dot(t, v) / 2]];
      }
    });
    return out;
  };
}
