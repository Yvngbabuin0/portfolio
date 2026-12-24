// Las piezas de máquina del Stand: rótulas, blindaje de los brazos, líneas de luz y la estrella
// del pecho. No están en el modelo: se construyen al cargarlo y van sujetas a sus mismos huesos.
import { CHAINS, JOINTS, LEGS, type Vec } from '../../data/esqueleto';
import { add, cross, dot, unit } from './mates';

/** De qué está hecha cada pieza; el sombreado lo lee en la coordenada de textura. */
const [SHELL, STEEL, GOLD, LIGHT] = [0, 1, 2, 3];
const CHEST = 32;
/** Las muñecas y puntas de los dedos van tras el resto del cuerpo, y luego la ropa. */
const [HEEL, TIPS, CLOTH] = [45, 47, 57];
type Bone = [number, number];

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Un tramo de brazo: un punto se da por lo avanzado desde `from`, el ángulo (0 al frente, 90° hacia fuera) y el radio. */
function tube(from: Vec, to: Vec) {
  const way = unit(add(to, from, -1));
  const length = dot(add(to, from, -1), way);
  const ahead = unit(add([0, 0, 1], way, -way[2]));
  let out = cross(way, ahead);
  if (out[0] < 0) out = [-out[0], -out[1], -out[2]];
  return {
    length,
    at: (t: number, angle: number, radius: number): Vec =>
      add(add(add(from, way, t * length), ahead, Math.cos(angle) * radius), out, Math.sin(angle) * radius),
    of(p: Vec) {
      const q = add(p, from, -1);
      const along = dot(q, way);
      const r = add(q, way, -along);
      return { t: along / length, radius: Math.hypot(...r), angle: Math.atan2(dot(r, out), dot(r, ahead)) };
    },
  };
}
const fore = tube(JOINTS.elbow, JOINTS.wrist);
const upper = tube(JOINTS.elbow, JOINTS.shoulder);

/** Las placas de cada tramo: de dónde a dónde, y su radio en cada extremo. */
const PLATES = [
  { on: fore, from: 0.165, to: 0.47, radius: [0.073, 0.077] },
  { on: fore, from: 0.485, to: 0.86, radius: [0.074, 0.062] },
  { on: upper, from: 0.165, to: 0.6, radius: [0.069, 0.072] },
];
/** Las tres ranuras por las que asoma la luz, repartidas para que siempre se vea alguna. La luz da un quiebro a medio camino. */
const bent = (on: typeof fore, t: number) => (on === fore ? 0.42 * ease(0.56, 0.63, t) : 0.3 * ease(0.38, 0.45, t));
const SLOTS = [0.3, 2.4, 4.5];

/** Añade las piezas a la malla del modelo, y le hace sitio debajo. */
export function fitParts(words: Uint16Array, faces: Uint32Array, range: number) {
  const size = words.length / 12;
  /** Los puntos del modelo que rodean cada articulación de los dedos, para medir su grosor. */
  const knuckles = CHAINS.map(() => [[], [], []] as Vec[][]);
  const old = new Int16Array(words.buffer, words.byteOffset, words.length);
  const bytes = new Uint8Array(words.buffer, words.byteOffset, words.byteLength);
  /** Las abrazaderas de las rodillas, una en el muslo y otra en la pierna, con lo que sobresale la tela en cada ángulo. */
  const cuffs = LEGS.flatMap(([hip, knee, ankle], n) =>
    [
      [hip, 0.2, 33 + n * 3],
      [ankle, 0.2, 34 + n * 3],
    ].map(([end, far, bone]) => {
      const way = unit(add(end as Vec, knee, -1));
      return { bone: bone as number, way, centre: add(knee, way, far as number), out: Array.from({ length: 24 }, () => 0) };
    }),
  );
  // El brazo de debajo no puede atravesar las placas, ni el emblema antiguo la estrella.
  /** Cuánto lleva cada punto de ropa suelta, y cuánto de brazo. */
  const loose = new Uint16Array(size);
  const armed = new Uint16Array(size);
  for (let i = 0; i < size; i++) {
    const p = [0, 1, 2].map((k) => (old[i * 12 + k] / 32767) * range) as Vec;
    const side = p[0] < 0 ? -1 : 1;
    const q: Vec = [p[0] * side, p[1], p[2]];
    let onArm = 0;
    for (let k = 0; k < 4; k++) {
      const bone = bytes[i * 24 + 16 + k] - (side > 0 ? 2 : 17);
      const id = bytes[i * 24 + 16 + k];
      if (id >= CLOTH) loose[i] += bytes[i * 24 + 20 + k];
      if ((bone >= 1 && bone <= 4) || id === HEEL || id === HEEL + 1) onArm += bytes[i * 24 + 20 + k];
    }
    const most = [0, 1, 2, 3].reduce((a, b) => (bytes[i * 24 + 20 + b] > bytes[i * 24 + 20 + a] ? b : a));
    const main = bytes[i * 24 + 16 + most];
    const joint = main - (side > 0 ? 7 : 22);
    const finger = main >= TIPS && main < CLOTH ? (main - TIPS) % 5 : joint >= 0 && joint < 10 ? Math.floor(joint / 2) : -1;
    if (finger >= 0)
      CHAINS.forEach((chain, c) =>
        [0, 1, 2].forEach((j) => {
          const r = add(q, chain[j], -1);
          if (Math.hypot(...r) < 0.05 && Math.abs(dot(r, unit(add(chain[j + 1], chain[j], -1)))) < 0.014 && finger === c) knuckles[c][j].push(q);
        }),
      );
    for (const { bone, way, centre, out } of cuffs) {
      if (bytes[i * 24 + 16 + most] !== bone) continue;
      const r = add(p, centre, -1);
      if (Math.abs(dot(r, way)) > 0.03) continue;
      const k = Math.floor((Math.atan2(r[0], r[2]) / (Math.PI * 2) + 1) * 24) % 24;
      out[k] = Math.max(out[k], Math.min(Math.hypot(...add(r, way, -dot(r, way))), 0.13));
    }
    armed[i] = onArm;
    let moved: Vec | null = null;
    if (onArm > 150) {
      // En el codo sólo queda la rótula.
      const r = add(q, JOINTS.elbow, -1);
      const far = Math.hypot(...r);
      if (far > 0.056 && far < 0.3 && Math.max(fore.of(q).t, upper.of(q).t) < 0.17) moved = add(JOINTS.elbow, r, 0.056 / far);
      for (const { on, from, to, radius } of PLATES) {
        const { t, angle, radius: far } = on.of(q);
        const most = Math.min(...radius) - 0.016;
        if (t > from - 0.03 && t < to + 0.03 && far > most && far < 0.16) moved = on.at(t, angle, most);
      }
    } else if (Math.hypot(p[0] - STAR[0], p[1] - STAR[1]) < 0.065 && p[2] > 0.21) moved = [q[0], q[1], 0.21];
    if (moved) [moved[0] * side, moved[1], moved[2]].forEach((x, k) => (old[i * 12 + k] = Math.round((x / range) * 32767)));
  }

  const points: { p: Vec; n: Vec; made: number; glow: number; open: number; bones: Bone[] }[] = [];
  const corners: number[] = [];
  /** Una rejilla de puntos; las normales salen de sus caras. `around` la cierra sobre sí misma. */
  const sheet = (grid: Vec[][], made: number, bones: (p: Vec) => Bone[], centre: (p: Vec) => Vec, glow: (i: number, j: number) => number = () => 0) => {
    const first = points.length;
    const [rows, columns] = [grid.length, grid[0].length];
    grid.forEach((row, i) => row.forEach((p, j) => points.push({ p, n: [0, 0, 0], made, glow: glow(i, j), open: 230, bones: bones(p) })));
    for (let i = 0; i + 1 < rows; i++)
      for (let j = 0; j + 1 < columns; j++) {
        const [a, b, c, d] = [first + i * columns + j, first + i * columns + j + 1, first + (i + 1) * columns + j, first + (i + 1) * columns + j + 1];
        for (const [x, y, z] of [
          [a, b, c],
          [b, d, c],
        ]) {
          const [px, py, pz] = [points[x].p, points[y].p, points[z].p];
          let face = cross(add(py, px, -1), add(pz, px, -1));
          if (dot(face, add(px, centre(px), -1)) < 0) {
            face = [-face[0], -face[1], -face[2]];
            corners.push(x, z, y);
          } else corners.push(x, y, z);
          for (const one of [x, y, z]) points[one].n = add(points[one].n, face);
        }
      }
    // El borde de un anillo cerrado comparte normal con su principio.
    const same = (a: number, b: number) => {
      if (Math.hypot(...add(points[a].p, points[b].p, -1)) > 1e-5) return;
      points[a].n = points[b].n = add(points[a].n, points[b].n);
    };
    for (let i = 0; i < rows; i++) same(first + i * columns, first + i * columns + columns - 1);
    for (let j = 0; j < columns; j++) same(first + j, first + (rows - 1) * columns + j);
  };

  const axisOf = (on: typeof fore) => (p: Vec) => on.at(on.of(p).t, 0, 0);
  /** Los mismos pesos que el brazo del modelo: el antebrazo gira poco a poco hacia la muñeca. */
  const onFore = (p: Vec): Bone[] => {
    const turned = ease(0.12, 0.95, fore.of(p).t);
    return [
      [2, 1 - turned],
      [3, turned],
    ];
  };
  const onUpper = (): Bone[] => [[1, 1]];
  const span = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

  /** Un aro: el centro, hacia dónde mira, su radio y la forma del borde. */
  const ring = (centre: Vec, way: Vec, radius: number, thick: number, made: number, bones: (p: Vec) => Bone[], long = thick, sides = 40) => {
    const u = unit(Math.abs(way[2]) > 0.9 ? cross(way, [0, 1, 0]) : cross(way, [0, 0, 1]));
    const w = cross(way, u);
    const spoke = (a: number) => add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)] as Vec, w, Math.sin(a));
    const grid = span(sides).map((s) => {
      const out = spoke(s * Math.PI * 2);
      return span(10).map((k) => {
        const a = k * Math.PI * 2;
        // Un cuadrado de cantos redondos.
        const [x, y] = [Math.cos(a), Math.sin(a)].map((c) => Math.sign(c) * Math.abs(c) ** 0.6);
        return add(add(centre, out, radius + x * thick), way, y * long);
      });
    });
    sheet(grid, made, bones, (p) => {
      const q = add(p, centre, -1);
      const flat = unit(add(q, way, -dot(q, way)));
      return add(centre, flat, radius);
    });
  };

  // Las placas, con el canto biselado y grosor.
  const DEEP = 0.018;
  for (const { on, from, to, radius } of PLATES)
    SLOTS.forEach((slot, s) => {
      const next = SLOTS[(s + 1) % 3];
      const bones = on === fore ? onFore : onUpper;
      const size = radius[0];
      const gap = 0.0085 / size;
      const edge = (width: number) => {
        const steps = [0, 0, 0.0022, 0.005].map((x) => x / width);
        const middle = span(8).map((x) => steps[3] + (1 - 2 * steps[3]) * x);
        return { places: [...steps.slice(0, 3), ...middle, ...steps.slice(0, 3).reverse().map((x) => 1 - x)], drops: [DEEP, 0.0035, 0.001, ...middle.map(() => 0), 0.001, 0.0035, DEEP] };
      };
      const long = edge((to - from) * on.length);
      const begin = (t: number) => slot + bent(on, t) + gap;
      const end = (t: number) => next + bent(on, t) + (s === 2 ? Math.PI * 2 : 0) - gap;
      const wide = edge((end(from) - begin(from)) * size);
      const grid = long.places.map((v, i) => {
        const t = from + (to - from) * v;
        return wide.places.map((u, j) => {
          const swell = 0.007 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
          return on.at(t, begin(t) + (end(t) - begin(t)) * u, radius[0] + (radius[1] - radius[0]) * v + swell - Math.max(long.drops[i], wide.drops[j]));
        });
      });
      const across = wide.places.length;
      sheet(grid, SHELL, bones, axisOf(on), (_, j) => Math.max(0, 1 - Math.min(j, across - 1 - j) * 0.12 - (Math.min(j, across - 1 - j) > 3 ? 1 : 0)));
      // La luz va al fondo de la ranura.
      const strip = span(14).map((v) => {
        const t = from + (to - from) * v;
        const middle = slot + bent(on, t);
        return [-1.4, 0, 1.4].map((x) => on.at(t, middle + x * gap, radius[0] + (radius[1] - radius[0]) * v - 0.006));
      });
      sheet(strip, LIGHT, bones, axisOf(on));
    });

  // La rótula del codo: una esfera de acero estriada, un perno a cada lado y un aro en cada extremo.
  const elbow: Bone[] = [
    [1, 0.5],
    [2, 0.5],
  ];
  const down = unit(add(JOINTS.wrist, JOINTS.elbow, -1));
  const up = unit(add(JOINTS.shoulder, JOINTS.elbow, -1));
  /** Una esfera de acero estriada. */
  const ball = (centre: Vec, way: Vec, radius: number, bones: Bone[]) => {
    const on = tube(add(centre, way, -0.1), add(centre, way, 0.1));
    sheet(
      span(48).map((v) => {
        const a = v * Math.PI;
        const r = radius - 0.0045 * Math.max(0, Math.cos(v * Math.PI * 18)) ** 2;
        return span(40).map((u) => on.at(0.5 - (Math.cos(a) * 0.5 * r) / 0.1, u * Math.PI * 2, Math.sin(a) * r));
      }),
      STEEL,
      () => bones,
      () => centre,
    );
  };
  ball(JOINTS.elbow, down, 0.0705, elbow);
  // La del hombro asoma entre la hombrera y el blindaje.
  ball(upper.at(0.8, 0, 0), up, 0.074, [[1, 1]]);
  ring(upper.at(0.63, 0, 0), up, 0.0705, 0.0065, GOLD, onUpper, 0.0075);
  for (const face of [1, -1]) {
    const way: Vec = [0, 0, face];
    for (const [far, radius, thick, made] of [
      [0.063, 0.021, 0.0065, GOLD],
      [0.064, 0.008, 0.008, STEEL],
    ])
      ring(add(JOINTS.elbow, way, far), way, radius, thick, made, () => elbow, 0.009, 28);
  }
  ring(fore.at(0.135, 0, 0), down, 0.0715, 0.0065, GOLD, onFore, 0.0075);
  ring(upper.at(0.135, 0, 0), up, 0.068, 0.0065, GOLD, onUpper, 0.0075);
  ring(fore.at(0.895, 0, 0), down, 0.06, 0.008, STEEL, onFore, 0.011);
  ring(fore.at(0.93, 0, 0), down, 0.06, 0.006, GOLD, onFore, 0.004);

  // Un anillo articulado en cada falange.
  CHAINS.forEach((chain, i) =>
    [0, 1, 2].forEach((j) => {
      const way = unit(add(chain[j + 1], chain[j], -1));
      const bone: Bone[] = [[j < 2 ? 5 + i * 2 + j : TIPS - 2 + i, 1]];
      const near = knuckles[i][j];
      if (near.length < 6) return;
      const middle = near.reduce((sum, one) => add(sum, one, 1 / near.length), [0, 0, 0] as Vec);
      const across = (one: Vec) => {
        const r = add(one, middle, -1);
        return Math.hypot(...add(r, way, -dot(r, way)));
      };
      const radius = Math.min(near.map(across).sort((a, b) => a - b)[Math.floor(near.length * 0.8)], 0.032);
      // El último es más fino, para que los tres no se amontonen.
      const long = j < 2 ? 0.008 : 0.005;
      ring(middle, way, radius, 0.003, STEEL, () => bone, long, 24);
      for (const s of j < 2 ? [1, -1] : [1]) ring(add(middle, way, s * (long + 0.0015)), way, radius, 0.0032, GOLD, () => bone, 0.0016, 24);
    }),
  );

  // Todo lo anterior, reflejado en el otro brazo.
  const half = points.length;
  const turns = corners.length;
  points.forEach((one) => (one.bones = one.bones.map(([b, w]) => [b + 2, w])));
  for (let i = 0; i < half; i++) {
    const { p, n, bones, ...rest } = points[i];
    points.push({ ...rest, p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]], bones: bones.map(([b, w]) => [b === HEEL ? b + 1 : b >= TIPS ? b + 5 : b + 15, w]) });
  }
  for (let i = 0; i < turns; i += 3) corners.push(corners[i] + half, corners[i + 2] + half, corners[i + 1] + half);

  // Las abrazaderas siguen el contorno del pantalón.
  for (const { bone, way, centre, out } of cuffs) {
    const known = out.filter((r) => r > 0);
    if (known.length < 8) continue;
    const middle = known.reduce((a, b) => a + b) / known.length;
    let fit = out.map((r) => r || middle);
    for (let k = 0; k < 3; k++) fit = fit.map((r, i) => (fit[(i + 23) % 24] + r * 2 + fit[(i + 1) % 24]) / 4);
    const side = unit(cross([0, 0, 1], way)).map((x) => x * (way[1] > 0 ? -1 : 1)) as Vec;
    const front = unit(add([0, 0, 1], way, -way[2]));
    const reach = (a: number) => {
      const x = a * 24 - 0.5 + 24;
      const [i, k] = [Math.floor(x), x % 1];
      return fit[i % 24] * (1 - k) + fit[(i + 1) % 24] * k;
    };
    const held: Bone[] = [[bone, 1]];
    const strap = (shift: number, thick: number, long: number, made: number) =>
      sheet(
        span(48).map((a) => {
          const t = a * Math.PI * 2;
          const spoke = add(front.map((x) => x * Math.cos(t)) as Vec, side, Math.sin(t));
          return span(12).map((k) => {
            const [x, y] = [Math.cos(k * Math.PI * 2), Math.sin(k * Math.PI * 2)].map((c) => Math.sign(c) * Math.abs(c) ** 0.6);
            return add(add(centre, spoke, reach(a) + 0.002 + x * thick), way, shift + y * long);
          });
        }),
        made,
        () => held,
        (p) => {
          const q = add(p, centre, -1);
          const flat = add(q, way, -dot(q, way));
          return add(add(centre, way, shift), unit(flat), reach((Math.atan2(dot(flat, side), dot(flat, front)) / (Math.PI * 2) + 1) % 1) + 0.002);
        },
      );
    strap(0, 0.007, 0.017, STEEL);
    for (const s of [1, -1]) strap(s * 0.02, 0.01, 0.005, GOLD);
  }

  // La estrella del pecho.
  const chest = (): Bone[] => [[CHEST, 1]];
  const way = unit([0.2, 0.02, 1]);
  const right = unit(cross([0, 1, 0], way));
  const top = cross(way, right);
  const face = (x: number, y: number, z: number) => add(add(add(STAR, right, x * 0.88), top, y * 0.88), way, z * 0.88);
  const behind = () => face(0, 0, -1);
  ring(face(0, 0, 0.004), way, 0.0695, 0.0057, GOLD, chest, 0.012, 56);
  ring(face(0, 0, 0.006), way, 0.058, 0.0031, STEEL, chest, 0.006, 56);
  sheet(
    span(8).map((r) => span(48).map((a) => face(Math.cos(a * Math.PI * 2) * r * 0.076, Math.sin(a * Math.PI * 2) * r * 0.076, 0.003 * (1 - r)))),
    STEEL,
    chest,
    behind,
    (i) => Math.max(0, 1 - i / 8) ** 0.7,
  );
  const tip = (k: number, grow: number) => {
    const a = (k * Math.PI) / 5;
    const r = (k % 2 ? 0.024 : 0.056) * grow;
    return [Math.sin(a) * r, Math.cos(a) * r];
  };
  for (let k = 0; k < 10; k++) {
    const grid = [
      [0, 0.017],
      [0.8, 0.012],
      [1, 0.0085],
      [1, -0.004],
    ].map(([grow, z]) => [k, k + 1].map((c) => face(tip(c, grow)[0], tip(c, grow)[1], z)));
    sheet(grid, LIGHT, chest, behind);
  }

  // Y se cosen a la malla, con el mismo formato.
  const joined = new Uint16Array(words.length + points.length * 12);
  joined.set(words);
  const view = new DataView(joined.buffer);
  points.forEach(({ p, n, made, glow, open, bones }, i) => {
    const o = words.length * 2 + i * 24;
    p.forEach((x, k) => view.setInt16(o + k * 2, Math.round((x / range) * 32767), true));
    view.setUint8(o + 6, open);
    // El -1 del final las distingue del modelo.
    const [a, b, c] = unit(n).map((x) => Math.round(x * 511) & 1023);
    view.setUint32(o + 8, (a | (b << 10) | (c << 20) | (3 << 30)) >>> 0, true);
    view.setUint16(o + 12, Math.round((made / 3) * 65535), true);
    view.setUint16(o + 14, Math.round(glow * 65535), true);
    let left = 255;
    bones.forEach(([bone, weight], k) => {
      const share = k === bones.length - 1 ? left : Math.round(weight * 255);
      left -= share;
      view.setUint8(o + 16 + k, bone);
      view.setUint8(o + 20 + k, share);
    });
  });
  // La tela no va pegada al brazo: fuera los triángulos que los unían.
  const kept = faces.filter((_, i) => {
    const f = i - (i % 3);
    const three = [faces[f], faces[f + 1], faces[f + 2]];
    return !(three.some((v) => loose[v] > 90) && three.some((v) => armed[v] > 150 && loose[v] < 30));
  });
  const all = new Uint32Array(kept.length + corners.length);
  all.set(kept);
  corners.forEach((one, i) => (all[kept.length + i] = one + size));
  return { words: joined, faces: all };
}
const STAR: Vec = [0.1386, 0.9309, 0.2201];
