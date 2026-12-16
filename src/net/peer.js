// Collegamento diretto tra i telefoni (WebRTC). Il servizio gratuito di PeerJS serve solo a farli incontrare
// tramite il codice della stanza e, se le reti non si parlano direttamente, a fare da ponte.
// È caricato solo quando si apre il Multiplayer.
import { Peer } from 'peerjs';

const PREFIX = 'kart-ra99-'; // il servizio è pubblico: così i nostri codici non si scontrano con quelli di altri
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // senza I e O, che si confondono coi numeri
export const CODE_LENGTH = 5;
const BEAT = 2000; // ogni quanto ci si dà un segno di vita...
const DEAD = 6; // ...e quanti di fila se ne possono perdere
const OPEN_TIMEOUT = 15_000;

/** Servizio d'incontro e ponti: vuoto = quelli predefiniti di PeerJS. Le prove automatiche ne usano uno locale. */
const options = () => globalThis.kartPeerOptions ?? {};

export const cleanCode = (raw) => String(raw ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
const randomCode = () => Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (n) => LETTERS[n % LETTERS.length]).join('');
const fail = (kind) => Object.assign(new Error(kind), { kind });

/** Un canale affidabile per la stanza e gli eventi, e uno veloce (che può perdere pacchetti) per la gara. */
function makeLink(conn) {
  const link = { onMessage() {}, onFast() {}, onClose() {} };
  const fast = conn.peerConnection.createDataChannel('gara', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
  fast.binaryType = 'arraybuffer';
  let silent = 0, closed = false;
  const beat = setInterval(() => {
    if (++silent > DEAD) return link.close();
    link.send('');
  }, BEAT);
  const ended = () => {
    if (closed) return;
    closed = true;
    clearInterval(beat);
    link.onClose();
  };
  link.send = (m) => { if (!closed && conn.open) conn.send(typeof m === 'string' ? m : JSON.stringify(m)); };
  link.sendFast = (buf) => { if (fast.readyState === 'open' && fast.bufferedAmount < 60_000) fast.send(buf); };
  /** Per le prove: diretto (`host`, `srflx`) o attraverso il ponte (`relay`)? */
  link.route = async () => {
    const stats = [...(await conn.peerConnection.getStats()).values()];
    const pair = stats.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
    return stats.find((s) => s.id === pair?.localCandidateId)?.candidateType ?? '?';
  };
  link.close = () => { ended(); conn.close(); };
  conn.on('data', (text) => {
    silent = 0;
    if (typeof text !== 'string' || !text) return;
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (m && typeof m === 'object') link.onMessage(m);
  });
  fast.onmessage = ({ data }) => { silent = 0; if (data instanceof ArrayBuffer && data.byteLength) link.onFast(data); };
  conn.on('close', ended);
  conn.on('error', () => link.close());
  conn.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') link.close(); });
  return link;
}

/** Se la linea col servizio d'incontro cade (telefono in tasca, cambio di rete) la si riapre, col codice di prima. */
function keepAlive(peer) {
  const again = () => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); };
  const timer = setInterval(again, 3000);
  const wake = () => { if (!document.hidden) again(); };
  document.addEventListener('visibilitychange', wake);
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', wake); };
}

/** Apre una stanza. Restituisce `{ code, close }`; `onLink(link)` a ogni amico che arriva. */
export async function openRoom(onLink) {
  for (let tries = 0; ; tries++) {
    const code = randomCode();
    const peer = new Peer(PREFIX + code, options());
    try {
      await new Promise((ok, no) => {
        peer.once('open', ok);
        peer.once('error', no);
        setTimeout(() => no(fail('network')), OPEN_TIMEOUT);
      });
    } catch (err) {
      peer.destroy();
      if (err.type === 'unavailable-id' && tries < 4) continue;
      throw fail('network');
    }
    peer.on('error', () => {}); // da qui in poi ci pensa keepAlive
    peer.on('connection', (conn) => conn.once('open', () => onLink(makeLink(conn))));
    const stop = keepAlive(peer);
    return { code, close() { stop(); peer.destroy(); } };
  }
}

/** Lato amico: `connect(code)` apre un collegamento con chi ospita. */
export function createJoiner() {
  let peer = null;
  const ready = () => new Promise((ok, no) => {
    if (peer && !peer.destroyed && peer.open && !peer.disconnected) return ok(peer);
    peer?.destroy();
    peer = new Peer(options());
    peer.once('open', () => ok(peer));
    peer.once('error', () => no(fail('network')));
    setTimeout(() => no(fail('network')), OPEN_TIMEOUT);
  });
  return {
    async connect(code) {
      const p = await ready();
      return new Promise((ok, no) => {
        const conn = p.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
        if (!conn) return no(fail('network'));
        let timer;
        const onError = (err) => settle(() => no(fail(err.type === 'peer-unavailable' ? 'missing' : 'network')));
        const settle = (then) => {
          clearTimeout(timer);
          p.off('error', onError);
          then();
        };
        timer = setTimeout(() => settle(() => { conn.close(); no(fail('blocked')); }), OPEN_TIMEOUT);
        p.on('error', onError);
        conn.once('open', () => settle(() => ok(makeLink(conn))));
        conn.once('error', () => settle(() => no(fail('blocked'))));
      });
    },
    close() { peer?.destroy(); },
  };
}
