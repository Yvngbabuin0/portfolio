// Los aros de la energía de rotación: envuelven el brazo y las piernas y corren hacia la punta de los dedos.
// Cada uno se manda ya proyectado: centro y eje en pantalla, y lo tumbado que está, con el signo de qué mitad va delante.

/** Un punto en pantalla y su profundidad, los tres en px. */
export type Spot = [number, number, number];
export interface Joints {
  /** Hombro, codo, muñeca y nudillos del brazo que ataca. */
  arm: Spot[];
  /** El otro hombro. */
  other: Spot;
  /** La punta del índice. */
  nail: Spot;
  legs: Spot[][];
  neck: Spot;
  head: Spot;
}
export const HOOPS = 16;

export function hoops({ arm, nail, legs, neck, head }: Joints, turn: number, unit: number) {
  const axes = new Float32Array(HOOPS * 4);
  const tilts = new Float32Array(HOOPS * 2);
  let n = 0;
  const put = ([x, y]: Spot, [ax, ay, az]: Spot, radius: number, show: number) => {
    const flat = Math.hypot(ax, ay) || 1;
    const all = Math.hypot(ax, ay, az) || 1;
    axes.set([x, y, (ax / flat) * radius, (ay / flat) * radius], n * 4);
    // Nunca del todo de canto: siempre se ve que es un aro.
    tilts.set([Math.max(Math.abs(az / all), 0.3) * (az < 0 ? -1 : 1), show], n * 2);
    n++;
  };
  /** Reparte aros por una cadena de puntos; `size` da el radio según lo avanzado que va. */
  const along = (path: Spot[], many: number, size: (u: number) => number, clear?: number) => {
    const parts = path.slice(1).map((b, i) => b.map((v, k) => v - path[i][k]) as Spot);
    const long = parts.map((p) => Math.hypot(...p));
    const total = long.reduce((a, b) => a + b, 0);
    for (let i = 0; i < many; i++) {
      const u = (i + (turn % 1)) / many;
      let left = u * total;
      let k = 0;
      while (k < parts.length - 1 && left > long[k]) left -= long[k++];
      const f = left / (long[k] || 1);
      put(path[k].map((v, j) => v + parts[k][j] * f) as Spot, parts[k], size(u) * unit, k === clear ? 0 : Math.min(1, u * 7, (1 - u) * 7));
    }
  };
  // Los últimos salen del dedo, cada vez más pequeños. En la mano no hay ninguno: se tiene que ver que apunta.
  const [shoulder, elbow, wrist] = arm;
  const beyond = nail.map((v, i) => v + (v - wrist[i]) * 1.5) as Spot;
  along([shoulder, elbow, wrist, nail, beyond], 9, (u) => 0.27 - 0.2 * u, 2);
  legs.forEach((leg, i) => along(leg, 3, (u) => 0.3 - 0.1 * u + i * 0.02));
  put(head, head.map((v, i) => v - neck[i]) as Spot, 0.36 * unit, 1);
  return { axes, tilts };
}
