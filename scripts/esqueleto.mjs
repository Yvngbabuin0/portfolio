// Dónde están las articulaciones, medido sobre el modelo original (x, alto, fondo).
export const CENTRE = -0.4213;
export const SCALE = 5;
const round = (v) => +v.toFixed(4);
export const toScene = (x, y, z) => [(x - CENTRE) * SCALE, y * SCALE - 1.2, z * SCALE];
/** Medidas del brazo derecho: se reflejan al lado positivo. */
const left = (x, y, z) => {
  const p = toScene(x, y, z);
  return [round(-p[0]), round(p[1]), round(p[2])];
};
export const JOINTS = {
  shoulder: left(-0.489, 0.447, -0.006),
  elbow: left(-0.5165, 0.37, 0),
  wrist: left(-0.532, 0.297, 0.013),
  knuckle: left(-0.542, 0.265, 0.017),
};
export const HEAD = [0, round(0.487 * SCALE - 1.2), 0];
const finger = (z, drop) => [left(-0.5425, 0.264, z), left(-0.537, 0.25, z), left(-0.521, 0.229 + drop, z)];
export const FINGERS = [finger(0.034, 0.002), finger(0.022, 0), finger(0.01, 0.002), finger(-0.001, 0.008)];
export const THUMB = [left(-0.526, 0.285, 0.027), left(-0.519, 0.27, 0.038), left(-0.517, 0.253, 0.042)];
// Ya en la escena: cintura y piernas (cadera, rodilla y tobillo), que no son simétricas.
export const WAIST = [0.045, 0.52, 0.02];
export const LEGS = [
  [[0.19, 0.12, 0.05], [0.288, -0.375, 0.085], [0.355, -0.98, 0]],
  [[-0.09, 0.12, 0.05], [-0.19, -0.375, 0.085], [-0.265, -0.98, 0]],
];
/** La rodilla tiene dos bisagras, a esta distancia por encima y por debajo de su centro. */
export const HINGE = 0.035;
/** Dónde se doblan la puntera, el vientre (sobre la cintura) y el cuello. */
export const TOES = LEGS.map(([, , ankle]) => [ankle[0], -1.14, 0.1]);
export const BELLY = [0.03, 0.7, 0.0];
export const NECK = [0, 1.09, -0.02];
/** Dónde gira cada pierna: en la ingle, por encima de donde se separan los muslos. */
export const GROIN = [[0.175, 0.21, 0.04], [-0.08, 0.21, 0.04]];
/** La última articulación de cada dedo, entre la segunda y la punta. */
export const LAST = 0.42;
