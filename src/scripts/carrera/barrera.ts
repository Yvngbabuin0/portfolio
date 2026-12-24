// La barrera de energía dorada. Rust mueve los bordes de la rasgadura y las chispas; aquí
// se pinta la luz, el vacío de detrás y el Stand, en su orden: vacío, cuerpo, barrera, dedos, chispas.
import wasmUrl from '../../wasm/telon.wasm?url';
import { STRIKES } from './ataques';
import { hoops, type Joints } from './aros';
import { createClima, type Sky } from './clima';
import { FULL, link } from './gl';
import type { createStand } from './stand';

interface Physics {
  memory: WebAssembly.Memory;
  curtain_new(): number;
  curtain_out(curtain: number): number;
  curtain_touches(curtain: number): number;
  curtain_resize(curtain: number, width: number, height: number): void;
  curtain_advance(curtain: number, dt: number, rest: number, hand: number, handY: number, grip: number, dust: number): void;
}

const ROWS = 24;
const MOTES = 700;
const SPARKS = 420;
const TOUCHES = 8;

/** Un programa por ataque: todos juntos en uno tardarían muchísimo en compilarse. */
const sceneOf = (kind: number) => `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;      // CSS px
uniform float ratio;
uniform float edges[${ROWS * 2}];
uniform float time;
uniform float power;    // la barrera se apaga al final
uniform float deep;     // el vacío de detrás
uniform vec4 box;       // dónde va el Stand, en CSS px
uniform vec2 used;      // parte de la textura que ocupa
uniform sampler2D stand;
uniform sampler2D front;
uniform sampler2D grain;
uniform float reveal;   // antes de asomar es solo una silueta
uniform vec4 hands;     // centro de las dos manos
uniform vec4 touches[8]; // cada dedo: dónde toca la barrera, radio del agujero y calor
uniform float shock;    // segundos desde que la atravesaron
uniform float claw;     // 0 a 1: los dedos acaban de clavarse
uniform float unit;
uniform float aura;
uniform vec3 outer;     // color del aura por fuera
uniform vec3 inner;     // y junto al cuerpo
uniform vec4 rift;      // grieta del mapa: centro y medio tamaño
uniform float torn;     // 0 cerrada, 1 abierta; se pasa un poco al abrirse
uniform float flash;    // el golpe, 1 y se apaga
out vec4 colour;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Ruido suave leído de una textura: mucho más barato que calcularlo.
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(grain, (i + f + 0.5) / 256.0, 0.0).r;
}
// Línea quebrada entre valores al azar, como un rayo.
float zig(float y, float k) { float i = floor(y); return mix(hash(vec2(i, k)), hash(vec2(i + 1.0, k)), y - i) - 0.5; }
float ridge(vec2 p) { return 1.0 - abs(noise(p) * 2.0 - 1.0); }
float star(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994, -0.587785252), k2 = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

float edgeAt(int side, float y) {
  float t = clamp(y / size.y, 0.0, 1.0) * ${ROWS - 1}.0;
  int i = clamp(int(t), 1, ${ROWS - 3});
  float f = t - float(i);
  float a = edges[side * ${ROWS} + i - 1], b = edges[side * ${ROWS} + i], c = edges[side * ${ROWS} + i + 1], d = edges[side * ${ROWS} + i + 2];
  return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
}

// Del ámbar profundo al blanco.
vec3 gold(float k) {
  vec3 c = mix(vec3(0.42, 0.13, 0.01), vec3(0.83, 0.38, 0.02), smoothstep(0.0, 0.32, k));
  c = mix(c, vec3(1.0, 0.66, 0.08), smoothstep(0.25, 0.6, k));
  c = mix(c, vec3(1.0, 0.86, 0.36), smoothstep(0.55, 0.9, k));
  return mix(c, vec3(1.0, 0.985, 0.88), smoothstep(0.88, 1.3, k));
}

// El vacío: cielo negro violáceo con estrellas de cinco puntas y líneas de velocidad.
vec3 abyss(vec2 at) {
  vec2 c = (at - size * vec2(0.5, 0.46)) / size.y;
  float r = length(c), a = atan(c.y, c.x);
  float cloud = noise(c * 2.6 + vec2(time * 0.03, 3.0)) * 0.6 + noise(c * 6.0 - time * 0.02) * 0.4;
  vec3 v = mix(vec3(0.025, 0.01, 0.075), vec3(0.3, 0.05, 0.4), smoothstep(0.42, 0.95, cloud));
  v += vec3(0.75, 0.15, 0.45) * smoothstep(0.75, 0.2, r) * 0.28;
  float rays = smoothstep(0.62, 0.95, noise(vec2(a * 26.0, floor(time * 7.0) * 3.7))) * smoothstep(0.32, 0.85, r);
  v += vec3(1.0, 0.62, 0.35) * rays * 0.34;
  for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? 46.0 : 118.0;
    vec2 g = at / cell, id = floor(g);
    float h = hash(id + float(i) * 31.0);
    if (h > 0.62) {
      vec2 o = (fract(g) - 0.5 - (vec2(hash(id + 3.0), hash(id + 9.0)) - 0.5) * 0.6) * cell;
      float big = (i == 0 ? 2.0 : 5.5) * (0.6 + h);
      float s = star(vec2(o.x, -o.y), big, 0.42);
      v += vec3(1.0, 0.9, 0.72) * smoothstep(0.8, -0.8, s) * (0.45 + 0.55 * sin(time * (1.0 + h * 3.0) + h * 60.0));
    }
  }
  return v;
}

// Un lado de la barrera: corrientes de luz que suben y se aprietan contra el borde.
vec4 energy(int side, vec2 at) {
  float x = side == 0 ? at.x : size.x - at.x;
  float raw = edgeAt(side, at.y);
  float w = size.x * 0.5;
  float open = smoothstep(2.0, 40.0, w - raw);
  // El borde es una descarga: picos que suben, y otros que saltan de sitio varias veces por segundo.
  float seed = float(side) * 7.0, beat = floor(time * 14.0);
  float flow = at.y + time * 150.0;
  float fray = zig(flow / 61.0, seed) * 44.0 + zig(flow / 23.0, seed + 2.0) * 22.0 + zig(at.y / 11.0, seed + mod(beat, 97.0)) * 10.0;
  float edge = raw + fray * open;
  float d = edge - x + 8.0 * (1.0 - open);                        // hacia dentro de la barrera
  // Cada dedo abre su propio tajo, desde donde toca hacia el centro.
  float heat = 0.0, ripple = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 one = touches[side * 4 + i];
    if (one.w <= 0.0) continue;
    vec2 o = at - one.xy;
    float r = length(o);
    if (one.z > 0.0) {
      float inward = side == 0 ? o.x : -o.x;
      float slash = length(vec2(min(inward, 0.0), o.y)) - one.z * (1.0 + zig(at.x / 13.0, mod(beat, 89.0) + float(i)) * 0.7) * (1.0 - smoothstep(0.0, abs(one.x - w) + 24.0, inward));
      d = min(d, slash);
    }
    // Al apoyarse, la barrera se enciende en la yema y tiembla en ondas.
    heat += one.w * (exp(-r / 14.0) * 0.8 + exp(-r / 55.0) * 0.13);
    ripple += one.w * sin(r / 9.0 - time * 26.0) * exp(-r / 85.0);
  }
  if (d < -90.0) return vec4(0);

  // Las corrientes no se estiran con la rasgadura: siguen en su sitio y solo se apartan junto al canto.
  float wave = 0.0;
  if (shock < 1.6) {
    float front = length(at - (hands.xy + hands.zw) * 0.5) - shock * 1250.0;
    wave = exp(-abs(front) / 30.0) * exp(-shock * 2.4);
  }
  float across = x + (exp(-max(d, 0.0) / 70.0) * 26.0 * open) + ripple * 5.0 + wave * 16.0;
  float world = side == 0 ? across : size.x - across;
  float up = at.y + time * 260.0;
  // Capas: velos anchos, corrientes y filamentos, cada una a su paso.
  float sway = (noise(vec2(world * 0.004, up * 0.0022)) - 0.5) * 92.0 + (noise(vec2(world * 0.011, up * 0.004 + 5.0)) - 0.5) * 24.0;
  float s = world + sway;
  float veil = noise(vec2(s * 0.0075, up * 0.0011 + 2.0));
  float stream = pow(ridge(vec2(s * 0.021, up * 0.0016)), 3.0);
  float stream2 = pow(ridge(vec2(s * 0.043 + 9.0, up * 0.0026 + time * 0.2)), 5.0);
  float thread = pow(ridge(vec2(s * 0.13 + sin(up * 0.007) * 0.8, up * 0.0034 + time * 0.35)), 11.0);
  float spark = pow(ridge(vec2(s * 0.34, up * 0.009 + time * 0.8)), 16.0) * noise(vec2(s * 0.03, up * 0.02 + time));
  float pulse = 0.93 + 0.07 * sin(time * 2.1 + at.y * 0.006);
  float k = 0.14 + veil * 0.4 + stream * 0.42 + stream2 * 0.34 + thread * 0.6 + spark * 0.7;
  // Pulsos de carga que suben por los filamentos.
  k += smoothstep(0.62, 0.95, noise(vec2(s * 0.05, at.y * 0.006 + time * 3.2))) * (stream + thread) * 0.24;
  k += heat + ripple * 0.16 + wave * 0.75;
  k *= pulse;
  float alpha = clamp(0.8 + veil * 0.35 + stream * 0.5 + stream2 * 0.3 + thread * 0.4, 0.0, 0.985);

  // Estrellas que suben con la corriente.
  for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? 96.0 : 210.0;
    vec2 g = vec2(world + sway * 0.4, at.y + time * (i == 0 ? 90.0 : 54.0)) / cell, id = floor(g);
    float h = hash(id + float(i) * 17.0);
    if (h > 0.55) {
      vec2 o = (fract(g) - 0.5 - (vec2(hash(id + 2.0), hash(id + 5.0)) - 0.5) * 0.5) * cell;
      float ang = time * (h - 0.75) * 2.0 + h * 30.0;
      o = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * o;
      float r = (i == 0 ? 8.0 : 21.0) * (0.55 + h * 0.6);
      float q = star(o, r, 0.45);
      float hollow = smoothstep(1.6, 0.2, abs(q) - (i == 0 ? 0.6 : 1.3));
      k += (hollow * 0.75 + exp(-max(q, 0.0) / 7.0) * 0.16) * (0.5 + 0.5 * sin(time * 1.7 + h * 50.0));
    }
  }

  // Los dedos al clavarse: destello en estrella y grietas de luz.
  for (int i = 0; i < 2; i++) {
    vec2 o = at - (i == 0 ? hands.xy : hands.zw);
    float r = length(o) / unit;
    if (r < 2.2) {
      vec2 way = o / max(length(o), 1.0);
      float crack = pow(ridge(way * 2.7 + float(i) * 5.3 + 20.0 + mod(floor(time * 11.0 + float(i) * 0.5), 61.0) * 1.7 + r * vec2(0.7, -0.5)), 38.0) * smoothstep(0.75 * claw + 0.02, 0.1, r);
      float flare = smoothstep(0.03, -0.02, star(vec2(o.x, -o.y) / unit, 0.42 * claw + 0.01, 0.34)) * 0.5;
      k += (crack * 1.5 + flare * 0.4) * claw;
      alpha = max(alpha, clamp((crack + flare + smoothstep(0.6, 0.2, r)) * claw, 0.0, 1.0));
    }
  }

  // Canto al rojo blanco, y luz que se derrama hacia la abertura.
  float body = smoothstep(-1.5, 2.5, d);
  k += (exp(-max(d, 0.0) / 9.0) * 1.0 + exp(-max(d, 0.0) / 60.0) * 0.45) * open;
  vec4 c = vec4(gold(k) * alpha, alpha) * body;
  float spill = (exp(min(d, 0.0) / 7.0) * 0.75 + exp(min(d, 0.0) / 28.0) * 0.38) * (1.0 - body) * open;
  c += vec4(vec3(1.0, 0.72, 0.24) * spill, spill * 0.35);
  // Rayos que recorren el canto, por dentro y por la abertura.
  if (d < 80.0) {
    for (int i = 0; i < 3; i++) {
      float f = float(i), hop = mod(floor(time * (11.0 + f * 3.0) + f * 0.4), 83.0) + f * 13.0 + seed;
      float path = (f - 1.0) * 24.0 + zig(at.y / 47.0, hop) * 62.0 + zig(at.y / 13.0, hop + 5.0) * 15.0;
      float lit = smoothstep(0.02, 0.2, zig(at.y / 210.0, hop + 9.0)) * open;
      float off = abs(d - path);
      float bolt = (exp(-off / 1.3) + exp(-off / 8.0) * 0.3) * lit;
      c = min(c + vec4(vec3(1.0, 0.9, 0.6) * bolt, bolt * 0.7), 1.0);
    }
  }
  // Se deshace en hebras al apagarse.
  float fade = smoothstep(1.0 - power, 1.0 - power + 0.35, thread * 0.5 + stream * 0.3 + veil * 0.35 + power * 0.65);
  return c * fade * smoothstep(0.0, 0.12, power);
}

// Cuánta figura hay alrededor de un punto del recuadro.
float mass(vec2 q, float lod) {
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  return textureLod(stand, vec2(q.x, 1.0 - q.y) * used, lod).a;
}
// El aura: llamas que nacen de la silueta y suben, con estrellas dentro. Medidas en altos del recuadro.
vec4 halo(vec2 q) {
  vec2 s = vec2(box.w / box.z, 1.0);
  vec2 p = q / s;
  float lod = log2(float(textureSize(stand, 0).y) * used.y * 0.016);
  // Lejos de la figura no hay nada que calcular.
  float close = 0.0;
  for (int i = 0; i < 4; i++) close += mass(q + vec2(0.0, float(i) * 0.065) * s, lod + 2.0);
  close += mass(q + vec2(0.07, 0.03) * s, lod + 2.0) + mass(q + vec2(-0.07, 0.03) * s, lod + 2.0) + mass(q - vec2(0.0, 0.06) * s, lod + 2.0);
  if (close < 0.004) return vec4(0);
  float flame = 0.0, glow = 0.0;
  float wide = (noise(vec2(p.x * 7.0 + 3.0, p.y * 7.0 + time * 1.9)) - 0.5) * 0.12, fine = (noise(vec2(p.x * 19.0, p.y * 15.0 + time * 3.4)) - 0.5) * 0.05;
  // Suma de potencias en vez del máximo: así no se notan los pasos.
  for (int i = 0; i < 14; i++) {
    float t = (float(i) + 0.5) / 14.0;
    float v = mass(q + vec2((wide + fine) * t, 0.004 + t * 0.2) * s, lod) * (1.0 - t * 0.9);
    v *= v;
    flame += v * v;
  }
  flame = min(pow(flame * 0.43, 0.25), 1.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    glow += mass(q + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 0.025 : 0.055) * s, lod + 1.0) / 8.0;
  }
  // Lenguas estrechas que suben más deprisa que el resto y se separan arriba.
  float lick = ridge(vec2(p.x * 21.0 + noise(vec2(p.x * 6.0, p.y * 6.0 + time * 1.5)) * 3.0, p.y * 4.5 + time * 2.4)) * 0.65 + ridge(vec2(p.x * 47.0 + noise(vec2(p.x * 9.0, p.y * 9.0 + time * 2.0)) * 3.0, p.y * 8.0 + time * 3.6)) * 0.35;
  float heat = max(flame, glow * 0.9) + (lick - 0.72) * 0.75 * smoothstep(1.0, 0.35, glow) * smoothstep(0.02, 0.3, flame + glow);
  float body = smoothstep(0.22, 0.6, heat);
  float core = smoothstep(0.78, 1.1, heat + glow * 0.25);
  vec3 tint = mix(outer, inner, smoothstep(0.3, 0.8, heat));
  tint = mix(tint, mix(inner, vec3(1.0), 0.74), core * 0.8);
  float alpha = body * mix(0.72, 0.95, core);
  float soft = smoothstep(0.0, 0.5, glow) * 0.55 * (1.0 - alpha);
  vec4 c = vec4(tint * alpha + mix(outer, inner, 0.2) * soft, alpha + soft * 0.8);
  vec2 g = vec2(p.x, p.y + time * 0.07) / 0.06, id = floor(g);
  float h = hash(id + 41.0);
  if (h > 0.55) {
    vec2 o = fract(g) - 0.5 - (vec2(hash(id + 3.0), hash(id + 9.0)) - 0.5) * 0.5;
    float lit = smoothstep(0.45, -0.45, star(vec2(o.x, -o.y), 0.1 + h * 0.1, 0.42) * 0.06 * box.w * ratio) * smoothstep(0.03, 0.2, flame + glow);
    c = mix(c, vec4(1.0, 0.94, 0.8, 1.0), lit * (0.55 + 0.45 * sin(time * 3.0 + h * 60.0)));
  }
  vec2 edge = smoothstep(vec2(0.0), vec2(0.07), q) * smoothstep(vec2(0.0), vec2(0.07), 1.0 - q);
  return min(c, 1.0) * edge.x * edge.y * aura;
}

const int kind = ${kind}; // 1 zarpazo, 2 ondas, 3 ráfaga, 4 tiempo parado, 5 espiral
${STRIKES}
// Cuatro zarpazos que recorren el mapa de arriba abajo, se ensanchan y se juntan.
float claws(vec2 o) {
  o = mat2(0.9945, -0.1045, 0.1045, 0.9945) * o;
  float reach = mix(-1.35, 1.5, smoothstep(0.0, 0.42, torn));
  float wide = max((torn - 0.3) / 0.7, 0.0);
  float gap = rift.z * 0.5;
  float d = -1e4;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    float s = o.y / (rift.w * (1.0 + 0.09 * sin(f * 2.1 + 0.6))) + 0.05 * sin(f * 1.7);
    float shape = 1.0 - pow(abs(s), 3.6);
    float thick = shape * mix(gap * 0.055, gap * 0.9, wide) * smoothstep(0.0, 0.3, reach - s);
    float bow = (o.y / rift.w) * (o.y / rift.w) * gap * 0.16;
    d = max(d, thick - abs(o.x + bow - (f - 1.5) * gap) - (shape < 0.0 ? 1e3 : 0.0));
  }
  return d;
}
// La grieta: cada ataque le da su forma, y todas comparten el canto roto y el vacío de dentro.
vec4 tear(vec2 at) {
  vec2 o = at - rift.xy;
  if (abs(o.x) > rift.z * 1.25 + 90.0) return vec4(0);
  float d = kind == 2 ? ripples(o) : kind == 3 ? barrage(o) : kind == 4 ? (shard = glass(o)).x : kind == 5 ? spiral(o) : claws(o);
  if (d < -70.0) return vec4(0);
  float gap = rift.z * 0.5, wide = max((torn - 0.3) / 0.7, 0.0);
  float rough = kind == 2 || kind == 5 ? 0.35 : kind == 4 ? 0.06 : 1.0;
  float fray = (noise(o * 0.021 + 5.0) - 0.5) * 30.0 + (noise(o * 0.07 + 9.0) - 0.5) * 13.0 + (noise(o * 0.23) - 0.5) * 5.0;
  float calm = clamp(gap * wide * 0.02 + 0.12, 0.0, 1.0) * rough;
  float e = d + fray * calm;
  float shimmer = 0.75 + 0.25 * noise(vec2(o.y * 0.03 - time * 3.0, o.x * 0.02 + time));
  // Dentro, el vacío de donde viene el Stand; en el centro se calma para poder leer.
  float hush = smoothstep(10.0, 150.0, e);
  vec3 deep = mix(abyss(at), vec3(0.055, 0.03, 0.09) + outer * 0.035, 0.35 + hush * 0.6);
  deep += outer * exp(-max(e, 0.0) / 46.0) * 0.6 * shimmer + inner * exp(-max(e, 0.0) / 15.0) * 0.8;
  deep += vec3(1.0) * exp(-max(e, 0.0) / 4.0) * 0.75;
  float body = smoothstep(-1.2, 1.2, e);
  // El canto del papel rasgado y la luz que se derrama sobre el mapa.
  float lip = e + 6.0 + (noise(o * 0.055 + 31.0) - 0.4) * 17.0 * calm;
  float paper = smoothstep(-1.0, 1.0, lip) * (1.0 - body);
  vec3 sheet = vec3(0.97, 0.92, 0.8) * (0.8 + 0.2 * noise(o * 0.3)) + inner * 0.12;
  float spill = exp(min(e, 0.0) / 17.0) * 0.75 * (1.0 - body) * (1.0 - paper) * shimmer;
  float shade = smoothstep(-22.0, 0.0, lip) * 0.45 * (1.0 - body) * (1.0 - paper);
  vec4 c = vec4(min(deep, 1.0), 1.0) * body + vec4(sheet, 1.0) * paper;
  c += vec4(inner * spill, spill * 0.6) + vec4(0, 0, 0, shade * (1.0 - spill));
  c += vec4(inner * 0.7 + 0.3, 0.7) * flash * exp(-abs(e) / 34.0) * 0.8;
  return c * smoothstep(0.0, 0.02, torn);
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  vec4 c = vec4(0);

  vec4 e = power > 0.0 ? energy(at.x < size.x * 0.5 ? 0 : 1, at) : vec4(0);
  if (deep > 0.0 && e.a < 0.98) c = vec4(abyss(at), 1.0) * deep;

  if (torn > 0.0) {
    vec4 t = tear(at);
    c = t + c * (1.0 - t.a);
    // Líneas de velocidad: van con el zarpazo, de lado a lado.
    if (flash > 0.02 && (kind == 1 || kind == 3)) {
      vec2 o = at - rift.xy;
      float line = smoothstep(0.7, 0.86, noise(vec2(o.y * 0.13 + o.x * 0.013, o.x * 0.0022 + time * 9.0)));
      float zone = smoothstep(1.5, 0.5, abs(o.y) / rift.w) * smoothstep(1.7, 0.7, abs(o.x) / rift.z);
      c += vec4(mix(inner, vec3(1.0), 0.6), 1.0) * line * zone * flash * 0.65 * (1.0 - c.a * 0.4);
      c = min(c, 1.0);
    }
  }

  if (since < 3.0) {
    vec4 b = blaze(at);
    if (kind == 5) spin(b, at, false);
    c = b + c * (1.0 - b.a);
  }

  vec2 q = (at - box.xy) / box.zw;
  vec4 body = vec4(0);
  float ahead = 0.0;
  if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    vec2 t = vec2(q.x, 1.0 - q.y) * used;
    body = textureLod(stand, t, 0.0);
    if (aura > 0.0 && body.a < 0.99) {
      vec4 fire = halo(q);
      c = fire + c * (1.0 - fire.a);
    }
    ahead = texture(front, t).r;
    vec3 seen = mix(vec3(0.05, 0.015, 0.1) * body.a, body.rgb, reveal);
    c = vec4(seen, body.a) + c * (1.0 - body.a);
  }
  if (kind == 5 && since < 3.0) spin(c, at, true);
  if (power > 0.0) {
    c = e + c * (1.0 - e.a);
    // Los dedos, por delante de todo.
    float over = clamp(ahead / max(body.a, 0.001), 0.0, 1.0) * body.a;
    c = mix(c, vec4(body.rgb / max(body.a, 0.001), 1.0), over);
  }
  colour = c;
}`;

const MOTE_VERTEX = `#version 300 es
layout(location=0) in vec4 mote; // x, y, brillo, tamaño
uniform vec2 size;
uniform float ratio;
out float glow;
out float spin;
void main() {
  glow = mote.z;
  spin = float(gl_VertexID) + mote.y * 0.012;
  gl_PointSize = mote.w * ratio * 3.6;
  gl_Position = mote.z < 0.01 ? vec4(2, 2, 2, 1) : vec4(mote.xy / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const MOTE_FRAGMENT = `#version 300 es
precision highp float;
in float glow;
in float spin;
out vec4 colour;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  // Chispas con forma de estrella de cinco puntas.
  float a = atan(p.y, p.x) + spin;
  float arm = cos(a * 5.0) * 0.5 + 0.5;
  float r = mix(0.2, 0.62, pow(arm, 2.2));
  float s = smoothstep(r, r - 0.16, d) + exp(-d * d * 7.0) * 0.45;
  s *= glow * smoothstep(1.0, 0.7, d);
  colour = vec4(vec3(1.0, 0.84, 0.42) * s + pow(s, 3.0) * 0.6, s * 0.4);
}`;

// Las chispas son trazos: más largos cuanto más deprisa van.
const SPARK_VERTEX = `#version 300 es
layout(location=0) in vec4 body; // x, y y velocidad
layout(location=1) in float glow;
uniform vec2 size;
out vec2 at;
out float lit;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  lit = glow;
  float fast = length(body.zw);
  vec2 way = body.zw / max(fast, 1.0);
  // Muchas finas y alguna gorda.
  float big = fract(float(gl_InstanceID) * 0.618034);
  big = 0.55 + big * big * big * 1.5;
  vec2 p = body.xy + way * (at.x - 0.8) * (3.0 + fast * 0.034) * sqrt(big) + vec2(-way.y, way.x) * at.y * 4.6 * big;
  gl_Position = glow <= 0.0 ? vec4(2, 2, 2, 1) : vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const SPARK_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
in float lit;
out vec4 colour;
void main() {
  // La cabeza al blanco y la cola en brasa, cada vez más fina.
  float along = at.x * 0.5 + 0.5;
  float side = abs(at.y) / (0.06 + 0.94 * along * along);
  float shape = smoothstep(0.0, 0.5, along) * smoothstep(1.0, 0.88, along) * smoothstep(0.0, 0.35, lit);
  float core = smoothstep(0.42, 0.08, side) * shape;
  float glow = exp(-side * side * 4.0) * smoothstep(1.0, 0.7, abs(at.y)) * shape;
  vec3 ember = mix(vec3(0.85, 0.24, 0.0), vec3(1.0, 0.62, 0.08), along * lit);
  colour = vec4(mix(ember, vec3(1.0, 0.98, 0.86), core) * max(glow * 0.75, core), max(glow * 0.6, core));
}`;

export interface State {
  rest: number;
  hand: number;
  handY: number;
  grip: number;
  dust: number;
  power: number;
  deep: number;
  /** Ocho dedos, primero los de la izquierda de la pantalla: x, y, radio del agujero y calor. */
  touches: number[];
  /** Segundos desde que atravesaron la barrera. */
  shock: number;
  reveal: number;
  claw: number;
  unit: number;
  aura: number;
  /** Color del aura: por fuera y junto al cuerpo. */
  tint: number[];
  hands: [number, number, number, number];
  box: [number, number, number, number];
  /** La grieta del mapa: centro, medio tamaño y cuánto se ha abierto. */
  rift: [number, number, number, number];
  torn: number;
  /** Qué ataque es, de 1 a 5, y los segundos desde que tocó el mapa. */
  kind: number;
  since: number;
  /** Las articulaciones del Stand en pantalla y lo que mide allí un metro suyo, mientras ataca. */
  joints?: Joints;
  each?: number;
  flash: number;
  still: boolean;
}

export async function createBarrera(gl: WebGL2RenderingContext) {
  const [{ instance }, claw, mote, spark, clima] = await Promise.all([
    WebAssembly.instantiateStreaming(fetch(wasmUrl)),
    link(gl, FULL, sceneOf(1)),
    link(gl, MOTE_VERTEX, MOTE_FRAGMENT),
    link(gl, SPARK_VERTEX, SPARK_FRAGMENT),
    createClima(gl),
  ]);
  // Los demás ataques se preparan por detrás, de uno en uno; si alguien llega antes, ve el zarpazo.
  const scenes: (typeof claw | undefined)[] = [];
  const prepare = async (stage: number) => {
    // Primero el de donde está quien mira, y los que vienen después.
    for (const kind of [2, 3, 4, 5].sort((a, b) => ((a - stage + 9) % 9) - ((b - stage + 9) % 9))) scenes[kind] = await link(gl, FULL, sceneOf(kind));
  };

  const physics = instance.exports as unknown as Physics;
  const curtain = physics.curtain_new();
  const out = () => new Float32Array(physics.memory.buffer, physics.curtain_out(curtain), ROWS * 2 + MOTES * 4 + SPARKS * 5 + 1);

  const empty = gl.createVertexArray();
  const cloud = gl.createVertexArray();
  const points = gl.createBuffer();
  gl.bindVertexArray(cloud);
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  const streaks = gl.createVertexArray();
  const trails = gl.createBuffer();
  gl.bindVertexArray(streaks);
  gl.bindBuffer(gl.ARRAY_BUFFER, trails);
  [4, 1].forEach((many, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, many, gl.FLOAT, false, 20, i * 16);
    gl.vertexAttribDivisor(i, 1);
  });
  const grain = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, grain);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, crypto.getRandomValues(new Uint8Array(65536)));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  // Los brazos de la ráfaga, sacados del propio modelo. Hasta que llegan, un punto transparente.
  const fists = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, fists);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  void fetch('/img/brazos.webp')
    .then((answer) => answer.blob())
    .then((blob) => createImageBitmap(blob, { premultiplyAlpha: 'premultiply' }))
    .then((image) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fists);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      image.close();
    })
    .catch(() => {});

  const canvas = gl.canvas as HTMLCanvasElement;
  let width = 1;
  let height = 1;
  let ratio = 1;
  let time = 0;
  return {
    /** El clima avanza antes que el Stand, porque su viento mueve la ropa. */
    weather: (dt: number, sky: Sky) => clima.advance(dt, sky),
    thunder: () => clima.glare(),
    prepare,
    resize(w: number, h: number, r: number) {
      [width, height, ratio] = [w, h, r];
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(h * r);
      physics.curtain_resize(curtain, w, h);
      clima.resize(w, h, r);
    },
    /** Devuelve cuánto se mueve la barrera, para saber cuándo parar. */
    draw(dt: number, s: State, pixels: [number, number], stand: Awaited<ReturnType<typeof createStand>>) {
      if (!s.still) time += dt;
      new Float32Array(physics.memory.buffer, physics.curtain_touches(curtain), TOUCHES * 4).set(s.touches);
      physics.curtain_advance(curtain, dt, s.rest, s.hand, s.handY, s.grip, s.still ? 0 : s.dust);
      const data = out();
      const moving = data[data.length - 1];
      const [w, h] = stand.size();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      clima.behind(grain);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // En el escritorio solo se pinta el hueco del Stand.
      const alone = s.power <= 0 && s.deep <= 0 && s.torn <= 0 && s.since >= 3;
      if (alone) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(
          Math.floor(s.box[0] * ratio),
          Math.floor((height - s.box[1] - s.box[3]) * ratio),
          Math.ceil(s.box[2] * ratio),
          Math.ceil(s.box[3] * ratio),
        );
      }
      const scene = scenes[s.kind] ?? claw;
      gl.useProgram(scene.program);
      gl.bindVertexArray(empty);
      [stand.picture, stand.front, grain, fists].forEach((one, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, one);
      });
      gl.uniform1i(scene.at('stand'), 0);
      gl.uniform1i(scene.at('front'), 1);
      gl.uniform1i(scene.at('grain'), 2);
      gl.uniform1i(scene.at('fists'), 3);
      if (s.joints) {
        const { arm, other, nail } = s.joints;
        const from = s.kind === 5 ? nail : arm[3];
        gl.uniform2f(scene.at('palm'), from[0], from[1]);
        gl.uniform4f(scene.at('shoulders'), arm[0][0], arm[0][1], other[0], other[1]);
        if (s.kind === 5) {
          const { axes, tilts } = hoops(s.joints, time * 1.5, s.each ?? 1);
          gl.uniform4fv(scene.at('axes'), axes);
          gl.uniform2fv(scene.at('tilts'), tilts);
        }
      }
      gl.uniform1f(scene.at('reveal'), s.reveal);
      gl.uniform2f(scene.at('size'), width, height);
      gl.uniform1f(scene.at('ratio'), ratio);
      gl.uniform1fv(scene.at('edges'), data.subarray(0, ROWS * 2));
      gl.uniform1f(scene.at('time'), time);
      gl.uniform1f(scene.at('power'), s.power);
      gl.uniform1f(scene.at('deep'), s.deep);
      gl.uniform4fv(scene.at('touches'), s.touches);
      gl.uniform1f(scene.at('shock'), s.shock);
      gl.uniform1f(scene.at('claw'), s.claw);
      gl.uniform1f(scene.at('unit'), s.unit);
      gl.uniform1f(scene.at('aura'), s.aura);
      gl.uniform3f(scene.at('outer'), s.tint[0], s.tint[1], s.tint[2]);
      gl.uniform3f(scene.at('inner'), s.tint[3], s.tint[4], s.tint[5]);
      gl.uniform4f(scene.at('hands'), ...s.hands);
      gl.uniform4f(scene.at('box'), ...s.box);
      gl.uniform4f(scene.at('rift'), ...s.rift);
      gl.uniform1f(scene.at('torn'), s.torn);
      gl.uniform1f(scene.at('flash'), s.flash);
      gl.uniform1f(scene.at('since'), s.since);
      gl.uniform2f(scene.at('used'), pixels[0] / w, pixels[1] / h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      clima.ahead();
      if (moving < 0.6 && alone) return moving;

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(mote.program);
      gl.bindVertexArray(cloud);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(ROWS * 2, ROWS * 2 + MOTES * 4), gl.STREAM_DRAW);
      gl.uniform2f(mote.at('size'), width, height);
      gl.uniform1f(mote.at('ratio'), ratio);
      gl.drawArrays(gl.POINTS, 0, MOTES);

      gl.useProgram(spark.program);
      gl.bindVertexArray(streaks);
      gl.bindBuffer(gl.ARRAY_BUFFER, trails);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(ROWS * 2 + MOTES * 4, data.length - 1), gl.STREAM_DRAW);
      gl.uniform2f(spark.at('size'), width, height);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SPARKS);
      return moving;
    },
  };
}
