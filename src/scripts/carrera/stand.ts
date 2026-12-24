// El Stand: el modelo de Jordan, con los huesos que le pone scripts/modelo.mjs. Los brazos se
// colocan solos hasta donde se le pide la mano, y sale en dos texturas: la figura y lo que ha
// pasado al otro lado de la barrera.
import { BACK, BELLY, CHAINS, CLOTHS, GROIN, HEAD, HINGES, JOINTS, LEGS, NECK, TOES, WAIST, type Vec } from '../../data/esqueleto';
import { link } from './gl';
import { bend } from './brazo';
import { add, apply, dual, lerp, mirror, multiply, spin, turn, unit, type Mat } from './mates';
import { fitParts } from './piezas';
import { createCloth, type Dual } from './telas';
import { readArm, readBody, readLegs, type Act } from './poses';

/** Distancia de la cámara y profundidad a la que está la barrera. */
export const EYE = 6;
export const WALL = 0.6;
const BONES = CLOTHS.reduce((most, one) => Math.max(most, one.first + one.points.length - 1), 0);

const vec3 = (v: Vec) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
const back = ({ scale, from }: { scale: Vec; from: Vec }) => `rest * ${vec3(scale)} + ${vec3(from)}`;
const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec4 normal; // en w, 1 si es máquina y 0 si es ropa
layout(location=2) in float cloth;
layout(location=3) in vec2 uv;
layout(location=4) in uvec4 joints;
layout(location=5) in vec4 weights;
layout(location=6) in float open;
uniform float range;
uniform vec4 turns[${BONES}]; // cada hueso, un cuaternión dual
uniform vec4 shifts[${BONES}];
uniform mat4 camera;
uniform mat4 lamp;
uniform float time;
uniform float wind;
out vec3 spot;
out vec3 facing;
out vec2 at;
out float claw;
out float thigh;
out vec3 rest;
out float sky;
out vec2 made;
out vec3 lit;
out vec3 was; // dónde estaba este punto al fotografiar el primer plano
void main() {
  sky = open;
  rest = position * range;
  vec3 p = position * range;
  // La capa y la cinta ondean.
  float w = cloth * wind * 0.4; // solo el temblor: lo demás lo mueve telas.ts
  p.x += sin(time * 1.7 + p.y * 3.0 + p.z * 2.0) * 0.05 * w;
  p.z += (sin(time * 1.3 + p.x * 4.0 + p.y * 2.0) * 0.07 - 0.03) * w;
  p.y += sin(time * 2.1 + p.z * 4.0) * 0.035 * w;
  // Se mezclan giros, no posiciones: así una rodilla doblada conserva su grosor.
  vec4 r = vec4(0.0), d = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    uint j = joints[i];
    float k = dot(turns[joints.x], turns[j]) < 0.0 ? -weights[i] : weights[i];
    r += turns[j] * k;
    d += shifts[j] * k;
  }
  float whole = 1.0 / length(r);
  r *= whole;
  d *= whole;
  vec4 q = vec4(p + 2.0 * cross(r.xyz, cross(r.xyz, p) + r.w * p) + 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz)), 1);
  spot = q.xyz;
  facing = normal.xyz + 2.0 * cross(r.xyz, cross(r.xyz, normal.xyz) + r.w * normal.xyz);
  made = vec2(normal.w, normal.z);
  at = uv;
  claw = 0.0;
  thigh = 0.0;
  was = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    uint j = joints[i];
    if ((j >= 6u && j <= 16u) || (j >= 21u && j <= 31u) || (j >= 45u && j <= 56u)) claw += weights[i];
    if (j == 33u || j == 36u || j == 39u || j == 40u) thigh += weights[i];
    was += weights[i] * (j == 1u ? ${back(BACK.head)} : j == 2u || j == 17u ? vec3(sign(rest.x), 1.0, 1.0) * (vec3(abs(rest.x), rest.yz) * ${vec3(BACK.cap.scale)} + ${vec3(BACK.cap.from)}) : ${back(BACK.body)});
  }
  // Un poco hacia fuera, para que una cara no se haga sombra a sí misma.
  lit = (lamp * vec4(q.xyz + normalize(facing) * 0.012, 1)).xyz * 0.5 + 0.5;
  gl_Position = camera * q;
}`;

const SHADOW = `#version 300 es
precision mediump float;
void main() {}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 spot;
in vec3 facing;
in vec2 at;
in float claw;
in float thigh;
in vec3 rest;
in float sky;
in vec2 made;
in vec3 lit;
in vec3 was;
uniform sampler2D colour;
uniform sampler2D relief;
uniform sampler2DShadow shadow;
uniform float shaded;
uniform sampler2D portrait; // la cabeza vista de frente, redibujada; en alfa, su profundidad
uniform vec3 eye;
uniform vec2 light;
uniform float glare;
uniform float grip;
uniform float time;
uniform float dye;       // 0 los colores del modelo, 1 los de la etapa
uniform vec3 cloth;
uniform vec3 metal;
uniform vec3 glass;
layout(location=0) out vec4 picture;
layout(location=1) out vec4 front;

float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0, 1);
  return mix(mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
             mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y), f.z);
}

// Lo que se refleja en el metal: vacío violeta abajo, luz dorada a los lados y un foco arriba.
vec3 around(vec3 r) {
  vec3 c = mix(vec3(0.05, 0.03, 0.09), vec3(0.3, 0.29, 0.36), smoothstep(-0.5, 0.9, r.y));
  c += vec3(1.0, 0.97, 0.9) * smoothstep(0.55, 0.95, dot(r, normalize(vec3(light.x, light.y + 0.5, 0.75)))) * 1.3;
  c += vec3(1.0, 0.66, 0.22) * smoothstep(0.35, 0.95, abs(r.x)) * (0.25 + 1.5 * glare);
  // Horizonte marcado, como en el metal pulido.
  c += vec3(0.75, 0.78, 0.9) * smoothstep(0.02, 0.1, r.y) * smoothstep(0.5, 0.12, r.y) * 0.32;
  return c;
}

/** Cuánta luz llega: 1 a pleno foco, 0 en sombra, con el borde difuminado. */
float reach() {
  if (shaded < 0.5) return 1.0;
  float a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) * 6.283;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  float s = 0.0;
  for (int i = 0; i < 16; i++) {
    float t = float(i) * 2.4;
    s += texture(shadow, vec3(lit.xy + r * vec2(cos(t), sin(t)) * sqrt((float(i) + 0.5) / 16.0) * 0.0026, lit.z - 0.0015));
  }
  return s / 16.0;
}

// Los materiales de las piezas de máquina: blindaje, acero, dorado y luz.
const vec3 PARTS[4] = vec3[4](vec3(0.6, 0.52, 0.38), vec3(0.05, 0.055, 0.08), vec3(0.6, 0.34, 0.08), vec3(0.1));

void main() {
  // -1 marca las piezas añadidas por piezas.ts; su textura dice de qué son.
  bool part = made.x < -0.5;
  int kind = int(at.x * 3.0 + 0.5);
  vec3 n = normalize(facing);
  vec3 v = normalize(eye - spot);
  if (!gl_FrontFacing) n = -n;
  vec3 bump = texture(relief, at).xyz;
  // Relieve fino sin tangentes guardadas: salen de cómo cambian la posición y la textura.
  vec3 dx = dFdx(spot), dy = dFdy(spot);
  vec2 ux = dFdx(at), uy = dFdy(at);
  float det = ux.x * uy.y - uy.x * ux.y;
  if (abs(det) > 1e-14) {
    vec3 t = (dx * uy.y - dy * ux.y) / det, b = (dy * ux.x - dx * uy.x) / det;
    float s = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-12));
    vec2 k = (bump.xy * 2.0 - 1.0) * mix(0.9, 0.35, made.x);
    n = normalize(n + (t * k.x - b * k.y) * s);
  }
  vec3 paint = texture(colour, at).rgb;
  float near = smoothstep(0.006, 0.002, length(fwidth(rest)));
  // Al ampliarla, la textura se ablanda: se realzan los bordes de lo pintado.
  if (near > 0.0) {
    vec3 soft = textureLod(colour, at, 2.0).rgb;
    paint = clamp(paint + clamp(paint - soft, -0.16, 0.16) * 0.9 * near, 0.0, 1.0);
  }
  // Primer plano: la imagen de frente, donde de verdad se ve esa superficie.
  vec2 spotted = vec2((was.x + 0.85) / 1.7, 1.0 - (was.y - 0.62) / 1.4275);
  vec4 drawn = texture(portrait, spotted);
  float shown = smoothstep(0.2, 0.45, made.y) * smoothstep(0.045, 0.02, abs(drawn.a * 1.6 - 0.8 - was.z)) * step(0.002, drawn.a);
  // Fuera de esa imagen no hay nada que proyectar.
  vec2 rim2 = min(spotted, 1.0 - spotted);
  shown *= smoothstep(0.0, 0.03, min(rim2.x, rim2.y));
  if (part) shown = 0.0;
  float seam = 0.0;
  if (shown > 0.0) {
    paint = mix(paint, drawn.rgb, shown);
    // Los paneles tienen el canto biselado: la luz se engancha en él.
    vec2 e = vec2(0.0016, 0.0);
    vec3 grey3 = vec3(0.3, 0.59, 0.11);
    vec2 slope2 = vec2(dot(texture(portrait, spotted + e).rgb - texture(portrait, spotted - e).rgb, grey3), dot(texture(portrait, spotted - e.yx).rgb - texture(portrait, spotted + e.yx).rgb, grey3));
    n = normalize(n - vec3(slope2, 0.0) * 1.1 * shown * made.x);
    seam = smoothstep(0.12, 0.45, length(slope2)) * shown * made.x;
  }
  vec3 base = part ? PARTS[kind] : pow(paint, vec3(2.2));
  // Por detrás los muslos venían sin pintar, porque los tapa la capa: llevan la tela del pantalón.
  float blank = part ? 0.0 : smoothstep(0.03, 0.25, thigh) * (1.0 - smoothstep(0.0, 0.35, made.y)) * (1.0 - smoothstep(0.0, 0.06, base.b - base.r));
  base = mix(base, vec3(0.3, 0.012, 0.02) * (0.7 + 1.2 * dot(base, vec3(0.33))) * (0.75 + 0.5 * noise(rest * vec3(38.0, 9.0, 38.0))), blank);
  if (part && kind != 3) {
    // Usadas, como el resto: vetas a lo largo del brazo, manchas y algún roce.
    float worn = noise(rest * vec3(70.0, 7.0, 70.0)) * 0.5 + noise(rest * vec3(190.0, 24.0, 190.0)) * 0.5;
    base *= mix(vec3(0.62, 0.53, 0.44), vec3(1.0), smoothstep(0.18, 0.62, worn));
    base *= 0.9 + 0.2 * noise(rest * 260.0);
  }
  float gold = smoothstep(0.3, 0.5, (base.g - base.b) / max(base.r, 0.001)) * smoothstep(0.75, 0.55, (base.r - base.g) / max(base.r, 0.001)) * smoothstep(0.08, 0.25, base.r);
  float robot = part ? 1.0 : clamp(max(smoothstep(0.3, 0.7, made.x), gold), 0.0, 1.0) * (1.0 - blank * 0.8);
  // De cerca la textura no da más de sí: se le añade poro y rayado, como hueso y metal viejos.
  float close = smoothstep(0.012, 0.003, length(fwidth(rest)));
  float pore = 0.5;
  if (close > 0.0) {
    vec3 g = rest * vec3(90.0, 34.0, 90.0);
    pore = noise(g) * 0.6 + noise(rest * 210.0) * 0.4;
    vec3 slope = vec3(noise(g + vec3(0.6, 0, 0)), noise(g + vec3(0, 0.6, 0)), noise(g + vec3(0, 0, 0.6))) - noise(g);
    float glassy = smoothstep(0.02, 0.15, base.b - base.r);
    n = normalize(n - slope * 0.5 * close * (1.0 - glassy) * (1.0 - robot));
    if (near > 0.0) pore += (noise(rest * vec3(560.0, 260.0, 560.0)) - 0.5) * 0.5 * near;
    base *= 1.0 + (pore - 0.5) * 0.55 * close * (1.0 - glassy) * (1.0 - robot);
    // La ropa lleva trama.
    vec2 w = rest.xy * 420.0;
    float weave = sin(w.x + w.y) * sin(w.x - w.y);
    base *= 1.0 + weave * 0.07 * near * (1.0 - robot);
  }
  float grey = dot(base, vec3(0.3, 0.59, 0.11));
  base = max(mix(vec3(grey), base, 1.16), 0.0);
  float shine = part ? (kind == 0 ? 0.72 : 0.92) : bump.z * (1.0 - blank);
  // El cristal azul de la máscara tiene luz propia.
  float gem = smoothstep(0.03, 0.2, base.b - base.r) * smoothstep(1.0, 1.2, spot.y);
  if (part) gem = 0.0;
  shine = max(shine, gem * 0.85);
  shine = mix(shine * 0.12, max(shine, 0.72), robot);
  // Cada material se reconoce por su color y se tiñe por separado; el hueso se queda igual.
  float top = max(max(base.r, base.g), max(base.b, 0.001));
  float isCloth = smoothstep(0.42, 0.7, (base.r - base.g) / top);
  float isMetal = smoothstep(0.24, 0.42, (base.g - base.b) / top) * (1.0 - isCloth);
  float isGlass = smoothstep(0.1, 0.35, (base.b - base.r) / top);
  vec3 dyed = mix(base, top * cloth, isCloth);
  dyed = mix(dyed, top * metal, isMetal);
  dyed = mix(dyed, top * glass, isGlass);
  // De las piezas sólo se tiñe el dorado.
  if (part) dyed = kind == 2 ? top * metal : base;
  base = mix(base, dyed, dye);
  // El metal refleja más de lo que difunde.
  vec3 body = base * mix(1.0, 0.6, robot) * (1.0 - seam * 0.45);
  vec3 l = normalize(vec3(light, 0.8));
  float key = max(dot(n, l), 0.0);
  float direct = reach();
  // En los huecos no entra la luz del ambiente.
  float air = mix(0.12, 1.0, smoothstep(0.1, 0.95, sky)) * (1.0 - 0.55 * blank);
  float fill = 0.5 + 0.5 * n.y;
  vec3 c = body * (smoothstep(0.02, 1.0, key) * direct * vec3(1.42, 1.32, 1.17) + air * (mix(vec3(0.035, 0.02, 0.07), vec3(0.12, 0.11, 0.17), fill) + max(n.z, 0.0) * vec3(0.24, 0.23, 0.25)));
  // La barrera lo ilumina por los lados.
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  float flank = smoothstep(0.1, 0.8, abs(n.x));
  c += base * vec3(1.0, 0.62, 0.2) * flank * glare * 0.45 * air;
  c += vec3(1.0, 0.68, 0.26) * rim * flank * (0.06 + 0.5 * glare) * air;
  c += vec3(0.4, 0.4, 0.6) * rim * 0.06 * air;
  vec3 r = reflect(-v, n);
  float fresnel = 0.35 + 0.65 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
  // La tela deja una pelusa de luz en el contorno.
  c += base * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.5 * (1.0 - robot) * air;
  c += around(r) * mix(vec3(0.05), base * 1.3 + 0.03, smoothstep(0.1, 0.6, shine)) * fresnel * (0.1 + shine * 1.5) * air;
  float spec = pow(max(dot(n, normalize(l + v)), 0.0), mix(18.0, 90.0, shine));
  c += (base * 0.9 + 0.06) * spec * (0.1 + shine * 2.0) * mix(0.15, 1.0, direct) * air;
  c += base * gem * (0.55 + 0.25 * sin(time * 2.4));
  if (part) {
    // La luz es del color de la máscara, late despacio y tiñe lo que tiene al lado.
    vec3 glow = mix(vec3(0.1, 0.85, 1.0), glass, dye);
    float beat = 0.88 + 0.12 * sin(time * 2.4);
    if (kind == 3) c = (glow * 1.5 + 0.03 + 0.12 * pow(max(dot(n, v), 0.0), 3.0)) * beat;
    else c += glow * at.y * at.y * at.y * (kind == 0 ? 0.55 : 0.75) * beat;
  }
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  picture = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  // Donde el dedo corta la barrera, la luz le quema el contorno.
  if (grip > 0.3 && claw > 0.5) picture.rgb = mix(picture.rgb, vec3(1.0, 0.88, 0.5), exp(-abs(spot.z - ${WALL.toFixed(2)}) / 0.012) * 0.85);
  front = vec4(grip > 0.3 && claw > 0.5 && spot.z > ${(WALL - 0.02).toFixed(2)} ? 1.0 : 0.0);
}`;

/** Deshace lo que hace scripts/modelo.mjs: diferencias con el anterior y bytes separados. */
function unpack(data: Uint8Array) {
  const head = new DataView(data.buffer, data.byteOffset, 16);
  const [vertices, count, range] = [head.getUint32(0, true), head.getUint32(4, true), head.getFloat32(8, true)];
  const words = new Uint16Array(vertices * 12);
  let from = 16;
  for (let k = 0; k < 12; k++) {
    for (let i = 0, value = 0; i < vertices; i++) {
      const code = data[from + i] | (data[from + vertices + i] << 8);
      value += (code >>> 1) ^ -(code & 1);
      words[i * 12 + k] = value;
    }
    from += vertices * 2;
  }
  const faces = new Uint32Array(count);
  for (let i = 0, value = 0; i < count; i++) {
    const code = data[from + i] | (data[from + count + i] << 8) | (data[from + count * 2 + i] << 16) | (data[from + count * 3 + i] << 24);
    value += (code >>> 1) ^ -(code & 1);
    faces[i] = value;
  }
  return { words, faces, range };
}

/** Lado del mapa de sombras y cuánto abarca desde el centro. */
const MAP = 2048;
const SPAN = 2.7;

export interface Pose {
  /** Píxeles que ocupa el encuadre, y qué se ve en él: centro y alto. */
  pixels: [number, number];
  frame: [number, number, number];
  time: number;
  yaw: number;
  /** Dónde van los nudillos de la mano izquierda; la otra es su reflejo. */
  hand: Vec;
  /** Tinte de la etapa: cuánto, y los colores de tela, metal y cristal. */
  dye: number[];
  /** 0 sin aura, 1 encendida. */
  aura: number;
  /** 1 los dedos enganchan la barrera, 0 sueltos. */
  grip: number;
  /** Cuánto se ha clavado cada dedo. */
  pierce: [number, number, number, number];
  look: [number, number];
  light: [number, number];
  glare: number;
  breath: number;
  wind: number;
  /** Aire del viaje, de -1 a 1; y si la ropa aparece ya quieta en su sitio. */
  gust?: number;
  settle?: boolean;
  /** La pose a la que va cuando ya está suelto. */
  act: Act;
  /** 0 firme, 1 la pose flotante. */
  style: number;
}

/** Un brazo entero, de hombro a puntas: 15 huesos, y luego la muñeca y la última falange de cada dedo. */
function arm(pose: Pose, which: 0 | 1): Mat[] {
  const { shoulder, elbow, wrist, knuckle } = JOINTS;
  const plan = readArm(pose.act, which);
  const free = pose.style;
  const k = pose.grip;
  const front: Vec = [0, 0, 1];
  const { S, E, W, first, second, ahead, inner, twist, fingers, thumb } = bend(plan, pose.hand, free);
  const rolled = (part: number) => apply(spin(second, twist * part, [0, 0, 0]), inner);
  const restUpper = unit(add(elbow, shoulder, -1));
  const restLower = unit(add(wrist, elbow, -1));
  const hand = turn(unit(add(knuckle, wrist, -1)), front, fingers, thumb, wrist, W);
  const bones = [
    turn(restUpper, front, unit(lerp(restUpper, first, 0.35)), front, shoulder, S),
    turn(restUpper, front, first, ahead, shoulder, S),
    turn(restLower, front, second, rolled(0.25), elbow, E),
    turn(restLower, front, second, rolled(0.8), wrist, W),
    hand,
  ];
  // La muñeca va a medio camino entre el antebrazo y la mano.
  const restHand = unit(add(knuckle, wrist, -1));
  const heel = turn(unit(add(restLower, restHand)), front, unit(add(second, fingers)), unit(add(rolled(1), thumb)), wrist, W);
  const tips: Mat[] = [];
  CHAINS.forEach((chain, i) => {
    const isThumb = i === 4;
    // Las garras nunca se quedan quietas del todo.
    const close = plan.curl[i] + Math.sin(pose.time * 1.7 + i * 0.8 + which * 2) * 0.05 + Math.sin(pose.time * 0.9 - i * 0.55 + which) ** 3 * 0.09;
    const stuck = isThumb ? pose.pierce[1] : pose.pierce[i];
    // Primero rectos, como garras; una vez dentro se doblan hacia fuera y enganchan.
    const curl = (isThumb ? 0.12 * k : k * (-0.42 + 1.02 * stuck)) + free * close * (isThumb ? 0.3 : 0.5 + i * 0.22);
    const hook = (isThumb ? 0.1 * k : k * (-0.4 + 0.95 * stuck)) + free * close * (isThumb ? 0.35 : 0.8);
    // La última falange va un poco detrás de las otras.
    const tip = (isThumb ? 0.06 * k : k * (-0.12 + 0.34 * stuck)) + free * (close * (isThumb ? 0.35 : 0.6) + 0.1 + Math.sin(pose.time * 1.7 + i * 0.8 + which * 2 - 0.9) * 0.05);
    const fan = isThumb ? 0.25 * k + 0.35 * free : k * (0.1 - i * 0.075) + free * (0.24 - i * 0.17);
    const axis: Vec = isThumb ? [0.6, 0, -0.8] : [0, 0, -1];
    const base = multiply(multiply(hand, spin([1, 0, 0], -fan, chain[0])), spin(axis, curl, chain[0]));
    const middle = multiply(base, spin(axis, hook, chain[1]));
    bones.push(base, middle);
    tips.push(multiply(middle, spin(axis, tip, chain[2])));
  });
  return [...bones, heel, ...tips];
}

/** Muslo, pierna, pie, rodilla y puntera. Una rodilla sube por la abertura de la capa y la otra pierna queda atrás. */
function limb(pose: Pose, which: 0 | 1): Mat[] {
  const hip = GROIN[which];
  const ankle = LEGS[which][2];
  const k = pose.style;
  const sway = Math.sin(pose.time * 1.4 + which * 1.3) * 0.03 * k;
  const [lift, fold, point, wide] = readLegs(pose.act).slice(which * 4);
  const thigh = multiply(spin([0, 0, 1], wide * k, hip), spin([1, 0, 0], lift * k + sway, hip));
  // La rodilla reparte el doblez entre dos bisagras, con la rodillera en medio.
  const half = (fold * k - sway) / 2;
  const knee = multiply(thigh, spin([1, 0, 0], half, HINGES[which][0]));
  const shin = multiply(knee, spin([1, 0, 0], half, HINGES[which][1]));
  const foot = multiply(shin, spin([1, 0, 0], point * k, ankle));
  return [thigh, shin, foot, knee, multiply(foot, spin([1, 0, 0], (0.3 * point - 0.1) * k + sway * 2, TOES[which]))];
}

/** Dónde está cada hueso en una pose. */
export function skeleton(pose: Pose): Mat[] {
  const k = pose.style;
  const [hipZ, hipY, chestZ, chestY, chestX, headY, headZ, headX, whole, aside, above] = readBody(pose.act);
  const body = spin([0, 1, 0], pose.yaw + whole * k, [0, 0, 0], [aside * k, above * k, 0]);
  // Contrapposto: la cadera cae hacia un lado y el pecho gira hacia el otro.
  const hips = multiply(body, multiply(spin([0, 0, 1], hipZ * k, WAIST), spin([0, 1, 0], hipY * k, WAIST)));
  /** Un giro repartido: `part` de él, alrededor de `at`. */
  const some = (part: number, [z, y, x]: Vec, at: Vec) => multiply(multiply(spin([0, 1, 0], y * part, at), spin([0, 0, 1], z * part, at)), spin([1, 0, 0], x * part, at));
  // La espalda se curva en dos sitios, y la cabeza se apoya en el cuello.
  const lean: Vec = [chestZ * k, chestY * k, pose.breath + chestX * k];
  const belly = multiply(hips, some(0.5, lean, WAIST));
  const chest = multiply(belly, some(0.5, lean, BELLY));
  const nod: Vec = [headZ * k, pose.look[0] + headY * k, pose.look[1] + headX * k];
  const neck = multiply(chest, some(0.3, nod, NECK));
  const head = multiply(neck, some(0.7, nod, HEAD));
  const legs = [limb(pose, 0), limb(pose, 1)].map((leg) => leg.map((m) => multiply(hips, m)));
  const arms = [arm(pose, 0).map((m) => multiply(chest, m)), arm(pose, 1).map((m) => multiply(chest, mirror(m)))];
  return [
    hips,
    head,
    ...arms[0].slice(0, 15),
    ...arms[1].slice(0, 15),
    chest,
    ...legs[0].slice(0, 3),
    ...legs[1].slice(0, 3),
    legs[0][3],
    legs[1][3],
    legs[0][4],
    legs[1][4],
    belly,
    neck,
    arms[0][15],
    arms[1][15],
    ...arms[0].slice(16),
    ...arms[1].slice(16),
  ];
}

/** Dónde toca cada dedo la barrera, y cuánto la pasa (negativo: lo que le falta). Primero la mano derecha. */
export function claws(pose: Pose): { at: Vec; deep: number }[] {
  const bones = skeleton(pose);
  return [1, 0].flatMap((side) =>
    CHAINS.slice(0, 4).map((chain, i) => {
      const ids = side ? [22 + i * 2, 23 + i * 2, 52 + i] : [7 + i * 2, 8 + i * 2, 47 + i];
      const joints = chain.map((p, j) => apply(bones[ids[Math.max(j - 1, 0)]], side ? [-p[0], p[1], p[2]] : p));
      const deep = Math.max(...joints.map((p) => p[2])) - WALL;
      const n = joints.findIndex((p) => p[2] >= WALL);
      if (n < 0) return { at: joints.reduce((a, b) => (b[2] > a[2] ? b : a)), deep };
      if (!n) return { at: joints[0], deep };
      const [a, b] = [joints[n - 1], joints[n]];
      return { at: lerp(a, b, (WALL - a[2]) / (b[2] - a[2])), deep };
    }),
  );
}

/** Dónde quedan las articulaciones en una pose. El brazo que ataca es el que se ve a la izquierda. */
export function joints(pose: Pose) {
  const bones = skeleton(pose);
  const flip = ([x, y, z]: Vec): Vec => [-x, y, z];
  const { shoulder, elbow, wrist, knuckle } = JOINTS;
  return {
    arm: [apply(bones[18], flip(shoulder)), apply(bones[19], flip(elbow)), apply(bones[21], flip(wrist)), apply(bones[21], flip(knuckle))],
    other: apply(bones[3], shoulder),
    nail: apply(bones[52], flip(CHAINS[0][3])),
    legs: [33, 36].map((id, i) => [apply(bones[id], LEGS[i][0]), apply(bones[id], LEGS[i][1]), apply(bones[id + 1], LEGS[i][2])]),
    neck: apply(bones[1], NECK),
    head: apply(bones[1], HEAD),
  };
}

export async function createStand(gl: WebGL2RenderingContext) {
  const [program, caster] = await Promise.all([link(gl, VERTEX, FRAGMENT), link(gl, VERTEX, SHADOW)]);
  const crisp = gl.getExtension('EXT_texture_filter_anisotropic');
  const dress = createCloth();
  let shadows = true;
  const texture = () => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  };
  gl.activeTexture(gl.TEXTURE0);
  const picture = texture();
  const front = texture();
  // Se dibuja con los bordes suavizados y luego se pasa a cada textura.
  const sharp = gl.createFramebuffer();
  const layers = [gl.createRenderbuffer(), gl.createRenderbuffer()];
  const depth = gl.createRenderbuffer();
  const flat = [picture, front].map((one) => ({ one, target: gl.createFramebuffer() }));
  gl.activeTexture(gl.TEXTURE2);
  const shade = texture();
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, MAP, MAP);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  const dark = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.activeTexture(gl.TEXTURE0);
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  let width = 1;
  let height = 1;
  let mesh: { vao: WebGLVertexArrayObject; count: number; range: number; colour: WebGLTexture; relief: WebGLTexture; portrait: WebGLTexture } | null = null;

  async function load() {
    const light = Math.min(innerWidth, innerHeight) < 600;
    const image = async (name: string) => {
      const answer = await fetch(`/modelo/${name}.avif`);
      if (!answer.ok) throw new Error(`Falta la textura ${name}`);
      return createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    };
    const shape = async () => {
      const answer = await fetch(`/modelo/${light ? 'stand-ligero' : 'stand'}.bin`);
      if (!answer.ok || !answer.body) throw new Error('Falta el modelo');
      return new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then((all) => unpack(new Uint8Array(all)));
    };
    const [bare, colourImage, reliefImage, portraitImage] = await Promise.all([shape(), image('color'), image('relieve'), light ? new ImageData(1, 1) : image('frente')]);
    const { range } = bare;
    const { words, faces } = fitParts(bare.words, bare.faces, range);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, words, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    for (let i = 0; i < 7; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, 24, 0);
    gl.vertexAttribPointer(1, 4, gl.INT_2_10_10_10_REV, true, 24, 8);
    gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, true, 24, 7);
    gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, 24, 12);
    gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, 24, 16);
    gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, 24, 20);
    gl.vertexAttribPointer(6, 1, gl.UNSIGNED_BYTE, true, 24, 6);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    const [colour, relief] = [colourImage, reliefImage].map((one) => {
      const made = texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, one);
      // Pocos niveles: más abajo se mezclarían piezas vecinas del atlas.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (crisp) gl.texParameteri(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      one.close();
      return made;
    });
    const portrait = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, portraitImage);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if ('close' in portraitImage) portraitImage.close();
    mesh = { vao, count: faces.length, range, colour, relief, portrait };
  }

  return {
    picture,
    front,
    load,
    ready: () => mesh !== null,
    /** Para equipos lentos: sin sombras propias. */
    lighten: () => {
      shadows = false;
    },
    size: () => [width, height] as [number, number],
    resize(w: number, h: number) {
      [width, height] = [Math.round(w), Math.round(h)];
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sharp);
      layers.forEach((one, i) => {
        gl.bindRenderbuffer(gl.RENDERBUFFER, one);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, one);
      });
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      for (const { one, target } of flat) {
        gl.bindTexture(gl.TEXTURE_2D, one);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one, 0);
      }
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    /** Borra la figura: con la barrera cerrada no se ve. */
    clear() {
      gl.clearColor(0, 0, 0, 0);
      for (const { target } of flat) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    draw(pose: Pose) {
      const pixels: [number, number] = [Math.min(Math.round(pose.pixels[0]), width), Math.min(Math.round(pose.pixels[1]), height)];
      if (!mesh) {
        this.clear();
        return pixels;
      }
      const bones = skeleton(pose);
      const [cx, cy, tall] = pose.frame;
      const [near, far] = [2, 10];
      const sy = (2 * EYE) / tall;
      const sx = sy * (pixels[1] / pixels[0]);
      const camera = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, -(far + near) / (far - near), -1, -cx * sx, -cy * sy, (EYE * (far + near) - 2 * far * near) / (far - near), EYE];

      // La figura vista desde el foco: lo que no se ve desde ahí queda en sombra.
      const l = unit([pose.light[0], pose.light[1], 0.8]);
      const x = unit([l[2], 0, -l[0]]);
      const y: Vec = [l[1] * x[2] - l[2] * x[1], l[2] * x[0] - l[0] * x[2], l[0] * x[1] - l[1] * x[0]];
      const lamp = new Float32Array([0, 1, 2].flatMap((k) => [x[k] / SPAN, y[k] / SPAN, -l[k] / SPAN, 0]).concat(0, 0, 0, 1));
      const duals: Dual[] = dress(bones.map(dual), { time: pose.time, wind: pose.wind, gust: pose.gust ?? 0, settle: pose.settle ?? false });
      const turns = new Float32Array(duals.flatMap(([one]) => one));
      const shifts = new Float32Array(duals.flatMap(([, one]) => one));
      const place = (one: typeof program, view: Float32Array) => {
        gl.useProgram(one.program);
        gl.uniform1f(one.at('range'), mesh!.range);
        gl.uniform4fv(one.at('turns'), turns);
        gl.uniform4fv(one.at('shifts'), shifts);
        gl.uniformMatrix4fv(one.at('camera'), false, view);
        gl.uniform1f(one.at('time'), pose.time);
        gl.uniform1f(one.at('wind'), pose.wind);
      };
      if (shadows) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
        gl.viewport(0, 0, MAP, MAP);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        place(caster, lamp);
        gl.bindVertexArray(mesh.vao);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, sharp);
      gl.viewport(0, 0, ...pixels);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      place(program, new Float32Array(camera));
      gl.uniformMatrix4fv(program.at('lamp'), false, lamp);
      gl.uniform1f(program.at('shaded'), shadows ? 1 : 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shade);
      gl.uniform1i(program.at('shadow'), 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, mesh.portrait);
      gl.uniform1i(program.at('portrait'), 3);
      gl.bindVertexArray(mesh.vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, mesh.colour);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, mesh.relief);
      gl.uniform1i(program.at('colour'), 0);
      gl.uniform1i(program.at('relief'), 1);
      gl.uniform3f(program.at('eye'), cx, cy, EYE);
      gl.uniform2f(program.at('light'), ...pose.light);
      gl.uniform1f(program.at('glare'), pose.glare);
      gl.uniform1f(program.at('grip'), pose.grip);
      gl.uniform1f(program.at('dye'), pose.dye[0]);
      ['cloth', 'metal', 'glass'].forEach((name, i) => gl.uniform3fv(program.at(name), pose.dye.slice(1 + i * 3, 4 + i * 3)));
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);

      flat.forEach(({ target }, i) => {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharp);
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
        // Entero: el tamaño y el formato tienen que coincidir.
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (pose.aura > 0) {
        // Las copias pequeñas y borrosas de la silueta dan forma al aura.
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, picture);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      return pixels;
    },
  };
}
