// Un brazo con articulaciones de verdad. La pose no dice dónde está cada cosa en el espacio, sino
// hacia dónde apunta el brazo desde el hombro, cuánto se estira y cómo giran codo y muñeca. Así,
// al pasar de una pose a otra, la mano va en arco y nada se dobla más de lo que puede.
import { JOINTS, type Vec } from '../../data/esqueleto';
import { add, apply, cross, dot, lerp, spin, swing, unit } from './mates';

/** Cómo se escribe a mano un brazo: nudillos, hacia dónde cae el codo, y hacia dónde miran dedos y pulgar. */
export interface Sketch {
  hand: Vec;
  pole: Vec;
  fingers: Vec;
  thumb: Vec;
}
/** Lo mismo, en ángulos de sus articulaciones. */
export interface Joints {
  /** Dirección de la muñeca desde el hombro, y distancia. */
  way: Vec;
  far: number;
  /** Giro del codo alrededor de la línea hombro-muñeca. */
  elbow: number;
  /** Giro del antebrazo, y muñeca: hacia la palma y hacia el pulgar. */
  twist: number;
  flex: number;
  tilt: number;
}

const { shoulder, elbow, wrist, knuckle } = JOINTS;
const length = (a: Vec) => Math.hypot(...a);
const UPPER = length(add(elbow, shoulder, -1));
const LOWER = length(add(wrist, elbow, -1));
const PALM = length(add(knuckle, wrist, -1));
const RAD = Math.PI / 180;
/** Lo que da de sí cada articulación. */
export const LIMITS = { elbow: 108 * RAD, twist: 80 * RAD, flex: 48 * RAD, tilt: 22 * RAD };
const NEAREST = Math.sqrt(UPPER ** 2 + LOWER ** 2 + 2 * UPPER * LOWER * Math.cos(LIMITS.elbow));
const FARTHEST = (UPPER + LOWER) * 0.985;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b));
/** Se acerca al límite sin llegar a chocar con él. */
const limit = (x: number, most: number) => {
  const soft = most * 0.75;
  const over = Math.abs(x) - soft;
  return over <= 0 ? x : Math.sign(x) * (soft + (most - soft) * Math.tanh(over / (most - soft)));
};

/** Referencia del codo: con el brazo al frente, hacia fuera y abajo. */
const FRONT = unit([0.5, -0.3, 0.8]);
const HANG = unit(add([0.75, -0.65, -0.3], FRONT, -dot([0.75, -0.65, -0.3], FRONT)));
const elbowZero = (way: Vec) => apply(swing(FRONT, way), HANG);

const around = (from: Vec, to: Vec, axis: Vec) => Math.atan2(dot(cross(from, to), axis), dot(from, to));
const flat = (v: Vec, axis: Vec) => unit(add(v, axis, -dot(v, axis)));

/** El hombro acompaña: sube con el brazo y se adelanta si cruza el pecho. */
function shrug(W: Vec): Vec {
  const inward = clamp((0.3 - W[0]) / 0.34, 0, 1);
  const raised = clamp((W[1] - 0.72) / 1.04, 0, 1);
  return add(shoulder, [-0.02 - 0.03 * inward, 0.02 + 0.08 * raised, 0.02 + 0.07 * inward]);
}
/** El cuerpo ocupa sitio: el pecho y la cabeza apartan la muñeca y el codo. */
function outside(p: Vec): Vec {
  const torso = clamp((p[1] - 0.3) / 0.15, 0, 1) * clamp((1.24 - p[1]) / 0.12, 0, 1);
  const skull = clamp((p[1] - 1.08) / 0.12, 0, 1) * clamp((1.72 - p[1]) / 0.15, 0, 1);
  const [wide, deep] = [Math.max(0.25 * torso, 0.2 * skull), Math.max(0.27 * torso, 0.27 * skull)];
  if (wide < 0.01) return p;
  const near = Math.hypot(p[0] / wide, p[2] / deep);
  if (near >= 1) return p;
  // Por delante si ya va por delante; si no, por su lado.
  const k = 1 / Math.max(near, 0.25);
  return [p[0] * k, p[1], p[2] * k];
}

function triangle(S: Vec, W: Vec, pole: (way: Vec) => Vec, nearest: number) {
  const reach = add(W, S, -1);
  const way = unit(reach);
  const far = clamp(length(reach), nearest, FARTHEST);
  const a = (UPPER * UPPER - LOWER * LOWER + far * far) / (2 * far);
  const E = add(add(S, way, a), flat(pole(way), way), Math.sqrt(Math.max(UPPER * UPPER - a * a, 0)));
  const end = add(S, way, far);
  const first = unit(add(E, S, -1));
  const second = unit(add(end, E, -1));
  // El codo solo dobla hacia delante: eso fija el giro del brazo.
  const front: Vec = [0, 0, 1];
  const bent = Math.min(length(cross(first, second)) * 3, 1);
  const ahead = lerp(front, flat(second, first), bent);
  const inner = lerp(front, flat(first, second).map((v) => -v) as Vec, bent);
  return { way, E, W: end, first, second, ahead, inner: flat(inner, second) };
}

/** De dedos y pulgar en el espacio a giro de antebrazo y muñeca, y al revés. */
function toWrist(second: Vec, inner: Vec, fingers: Vec, thumb: Vec) {
  const side = flat(apply(swing(fingers, second), thumb), second);
  const twist = around(inner, side, second);
  const off = add(fingers, second, -dot(fingers, second));
  const angle = Math.atan2(length(off), dot(fingers, second));
  const dir = length(off) < 1e-5 ? ([0, 0, 0] as Vec) : unit(off);
  return { twist, tilt: angle * dot(dir, side), flex: angle * dot(dir, cross(second, side)) };
}
function fromWrist(second: Vec, inner: Vec, twist: number, flex: number, tilt: number) {
  const side = apply(spin(second, twist, [0, 0, 0]), inner);
  const angle = Math.hypot(flex, tilt);
  const dir = angle < 1e-5 ? side : unit(add(side.map((v) => v * tilt) as Vec, cross(second, side), flex));
  const fingers = unit(add(second.map((v) => v * Math.cos(angle)) as Vec, dir, Math.sin(angle)));
  return { fingers, thumb: apply(swing(second, fingers), side) };
}

/** Pasa un brazo escrito a mano a ángulos, ya dentro de sus límites. */
export function encode(sketch: Sketch, free = false): Joints {
  const fingers = unit(sketch.fingers);
  const W = outside(add(sketch.hand, fingers, -PALM));
  const S = shrug(W);
  const arm = triangle(S, W, () => sketch.pole, NEAREST);
  const turned = toWrist(arm.second, arm.inner, fingers, sketch.thumb);
  const reach = add(arm.W, shoulder, -1);
  return {
    way: unit(reach),
    far: length(reach),
    elbow: around(elbowZero(arm.way), flat(sketch.pole, arm.way), arm.way),
    twist: free ? turned.twist : limit(turned.twist, LIMITS.twist),
    flex: free ? turned.flex : limit(turned.flex, LIMITS.flex),
    tilt: free ? turned.tilt : limit(turned.tilt, LIMITS.tilt),
  };
}

/** Agarrando la barrera: dedos al frente y pulgar abajo, para que la palma mire hacia fuera. */
const GRIP = { fingers: [0, 0, 1] as Vec, thumb: [0, -1, 0] as Vec, pole: [1, 0.25, -0.35] as Vec };

/** Coloca el brazo: `free` va de agarrar la barrera, con los nudillos en `held`, a la pose. */
export function bend(plan: Joints, held: Vec, free: number) {
  // De la barrera a la pose también va en arco, sin encogerse junto al hombro.
  const from = add(add(held, GRIP.fingers, -PALM), shoulder, -1);
  const far = length(from) + (plan.far - length(from)) * free;
  const W = add(shoulder, unit(lerp(unit(from), unit(plan.way), free)), far + 0.14 * Math.sin(Math.PI * free));
  const clear = lerp(W, outside(W), free);
  const S = lerp(add(shoulder, [0.015, 0.045, 0.05]), shrug(clear), free);
  const swivel = (way: Vec) => {
    const zero = elbowZero(way);
    const grip = around(zero, flat(GRIP.pole, way), way);
    return apply(spin(way, grip + (plan.elbow - grip) * free, [0, 0, 0]), zero);
  };
  const arm = triangle(S, clear, swivel, 0.05 + (NEAREST - 0.05) * Math.min(free * 3, 1));
  const grip = toWrist(arm.second, arm.inner, GRIP.fingers, GRIP.thumb);
  const twist = grip.twist + (plan.twist - grip.twist) * free;
  const hand = fromWrist(arm.second, arm.inner, twist, grip.flex + (plan.flex - grip.flex) * free, grip.tilt + (plan.tilt - grip.tilt) * free);
  return { S, ...arm, twist, ...hand };
}
