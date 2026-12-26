// El scroll dirige la escena: los dedos atraviesan la barrera, la rasgan, asoma la cara en
// primer plano, el Stand sale entero y acaba acompañando en el escritorio.
import { createBarrera, type State } from './barrera';
import { claws, createStand, EYE, joints, WALL, type Pose } from './stand';
import type { Joints, Spot } from './aros';
import { ACTS, createActor } from './poses';
import { createFinale } from './final';
import { createJourney } from './viaje';

const root = document.documentElement;
const track = document.querySelector<HTMLElement>('.track')!;
const desktop = document.querySelector<HTMLElement>('.escritorio')!;
const canvas = document.querySelector<HTMLCanvasElement>('#barrera')!;
const intro = document.querySelector<HTMLElement>('.intro')!;
const noise = document.querySelector<HTMLElement>('.ruidos')!;
const caption = document.querySelector<HTMLElement>('.rotulo')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(x, b));
const ease = (from: number, to: number, x: number) => {
  const k = clamp((x - from) / (to - from));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Las cosas de delante se ven algo más grandes. */
const near = (z: number) => EYE / (EYE - z);

/**
 * Los colores del Stand en cada etapa, en luz lineal. Aura por fuera y junto al cuerpo; cuánto se
 * tiñe el modelo (0 deja sus colores originales), y los de la tela, el metal y el cristal.
 */
const COLOURS: Record<string, number[]> = {
  // Violeta y rosa; el Stand, como es.
  '1': [0.36, 0.05, 0.95, 1, 0.12, 0.68, 0, 1, 0.1, 0.12, 1, 0.68, 0.24, 0.1, 0.6, 1],
  // Turquesa; azul y plata, con la máscara magenta.
  '2': [0, 0.42, 0.95, 0.08, 0.95, 0.88, 1, 0.03, 0.27, 1.25, 0.8, 0.95, 1.1, 1, 0.12, 0.6],
  // Dorada; violeta y oro encendido, con la máscara verde agua.
  '3': [1, 0.36, 0, 1, 0.8, 0.1, 1, 0.42, 0.09, 1.2, 1.15, 0.68, 0.12, 0.06, 1, 0.72],
  // Roja; negro y cobre, con la máscara roja.
  '4': [0.85, 0, 0.16, 1, 0.3, 0.1, 1, 0.13, 0.12, 0.17, 1.1, 0.4, 0.2, 1, 0.09, 0.06],
  // Verde; esmeralda y oro pálido, con la máscara lima.
  '5': [0, 0.6, 0.3, 0.6, 1, 0.12, 1, 0.02, 0.6, 0.2, 1.05, 0.85, 0.42, 0.6, 1, 0.1],
};

async function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) throw new Error('Sin WebGL2');
  const [stand, barrera] = await Promise.all([createStand(gl), createBarrera(gl)]);

  let width = 0;
  let height = 0;
  let detail = 1;
  /** Puntos del modelo por píxel CSS con el encuadre completo. */
  let sharp = 1;
  /** El scroll, suavizado, en píxeles. */
  let shown = 0;
  let tint = COLOURS[desktop.dataset.etapa ?? '1'];
  /** Scroll de la entrada, hasta que el Stand llega a su sitio. */
  let entry = 1;

  const journey = createJourney(desktop);
  const actor = createActor();
  const finale = createFinale(desktop, calm);
  const target = () => clamp(scrollY, 0, Math.max(track.offsetHeight - height, 1));

  function sharpen() {
    sharp = Math.min(Math.max(devicePixelRatio, 1.25), 2, Math.sqrt(2_600_000 / (width * height))) * detail;
    stand.resize(width * sharp, height * sharp);
  }

  function layout() {
    width = innerWidth;
    height = desktop.offsetHeight;
    barrera.resize(width, height, Math.min(devicePixelRatio, Math.sqrt(2_400_000 / (width * height)), 1.5));
    sharpen();
    entry = height * 3.2;
    track.style.height = `${entry + journey.layout(width, height, entry) + height}px`;
    wake();
  }

  const aim: [number, number] = [innerWidth * 0.36, innerHeight * 0.2];
  const lamp: [number, number] = [...aim];
  let time = 0;
  let last = 0;
  let running = 0;
  let slow = 0;
  /** El aire que levanta el viaje, suavizado. */
  let gust = 0;
  /** Si los dedos ya han pasado, y desde cuándo. */
  let pierced = false;
  let hit = -9;
  let busy = true;

  function frame(now: number) {
    running = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    // El viaje cuenta el tiempo de verdad: aunque el equipo vaya ahogado, la meta cae con la canción.
    const real = last ? Math.min((now - last) / 1000, 0.5) : dt;
    last = now;
    const before = shown;
    const led = finale.step(real, shown, journey.marks(track.offsetHeight - height));
    let goal = led ?? target();
    if (led === undefined && !calm.matches) {
      // El scroll espera a que cada parada se haya enseñado.
      const [least, most] = journey.bounds(shown);
      const kept = clamp(goal, least, most);
      if (Math.abs(kept - goal) > 1) scrollTo({ top: kept, behavior: 'instant' });
      goal = kept;
    }
    if (led !== undefined) {
      shown = led;
      scrollTo({ top: led, behavior: 'instant' });
    } else shown += (goal - shown) * (calm.matches ? 1 : 1 - Math.exp(-dt * 9));
    if (Math.abs(goal - shown) < 0.6) shown = goal;
    const p = clamp(shown / entry);
    const still = calm.matches;
    // En la meta la escena se congela, como al final de un capítulo.
    const { rift, frozen, act, pace, flash, lunge, kind, since, halted } = journey.draw(shown, real, still);
    finale.arrive(frozen);
    if (!still && !frozen) time += dt;
    if (!frozen) {
      lamp[0] += (aim[0] - lamp[0]) * (1 - Math.exp(-dt * 5));
      lamp[1] += (aim[1] - lamp[1]) * (1 - Math.exp(-dt * 5));
    }

    // 1 se clavan los dedos, 2 rasgan, 3 la barrera se abre de golpe, 4 sale entero, 5 a su sitio, a la derecha.
    // Las yemas llegan a la barrera, empujan contra ella sin poder pasar y de golpe la atraviesan.
    const press = ease(0.045, 0.085, p);
    const burst = ease(0.085, 0.115, p);
    const stab = 0.23 * ease(0.01, 0.045, p) + 0.03 * press + 0.74 * burst;
    const pull = ease(0.17, 0.5, p);
    const fling = ease(0.48, 0.7, p);
    const out = ease(0.5, 0.74, p);
    const leave = ease(0.78, 0.97, p);
    const speed = clamp((shown - before) / height / dt / 2.2, -1, 1) * leave;
    gust += (speed - gust) * (1 - Math.exp(-dt * 5));
    const strain = still ? 0 : Math.sin(time * 47) * 0.003 * (press * (1 - burst) + pull * 1.3) * (1 - fling) * (1 - pull * 0.6);
    const bob = still ? 0 : Math.sin(time * 1.4) * 0.02;

    // Cámara: primer plano de la cara, y luego cuerpo entero.
    const aspect = width / height;
    const close = Math.max(mix(1.19, 0.9, pull), 0.77 / aspect);
    const whole = Math.max(3.97, 2.3 / aspect);
    const tall = mix(close, whole, out);
    const eyeY = mix(mix(1.36, 1.42, pull), 0.36, out) - bob * out;

    // Encuadre en pantalla: entero, y al final a la derecha del mapa, casi tan alto como la pantalla.
    const wide = width >= 900;
    // La figura ocupa del 7 % al 89 % del alto del recuadro y un 45 % de ancho: el resto es para el aura.
    const size = wide ? Math.min((height - 130) / 0.82, width * 0.56) : (height * 0.31) / 0.82;
    const middle = width - size * 0.25 - (wide ? 14 : 0);
    const corner = [middle - size * (0.45 + lunge * 0.09), (height - (wide ? 16 : 8)) - size * 0.89, size * 0.9, size];
    const box: [number, number, number, number] = [
      mix(0, corner[0], leave),
      mix(0, corner[1], leave),
      mix(width, corner[2], leave),
      mix(height, corner[3], leave),
    ];

    // Las manos siguen el borde de la rasgadura, sin salirse de la pantalla.
    const half = (close * aspect) / 2;
    const far = Math.min(half * 0.7, Math.max(half - 0.3, half * 0.5), 0.72);
    const grip = 1 - ease(0.52, 0.62, p);
    const style = ease(0.54, 0.77, p);
    // Al soltar, los brazos terminan el gesto hacia fuera y de ahí van directos a la pose.
    const throwing = Math.sin(Math.PI * ease(0.47, 0.68, p));
    const hand: [number, number, number] = [
      mix(0.05, far, pull) + strain + throwing * 0.16,
      mix(1.36, 1.3, pull) + bob * out,
      mix(WALL - 0.3, WALL + 0.03, stab) - throwing * 0.1,
    ];
    const pierce = [0, 1, 2, 3].map((i) => ease(0.085 + i * 0.008, 0.125 + i * 0.012, p)) as [number, number, number, number];
    const unit = height / tall;
    const aura = ease(0.56, 0.74, p);
    const tone = COLOURS[desktop.dataset.etapa ?? '1'];
    tint = tint.map((v, i) => (still ? tone[i] : v + (tone[i] - v) * (1 - Math.exp(-dt * 5))));
    const toX = (x: number, z: number) => width / 2 + x * near(z) * unit;
    const toY = (y: number, z: number) => height / 2 - (y - eyeY) * near(z) * unit;
    const hx = toX(hand[0] + 0.06, WALL);
    const hy = toY(hand[1], WALL);

    const state: State = {
      rest: mix(width / 2 - pull * width * 0.012, -160, fling),
      // La grieta va un poco por detrás de los dedos: entre ellos quedan jirones.
      hand: width - toX(hand[0] - 0.02, WALL),
      handY: hy,
      grip: grip * ease(0.13, 0.2, p),
      dust: still ? 0 : (0.35 + 0.65 * stab) * (1 - ease(0.66, 0.8, p)),
      power: 1 - ease(0.58, 0.76, p),
      deep: 1 - ease(0.62, 0.78, p),
      touches: [],
      shock: 9,
      reveal: ease(0.13, 0.24, p),
      claw: ease(0.085, 0.12, p) * (1 - ease(0.2, 0.36, p) * 0.75) * grip,
      unit,
      aura,
      tint,
      hands: [width - hx, hy, hx, hy],
      box,
      rift: rift.box,
      torn: rift.open,
      kind,
      since,
      flash,
      still: still || frozen,
    };

    const cx = box[0] + box[2] / 2;
    const cy = box[1] + box[3] * 0.4;
    const [mostX, mostY] = stand.size();
    const scale = mix(sharp, Math.min(devicePixelRatio * 1.6, 2.6, mostX / box[2], mostY / box[3]), leave);
    // El clima llega cuando el Stand ya está en su sitio. En la meta, y cuando DIO para el tiempo, se congela.
    const breeze = barrera.weather(frozen || halted ? 0 : dt, {
      stage: Number(desktop.dataset.etapa ?? 1),
      amount: ease(0.86, 1, p),
      rift: rift.box,
      torn: rift.open,
      gust,
      still,
    });
    const thunder = barrera.thunder();
    const pose: Pose = {
      pixels: [box[2] * scale, box[3] * scale],
      frame: [0, eyeY, tall],
      time,
      yaw: ((still ? 0 : Math.sin(time * 0.6) * 0.16) + clamp((lamp[0] - cx) / width, -0.5, 0.5) * 0.5) * out,
      hand,
      grip,
      aura,
      dye: tint.slice(6),
      pierce,
      look: [
        clamp((lamp[0] - cx) / width, -0.5, 0.5) * 0.55,
        clamp((lamp[1] - cy) / height, -0.5, 0.5) * 0.3 + mix(0.16, 0, ease(0.1, 0.45, p)),
      ],
      light: [clamp((lamp[0] - cx) / width, -0.8, 0.8) * 0.7 - 0.25, clamp((cy - lamp[1]) / height, -0.4, 0.8) * 0.6 + 0.4],
      glare: state.power * ease(0.1, 0.4, p) + thunder * 0.8,
      breath: still ? 0 : Math.sin(time * 1.4) * 0.008,
      wind: still ? 0.4 : 1,
      gust: still ? 0 : gust + breeze,
      settle: still,
      style,
      act: actor.move(ACTS[act], frozen ? 0 : dt, pace, still),
    };
    const hidden = p < 0.02 || !stand.ready();
    if (hidden) stand.clear();
    const pixels = hidden ? stand.size() : stand.draw(pose);
    if (grip > 0 && p < 0.7 && !hidden)
      state.touches = claws(pose).flatMap(({ at, deep }) => [
        toX(at[0], at[2]),
        toY(at[1], at[2]),
        deep > 0 ? unit * 0.03 * clamp(deep / 0.05) * grip : 0,
        clamp(1 + deep / 0.05) * grip * (deep > 0 ? 0.6 : 1),
      ]);
    if (since < 3 && !hidden) {
      // Las articulaciones en pantalla, para que los ataques salgan de donde toca.
      const each = box[3] / tall;
      const spot = ([x, y, z]: number[]): Spot => [box[0] + box[2] / 2 + x * near(z) * each, box[1] + box[3] / 2 - (y - eyeY) * near(z) * each, z * each];
      const { arm, other, nail, legs, neck, head } = joints(pose);
      state.joints = { arm: arm.map(spot), other: spot(other), nail: spot(nail), legs: legs.map((leg) => leg.map(spot)), neck: spot(neck), head: spot(head) } satisfies Joints;
      state.each = each;
    }
    const through = state.touches.some((v, i) => i % 4 === 2 && v > 0);
    if (through && !pierced) hit = time;
    pierced = through;
    if (!still && through) state.shock = time - hit;
    if (!state.touches.length) state.touches = Array(32).fill(0);
    busy = barrera.draw(dt, state, pixels, stand) > 0.6;

    intro.style.opacity = String(1 - ease(0.02, 0.1, p));
    intro.inert = p > 0.1;
    noise.style.opacity = String(ease(0.12, 0.2, p) * (1 - ease(0.46, 0.54, p)));
    caption.style.opacity = String(ease(0.34, 0.42, p) * (1 - ease(0.6, 0.67, p)));
    caption.style.setProperty('--entra', String(1 - ease(0.34, 0.46, p)));
    desktop.inert = p < 0.9;
    // Ya en su sitio, el Stand va detrás de los textos.
    root.classList.toggle('dentro', p > 0.9);

    // Si el equipo no da más de sí, el modelo baja de detalle.
    slow = before === shown && dt > 0.028 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 25 && detail > 0.5) {
      detail *= 0.8;
      stand.lighten();
      slow = 0;
      sharpen();
    }
    if (!still || shown !== goal || Math.abs(aim[0] - lamp[0]) + Math.abs(aim[1] - lamp[1]) > 1 || busy) wake();
    else last = 0;
  }
  function wake() {
    if (!running) running = requestAnimationFrame(frame);
  }

  // El Stand sigue el cursor con la mirada; la barrera no reacciona.
  addEventListener('pointermove', (event) => {
    [aim[0], aim[1]] = [event.clientX, event.clientY];
    wake();
  });
  addEventListener('scroll', wake, { passive: true });
  // Quien mueve la página por su cuenta deja el salto del menú a medias.
  for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, () => journey.head(), { passive: true });
  document.addEventListener('visibilitychange', () => (last = 0));
  for (const link of journey.links)
    link.addEventListener('click', (event) => {
      event.preventDefault();
      finale.jump();
      journey.head(link.dataset.ir);
      history.replaceState(null, '', `#${link.dataset.ir}`);
      scrollTo({ top: journey.find(link.dataset.ir!), behavior: calm.matches ? 'instant' : 'smooth' });
    });
  let settle = 0;
  addEventListener('resize', () => {
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (innerWidth !== width || desktop.offsetHeight !== height) layout();
    }, 120);
  });

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copia]')) {
    const label = button.textContent;
    let back = 0;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copia!);
      } catch {
        return;
      }
      button.textContent = button.dataset.hecho!;
      clearTimeout(back);
      back = window.setTimeout(() => (button.textContent = label), 1800);
    });
  }

  layout();
  // El navegador recupera el scroll antes de que la página tenga su altura, así que se hace aquí:
  // al recargar o volver atrás se sigue donde se estaba, y /#star-music entra directo en esa etapa.
  history.scrollRestoration = 'manual';
  const place = `sitio:${location.pathname}`;
  const [arrival] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  let saved: string | null = null;
  try {
    saved = arrival?.type === 'navigate' ? null : sessionStorage.getItem(place);
    addEventListener('pagehide', () => sessionStorage.setItem(place, String(Math.round(scrollY))));
  } catch {
    // Sin permiso para guardar, se empieza desde el principio.
  }
  const asked = location.hash.slice(1);
  const enter = () => {
    if (saved !== null) scrollTo({ top: Number(saved), behavior: 'instant' });
    else if (journey.links.some((link) => link.dataset.ir === asked)) scrollTo({ top: journey.find(asked), behavior: 'instant' });
    return scrollY;
  };
  const entered = enter();
  // Con la letra definitiva los textos ocupan otro alto: se mide otra vez, y quien no se ha movido sigue en su sitio.
  document.fonts.ready.then(() => {
    const waiting = Math.abs(scrollY - entered) < 2;
    layout();
    if (waiting) enter();
  });
  shown = target();
  root.classList.add('listo');
  await stand.load();
  wake();
  const from = performance.now();
  await barrera.prepare(Number(desktop.dataset.etapa ?? 1));
  if (import.meta.env.DEV) Object.assign(window, { __listos: performance.now() - from });
}

start().catch((error) => {
  // Sin WebGL2 se entra directamente al escritorio.
  console.error('No se pudo abrir la barrera:', error);
  root.classList.remove('js');
});
