// Roundabout, de Yes, en el vídeo oficial incrustado. No se pide nada a YouTube hasta la última
// etapa o hasta que se pulsa la flecha. La canción manda: el final se ajusta a su segundo real.
const VIDEO = 'cPCLFtxpadE';
const HOST = 'https://www.youtube-nocookie.com';
/** Donde empieza: un respiro y el rasgueo de guitarra. */
export const START = 40;
/** El segundo exacto en que entra el bajo. */
export const DROP = 44.65;

export function createRoundabout() {
  const arrow = document.querySelector<HTMLButtonElement>('.flecha')!;
  const label = arrow.querySelector('small')!;
  const player = document.querySelector<HTMLElement>('.vinilo')!;
  let frame: HTMLIFrameElement | undefined;
  let ready = false;
  let wanted = false;
  let heard: { second: number; when: number } | undefined;

  const send = (message: object) => frame?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: 'widget', ...message }), HOST);
  const order = (func: string, args: unknown[] = []) => send({ event: 'command', func, args });

  function begin() {
    order('seekTo', [START, true]);
    order('playVideo');
  }
  function show(on: boolean) {
    player.hidden = !on;
    arrow.setAttribute('aria-pressed', String(on));
    label.textContent = on ? arrow.dataset.parar! : arrow.dataset.sonar!;
  }

  addEventListener('message', (event) => {
    if (event.origin !== HOST || !frame || event.source !== frame.contentWindow) return;
    let data: { event?: string; info?: { currentTime?: number; playerState?: number } | null };
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!ready && (data.event === 'onReady' || data.event === 'initialDelivery')) {
      ready = true;
      if (wanted) begin();
    }
    const state = data.info?.playerState;
    if (state !== undefined && state !== 1) heard = undefined;
    const second = data.info?.currentTime;
    // Un segundo que avanza es que suena de verdad, y no un anuncio ni una carga.
    if (wanted && second !== undefined && second > START && second < 600 && (state === undefined || state === 1)) heard = { second, when: performance.now() };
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
    },
    play() {
      song.prepare();
      heard = undefined;
      wanted = true;
      show(true);
      if (ready) begin();
    },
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
