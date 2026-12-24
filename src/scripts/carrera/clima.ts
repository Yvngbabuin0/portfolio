// El clima de cada etapa: sol, arena, nieve, tormenta eléctrica y lluvia. Una capa de aire va
// pegada al mapa, y las partículas pasan unas por detrás del Stand y otras por delante.
import { FULL, link } from './gl';

/** Cuántas partículas dibuja cada clima, y cuántas de ellas van por delante del Stand. */
const MANY = [80, 460, 680, 640, 420];
const AHEAD = 0.3;

const AIR = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float ratio;
uniform float time;
uniform float sky[5];
uniform vec4 bolt;   // rayo: dónde cae, semilla, brillo, y resplandor en las nubes
uniform sampler2D grain;
out vec4 colour;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(grain, (i + f + 0.5) / 256.0, 0.0).r;
}
float clouds(vec2 p) { return noise(p) * 0.55 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.15; }
float zig(float y, float k) { float i = floor(y); return mix(hash(vec2(i, k)), hash(vec2(i + 1.0, k)), y - i) - 0.5; }
void over(inout vec4 c, vec3 tint, float a) { c = vec4(tint * a, a) + c * (1.0 - a); }
void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  vec2 p = at / size.y, q = at / size;
  vec4 c = vec4(0);
  if (sky[0] > 0.01) {
    // Sol bajo, arriba a la derecha: haces anchos que se cruzan despacio.
    vec2 o = p - vec2(size.x / size.y * 0.98, -0.12);
    float r = length(o), a = atan(o.y, -o.x);
    float ray = noise(vec2(a * 9.0 + time * 0.05, 1.5)) * noise(vec2(a * 21.0 - time * 0.07, 8.5));
    over(c, vec3(1.0, 0.8, 0.42), sky[0] * clamp(exp(-r * 1.9) * 0.75 + smoothstep(0.18, 0.6, ray) * exp(-r * 0.85) * 0.6, 0.0, 0.85));
  }
  if (sky[1] > 0.01) {
    // Muros de polvo que cruzan de derecha a izquierda, más espesos abajo.
    float dust = clouds(vec2(p.x * 2.1 + time * 0.75, p.y * 3.4 - time * 0.05 + noise(vec2(p.x * 1.3 + time * 0.3, 4.0)) * 0.9));
    float veil = noise(vec2(p.x * 3.0 + time * 2.4, p.y * 22.0 + p.x * 1.5));
    float a = smoothstep(0.36, 0.74, dust + (q.y - 0.5) * 0.16) * 0.7 + smoothstep(0.55, 0.95, veil) * 0.16 + 0.14;
    over(c, mix(vec3(0.7, 0.42, 0.2), vec3(0.96, 0.76, 0.46), dust), sky[1] * min(a, 0.86));
  }
  if (sky[2] > 0.01) {
    // Ventisca suave, y escarcha que crece desde las esquinas.
    float drift = clouds(vec2(p.x * 1.7 + time * 0.12, p.y * 2.4 - time * 0.1));
    over(c, vec3(0.86, 0.93, 1.0), sky[2] * (0.16 + smoothstep(0.4, 0.8, drift) * 0.34 + q.y * 0.1));
    vec2 side = min(q, 1.0 - q) * vec2(size.x / size.y, 1.0);
    float rim = min(side.x, side.y) + side.x * side.y * 1.5;
    float ice = abs(noise(p * 13.0) - 0.5) * 0.16 + abs(noise(p * 37.0) - 0.5) * 0.1 + noise(p * 90.0) * 0.03;
    over(c, vec3(0.95, 0.985, 1.0), sky[2] * smoothstep(0.12, 0.0, rim + ice - 0.04) * 0.9 * (1.0 - smoothstep(0.55, 0.3, q.x) * smoothstep(0.6, 0.9, q.y)));
  }
  if (sky[3] > 0.01) {
    // Techo de nubes que se enciende por dentro con cada rayo.
    float roof = clouds(vec2(p.x * 2.2 + time * 0.09, p.y * 3.6 + time * 0.03));
    float a = 0.36 + smoothstep(0.3, 0.75, roof + (0.42 - q.y) * 0.7) * 0.5;
    float near = exp(-abs(at.x - bolt.x) / size.y * 1.9) * exp(-q.y * 1.4);
    over(c, mix(vec3(0.05, 0.05, 0.13), vec3(0.2, 0.2, 0.34), roof) + vec3(0.62, 0.68, 1.0) * bolt.w * (0.12 + near * roof * 1.5), sky[3] * a);
    if (bolt.z > 0.01) {
      float glow = 0.0;
      for (int i = 0; i < 3; i++) {
        float f = float(i), from = f * 0.2 * size.y, tall = i == 0 ? size.y * 0.86 : size.y * (0.3 + 0.1 * f);
        float y = at.y - from;
        if (y < 0.0 || y > tall) continue;
        float k = bolt.y + 0.5;
        float trunk = zig(at.y / 92.0, k) * 120.0 + zig(at.y / 27.0, k + 3.0) * 34.0 + zig(at.y / 9.0, k + 6.0) * 9.0;
        float limb = i == 0 ? 0.0 : (f * 2.0 - 3.0) * y * 0.75 + (zig(y / 31.0, k + f * 11.0) - zig(0.0, k + f * 11.0)) * 60.0;
        float d = abs(at.x - bolt.x - trunk - limb);
        float thin = i == 0 ? 1.0 : 0.5;
        glow += (exp(-d / (2.2 * thin)) + exp(-d / 16.0) * 0.4 * thin) * smoothstep(tall, tall * 0.7, y);
      }
      float a2 = min(glow * bolt.z, 1.0) * sky[3];
      over(c, vec3(0.93, 0.95, 1.0), a2);
    }
  }
  if (sky[4] > 0.01) {
    // Cielo gris y cortinas de lluvia que el viento empuja.
    float mist = clouds(vec2(p.x * 1.4 + time * 0.16 + p.y * 0.4, p.y * 1.8 - time * 0.12));
    over(c, vec3(0.3, 0.36, 0.5), sky[4] * (0.24 + smoothstep(0.35, 0.8, mist) * 0.36));
    float sheet = noise(vec2(p.x * 7.0 - p.y * 1.8 + time * 0.8, p.y * 0.8 - time * 1.6));
    over(c, vec3(0.72, 0.8, 0.94), sky[4] * smoothstep(0.55, 1.0, sheet) * 0.22);
  }
  colour = c;
}`;

const BITS_VERTEX = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float time;
uniform int kind;
uniform float many;
uniform float ahead;  // 1: las que pasan por delante del Stand
uniform float gust;
uniform vec4 rift;
uniform float torn;
out vec2 at;
out float lit;
flat out int shape;
float rnd(float n) { return fract(sin(n * 12.9898 + ahead * 5.7) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID);
  float a = rnd(id + 1.0), b = rnd(id + 71.0), d = rnd(id + 151.0), e = rnd(id + 233.0);
  float close = mix(0.35, 1.0, d * d) + ahead * 0.35 * e;
  float unit = clamp(size.y / 900.0, 0.7, 1.2);
  vec2 go, half_;
  shape = 0;
  lit = 1.0;
  vec2 sway = vec2(0);
  if (kind == 0) {          // motas de polvo al sol
    go = vec2(-9.0 - 14.0 * a, -5.0 - 10.0 * b);
    sway = vec2(sin(time * 0.5 + e * 40.0), cos(time * 0.4 + a * 40.0)) * 22.0;
    half_ = vec2(1.6 + 3.4 * close);
    lit = 0.35 + 0.5 * sin(time * (0.7 + e) + b * 40.0);
  } else if (kind == 1) {   // arena
    go = vec2(-1000.0 - 900.0 * close, 40.0 + 90.0 * (a - 0.4));
    sway = vec2(0, sin(time * 3.0 + e * 40.0) * 14.0);
    half_ = vec2(9.0 + 26.0 * close * e, 0.8 + 1.0 * close);
    lit = 0.35 + 0.55 * close;
    shape = 1;
  } else if (kind == 2) {   // nieve
    go = vec2(-70.0 - 90.0 * a, 62.0 + 120.0 * close);
    sway = vec2(sin(time * (0.8 + e) + b * 40.0), 0) * (14.0 + 26.0 * a);
    float big = step(0.96, e) * (1.0 + ahead);
    half_ = vec2(1.8 + 4.4 * close + big * 8.0);
    lit = big > 0.0 ? 0.5 : 0.95;
    shape = e > 0.8 && e < 0.96 ? 3 : 0;
    if (shape == 3) half_ *= 1.9;
  } else {                  // lluvia: fuerte en la tormenta, y más fina y constante en la otra
    bool heavy = kind == 3;
    go = vec2(heavy ? -520.0 : -260.0, heavy ? 1750.0 : 1250.0) * (0.75 + 0.5 * close);
    half_ = vec2((heavy ? 26.0 : 18.0) * (0.6 + close), 0.55 + 0.6 * close);
    lit = heavy ? 0.4 + 0.3 * close : 0.4 + 0.35 * close;
    shape = 1;
    if (ahead < 0.5 && id > many * 0.72) shape = 2;
  }
  go.x -= gust * (kind == 1 ? 500.0 : 260.0);
  half_ *= unit;
  vec2 room = size + 160.0;
  vec2 p, base;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  at = corner;
  if (shape == 2) {         // gotas que estallan en el mapa: anillos que se abren
    float beat = time * (1.3 + a * 0.7) + b * 9.0, turn_ = floor(beat), k = beat - turn_;
    base = vec2(rnd(id + turn_ * 3.7), rnd(id * 1.7 + turn_ * 5.3)) * size;
    p = base + corner * vec2(1.0, 0.62) * (3.0 + 22.0 * k) * unit;
    lit = (1.0 - k) * 0.75;
  } else {
    base = mod(vec2(a, b) * room + go * time, room) - 80.0 + sway;
    vec2 way = shape == 1 ? normalize(go) : vec2(1, 0);
    p = base + way * corner.x * half_.x + vec2(-way.y, way.x) * corner.y * half_.y;
  }
  // Sobre la grieta no llueve: ahí se lee.
  if (torn > 0.0) {
    vec2 o = abs(base - rift.xy) / (rift.zw * vec2(1.06, 1.02));
    float inside = 1.0 - smoothstep(0.94, 1.12, max(o.x, o.y));
    lit *= 1.0 - inside * min(torn * 1.5, 1.0) * ahead;
  }
  gl_Position = lit < 0.01 ? vec4(2, 2, 2, 1) : vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const BITS = `#version 300 es
precision highp float;
in vec2 at;
in float lit;
flat in int shape;
uniform vec3 tint;
uniform float amount;
out vec4 colour;
void main() {
  float r = length(at), s;
  if (shape == 1) s = exp(-at.y * at.y * 2.5) * smoothstep(-1.0, 0.7, at.x) * smoothstep(1.0, 0.85, at.x);
  else if (shape == 2) s = smoothstep(0.22, 0.05, abs(r - 0.75));
  else if (shape == 3) {
    // Copo en estrella, de seis puntas.
    float a = abs(mod(atan(at.y, at.x) + 0.5236, 1.0472) - 0.5236);
    vec2 p = vec2(cos(a), sin(a)) * r;
    float arm = smoothstep(0.13, 0.03, p.y) * smoothstep(1.0, 0.85, p.x);
    float twig = smoothstep(0.1, 0.02, abs(p.y - (p.x - 0.45) * 0.9)) * step(0.45, p.x) * smoothstep(0.85, 0.7, p.x);
    s = max(arm, twig);
  } else s = smoothstep(1.0, 0.25, r);
  colour = vec4(tint, 1.0) * s * lit * amount;
}`;

const TINTS = [
  [1, 0.93, 0.68],
  [1, 0.86, 0.6],
  [1, 1, 1],
  [0.8, 0.87, 1],
  [0.84, 0.91, 1],
];
/** El viento de cada clima, que también mueve la ropa: lo fijo y lo que va a rachas. */
const WIND = [
  [0.02, 0.03],
  [0.42, 0.22],
  [0.12, 0.1],
  [0.34, 0.3],
  [0.2, 0.16],
];

export interface Sky {
  /** La etapa, de 1 a 5. */
  stage: number;
  /** 0 a 1: aparece cuando la barrera se ha ido. */
  amount: number;
  rift: [number, number, number, number];
  torn: number;
  gust: number;
  still: boolean;
}

export async function createClima(gl: WebGL2RenderingContext) {
  const [air, bits] = await Promise.all([link(gl, FULL, AIR), link(gl, BITS_VERTEX, BITS)]);
  const empty = gl.createVertexArray();
  const sky = [0, 0, 0, 0, 0];
  let time = 40;
  let size = [1, 1, 1];
  let now: Sky = { stage: 1, amount: 0, rift: [0, 0, 1, 1], torn: 0, gust: 0, still: true };
  // El rayo: uno cada varios segundos, con un solo destello que se apaga suave.
  let wait = 2.5;
  let age = 9;
  let where = 0;
  let seed = 0;

  function pieces(ahead: 0 | 1) {
    if (now.amount < 0.01) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(bits.program);
    gl.bindVertexArray(empty);
    gl.uniform2f(bits.at('size'), size[0], size[1]);
    gl.uniform1f(bits.at('time'), time);
    gl.uniform1f(bits.at('ahead'), ahead);
    gl.uniform1f(bits.at('gust'), 0);
    gl.uniform4f(bits.at('rift'), ...now.rift);
    gl.uniform1f(bits.at('torn'), now.torn);
    // En pantallas pequeñas caben menos.
    const room = Math.min(1, Math.max(0.4, (size[0] * size[1]) / 1_300_000));
    sky.forEach((level, kind) => {
      if (level < 0.01) return;
      const many = Math.round(MANY[kind] * room * (ahead ? AHEAD : 1 - AHEAD));
      gl.uniform1i(bits.at('kind'), kind);
      gl.uniform1f(bits.at('many'), many);
      gl.uniform3f(bits.at('tint'), TINTS[kind][0], TINTS[kind][1], TINTS[kind][2]);
      gl.uniform1f(bits.at('amount'), level);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    });
  }

  return {
    resize(w: number, h: number, ratio: number) {
      size = [w, h, ratio];
    },
    /** Avanza el tiempo y devuelve el viento que hace, para la ropa. */
    advance(dt: number, next: Sky) {
      now = next;
      if (!next.still) time += dt;
      const ease = next.still ? 1 : 1 - Math.exp(-dt * 2.2);
      sky.forEach((level, i) => (sky[i] = level + ((i === next.stage - 1 ? next.amount : 0) - level) * ease));
      if (next.still) age = 9;
      else {
        age += dt;
        wait -= dt * (sky[3] > 0.5 ? 1 : 0);
        if (wait < 0) {
          wait = 3.5 + Math.random() * 4;
          age = 0;
          seed = Math.floor(Math.random() * 60);
          // A la derecha, detrás del Stand, o en el borde: donde no hay texto.
          where = size[0] * (size[0] >= 900 ? 0.68 + Math.random() * 0.28 : 0.15 + Math.random() * 0.7);
        }
      }
      return sky.reduce((sum, level, i) => sum + level * (WIND[i][0] + WIND[i][1] * Math.sin(time * 1.3 + i) * Math.sin(time * 0.47)), 0);
    },
    /** 0 a 1: cuánto alumbra ahora el rayo. */
    glare: () => Math.exp(-age * 5) * sky[3],
    active: () => now.amount > 0.01,
    behind(grain: WebGLTexture) {
      if (now.amount < 0.01) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(air.program);
      gl.bindVertexArray(empty);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, grain);
      gl.uniform1i(air.at('grain'), 0);
      gl.uniform2f(air.at('size'), size[0], size[1]);
      gl.uniform1f(air.at('ratio'), size[2]);
      gl.uniform1f(air.at('time'), time);
      gl.uniform1fv(air.at('sky'), sky);
      gl.uniform4f(air.at('bolt'), where, seed, Math.exp(-age * 7), Math.exp(-age * 3.2));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      pieces(0);
    },
    ahead: () => pieces(1),
  };
}
