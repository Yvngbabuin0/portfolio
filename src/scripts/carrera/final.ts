// El final de cada capítulo de JoJo: al cerrarse la última etapa empieza Roundabout, la página
// avanza sola y el «To Be Continued» cae con el bajo. Si no hay sonido, dura lo mismo.
import { createRoundabout, DROP, START } from './roundabout';

/** Lo que tarda la meta en congelarse desde que se llega. */
const FREEZE = 0.8;
/** Lo que se espera a que YouTube arranque antes de seguir sin él. */
const PATIENCE = 3.5;
/** Tras el golpe el scroll sigue quieto un momento, para que nadie se lo pase. */
const HOLD = 0.9;

/** Puntos del scroll: última etapa abierta, donde se toma el control, donde salta la meta y el fondo. */
export interface Marks {
  opened: number;
  from: number;
  hit: number;
  end: number;
  /** Si ahora mismo se está leyendo la última etapa. */
  reading: boolean;
}

export function createFinale(desktop: HTMLElement, calm: MediaQueryList) {
  const song = createRoundabout();
  const short = matchMedia('(max-height: 600px)');
  let running = false;
  let armed = false;
  /** Va a un enlace del menú: no se le para por el camino. */
  let jumping = false;
  /** Quien ha parado la música no quiere que vuelva a sonar sola. */
  let declined = false;
  let there = false;
  let y = 0;
  let clock = 0;
  let waited = 0;
  let replay = false;

  // El navegador solo deja sonar si ya se ha pulsado algo, y en pantallas muy bajas el vídeo taparía el correo.
  const allowed = () => !declined && !calm.matches && !short.matches && Boolean(navigator.userActivation?.hasBeenActive);

  function run(from: number, sound: boolean) {
    running = true;
    armed = false;
    [y, clock, waited] = [from, START, 0];
    desktop.dataset.final = 'true';
    if (sound) song.play();
  }
  function release() {
    running = false;
    delete desktop.dataset.final;
  }
  function escape() {
    release();
    song.stop();
  }

  // Mientras avanza sola el scroll no responde, salvo hacia arriba o con Escape, que la cancelan.
  const DOWN = new Set([' ', 'ArrowDown', 'PageDown', 'End']);
  const UP = new Set(['Escape', 'ArrowUp', 'PageUp', 'Home']);
  let finger = 0;
  addEventListener(
    'wheel',
    (event) => {
      jumping = false;
      if (!running) return;
      if (event.deltaY < 0) escape();
      else event.preventDefault();
    },
    { passive: false },
  );
  addEventListener('touchstart', (event) => {
    jumping = false;
    finger = event.touches[0].clientY;
  }, { passive: true });
  addEventListener(
    'touchmove',
    (event) => {
      if (!running) return;
      if (event.touches[0].clientY - finger > 40) escape();
      else if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  addEventListener('keydown', (event) => {
    if (!running) return;
    if (UP.has(event.key)) escape();
    else if (DOWN.has(event.key) && !(event.key === ' ' && event.target instanceof HTMLButtonElement)) event.preventDefault();
  });
  addEventListener('scrollend', () => (jumping = false));

  song.arrow.addEventListener('click', () => {
    declined = song.on();
    if (declined) song.stop();
    // Con la flecha se repite el final entero, esta vez con música.
    else if (!calm.matches && !short.matches) replay = true;
    else song.play();
  });

  return {
    /** Al pulsar un enlace del menú. */
    jump() {
      if (running) escape();
      armed = false;
      jumping = true;
    },
    /** Devuelve dónde tiene que estar el scroll si la página avanza sola. */
    step(dt: number, shown: number, marks: Marks) {
      if (replay) {
        replay = false;
        run(marks.from, true);
        return y;
      }
      if (!running) {
        if (marks.reading && !jumping) {
          armed = true;
          if (allowed()) song.prepare();
        } else if (shown < marks.opened - innerHeight) armed = false;
        if (!armed || calm.matches || shown < marks.from) return;
        run(shown, allowed());
      }
      // Hasta que se sabe por dónde va la canción se cuenta con el tiempo entero, y así no se adelanta.
      const second = song.second();
      if (second !== undefined) clock = second;
      else if (song.on() && clock === START && waited < PATIENCE) waited += dt;
      else clock += dt;
      const left = DROP - FREEZE - clock;
      if (y < marks.hit) y = left > dt ? Math.min(y + ((marks.hit + 1 - y) * dt) / left, marks.hit + 1) : marks.hit + 1;
      else y += (marks.end - y) * (1 - Math.exp(-dt * 6));
      if (clock > DROP + HOLD) {
        y = marks.end;
        release();
      }
      return y;
    },
    /** Al llegar a la meta por otro camino suena si se puede, y al irse se calla. */
    arrive(end: boolean) {
      if (end === there) return;
      there = end;
      if (running) return;
      if (!end) song.stop();
      else if (!song.on() && allowed()) song.play();
    },
  };
}
