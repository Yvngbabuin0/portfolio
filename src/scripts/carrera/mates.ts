import type { Vec } from '../../data/esqueleto';

// Matrices de 4 x 4 por columnas, lo justo.
export type Mat = number[];
export const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec): Vec => {
  const k = Math.hypot(...a) || 1;
  return [a[0] / k, a[1] / k, a[2] / k];
};
export const lerp = (a: Vec, b: Vec, k: number): Vec => add([a[0] * (1 - k), a[1] * (1 - k), a[2] * (1 - k)], b, k);
export const multiply = (a: Mat, b: Mat): Mat => {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
};
export const apply = (m: Mat, p: Vec): Vec => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as Vec;
/** Gira alrededor de `from` y lo lleva a `to`. */
const pivot = (x: Vec, y: Vec, z: Vec, from: Vec, to: Vec): Mat => {
  const m = [...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1];
  const moved = apply(m, from);
  return [...m.slice(0, 12), to[0] - moved[0], to[1] - moved[1], to[2] - moved[2], 1];
};
export const spin = (axis: Vec, angle: number, from: Vec, to = from): Mat => {
  const [x, y, z] = unit(axis);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const d = 1 - c;
  return pivot([c + x * x * d, y * x * d + z * s, z * x * d - y * s], [x * y * d - z * s, c + y * y * d, z * y * d + x * s], [x * z * d + y * s, y * z * d - x * s, c + z * z * d], from, to);
};
/** Lleva una dirección y su costado a otros. */
export const turn = (dir: Vec, side: Vec, newDir: Vec, newSide: Vec, from: Vec, to: Vec): Mat => {
  const basis = (d: Vec, s: Vec): [Vec, Vec, Vec] => {
    const a = unit(d);
    const b = unit(add(s, a, -dot(s, a)));
    return [a, b, cross(a, b)];
  };
  const A = basis(dir, side);
  const B = basis(newDir, newSide);
  const column = (k: number) => [0, 1, 2].map((r) => B[0][r] * A[0][k] + B[1][r] * A[1][k] + B[2][r] * A[2][k]) as Vec;
  return pivot(column(0), column(1), column(2), from, to);
};
/** Giro y desplazamiento como cuaternión dual: al mezclar huesos así, el volumen no se pierde. */
export const dual = (m: Mat): [number[], number[]] => {
  const [a, b, c] = [m[0], m[5], m[10]];
  // Se parte del mayor de los cuatro, para no dividir por casi nada.
  const all = [1 + a - b - c, 1 - a + b - c, 1 - a - b + c, 1 + a + b + c];
  const k = all.indexOf(Math.max(...all));
  const [x, y, z, w] = [
    [all[0], m[1] + m[4], m[8] + m[2], m[6] - m[9]],
    [m[1] + m[4], all[1], m[6] + m[9], m[8] - m[2]],
    [m[8] + m[2], m[6] + m[9], all[2], m[1] - m[4]],
    [m[6] - m[9], m[8] - m[2], m[1] - m[4], all[3]],
  ][k].map((v) => v / (2 * Math.sqrt(all[k])));
  const t: Vec = [m[12], m[13], m[14]];
  const half = add([t[0] * w, t[1] * w, t[2] * w], cross(t, [x, y, z]));
  return [[x, y, z, w], [half[0] / 2, half[1] / 2, half[2] / 2, -dot(t, [x, y, z]) / 2]];
};
export const mirror = (m: Mat): Mat => m.map((v, i) => ((i % 4 === 0) !== i < 4 ? -v : v));

/** El giro más corto de una dirección a otra. */
export const swing = (from: Vec, to: Vec): Mat => {
  const axis = cross(from, to);
  return spin(Math.hypot(...axis) < 1e-5 ? [1, 0, 0] : axis, Math.atan2(Math.hypot(...axis), dot(from, to)), [0, 0, 0]);
};
