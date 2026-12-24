// Convierte un retrato del Stand (PNG con transparencia) en un grabado a tinta para el periódico.
// Uso: node scripts/grabado.mjs retrato.png
import sharp from 'sharp';

const [width, height] = [1800, 1400];
const source = sharp(process.argv[2]).resize(width, height);
const { data } = await source.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const soft = await source.clone().flatten({ background: '#fff' }).greyscale().blur(26).raw().toBuffer();
const smooth = await source.clone().flatten({ background: '#fff' }).greyscale().blur(1.6).raw().toBuffer();

const out = Buffer.alloc(width * height * 4);
const PERIOD = 9;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const inside = data[i * 4 + 3] / 255;
    // Contraste local: las sombras grandes no se tragan el dibujo.
    let light = smooth[i] / 255 + (smooth[i] - soft[i]) / 255 * 0.7;
    light = Math.pow(Math.max(0, Math.min(1, light * 1.12)), 0.86);
    // Las líneas se curvan con el volumen, como las del buril.
    const bend = (soft[i] / 255) * 26;
    const wave = Math.abs((((x * 0.42 + y * 0.9 + bend) / PERIOD) % 1) * 2 - 1);
    const cross = Math.abs((((x * 0.85 - y * 0.5 + bend) / PERIOD + 1000) % 1) * 2 - 1);
    let ink = wave > light * 1.08 ? 1 : 0;
    if (light < 0.4 && cross > light * 2.1 + 0.1) ink = 1;
    ink *= inside;
    // Contornos.
    if (x > 1 && y > 1 && x < width - 2 && y < height - 2) {
      const gx = smooth[i + 2] - smooth[i - 2];
      const gy = smooth[i + 2 * width] - smooth[i - 2 * width];
      if (Math.hypot(gx, gy) > 62) ink = 1;
    }
    out.set([23, 16, 31, ink * 255], i * 4);
  }
}
await sharp(out, { raw: { width, height, channels: 4 } })
  .resize(1000)
  .webp({ quality: 82, alphaQuality: 80 })
  .toFile('public/img/grabado.webp');
