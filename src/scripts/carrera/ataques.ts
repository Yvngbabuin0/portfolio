// Cómo rompe el mapa cada etapa: el zarpazo, el Hamon de Jonathan, la ráfaga de Giorno, el tiempo
// parado de DIO y la uña de Johnny. Aquí van los tiempos y, en GLSL, la forma del hueco y su luz.

import { HOOPS } from './aros';

export interface Attack {
  /** Segundos desde que se lanza hasta que toca el mapa. */
  hit: number;
  /** Lo que tarda después en abrirse del todo. */
  wait: number;
  /** Lo que se lee en el aire, cuándo sale respecto al golpe y cuánto dura. */
  cry: string;
  from: number;
  lasts: number;
}
export const ATTACKS: Attack[] = [
  { hit: 0.38, wait: 0.17, cry: 'ズバッ', from: 0, lasts: 0.46 },
  { hit: 0.5, wait: 0.14, cry: '波紋疾走', from: -0.06, lasts: 0.5 },
  { hit: 0.34, wait: 0.86, cry: '無駄無駄無駄', from: 0, lasts: 1 },
  { hit: 1.65, wait: 0.12, cry: 'ザ・ワールド', from: -1.55, lasts: 0.95 },
  { hit: 1.1, wait: 0.34, cry: 'チュミミ〜ン', from: -0.1, lasts: 0.62 },
];
/** Los golpes de la ráfaga, y cada cuánto cae uno. */
export const BLOWS = 16;
export const RATE = 0.056;
/** DIO lanza los cuchillos a puñados: cuándo suelta el primero, cada cuánto otro y cuántos van en cada uno. */
export const THROW = { first: 0.56, every: 0.3, many: 5 };


/** Va dentro del programa de la barrera, que ya trae noise, zig, hash, rift, torn, box e inner. */
export const STRIKES = `
uniform sampler2D fists; // dos brazos con el puño cerrado, uno sobre otro
uniform vec2 palm;     // la mano que ataca
uniform vec4 shoulders;
uniform vec4 axes[${HOOPS}];  // aros: centro, y eje en pantalla con el largo del radio
uniform vec2 tilts[${HOOPS}]; // lo tumbados que están y cuánto se ven
uniform float since;   // segundos desde el golpe; negativo mientras se lanza
const vec3 SUN = vec3(1.0, 0.8, 0.26);
const float TAU = 6.2831853;

// Un hueco casi rectangular, de 0 en el centro a 1 en el borde.
float pane(vec2 o, float round_) {
  vec2 q = abs(o) / (rift.zw * vec2(1.13, 1.0));
  return pow(pow(q.x, round_) + pow(q.y, round_), 1.0 / round_);
}
// De dónde sale: el puño, la mano o el centro del Stand, según el ataque.
vec2 source() { return kind == 3 ? shoulders.xy : palm; }
float quick(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 4.0); }
vec2 blow(int i) {
  float f = float(i);
  return (vec2(fract(0.5 + f * 0.618034), fract(0.5 + f * 0.754878)) - 0.5) * 2.0 * rift.zw * vec2(0.92, 0.8);
}

float ripples(vec2 o) {
  float least = min(rift.z, rift.w), r = length(o), a = atan(o.y, o.x);
  float f = mix(r / least, pane(o, 4.5), smoothstep(0.3, 0.9, torn));
  float beat = max(since, 0.0);
  // El borde ondula como agua, mucho al principio y casi nada después.
  float wave = sin(a * 14.0 - time * 2.2) * 4.0 + sin(a * 9.0 + time * 1.6) * 4.0 + sin(r / 17.0 - beat * 26.0) * 34.0 * exp(-beat * 2.6);
  return (torn - f) * least + wave * min(torn * 2.0, 1.0);
}
float barrage(vec2 o) {
  float d = (max(torn - 0.36, 0.0) / 0.64 - pane(o, 5.0)) * min(rift.z, rift.w);
  float alive = min(torn / 0.36, 1.0);
  for (int i = 0; i < ${BLOWS}; i++) {
    float t = since - float(i) * ${RATE};
    if (t < 0.0) break;
    vec2 p = o - blow(i);
    float bite = zig(abs(atan(p.y, p.x)) * 3.2 + sign(p.y) * 20.0 * step(0.4, abs(sin(atan(p.y, p.x)))) + 30.0, float(i)) * 26.0;
    d = max(d, (min(rift.z, rift.w) * (0.3 + 0.12 * hash(vec2(i, 4))) + bite) * quick(t / 0.13) * alive - length(p));
  }
  return d;
}
// Cristal: cada trozo salta entero cuando le llega el turno. En w, lo cerca que está una junta.
vec2 shard = vec2(-1e3, 1e3); // la última cuenta, que la luz vuelve a usar
vec2 glass(vec2 o) {
  float cell = clamp(rift.z * 0.26, 62.0, 118.0);
  vec2 g = o / cell, id = floor(g);
  // Los puntos se calculan una sola vez: repetir la cuenta puede dar otro resultado en la gráfica.
  vec2 all_[25];
  int mine = 12;
  float best = 1e9;
  for (int i = 0; i < 25; i++) {
    vec2 n = id + vec2(i % 5 - 2, i / 5 - 2);
    all_[i] = n + 0.5 + (vec2(hash(n + 3.0), hash(n + 8.0)) - 0.5) * 0.8;
    float l = dot(g - all_[i], g - all_[i]);
    if (l < best) { best = l; mine = i; }
  }
  vec2 own = all_[mine];
  float reach = torn * 1.1;
  bool open = pane(own * cell, 5.0) < reach;
  float side = 1e9, seam = 1e9;
  for (int i = 0; i < 25; i++) {
    if (i == mine) continue;
    vec2 to = all_[i] - own;
    float l = dot((own + all_[i]) * 0.5 - g, normalize(to));
    seam = min(seam, l);
    if ((pane(all_[i] * cell, 5.0) < reach) != open) side = min(side, l);
  }
  side = min(side, 1.2) * cell;
  return vec2(open ? side : -side, max(seam, 0.0) * cell);
}
float spiral(vec2 o) {
  float least = min(rift.z, rift.w), r = length(o), a = atan(o.y, o.x), beat = max(since, 0.0);
  float f = mix(r / least, pane(o, 4.5), smoothstep(0.35, 0.95, torn));
  float turn_ = a * 5.0 - log(max(r, 1.0) / least) * 7.0 - time * 0.9 + exp(-beat * 2.4) * 26.0;
  float arms = 0.5 + 0.5 * sin(turn_);
  return (torn * (1.0 + 0.045 * (arms - 0.5)) - f - (1.0 - min(torn, 1.0)) * arms * 0.42 * min(torn * 4.0, 1.0)) * least;
}

float segment(vec2 p, vec2 a, vec2 b, out float k) {
  vec2 ab = b - a;
  k = clamp(dot(p - a, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
  return length(p - a - ab * k);
}
float plate(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void lay(inout vec4 c, vec3 tint, float a) { a = clamp(a, 0.0, 1.0); c = vec4(tint * a, a) + c * (1.0 - a); }

// Un brazo de la ráfaga: sale del hombro, con el puño más grande cuanto más cerca, y deja el aire rayado detrás.
void reach_(inout vec4 c, vec2 at, vec2 goal, int i, float t) {
  float f = float(i), seen = smoothstep(-0.07, -0.05, t) * smoothstep(0.36, 0.24, t);
  if (seen < 0.01) return;
  vec2 sh = i % 2 == 0 ? shoulders.xy : mix(shoulders.xy, shoulders.zw, 0.45), to = goal - sh;
  // Abiertos en abanico alrededor de la dirección del mapa.
  float base = atan(rift.y - sh.y, rift.x - sh.x), ang = base + (fract(f * 0.618034 + 0.31) - 0.5) * 2.9;
  vec2 dir = vec2(cos(ang), sin(ang)), side = vec2(dir.y, -dir.x);
  float k = quick((t + 0.07) / 0.1), full = box.z * (0.32 + 0.24 * hash(vec2(f, 5.0)));
  float s = box.z * (0.084 + 0.04 * hash(vec2(f, 8.0))) * (0.55 + 0.45 * k), l = full * k + s;
  vec2 o = at - sh;
  float x = l - dot(o, dir), y = dot(o, side);
  if (x < -s || x > l + s || abs(y) > s * 1.7) return;
  // Rayas de tinta y de luz: pegadas al puño y cada una de su largo.
  float row = floor(y / (0.075 * s) + 60.0), n = hash(vec2(row, f + 11.0)), m = hash(vec2(row + 7.0, f));
  float lash = step(0.42, n) * smoothstep(l * (0.45 + 0.55 * m), 0.0, x - s * 0.7) * step(s * 0.7, x) * smoothstep(1.35, 1.0, abs(y) / s);
  lay(c, m > 0.45 ? vec3(1.0, 0.86, 0.42) : vec3(0.2, 0.03, 0.3), lash * seen * 0.85);
  for (int g = 2; g >= 0; g--) {
    // Dos ecos por detrás del puño, y el puño.
    float u = x - float(g) * s * 0.55, thin = mix(1.0, 0.62, clamp(u / l, 0.0, 1.0));
    if (u < 0.0 || abs(y) > s * thin) continue;
    float tex = 0.375 * u / (2.0 * s), most = max(0.375 * l / (2.0 * s), 0.4);
    if (tex > 0.36) tex = 0.36 + (tex - 0.36) * 0.62 / max(most - 0.36, 0.62);
    vec4 arm = textureLod(fists, vec2(tex, (0.5 + 0.5 * y / (s * thin)) * 0.5 + float((i / 2) % 2) * 0.5), g == 0 ? 0.0 : 2.0);
    float a = arm.a * seen * (g == 0 ? 1.0 : 0.34);
    lay(c, arm.rgb / max(arm.a, 0.004) * 1.08, a);
  }
  // El golpe de luz en los nudillos al llegar.
  lay(c, vec3(1.0, 0.97, 0.8), exp(-length(vec2(x, y)) / (s * 0.5)) * smoothstep(0.09, 0.0, abs(t - 0.02)) * 0.8);
}

float bars(vec2 p, vec2 half_) { vec2 q = abs(p) - half_; return abs(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)); }
// Al abrirse el hueco, lo de alrededor del Stand se aparta del texto.
float aside(vec2 at) {
  float edge = rift.x + rift.z;
  return mix(1.0, size.x >= 900.0 ? smoothstep(edge - 10.0, edge + 50.0, at.x) : 0.0, smoothstep(0.45, 0.9, torn));
}
void gold(inout vec4 c, float d, float unit_, float a) {
  lay(c, SUN, exp(-d / (9.0 * unit_)) * 0.4 * a);
  lay(c, vec3(0.8, 0.36, 0.0), smoothstep(3.4 * unit_, 2.3 * unit_, d) * a);
  lay(c, vec3(1.0, 0.86, 0.12), smoothstep(2.3 * unit_, 1.2 * unit_, d) * a);
}
// Los rectángulos áureos alrededor del Stand: uno con sus cuadrados y su espiral, y otros girados detrás.
void frames(inout vec4 c, vec2 at) {
  float born = since + ${ATTACKS[4].hit}, unit_ = clamp(size.y / 900.0, 0.6, 1.2), out_ = smoothstep(2.8, 1.5, since) * aside(at);
  if (born < 0.0 || out_ <= 0.0) return;
  vec2 o = at - box.xy - box.zw * vec2(0.5, 0.5);
  float tall = box.z * 0.5;
  if (length(o) > tall * 2.6) return;
  for (int i = 0; i < 4; i++) {
    float f = float(i), k = quick((born - f * 0.12) / 0.5);
    if (k <= 0.0) continue;
    float a = (i == 0 ? -0.62 : f * 0.78 - 0.2) + (1.0 - k) * 2.2 + born * (i % 2 == 0 ? 0.05 : -0.07);
    vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * (o - (i == 0 ? vec2(0) : vec2(cos(f * 2.3), sin(f * 2.3)) * tall * 0.2));
    float h = tall * (i == 0 ? 1.0 : 1.12 - f * 0.17) * k;
    vec2 half_ = vec2(0.809, 0.5) * h;
    float d = bars(p, half_);
    if (i == 0 && abs(p.x) < half_.x && abs(p.y) < half_.y) {
      vec2 q = p + half_;
      vec4 b = vec4(0.0, 0.0, half_ * 2.0);
      for (int j = 0; j < 7; j++) {
        float s = min(b.z - b.x, b.w - b.y);
        if (q.x < b.x || q.x > b.z || q.y < b.y || q.y > b.w) break;
        int m = j % 4;
        float cut_ = m == 0 ? b.x + s : m == 1 ? b.y + s : m == 2 ? b.z - s : b.w - s;
        d = min(d, abs((m % 2 == 0 ? q.x : q.y) - cut_));
        if (m == 0) b.x = cut_; else if (m == 1) b.y = cut_; else if (m == 2) b.z = cut_; else b.w = cut_;
      }
      // La espiral pasa por las esquinas de los cuadrados: su centro cae a 0,7236 de cada lado.
      vec2 z = q - half_ * 2.0 * 0.7236;
      float r = max(length(z), 1.0), turn_ = (-log(r / (0.7434 * h)) / 0.3063 - atan(z.y, z.x) - 1.8026) / TAU;
      d = min(d, abs(fract(turn_ + 0.5) - 0.5) * r * 0.3063 * TAU);
    }
    gold(c, d, unit_, k * out_ * (i == 0 ? 1.0 : 0.85));
  }
}
// Los aros celestes. Se pintan en dos veces: la mitad de atrás antes que el cuerpo y la de delante después.
void spin(inout vec4 c, vec2 at, bool ahead_) {
  float born = since + ${ATTACKS[4].hit}, unit_ = clamp(size.y / 900.0, 0.6, 1.2), out_ = smoothstep(2.9, 1.7, since) * aside(at);
  for (int i = 0; i < ${HOOPS}; i++) {
    float show = tilts[i].y * smoothstep(0.0, 0.16, born - 0.15 - float(${HOOPS} - i) * 0.03) * out_;
    vec2 o = at - axes[i].xy, u = axes[i].zw;
    float r = length(u);
    if (show <= 0.0 || r < 1.0 || dot(o, o) > (r + 26.0) * (r + 26.0)) continue;
    vec2 q = vec2(dot(o, u), dot(o, vec2(-u.y, u.x))) / (r * r);
    if ((q.x * tilts[i].x < 0.0) != ahead_) continue;
    vec2 p = vec2(q.x / abs(tilts[i].x), q.y);
    float k = max(length(p), 0.001), d = abs(k - 1.0) * k / length(vec2(p.x / abs(tilts[i].x), p.y)) * r;
    float w = min(3.2 * unit_, r * 0.12);
    lay(c, vec3(0.1, 0.5, 1.0), exp(-d / (7.0 * unit_)) * 0.45 * show);
    lay(c, vec3(0.02, 0.2, 0.62), smoothstep(w + 1.4, w + 0.2, d) * show);
    // Un brillo que da vueltas: es lo que hace ver que gira.
    float shine = pow(0.5 + 0.5 * cos(atan(p.y, p.x) - time * 13.0 + float(i)), 6.0);
    lay(c, mix(vec3(0.42, 0.86, 1.0), vec3(1.0), shine), smoothstep(w, w - 1.3, d) * show);
  }
}

// La luz del ataque, por encima del mapa y del hueco.
vec4 blaze(vec2 at) {
  vec4 c = vec4(0);
  vec2 o = at - rift.xy, hand = source();
  float unit_ = clamp(size.y / 900.0, 0.6, 1.2);
  if (kind == 2) {
    float r = length(o);
    if (since < 0.0) {
      // Respira: el sol se recoge en el puño.
      vec2 h = at - hand;
      float q = length(h), k = clamp(1.0 + since / 0.5, 0.0, 1.0);
      float ring = fract(q / (120.0 * unit_) + k * 2.6);
      lay(c, SUN, smoothstep(0.16, 0.0, abs(ring - 0.5)) * smoothstep(380.0 * unit_, 40.0, q) * k);
      lay(c, vec3(1.0, 0.96, 0.75), exp(-q / (60.0 * unit_ * k + 1.0)) * k * 1.4);
    } else if (since < 1.6) {
      float a = abs(atan(o.y, o.x)), fade = exp(-since * 2.0);
      for (int i = 0; i < 5; i++) {
        float f = float(i), far = since * 1150.0 * unit_ - f * 105.0 * unit_;
        if (far < 0.0) continue;
        // Cada onda es una descarga: tiembla en picos.
        float jag = zig(a * 11.0 + 40.0, f + mod(floor(time * 14.0), 71.0)) * 26.0 + zig(a * 34.0 + 120.0, f + 3.0) * 9.0;
        float off = abs(r - far + jag);
        lay(c, SUN, (exp(-off / 20.0) * 0.75) * fade);
        lay(c, vec3(1.0, 0.98, 0.85), exp(-off / 4.5) * fade * 1.2);
      }
      float ray = smoothstep(0.55, 0.9, noise(vec2(a * 9.0 + 30.0, floor(time * 9.0) * 2.0)));
      lay(c, SUN, ray * exp(-r / (420.0 * unit_)) * exp(-since * 5.0) * 0.8);
    }
  } else if (kind == 3 && since > -0.1 && since < 1.3) {
    // Un estallido de rayas sale del Stand, como el fondo de la viñeta.
    vec2 from = at - mix(shoulders.xy, shoulders.zw, 0.5);
    float far = length(from), way_ = atan(from.y, from.x) * 22.0;
    float ink = smoothstep(0.3, 0.46, zig(way_ + 90.0, 3.0 + mod(floor(time * 15.0), 40.0)) + 0.16 * zig(way_ * 3.0 + 300.0, 9.0));
    lay(c, vec3(0.97, 0.88, 1.0), ink * smoothstep(box.z * 0.2, box.z * 0.5, far) * smoothstep(box.z * 1.5, box.z * 0.6, far) * smoothstep(-0.1, 0.0, since) * smoothstep(1.2, 0.9, since) * 0.55);
    for (int i = 0; i < ${BLOWS}; i++) {
      float t = since - float(i) * ${RATE};
      if (t < -0.07 || t > 0.36) continue;
      vec2 goal = rift.xy + blow(i), p = at - goal;
      if (t > 0.0) {
        float q = length(p), ang = abs(atan(p.y, p.x) + 0.0);
        float spike = 1.0 + zig(ang * 4.5 + 20.0, float(i) + 7.0) * 1.3;
        lay(c, inner, exp(-abs(q - quick(t / 0.25) * 170.0 * unit_) / 5.0) * exp(-t * 13.0) * 0.8);
        lay(c, vec3(1.0, 0.98, 0.88), smoothstep(66.0, 56.0, q / (spike * unit_)) * exp(-t * 17.0) * 0.85);
      }
      reach_(c, at, goal, i, t);
    }
  } else if (kind == 4) {
    // La esfera del tiempo sale del Stand; lo que toca se queda quieto.
    float born = since + ${ATTACKS[3].hit};
    if (since < 0.0) {
      // El mismo centro y el mismo ritmo que el círculo de .mundo (viaje.ts).
      float r = length(at - size * (size.x >= 900.0 ? vec2(0.78, 0.4) : vec2(0.76, 0.74))), far = quick(born / 0.8) * length(size) * 1.05;
      lay(c, vec3(0.95, 0.9, 1.0), exp(-abs(r - far) / 7.0) * smoothstep(0.75, 0.3, born));
      lay(c, outer, exp(-abs(r - far) / 46.0) * 0.6 * smoothstep(0.75, 0.3, born));
    }
    if (since < 0.12) {
      // Los suelta a puñados: vuelan desde la mano, se paran en el aire apuntando al centro y caen todos a la vez.
      for (int i = 0; i < 14; i++) {
        int turn_ = i / ${THROW.many};
        float f = float((i * 3) % 14), t = born - ${THROW.first} - float(turn_) * ${THROW.every} - float(i % ${THROW.many}) * 0.022;
        if (t <= 0.0) continue;
        float show = smoothstep(0.0, 0.025, t), k = quick(t / 0.2);
        float a = f / 14.0 * TAU + 0.2, near = 0.72 + 0.24 * hash(vec2(f, 2.0));
        vec2 away = vec2(cos(a), sin(a)) * rift.zw * vec2(1.02, 0.94) * near;
        float fall = clamp((since + 0.09) / 0.1, 0.0, 1.0);
        vec2 spot = rift.xy + away * (1.0 - fall * fall * 0.72), now = mix(hand, spot, k), fly = normalize(spot - hand);
        // La estela del lanzamiento.
        if (t < 0.34) {
          float thick, trail = segment(at, mix(hand, spot, quick((t - 0.07) / 0.2)), now, thick);
          float gone = 1.0 - smoothstep(0.12, 0.34, t);
          lay(c, outer, exp(-trail / (9.0 * unit_)) * thick * 0.7 * gone);
          lay(c, vec3(1.0, 0.95, 0.95), smoothstep(3.6 * unit_ * thick, 0.0, trail) * thick * gone);
        }
        vec2 way = normalize(mix(fly, -normalize(away), smoothstep(0.1, 0.3, t)) + 1e-4), p = at - now;
        p = vec2(dot(p, way), dot(p, vec2(-way.y, way.x))) / (unit_ * (0.95 + 0.5 * hash(vec2(f, 6.0))));
        if (abs(p.x) > 100.0 || abs(p.y) > 26.0) continue;
        // Acero: el filo recto por abajo, el lomo que baja hacia la punta y un vaciado que brilla.
        float back_ = mix(6.5, -4.5, smoothstep(26.0, 74.0, p.x));
        float blade = max(max(p.y - back_, -5.5 - p.y + smoothstep(56.0, 74.0, p.x) * 1.5), max(-p.x - 6.0, p.x - 74.0));
        float grip = plate(p + vec2(31.0, 0.0), vec2(25.0, 4.6 + 0.9 * cos(p.x * 0.16)), 3.0), stop_ = plate(p + vec2(5.0, 0.0), vec2(2.2, 8.5), 1.5);
        float any_ = min(min(blade, grip), stop_);
        lay(c, vec3(0.0), exp(-max(plate(p - vec2(8.0, -9.0), vec2(60.0, 4.0), 3.0), 0.0) / 6.0) * 0.4 * show * (1.0 - fall));
        lay(c, vec3(0.03, 0.02, 0.05), smoothstep(1.9, 0.7, any_) * show);
        float shine = 0.42 + 0.3 * smoothstep(-5.0, 6.0, p.y) + 0.5 * exp(-pow((p.x * 0.5 - p.y * 1.6 - 12.0 - 8.0 * sin(f * 2.0)) / 5.0, 2.0)) + 0.35 * smoothstep(-2.4, -3.4, p.y);
        lay(c, vec3(0.86, 0.9, 1.0) * shine, smoothstep(0.6, -0.6, blade) * show);
        lay(c, vec3(0.13, 0.09, 0.12) + 0.2 * smoothstep(0.0, 5.0, p.y) + 0.35 * smoothstep(2.0, 1.2, length(vec2(mod(p.x + 6.0, 15.0) - 7.5, p.y))), smoothstep(0.6, -0.6, grip) * show);
        lay(c, vec3(0.62, 0.6, 0.66), smoothstep(0.6, -0.6, stop_) * show);
        lay(c, vec3(1.0), exp(-length(p - vec2(60.0, 0.0)) / 6.0) * smoothstep(0.2, 0.26, t) * smoothstep(0.5, 0.3, t) * show);
      }
    } else if (since < 1.0) {
      // Las juntas del cristal, alrededor de donde ha caído el golpe.
      vec2 g = shard;
      lay(c, vec3(1.0, 0.96, 0.98), (exp(-g.y / 1.5) + exp(-g.y / 9.0) * 0.3) * smoothstep(1.55, 0.7, pane(o, 2.0)) * exp(-since * 4.5));
    }
  } else if (kind == 5) {
    frames(c, at);
    vec2 h = at - hand;
    if (since < 0.0) {
      // La uña gira en el dedo y sale disparada.
      float k = clamp(1.0 + since / 0.5, 0.0, 1.0), q = length(h), go = clamp((since + 0.13) / 0.13, 0.0, 1.0);
      float swirl = 0.5 + 0.5 * sin(atan(h.y, h.x) * 3.0 + log(max(q, 1.0)) * 5.0 + k * k * 46.0);
      lay(c, SUN, (pow(swirl, 4.0) * smoothstep(190.0 * unit_, 12.0, q) * 1.5 + exp(-q / (26.0 * unit_))) * k * (1.0 - go));
      if (go > 0.0) {
        vec2 tip = mix(hand, rift.xy, go);
        float along, off = segment(at, hand, tip, along);
        float coil = abs(off - 13.0 * unit_ * abs(sin(along * 34.0 - time * 60.0)));
        lay(c, SUN, (exp(-off / 12.0) + exp(-coil / 3.5)) * (0.3 + along));
        lay(c, vec3(1.0), exp(-length(at - tip) / (34.0 * unit_)) * 1.6);
      }
    } else if (since < 2.0) {
      // Espiral logarítmica de la proporción áurea, y los cuadrados que la construyen.
      float r = length(o), a = atan(o.y, o.x), far = quick(since / 0.7) * length(rift.zw) * 1.7, fade = exp(-since * 1.9);
      float u = (log(max(r, 1.0) / 6.0) / 0.3063 + a - 24.0 * (1.0 - exp(-since * 1.6))) / TAU;
      for (int i = 0; i < 2; i++) {
        float v = abs(fract(u + float(i) * 0.5) - 0.5) * r * 0.3063 * TAU * 0.5;
        lay(c, SUN, (exp(-v / (5.0 + r * 0.02)) * 0.55 + exp(-v / 2.0)) * smoothstep(far, far * 0.8, r) * fade * (i == 0 ? 1.0 : 0.5));
      }
    }
  }
  return c;
}
`;
