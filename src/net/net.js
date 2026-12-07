// net.js: online play over WebRTC, using PeerJS (lib/peerjs, MIT licence).
//
// One player hosts. Their browser is the "server": friends join with a link (or a 5-letter code),
// connect to the host only, and the host passes messages on to everyone else. The free public
// PeerJS service is only used so the browsers can find each other; the game itself goes directly
// between the players. On some strict networks (offices, schools) a direct connection isn't
// possible; see the README.
const PREFIX = 'ffgolf-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let peerLoading = null;
export function loadPeerJS() {
  if (window.Peer) return Promise.resolve();
  if (!peerLoading) peerLoading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'lib/peerjs/peerjs.min.js';
    s.onload = () => res(); s.onerror = () => { peerLoading = null; rej(new Error('Could not load the online play library.')); };
    document.head.appendChild(s);
  });
  return peerLoading;
}
export function newRoomCode() { let c = ''; for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
export function joinLink(code) { return `${location.origin}${location.pathname}${location.search}#join=${code}`; }
export function codeFromLink() { const m = (location.hash || '').match(/join=([A-Za-z0-9]{4,8})/); return m ? m[1].toUpperCase() : null; }

// Which PeerJS server to use: the free public one, unless the page address names another with
// ?peer=host:port (for running your own; see the README). Returns options for new Peer().
function peerOptions() {
  const m = (location.search || '').match(/[?&]peer=([^&]+)/);
  if (!m) return { debug: 1 };
  const [host, port] = decodeURIComponent(m[1]).split(':');
  return { debug: 1, host, port: +(port || 9000), path: '/', secure: location.protocol === 'https:' && host !== 'localhost' && host !== '127.0.0.1' };
}

const friendly = e => {
  const t = (e && (e.type || e.message)) || String(e);
  if (/peer-unavailable/i.test(t)) return 'No game found with that code. Check the link, or ask the host to start the game again.';
  if (/unavailable-id/i.test(t)) return 'That game code is already in use. Try again.';
  if (/network|server-error|socket/i.test(t)) return 'Could not reach the online service. Check your internet connection.';
  if (/browser-incompatible/i.test(t)) return 'This browser cannot play online (no WebRTC).';
  return t;
};

// Two connections between each guest and the host:
//  - the reliable one, in order, for the game itself (the round state, shots, requests);
//  - a "fast" one (unordered) for presence only: positions, poses, carts. Presence that arrives late
//    is simply dropped (each carries a timestamp), so it never queues up in front of a turn.
export class Net {
  constructor() {
    this.handlers = {}; this.conns = new Map(); this.fast = new Map(); this.isHost = false; this.id = null; this.peer = null;
    this.hostConn = null; this.hostFast = null; this.log = []; // the last messages, for the debug panel (F9)
  }
  note(dir, t) { if (t === 'presence') return; this.log.push([Date.now(), dir, t]); if (this.log.length > 10) this.log.shift(); }
  on(type, fn) { (this.handlers[type] || (this.handlers[type] = [])).push(fn); }
  emit(type, msg, from) { for (const fn of this.handlers[type] || []) { try { fn(msg, from); } catch (e) { console.error(e); } } }

  // Host again under the same code after a refresh: retries every 2 s for up to 60 s, since the
  // PeerJS server may keep the old id for a short while. onTry(n) is called before each attempt.
  async hostAgain(code, onTry) {
    const until = Date.now() + 60000;
    for (let n = 1; ; n++) {
      if (onTry) onTry(n);
      try { return await this.host(code); } catch (e) {
        this.close(); this.handlers = this.handlers; // keep handlers; a fresh peer next time
        if (Date.now() > until || !/in use/i.test(e.message)) throw e;
        await new Promise(r => setTimeout(r, 2000));
      }
    }
  }
  // Host a game under a room code. Resolves with our peer id.
  async host(code) {
    await loadPeerJS();
    this.isHost = true; this.code = code;
    return new Promise((res, rej) => {
      const peer = new window.Peer(PREFIX + code, peerOptions()); this.peer = peer;
      peer.on('open', id => { this.id = id; res(id); });
      peer.on('connection', conn => this.accept(conn));
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
      peer.on('error', e => { if (!this.id) rej(new Error(friendly(e))); else this.emit('error', { message: friendly(e) }); });
    });
  }
  accept(conn) {
    if (conn.label === 'fast') { // a guest's presence channel
      conn.on('open', () => this.fast.set(conn.peer, conn));
      conn.on('data', d => this.receive(d, conn.peer, true));
      conn.on('close', () => this.fast.delete(conn.peer));
      return;
    }
    conn.on('open', () => { this.conns.set(conn.peer, conn); this.emit('peer-open', {}, conn.peer); });
    conn.on('data', d => this.receive(d, conn.peer));
    conn.on('close', () => { if (this.conns.delete(conn.peer)) this.emit('peer-left', {}, conn.peer); });
    conn.on('error', () => { if (this.conns.delete(conn.peer)) this.emit('peer-left', {}, conn.peer); });
  }
  // Join someone else's game. Resolves with our peer id once we're connected to the host.
  async join(code) {
    await loadPeerJS();
    this.code = code;
    return new Promise((res, rej) => {
      const peer = new window.Peer(undefined, peerOptions()); this.peer = peer;
      let done = false;
      peer.on('open', id => {
        this.id = id;
        const t = setTimeout(() => { if (!done) { done = true; rej(new Error('The host did not answer. Is the game still open on their computer?')); } }, 15000);
        this.connectHost(() => { if (!done) { done = true; clearTimeout(t); res(id); } });
      });
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
      peer.on('error', e => { if (!done) { done = true; rej(new Error(friendly(e))); } else this.emit('error', { message: friendly(e) }); });
    });
  }
  // (guest) open the game channel to the host, then the presence channel; onOpen when it works
  connectHost(onOpen) {
    const peer = this.peer, code = this.code;
    const conn = peer.connect(PREFIX + code, { reliable: true }); this.hostConn = conn;
    conn.on('open', () => {
      if (onOpen) onOpen();
      const f = peer.connect(PREFIX + code, { reliable: false, label: 'fast' }); this.hostFast = f;
      f.on('data', d => this.receive(d, f.peer, true));
    });
    conn.on('data', d => this.receive(d, conn.peer));
    conn.on('close', () => { if (this.hostConn === conn) { this.hostConn = null; this.emit('host-left', {}); } });
    conn.on('error', () => { if (this.hostConn === conn) { this.hostConn = null; this.emit('host-left', {}); } });
    return conn;
  }
  // (guest) try to reach the host again after the connection dropped. Resolves true once connected.
  reconnectHost(waitMs = 6000) {
    if (!this.peer || this.peer.destroyed) return Promise.resolve(false);
    if (this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) { /* try anyway */ } }
    return new Promise(res => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; res(false); } }, waitMs);
      this.connectHost(() => { if (!done) { done = true; clearTimeout(t); this.emit('host-back', {}); res(true); } });
    });
  }
  get connected() { return this.isHost || !!(this.hostConn && this.hostConn.open); }
  receive(d, from, fast = false) {
    let m = d; if (typeof d === 'string') { try { m = JSON.parse(d); } catch (e) { return; } }
    if (!m || typeof m.t !== 'string') return;
    // the host passes a guest's message on to everyone else, once, on the same kind of channel
    if (this.isHost && m.relay) {
      const s = typeof d === 'string' ? d : JSON.stringify(m);
      for (const [pid, c] of this.conns) if (pid !== from) { const f = fast && this.fast.get(pid); const ch = f && f.open ? f : c; if (ch.open) ch.send(s); }
    }
    m.from = from; this.note('in', m.t);
    this.emit(m.t, m, from);
  }
  // Send to everyone. A guest's message goes to the host, which passes it on when relay is set.
  send(t, msg = {}, relay = false) {
    const s = JSON.stringify(Object.assign({}, msg, { t, relay })); this.note('out', t);
    if (this.isHost) { for (const c of this.conns.values()) if (c.open) c.send(s); }
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(s);
  }
  // Presence: on the fast channel (falls back to the game channel until that's open)
  sendFast(t, msg = {}, relay = false) {
    const s = JSON.stringify(Object.assign({}, msg, { t, relay }));
    if (this.isHost) { for (const [pid, c] of this.conns) { const f = this.fast.get(pid); const ch = f && f.open ? f : c; if (ch.open) ch.send(s); } }
    else { const ch = this.hostFast && this.hostFast.open ? this.hostFast : this.hostConn; if (ch && ch.open) ch.send(s); }
  }
  sendTo(peerId, t, msg = {}) { const c = this.conns.get(peerId); this.note('out', t); if (c && c.open) c.send(JSON.stringify(Object.assign({}, msg, { t }))); }
  close() { try { if (this.peer) this.peer.destroy(); } catch (e) { /* ignore */ } this.conns.clear(); this.fast.clear(); this.hostConn = null; this.hostFast = null; }
}
