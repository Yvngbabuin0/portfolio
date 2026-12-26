// El viaje por el mapa: el periódico cae sobre él, la cámara recorre la ruta, el Stand rasga el
// mapa en cada etapa para enseñar el proyecto y la meta es el contacto.
import { ATTACKS, BLOWS, RATE, THROW } from './ataques';
import type { PoseName } from './poses';

const ease = (from: number, to: number, x: number) => {
  const k = Math.max(0, Math.min((x - from) / (to - from), 1));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Arranca deprisa y se posa. */
const soft = (x: number) => 1 - (1 - Math.max(0, Math.min(x, 1))) ** 4;
/** Igual, pero se pasa un poco y vuelve. */
const back = (x: number) => {
  const k = Math.max(0, Math.min(x, 1)) - 1;
  return 1 + 2.1 * k ** 3 + 1.1 * k * k;
};

/** Lo que se queda quieta una parada recién abierta, para que nadie se la pase sin verla. */
const LOOK = 0.45;
/** Segundos hasta que la meta se congela. */
const STOP = 0.8;

/** El scroll decide si una parada está abierta; el movimiento lleva su propio tiempo. */
interface Beat {
  on: boolean;
  /** Segundos desde el último cambio, y cuánto estaba abierta entonces. */
  t: number;
  from: number;
  level: number;
  leaving: boolean;
}
interface Leg {
  part: HTMLElement;
  /** Lo que se desliza cuando no cabe entero. */
  inside: HTMLElement;
  kind: 'diario' | 'grieta' | 'contacto';
  /** Momentos del scroll, en píxeles: sale, llega, abierto, empieza a cerrar, cerrado. */
  go: number;
  there: number;
  opened: number;
  closing: number;
  closed: number;
  over: number;
}
export interface Rift {
  /** Centro y medio tamaño, en píxeles CSS. */
  box: [number, number, number, number];
  open: number;
}

/** Los gestos del Stand en cada ataque, según los segundos que faltan o han pasado del golpe. */
function gesture(kind: number, s: number, wide: boolean): [PoseName, number] | undefined {
  if (kind === 1) return s < -0.05 ? ['impulso', 27] : s < 0.2 ? ['golpe', 40] : undefined;
  if (kind === 2) return s < -0.07 ? ['respira', 20] : s < 0.34 ? ['gancho', 42] : undefined;
  if (kind === 3) return s < -0.06 ? ['impulso', 27] : s < BLOWS * RATE + 0.05 ? [Math.floor(s / (RATE * 2)) % 2 ? 'directo' : 'gancho', 48] : undefined;
  if (kind === 4) {
    // Para el tiempo, lanza tres puñados, uno detrás de otro, y abre los brazos mientras caen.
    const thrown = s + ATTACKS[3].hit - THROW.first + 0.2;
    const turn = thrown % THROW.every;
    if (thrown > 0 && thrown < THROW.every * 3) return turn < 0.15 ? ['lanza', 34] : ['golpe', 46];
    return s < 0.3 ? ['mundo', 15] : undefined;
  }
  return s < -0.03 ? [wide ? 'apunta' : 'apuntaArriba', 22] : s < 0.24 ? ['retroceso', 40] : undefined;
}

export function createJourney(desktop: HTMLElement) {
  const map = desktop.querySelector<HTMLElement>('.mapa')!;
  // El relieve y la ruta van en capas aparte: así dibujar la ruta no repinta el relieve.
  const sheets = [...map.querySelectorAll<SVGSVGElement>('svg')];
  const road = map.querySelector<SVGPathElement>('.ruta')!;
  const parts = [...desktop.querySelectorAll<HTMLElement>('[data-parada]')];
  const links = [...document.querySelectorAll<HTMLAnchorElement | SVGAElement>('[data-ir]')];
  const slash = desktop.querySelector<HTMLElement>('.tajo')!;
  const world = desktop.querySelector<HTMLElement>('.mundo')!;

  // En qué punto de la ruta, de 0 a 1, está cada etapa.
  const length = road.getTotalLength();
  const way = Array.from({ length: 601 }, (_, i) => road.getPointAtLength((i / 600) * length));
  const stops = [...map.querySelectorAll<SVGCircleElement>('.etapa .disco')].map((disc) => {
    const [x, y] = [disc.cx.baseVal.value, disc.cy.baseVal.value];
    let best = [Infinity, 0];
    for (let i = 0; i <= 600; i++) {
      const far = Math.hypot(way[i].x - x, way[i].y - y);
      if (far < best[0]) best = [far, i / 600];
    }
    return best[1];
  });

  let legs: Leg[] = [];
  let start = 0;
  let width = 1;
  let height = 1;
  let rift: Rift['box'] = [0, 0, 1, 1];
  let moved = -1;
  let rest = 0;
  let last = '';
  let cried = -1;
  let asked = false;
  let before = 0;
  /** Las paradas que ya se han enseñado enteras. */
  const seen = new Set<number>();
  /** A qué parada lleva un enlace del menú: las de en medio ni se abren ni frenan. */
  let heading = -1;
  /** Segundos que tarda cada parada en abrirse del todo. */
  const whole = (i: number) => (legs[i].kind === 'diario' ? 1.05 : ATTACKS[i - 1].hit + ATTACKS[i - 1].wait + 0.62);
  const beats: Beat[] = parts.map(() => ({ on: false, t: 9, from: 0, level: 0, leaving: false }));

  return {
    /** Mide todo y devuelve cuánto scroll ocupa el viaje. */
    layout(w: number, h: number, from: number) {
      [width, height, start] = [w, h, from];
      const wide = w >= 900;
      rift = wide ? [w * 0.365, h * 0.535, w * 0.3, h * 0.47] : [w * 0.5, h * 0.47, w * 0.56, h * 0.43];
      let y = from;
      legs = parts.map((part, i) => {
        const inside = part.querySelector<HTMLElement>('.cuerpo')!;
        const kind = part.dataset.parada as Leg['kind'];
        const over = kind === 'diario' ? Math.max(0, part.offsetHeight - (h - part.offsetTop - 24)) : kind === 'grieta' ? Math.max(0, inside.scrollHeight - part.clientHeight) : 0;
        const go = y;
        const there = go + h * (i ? 0.85 : 0.15);
        const opened = there + h * 0.32;
        const closing = opened + h * 0.45 + over * 1.15;
        const closed = closing + h * 0.3;
        y = kind === 'contacto' ? opened + h * 0.3 : closed;
        return { part, inside, kind, go, there, opened, closing, closed, over };
      });
      if (import.meta.env.DEV) Object.assign(window, { __legs: legs });
      moved = -1;
      return y - from;
    },

    /** Coloca el mapa y los textos para un punto del scroll. */
    draw(y: number, dt: number, still: boolean) {
      const speed = Math.abs(y - before) / dt;
      before = y;
      legs.forEach((one, i) => {
        const beat = beats[i];
        beat.t += dt;
        const inside = y > one.there + height * 0.1 && (one.kind === 'contacto' || y < one.closing + height * 0.1);
        // Si se pasa de largo no se abre, y una grieta espera a que se cierre la anterior.
        const ready = still || (speed < height * 2.4 && (heading < 0 || heading === i) && !beats.some((other, j) => j !== i && other.level > 0.02));
        if (inside !== beat.on && (!inside || ready)) {
          beat.on = inside;
          beat.from = beat.level;
          // A medio cerrar no hace falta otro golpe: se vuelve a abrir desde ahí.
          beat.t = inside && beat.level > 0.05 && one.kind === 'grieta' ? ATTACKS[i - 1].hit + ATTACKS[i - 1].wait - 0.01 : 0;
          if (inside ? beat.level < 0.05 : beat.level > 0.95) beat.leaving = !inside;
        }
        if (beat.on && heading === i) heading = -1;
        if (beat.on && one.kind !== 'contacto' && (still || beat.t > whole(i) + LOOK)) seen.add(i);
        const { t, from } = beat;
        if (still) beat.level = beat.on ? 1 : 0;
        else if (!beat.on) beat.level = from * (1 - Math.min(t / (one.kind === 'diario' ? 0.6 : 0.38), 1) ** 2);
        else if (one.kind === 'diario') beat.level = from + (1 - from) * soft(t / 1.05);
        else if (one.kind === 'contacto') beat.level = Math.max(from, t > STOP ? 1 : ease(0, STOP, t) * 0.5);
        else {
          // El golpe rompe el mapa, un instante quieto y se abre.
          const { hit, wait } = ATTACKS[i - 1];
          beat.level = Math.max(from, t < hit ? 0 : 0.36 * soft((t - hit) / 0.12), t < hit + wait ? 0 : 0.36 + 0.64 * back((t - hit - wait) / 0.62));
        }
      });
      const cut = legs.findIndex((one, i) => one.kind === 'grieta' && beats[i].on);
      const fresh = cut >= 0 && !still && beats[cut].from < 0.05;
      const { hit, cry, from: early, lasts } = ATTACKS[Math.max(cut, 1) - 1];
      const struck = fresh ? beats[cut].t - hit : -9;
      const rush = cut === 3 ? BLOWS * RATE : 0;
      const flash = struck < 0 ? 0 : struck < rush ? 0.5 : Math.exp(-(struck - rush) * 7.5);
      const jolt = flash > 0.01 ? flash * Math.min(width * 0.012, 15) : 0;
      const shake = [Math.sin(struck * 71) * jolt, Math.sin(struck * 57 + 1) * jolt * 0.7];
      const near = Math.max(0, legs.findIndex((leg) => y < leg.closed || leg.kind === 'contacto'));
      const leg = legs[near];
      const wide = width >= 900;
      const go = ease(leg.go, leg.there, y);

      // Cámara: de una parada a otra siguiendo la ruta, y vista entera al principio y al final.
      const unit = Math.max(width / 1600, height / 1000);
      const drop = (height - 1000 * unit) / 2;
      const anchor = [rift[0], rift[1]];
      const zoom = wide ? 1.7 : 1.45;
      const place = (i: number) => (i <= 0 ? 0 : i >= legs.length - 1 ? 1 : stops[i - 1]);
      const along = near === 0 ? 0 : mix(place(near - 1), place(near), go);
      const point = road.getPointAtLength(along * length);
      const full = wide ? { x: anchor[0] / unit, y: (anchor[1] - drop) / unit } : { x: near === 0 ? 330 : 800, y: 470 };
      const aloof = near === 0 ? 1 : near === 1 ? 1 - go : near === legs.length - 1 ? go : 0;
      const z = (1 + (struck >= 0 ? 0.035 * Math.exp(-struck * 5) : 0)) * (near === 0 ? 1 : near === 1 ? mix(1, zoom, go) : near === legs.length - 1 ? mix(zoom, 1, go) : zoom - Math.sin(go * Math.PI) * 0.28);
      const x = mix(point.x, full.x, aloof) * unit;
      const v = mix(point.y, full.y, aloof) * unit + drop;
      const left = Math.min(0, Math.max(anchor[0] - x * z + shake[0], width - 1600 * unit * z));
      const top = Math.min(-drop * z, Math.max(anchor[1] - v * z + shake[1], height - (drop + 1000 * unit) * z));
      if (moved !== y || jolt) {
        const move = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) scale(${z.toFixed(4)})`;
        // Mientras se mueve va como una imagen; al parar se vuelve a dibujar nítido.
        for (const sheet of sheets) {
          sheet.style.transform = move;
          if (moved >= 0) sheet.style.willChange = 'transform';
        }
        rest = 0;
        moved = y;
      } else if (++rest === 12) for (const sheet of sheets) sheet.style.willChange = '';
      sheets[1].style.setProperty('--llega', along.toFixed(4));

      // Los colores cambian a mitad de camino.
      const stage = Math.max(1, Math.min(near === 0 ? 1 : go > 0.5 ? near : near - 1, legs.length - 2));
      if (desktop.dataset.etapa !== String(stage)) desktop.dataset.etapa = String(stage);

      let open = 0;
      let end = false;
      let current = '';
      legs.forEach((one, i) => {
        const { on, t, level, leaving, from } = beats[i];
        const slide = one.over * ease(0, 1, (y - one.opened - height * 0.12) / (one.over * 1.15 + 1));
        const readable = on && level > 0.6;
        if (one.part.inert === readable) one.part.inert = !readable;
        const visible = level > 0.001 ? 'visible' : 'hidden';
        if (one.part.style.visibility !== visible) one.part.style.visibility = visible;
        // Los textos entran por turnos con CSS en cuanto hay hueco.
        const lit = String(readable);
        if (one.part.dataset.abierta !== lit) one.part.dataset.abierta = lit;
        if (readable) current = one.part.id;
        if (level <= 0.001) return;
        if (one.kind === 'grieta') {
          open = level;
          one.inside.style.transform = `translateY(${-slide}px)`;
        } else if (one.kind === 'diario') {
          one.part.style.opacity = String(ease(0, 0.2, level));
          // Cae girando, como en las películas antiguas, y se va volando.
          const size = on && from < 0.05 ? mix(0.05, 1, back(t / 0.95)) : mix(0.05, 1, level);
          one.part.style.transform = still
            ? `translateY(${-slide}px)`
            : leaving
              ? `translate(${(level - 1) * width}px, ${-slide - (1 - level) * height * 0.3}px) rotate(${-1.1 - (1 - level) * 32}deg)`
              : `translateY(${-slide}px) rotate(${-1.1 - (1 - level) * 560}deg) scale(${size})`;
        } else end = on && (still || level === 1);
      });

      // ズバッ: aparece con el golpe, tiembla con él y se va mientras se abre.
      const aloud = struck - early;
      const heard = fresh && aloud >= 0 && aloud < lasts;
      // La letra de los gritos llega por trozos: se pide al entrar en la carrera, para que no salga otra.
      if (!asked && y > legs[0].there) {
        asked = true;
        void document.fonts.load(`400 40px ${getComputedStyle(slash).fontFamily}`, ATTACKS.map((one) => one.cry).join(''));
      }
      if (heard && cried !== cut) {
        cried = cut;
        slash.textContent = cry;
        slash.dataset.ataque = String(cut);
        slash.style.setProperty('--letras', String([...cry].length));
      }
      slash.style.opacity = heard ? String(1 - ease(lasts - 0.2, lasts, aloud)) : '0';
      if (heard) slash.style.transform = `translate(${shake[0] * 1.6 - aloud * 40}px, ${shake[1] * 1.6}px) scale(${1.8 - 0.8 * soft(aloud / 0.14) + aloud * 0.12})`;

      // ザ・ワールド: una esfera con los colores al revés sale del Stand, y se recoge al volver el tiempo.
      const stopped = cut === 4 && fresh && struck < 0.3;
      const sphere = stopped ? (1 - (1 - Math.min((struck + hit) / 0.8, 1)) ** 4) * (1 - ease(0, 0.28, struck)) : 0;
      if (world.hidden !== sphere <= 0) world.hidden = sphere <= 0;
      if (sphere > 0) world.style.clipPath = `circle(${sphere * Math.hypot(width, height) * 1.05}px at ${wide ? 78 : 76}% ${wide ? 40 : 74}%)`;

      // Qué hace el Stand: espera con el impulso cogido, golpea y se queda en la pose de la etapa.
      const arriving = near > 0 && leg.kind === 'grieta' && y > leg.there - height * 0.12 && y < leg.opened && !beats[near].on && speed < height * 2.4 && (heading < 0 || heading === near);
      let act: PoseName = near === 0 && !beats[0].leaving ? 'salida' : 'vuelo';
      let pace = 5;
      if (cut >= 0) {
        act = String(cut) as PoseName;
        pace = 7.5;
        if (fresh) [act, pace] = gesture(cut, struck, wide) ?? [act, pace];
      } else if (beats[legs.length - 1].on) [act, pace] = ['meta', 30];
      else if (arriving) [act, pace] = ['impulso', 7];
      const windup = Math.sin(Math.PI * Math.min(Math.max((struck + hit) / (hit - 0.06), 0), 1)) * 0.25;
      const lunge = !fresh || cut === 4 ? 0 : cut === 5 ? -0.5 * soft(struck / 0.06) * Math.exp(-Math.max(struck, 0) * 5) : soft((struck + 0.05) / 0.1) * (1 - ease(rush + 0.24, rush + 0.8, struck)) - windup;
      if (desktop.dataset.fin !== String(end)) desktop.dataset.fin = String(end);
      if (current !== last) {
        last = current;
        for (const link of links) {
          if (link.dataset.ir === current) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        }
      }
      const box: Rift['box'] = [rift[0] + shake[0], rift[1] + shake[1], rift[2], rift[3]];
      // Al cerrarse o al reabrirse a medias no hay ataque, solo la forma del hueco.
      const kind = cut >= 0 ? cut : Math.max(1, legs.findIndex((one, i) => one.kind === 'grieta' && beats[i].level > 0.001));
      return { rift: { box, open } as Rift, frozen: end, act, pace, flash, lunge, kind, since: fresh ? struck : 99, halted: stopped && struck < 0 && struck > 0.25 - hit };
    },

    /** Un enlace del menú va directo a su parada. Sin nombre, el scroll vuelve a mandar. */
    head(id?: string) {
      heading = legs.findIndex((one) => one.part.id === id);
    },
    /** Entre qué puntos puede moverse el scroll: no se pasa una parada sin enseñarla ni se corta un ataque. */
    bounds(y: number): [number, number] {
      if (heading >= 0) return [0, Infinity];
      const end = (one: Leg) => Math.max(y, one.closing + height * 0.05);
      const busy = legs.findIndex((one, i) => one.kind !== 'contacto' && beats[i].on && beats[i].t < whole(i));
      const next = legs.findIndex((one, i) => one.kind !== 'contacto' && !seen.has(i) && y < one.closing + height * 0.1);
      const hold = next < 0 ? Infinity : y > legs[next].opened + height * 0.06 ? end(legs[next]) : legs[next].opened + height * 0.06;
      return busy < 0 ? [0, hold] : [Math.min(y, legs[busy].there + height * 0.12), Math.min(hold, end(legs[busy]))];
    },

    /** El punto del scroll donde una parada ya se lee. */
    find(id: string) {
      const leg = legs.find((one) => one.part.id === id);
      return leg ? leg.opened + height * 0.06 : start;
    },
    /** Los puntos del final: de la última etapa a la meta. */
    marks(end: number) {
      const [stage, finish] = legs.slice(-2);
      return {
        opened: stage.opened,
        from: stage.closing + height * 0.11,
        hit: finish.there + height * 0.1,
        end,
        reading: stage.part.dataset.abierta === 'true',
      };
    },
    links,
  };
}
