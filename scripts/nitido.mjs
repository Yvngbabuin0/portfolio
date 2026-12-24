// Convierte los bordes borrosos de una imagen en bordes definidos, siguiendo el dibujo: a cada lado del borde el color avanza hasta encontrarse (filtro de choque de Weickert).
const blur = (from, w, h, sigma) => {
  const r = Math.ceil(sigma * 2.5);
  const core = Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = core.reduce((a, b) => a + b);
  const [half, out] = [new Float32Array(w * h), new Float32Array(w * h)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r; k++) v += core[k + r] * from[y * w + Math.min(Math.max(x + k, 0), w - 1)];
      half[y * w + x] = v / sum;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r; k++) v += core[k + r] * half[Math.min(Math.max(y + k, 0), h - 1) * w + x];
      out[y * w + x] = v / sum;
    }
  return out;
};

/** Deja cada panel liso sin tocar los bordes: quita las manchas y los poros (difusión de Perona y Malik). */
export function flatten(big, W, H, steps) {
  let now = Float32Array.from(big);
  for (let step = 0; step < steps; step++) {
    const next = Float32Array.from(now);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        for (const j of [x ? i - 1 : i, x < W - 1 ? i + 1 : i, y ? i - W : i, y < H - 1 ? i + W : i]) {
          const [r, g, b] = [now[j * 3] - now[i * 3], now[j * 3 + 1] - now[i * 3 + 1], now[j * 3 + 2] - now[i * 3 + 2]];
          const pass = 0.22 / (1 + (r * r + g * g + b * b) / 60);
          next[i * 3] += r * pass;
          next[i * 3 + 1] += g * pass;
          next[i * 3 + 2] += b * pass;
        }
      }
    now = next;
  }
  return Buffer.from(Uint8ClampedArray.from(now));
}

/** `big` es RGB de W × H. `edges`, de 0 a 1, dice cuánto se nota. */
export function redraw(big, W, H, edges) {
  let now = Float32Array.from(big);
  const way = new Float32Array(W * H);
  for (let step = 0; step < 24; step++) {
    if (step % 6 === 0) {
      const light = new Float32Array(W * H);
      for (let i = 0; i < light.length; i++) light[i] = now[i * 3] * 0.3 + now[i * 3 + 1] * 0.59 + now[i * 3 + 2] * 0.11;
      const v = blur(light, W, H, 3);
      const at = (x, y) => v[Math.min(Math.max(y, 0), H - 1) * W + Math.min(Math.max(x, 0), W - 1)];
      const [xx, xy, yy] = [0, 1, 2].map(() => new Float32Array(W * H));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const [a, b] = [(at(x + 1, y) - at(x - 1, y)) / 2, (at(x, y + 1) - at(x, y - 1)) / 2];
          const i = y * W + x;
          [xx[i], xy[i], yy[i]] = [a * a, a * b, b * b];
        }
      const [sx, sxy, sy] = [xx, xy, yy].map((one) => blur(one, W, H, 6));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const turn = 0.5 * Math.atan2(2 * sxy[i], sx[i] - sy[i]);
          const [c, s] = [Math.cos(turn), Math.sin(turn)];
          const m = v[i];
          const bend = c * c * (at(x + 1, y) + at(x - 1, y) - 2 * m) + s * s * (at(x, y + 1) + at(x, y - 1) - 2 * m) + (c * s * (at(x + 1, y + 1) + at(x - 1, y - 1) - at(x + 1, y - 1) - at(x - 1, y + 1))) / 2;
          // Donde apenas hay dibujo no se toca: saldrían manchas.
          const drawn = sx[i] + sy[i];
          way[i] = -Math.tanh(bend * 3) * (drawn / (drawn + 6));
        }
    }
    const next = new Float32Array(now.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const [l, r, t, b] = [x ? i - 1 : i, x < W - 1 ? i + 1 : i, y ? i - W : i, y < H - 1 ? i + W : i];
        const s = way[i];
        for (let k = 0; k < 3; k++) {
          const m = now[i * 3 + k];
          const side = s > 0 ? 1 : -1;
          const gx = Math.max((now[l * 3 + k] - m) * side, (now[r * 3 + k] - m) * side, 0);
          const gy = Math.max((now[t * 3 + k] - m) * side, (now[b * 3 + k] - m) * side, 0);
          next[i * 3 + k] = m + 0.4 * s * Math.hypot(gx, gy);
        }
      }
    now = next;
  }
  // Un pelo de suavizado, para que los bordes no salgan dentados.
  for (let k = 0; k < 3; k++) {
    const soft = blur(now.filter((_, i) => i % 3 === k), W, H, 0.7);
    for (let i = 0; i < soft.length; i++) now[i * 3 + k] = soft[i];
  }
  // Se guarda algo del original: el filtro solo deja manchas demasiado lisas.
  const out = Buffer.alloc(big.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(Math.max(Math.round(big[i] + (now[i] - big[i]) * edges), 0), 255);
  return out;
}
