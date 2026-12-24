// Las poses del Stand y cómo pasa de una a otra. Cada pose es una lista de números, para poder
// moverlos todos con muelles: la cadera arranca antes que el pecho, y las garras llegan las últimas.
import type { Vec } from '../../data/esqueleto';
import { encode, type Joints, type Sketch } from './brazo';

/** Un brazo, como si fuera el izquierdo, y cuánto cierra cada dedo. */
interface Arm extends Sketch {
  /** Índice, corazón, anular, meñique y pulgar: negativo abre la garra, positivo la cierra. */
  curl: number | [number, number, number, number, number];
}
interface Plan {
  /** El brazo que se ve a la derecha y el que se ve a la izquierda, junto a la grieta. */
  arms: [Arm, Arm];
  /** Cadera (lado, giro), pecho (lado, giro, inclinación), cabeza (giro, lado, inclinación), giro entero y desplazamiento. */
  body: [number, number, number, number, number, number, number, number, number, number, number];
  /** Muslo, rodilla, pie y apertura, de cada pierna. */
  legs: [number, number, number, number, number, number, number, number];
}
export type Act = number[];

const ARM = 13;
export const readArm = (act: Act, which: 0 | 1): Joints & { curl: number[] } => {
  const a = act.slice(which * ARM, which * ARM + ARM);
  return { way: a.slice(0, 3) as Vec, far: a[3], elbow: a[4], twist: a[5], flex: a[6], tilt: a[7], curl: a.slice(8) };
};
export const readBody = (act: Act) => act.slice(ARM * 2, ARM * 2 + 11);
export const readLegs = (act: Act) => act.slice(ARM * 2 + 11);

const flat = (plan: Plan): Act => [
  ...plan.arms.flatMap((arm) => {
    const { way, far, elbow, twist, flex, tilt } = encode(arm);
    return [...way, far, elbow, twist, flex, tilt, ...(typeof arm.curl === 'number' ? Array<number>(5).fill(arm.curl) : arm.curl)];
  }),
  ...plan.body,
  ...plan.legs,
];

export const PLANS = {
  // Al salir de la barrera, como Rohan: un brazo por encima de la cabeza, el otro cruzado y la cadera quebrada.
  salida: {
    arms: [
      { hand: [-0.12, 0.66, 0.6], pole: [1, -0.4, 0.1], fingers: [-0.9, 0.25, 0.35], thumb: [0.1, 0.95, 0.2], curl: [-0.25, -0.1, 0.1, 0.25, -0.2] },
      { hand: [-0.04, 1.84, 0.1], pole: [1, 0.4, 0.1], fingers: [-0.95, -0.25, 0.15], thumb: [0.1, -0.5, 0.85], curl: -0.15 },
    ],
    body: [0.42, -0.5, -0.5, 0.6, -0.3, -0.4, 0.42, 0.12, 0.1, 0, 0],
    legs: [-1.5, 1.9, 0.8, -0.3, 0.3, 0.55, 0.9, -0.1],
  },
  // De una etapa a otra: vuela inclinado, con los brazos hacia atrás.
  vuelo: {
    arms: [
      { hand: [0.78, 0.4, -0.26], pole: [0.7, 0.2, -1], fingers: [0.4, -0.85, -0.25], thumb: [-0.2, -0.2, 0.9], curl: -0.05 },
      { hand: [0.72, 0.32, -0.22], pole: [0.7, 0.2, -1], fingers: [0.4, -0.88, -0.2], thumb: [-0.2, -0.2, 0.9], curl: -0.05 },
    ],
    body: [0.1, 0.1, -0.12, -0.1, 0.3, 0.1, -0.1, -0.25, -0.6, 0.02, 0],
    legs: [-1.05, 1.7, 0.7, -0.08, 0.5, 0.85, 0.9, -0.05],
  },
  // Coge impulso.
  impulso: {
    arms: [
      { hand: [0.26, 0.9, 0.7], pole: [1, -0.6, 0], fingers: [-0.6, 0.35, 0.65], thumb: [-0.3, 0.8, -0.3], curl: -0.1 },
      { hand: [0.66, 1.78, -0.06], pole: [1, -0.2, -0.3], fingers: [0.1, 0.95, -0.2], thumb: [-0.8, 0.1, 0.5], curl: -0.3 },
    ],
    body: [-0.05, 0.1, 0.12, -0.55, -0.15, 0.35, 0.05, 0.1, 0.1, 0.05, 0.02],
    legs: [-1.15, 1.75, 0.7, -0.2, 0.1, 0.6, 0.85, -0.1],
  },
  // Golpea: todo el cuerpo va detrás de la garra.
  golpe: {
    arms: [
      { hand: [0.8, 0.4, -0.22], pole: [0.8, 0.2, -1], fingers: [0.45, -0.8, -0.25], thumb: [-0.2, -0.2, 0.9], curl: 0.05 },
      { hand: [1.04, 0.74, 0.52], pole: [0.5, -0.5, -0.5], fingers: [0.86, -0.34, 0.35], thumb: [0.3, 0.9, 0.2], curl: -0.12 },
    ],
    body: [0.1, -0.2, -0.3, 0.75, 0.3, -0.5, 0.1, -0.1, -0.35, -0.1, 0.02],
    legs: [-1.3, 1.6, 0.6, -0.3, 0.6, 0.6, 0.9, -0.15],
  },
  // Hamon: recoge el aire con los dos puños en el pecho.
  respira: {
    arms: [
      { hand: [0.14, 0.86, 0.36], pole: [1, 0.1, -0.4], fingers: [-0.9, 0.3, 0.2], thumb: [0.1, 0.9, 0.3], curl: 0.8 },
      { hand: [0.2, 1.06, 0.34], pole: [1, 0.3, -0.4], fingers: [-0.9, 0.3, 0.2], thumb: [0.1, 0.9, 0.3], curl: 0.8 },
    ],
    body: [-0.1, 0.1, 0.14, -0.5, -0.22, 0.3, 0.05, -0.1, 0.1, 0.06, 0],
    legs: [-0.7, 1.4, 0.7, 0.14, 0.1, 0.7, 0.85, -0.16],
  },
  // Dos puñetazos a la altura del hombro, con la palma hacia abajo: seguidos hacen la ráfaga.
  gancho: {
    arms: [
      { hand: [0.34, 1.2, 0.12], pole: [1, 0.1, -0.6], fingers: [-0.1, 0, 1], thumb: [-1, 0, -0.1], curl: 0.9 },
      { hand: [0.98, 1.26, 0.62], pole: [0.6, 0.1, -0.5], fingers: [0.8, 0, 0.6], thumb: [-0.6, 0, 0.8], curl: 0.95 },
    ],
    body: [0.1, -0.2, -0.24, 0.7, 0.3, -0.5, 0.1, -0.06, -0.35, -0.08, 0.02],
    legs: [-1.1, 1.5, 0.6, 0.1, 0.5, 0.5, 0.9, -0.2],
  },
  directo: {
    arms: [
      { hand: [-0.3, 1.24, 0.98], pole: [1, 0, 0.1], fingers: [-0.45, 0, 0.9], thumb: [-0.9, 0, -0.45], curl: 0.95 },
      { hand: [0.36, 1.18, 0.1], pole: [1, 0.1, -0.7], fingers: [0.1, 0, 1], thumb: [-1, 0, 0.1], curl: 0.9 },
    ],
    body: [0.1, -0.1, -0.2, -0.6, 0.3, 0.1, 0.1, -0.06, -0.6, -0.08, 0.02],
    legs: [-1.1, 1.5, 0.6, 0.1, 0.5, 0.5, 0.9, -0.2],
  },
  // Echa la mano atrás, con los cuchillos entre los dedos.
  lanza: {
    arms: [
      { hand: [0.7, 0.62, -0.1], pole: [0.8, 0.1, -0.8], fingers: [0.4, -0.6, 0.4], thumb: [-0.4, 0.3, 0.8], curl: 0.1 },
      { hand: [0.02, 1.36, 0.5], pole: [1, 0.2, 0.2], fingers: [-0.7, 0.6, 0.2], thumb: [0.3, 0.7, 0.4], curl: 0.4 },
    ],
    body: [0, -0.1, -0.05, -0.45, 0.1, 0.1, 0.05, -0.05, -0.1, -0.02, 0.04],
    legs: [-0.9, 1.4, 0.6, 0.1, 0.2, 0.7, 0.8, -0.24],
  },
  // The World: los brazos en cruz y el pecho al cielo.
  mundo: {
    arms: [
      { hand: [1.0, 1.0, 0.06], pole: [0.3, -1, -0.3], fingers: [0.75, 0.55, 0.3], thumb: [-0.4, 0.6, 0.6], curl: [-0.35, -0.2, -0.05, 0.1, -0.4] },
      { hand: [1.02, 0.92, 0.1], pole: [0.3, -1, -0.3], fingers: [0.8, 0.45, 0.3], thumb: [-0.4, 0.6, 0.6], curl: [-0.35, -0.2, -0.05, 0.1, -0.4] },
    ],
    body: [0.1, 0, -0.06, 0, -0.42, -0.2, 0.05, -0.24, 0.05, -0.06, 0.06],
    legs: [-0.5, 1.1, 0.6, 0.3, -0.2, 0.8, 0.7, -0.34],
  },
  // El culatazo de la uña.
  retroceso: {
    arms: [
      { hand: [0.62, 0.7, 0], pole: [1, 0.1, -0.5], fingers: [0.2, -0.7, 0.6], thumb: [-0.5, 0.5, 0.3], curl: 0.2 },
      { hand: [0.66, 1.72, 0.5], pole: [0.8, -0.5, -0.4], fingers: [0.5, 0.84, 0.1], thumb: [-0.7, 0.4, 0.6], curl: [-0.45, 1.9, 2, 2, 0.7] },
    ],
    body: [0.34, 0.1, 0.2, 0.35, -0.1, -0.5, -0.1, -0.15, -0.25, -0.02, 0.08],
    legs: [-1.2, 1.7, 0.6, 0.3, -0.7, 1.7, 0.7, -0.3],
  },
  // 1. Como Jotaro: señala de frente y con la otra mano se baja la visera.
  '1': {
    arms: [
      { hand: [0.06, 1.5, 0.48], pole: [1, 0.1, -0.2], fingers: [-0.85, 0.45, 0.25], thumb: [-0.2, -0.7, 0.6], curl: [0.05, 0.2, 0.4, 0.6, -0.1] },
      { hand: [0.98, 0.98, 0.62], pole: [0.8, -0.7, -0.2], fingers: [0.72, 0, 0.7], thumb: [-0.2, 0.95, 0.05], curl: [-0.1, 1, 1.05, 1.1, 0.6] },
    ],
    body: [0.3, -0.4, -0.32, 0.12, -0.2, -0.32, 0.22, 0.14, 0.05, -0.08, 0],
    legs: [-0.75, 1.25, 0.7, -0.22, 0.3, 0.4, 0.85, -0.16],
  },
  // 2. Como Jonathan: la mano abierta delante de la cara y el otro brazo cruzado por debajo.
  '2': {
    arms: [
      { hand: [0, 1.25, 0.62], pole: [1, -0.75, 0.1], fingers: [-0.35, 0.93, 0.05], thumb: [-0.8, -0.25, -0.4], curl: [-0.3, -0.2, -0.05, 0.1, -0.35] },
      { hand: [-0.16, 0.6, 0.56], pole: [1, -0.3, 0.1], fingers: [-0.95, -0.1, 0.2], thumb: [0.05, 0.9, 0.4], curl: [-0.2, -0.05, 0.1, 0.25, -0.2] },
    ],
    body: [-0.4, 0.45, 0.46, -0.5, -0.22, 0.3, -0.3, 0.18, 0.12, 0, 0],
    legs: [0.15, 0.45, 0.85, -0.22, -1.2, 1.7, 0.8, 0.3],
  },
  // 3. Como Giorno: el puño en el pecho con el codo en alto, el otro en la cadera y las piernas muy abiertas.
  '3': {
    arms: [
      { hand: [0.16, 0.36, 0.3], pole: [1, 0.3, -0.8], fingers: [-0.75, -0.6, 0.2], thumb: [0.2, 0.3, 0.9], curl: [0.75, 0.8, 0.85, 0.9, 0.5] },
      { hand: [0.1, 1.06, 0.32], pole: [1, 0.6, -0.1], fingers: [-0.95, 0.15, 0.1], thumb: [0.1, 0.95, 0.2], curl: [0.7, 0.8, 0.85, 0.9, 0.4] },
    ],
    body: [0.12, -0.1, -0.08, 0.1, -0.12, -0.1, -0.08, 0.14, 0, -0.14, 0.14],
    legs: [-0.62, 1.2, 0.5, 0.36, -0.12, 0.55, 0.7, -0.42],
  },
  // 4. Como DIO, de espaldas: perfil hacia la grieta, una mano alzada junto a la cara y la otra abrazando la cintura.
  '4': {
    arms: [
      { hand: [-0.34, 0.5, 0.14], pole: [1, -0.3, -1], fingers: [-1, -0.15, -0.3], thumb: [0, 0.9, 0.2], curl: [0.1, 0.15, 0.2, 0.3, 0] },
      { hand: [-0.36, 1.56, 0.24], pole: [1, -1.2, 0.4], fingers: [-0.45, 0.85, 0.1], thumb: [0.6, 0.3, -0.6], curl: [-0.2, 0.05, 0.3, 0.45, -0.1] },
    ],
    body: [0.32, 0.1, -0.24, -0.15, -0.12, 1.25, 0, 0, -2.7, 0, 0.1],
    legs: [-0.8, 0.95, 0.4, 0.12, 0.55, 0.95, 0.75, -0.16],
  },
  // 5. Como Johnny con la energía de rotación: ladeado en el aire, apuntando al mapa con el índice y las piernas recogidas.
  '5': {
    arms: [
      { hand: [0.5, 0.5, 0.3], pole: [1, 0.1, -0.5], fingers: [-0.3, -0.6, 0.7], thumb: [-0.5, 0.5, 0.3], curl: 0.5 },
      { hand: [0.68, 1.3, 0.72], pole: [0.7, -0.7, -0.3], fingers: [0.85, 0.5, 0.1], thumb: [-0.6, 0.5, 0.6], curl: [-0.45, 1.9, 2, 2, 0.7] },
    ],
    body: [0.42, -0.1, 0.32, 0.2, 0.2, -0.5, 0, -0.1, -0.36, -0.06, 0.04],
    legs: [-1.7, 2.05, 0.6, 0.2, -1.1, 1.9, 0.7, -0.1],
  },
  // El disparo de Johnny en pantallas anchas: como la 5, con el brazo estirado del todo hacia el mapa.
  apunta: {
    arms: [
      { hand: [0.5, 0.5, 0.3], pole: [1, 0.1, -0.5], fingers: [-0.3, -0.6, 0.7], thumb: [-0.5, 0.5, 0.3], curl: 0.5 },
      { hand: [0.98, 1.46, 0.66], pole: [0.6, -0.7, -0.3], fingers: [0.85, 0.5, 0.1], thumb: [-0.6, 0.5, 0.6], curl: [-0.45, 1.9, 2, 2, 0.7] },
    ],
    body: [0.42, -0.1, 0.32, 0.2, 0.2, -0.5, 0, -0.1, -0.36, -0.06, 0.04],
    legs: [-1.7, 2.05, 0.6, 0.2, -1.1, 1.9, 0.7, -0.1],
  },
  // Y en el móvil, donde el mapa queda encima: apunta hacia arriba.
  apuntaArriba: {
    arms: [
      { hand: [0.5, 0.5, 0.3], pole: [1, 0.1, -0.5], fingers: [-0.3, -0.6, 0.7], thumb: [-0.5, 0.5, 0.3], curl: 0.5 },
      { hand: [0.42, 1.9, 0.34], pole: [1, -0.3, -0.2], fingers: [0.1, 0.99, 0.06], thumb: [-0.6, 0.1, 0.8], curl: [-0.45, 1.9, 2, 2, 0.7] },
    ],
    body: [0.1, -0.1, 0.05, 0.25, 0.05, -0.4, 0, -0.3, -0.3, 0.02, -0.04],
    legs: [-1.7, 2.05, 0.6, 0.2, -0.6, 1.7, 0.7, -0.15],
  },
  // La meta, como Kars: los brazos cruzados sobre la corona y el cuerpo en S.
  meta: {
    arms: [
      { hand: [-0.1, 1.86, 0.14], pole: [1, 0.3, 0.1], fingers: [-0.6, 0.75, 0.1], thumb: [-0.3, -0.35, 0.85], curl: -0.25 },
      { hand: [-0.02, 1.78, 0.3], pole: [1, 0.3, 0.1], fingers: [-0.65, 0.72, 0.1], thumb: [-0.3, -0.35, 0.85], curl: -0.25 },
    ],
    body: [0.46, 0.4, -0.48, -0.5, -0.28, 0.35, -0.3, 0.1, 0.1, 0, 0],
    legs: [0.25, 0.5, 0.9, -0.16, -1.3, 1.8, 0.8, 0.24],
  },
} satisfies Record<string, Plan>;

export type PoseName = keyof typeof PLANS;
export const ACTS = Object.fromEntries(Object.entries(PLANS).map(([name, plan]) => [name, flat(plan as Plan)])) as Record<PoseName, Act>;

/** Lo rápido que llega cada parte: cadera y piernas marcan, los dedos se quedan atrás. */
const PACE = [0, 1].flatMap(() => [1, 1, 1, 1, 0.95, 0.85, 0.8, 0.8, 0.7, 0.66, 0.62, 0.58, 0.7]).concat([1.2, 1.2, 1.05, 1.05, 1.05, 0.85, 0.85, 0.85, 1.1, 1.1, 1.1], [0.95, 0.95, 0.7, 0.95, 0.8, 0.8, 0.62, 0.8]);

/** Un cuerpo con inercia: arranca suave, persigue la pose que se le pide y se asienta casi sin rebote. */
export function createActor() {
  let now = [...ACTS.salida];
  const wish = [...now];
  const speed = now.map(() => 0);
  return {
    /** `pace` es la rapidez: unos 6 para acomodarse, 30 para un golpe. */
    move(goal: Act, dt: number, pace: number, snap: boolean): Act {
      if (snap) {
        now = [...goal];
        goal.forEach((v, i) => (wish[i] = v));
        speed.fill(0);
        return now;
      }
      // Pasos cortos: con golpes rápidos el muelle no se dispara.
      const steps = Math.max(1, Math.ceil(dt / 0.006));
      const h = dt / steps;
      for (let s = 0; s < steps; s++)
        for (let i = 0; i < now.length; i++) {
          const w = pace * PACE[i];
          wish[i] += (goal[i] - wish[i]) * (1 - Math.exp(-h * w * 1.8));
          speed[i] += (w * w * (wish[i] - now[i]) - 2 * 0.9 * w * speed[i]) * h;
          now[i] += speed[i] * h;
        }
      return now;
    },
  };
}
