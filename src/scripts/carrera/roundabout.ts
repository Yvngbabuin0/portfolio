// Roundabout, de Yes, en el vídeo oficial incrustado. No se pide nada a YouTube hasta la última
// etapa o hasta que se pulsa la flecha. La canción manda: el final se ajusta a su segundo real.
// Sin un clic antes, el navegador prohíbe el sonido: entonces sale en silencio y suena al primer toque.
const VIDEO = 'cPCLFtxpadE';
const HOST = 'https://www.youtube-nocookie.com';
/** Donde empieza: un respiro y el rasgueo de guitarra. */
export const START = 40;
/** El segundo exacto en que entra el bajo. */
export const DROP = 44.65;
/** Cada cuánto se insiste, y cuántas veces, si YouTube no contesta o no arranca. */
const AGAIN = 300;
const TRIES = 40;

export function createRoundabout() {
  const arrow = document.querySelector<HTMLButtonElement>('.flecha')!;
  const label = arrow.querySelector('small')!;
  const player = document.querySelector<HTMLElement>('.vinilo')!;
  let frame: HTMLIFrameElement | undefined;
  let ready = false;
  let wanted = false;
  let muted = false;
  /** Si ya ha llegado a sonar desde que se pidió: después, si se para, es porque alguien lo ha parado. */
  let started = false;
  let state = -1;
  let timer = 0;
  let heard: { second: number; when: number } | undefined;

  const send = (message: object) => frame?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: 'widget', ...message }), HOST);
  const order = (func: string, args: unknown[] = []) => send({ event: 'command', func, args });

  function begin() {
    order(muted ? 'mute' : 'unMute');
    order('seekTo', [START, true]);
    order('playVideo');
  }
  function show(on: boolean) {
    // Hasta que YouTube contesta no se enseña: si está bloqueado, sería un recuadro roto.
    player.hidden = !on || !ready;
    player.classList.toggle('mudo', on && muted);
    arrow.setAttribute('aria-pressed', String(on && !muted));
    label.textContent = !on ? arrow.dataset.sonar! : muted ? arrow.dataset.oir! : arrow.dataset.parar!;
  }
  /** Insiste hasta que el reproductor contesta y arranca. */
  function insist() {
    clearInterval(timer);
    let tries = 0;
    timer = window.setInterval(() => {
      tries++;
      if (!ready) send({ event: 'listening' });
      else if (!wanted || started) clearInterval(timer);
      else if (state !== 3 && tries % 4 === 0) {
        // Si con sonido no le dejan, al menos que se vea.
        muted = true;
        show(true);
        begin();
      }
      if (tries < TRIES) return;
      clearInterval(timer);
      if (!ready || (wanted && !started)) fail();
    }, AGAIN);
  }
  /** YouTube no está: se quita el hueco negro, y la flecha vuelve a intentarlo desde cero. */
  function fail() {
    clearInterval(timer);
    frame?.remove();
    frame = undefined;
    ready = wanted = false;
    heard = undefined;
    show(false);
  }

  addEventListener('message', (event) => {
    if (event.origin !== HOST || !frame || event.source !== frame.contentWindow) return;
    let data: { event?: string; info?: { currentTime?: number; playerState?: number; muted?: boolean } | null };
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!ready && (data.event === 'onReady' || data.event === 'initialDelivery')) {
      ready = true;
      if (wanted) {
        show(true);
        begin();
        insist();
      }
    }
    if (data.event === 'onError') return fail();
    state = data.info?.playerState ?? state;
    if (state !== 1) heard = undefined;
    // También se puede quitar el silencio desde el propio vídeo.
    if (wanted && started && data.info?.muted !== undefined && data.info.muted !== muted) {
      muted = data.info.muted;
      show(true);
    }
    const second = data.info?.currentTime;
    // Un segundo que avanza es que suena de verdad, y no un anuncio ni una carga.
    if (wanted && second !== undefined && second > START && second < 600 && state === 1) {
      heard = { second, when: performance.now() };
      started = true;
    }
  });
  // El primer toque en cualquier parte de la página devuelve el sonido.
  for (const type of ['click', 'keydown'])
    addEventListener(type, (event) => {
      if (wanted && muted && !arrow.contains(event.target as Node) && navigator.userActivation?.hasBeenActive !== false) song.unmute();
    });

  const song = {
    /** Deja el reproductor cargado y callado. */
    prepare() {
      if (frame) return;
      frame = document.createElement('iframe');
      const query = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1', rel: '0', start: String(START) });
      frame.src = `${HOST}/embed/${VIDEO}?${query}`;
      frame.title = 'Roundabout, Yes';
      frame.allow = 'autoplay; encrypted-media';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.addEventListener('load', () => send({ event: 'listening' }));
      player.replaceChildren(frame);
      state = -1;
      insist();
    },
    play() {
      song.prepare();
      heard = undefined;
      wanted = true;
      started = false;
      muted = navigator.userActivation?.hasBeenActive === false;
      show(true);
      if (ready) begin();
      insist();
    },
    unmute() {
      muted = false;
      order('unMute');
      order('setVolume', [100]);
      order('playVideo');
      show(true);
    },
    /** Se ve, pero el navegador no la deja sonar. */
    silent: () => wanted && muted,
    stop() {
      if (!wanted) return;
      wanted = false;
      heard = undefined;
      if (ready) order('pauseVideo');
      show(false);
    },
    /** El segundo por el que va, o nada si aún no suena. */
    second: () => heard && heard.second + (performance.now() - heard.when) / 1000,
    on: () => wanted,
    arrow,
  };
  return song;
}
