'use strict';

// "Sala com amigos": the room runs in the host's browser (the server's own room.js, loaded as window.MpRoom) and the
// guests talk to it straight over WebRTC. The game doesn't know: MultiplayerSocket.jslib asks window.MpDirect for a
// socket when the address starts with "direct:", and it behaves like a WebSocket to the online server.
// A small server (window.MP_SIGNAL) only introduces the browsers to each other.
(function () {
  const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];
  const CONNECT_MS = 20000;
  const ROOM_OPTIONS = { defaultRate: 30, maxRate: 30, batch: 2 };
  const MAX_MESSAGE = 4096;
  const INVITE_BYTES = 12;

  let info = null; // { mode: 'host'|'guest', name, code, invite }
  let status = ''; // what the game reads: '', 'connecting', 'ready:CODE', 'error:REASON'
  let session = 0; // goes up on every start and stop: what an older one still does is ignored
  let servers = []; // relay servers the introductions server offers (used only when the direct way fails)
  const closers = []; // what stop() closes

  const store = {
    get(key) { try { return sessionStorage.getItem(key) || ''; } catch (e) { return ''; } },
    set(key, value) { try { sessionStorage.setItem(key, value); } catch (e) { /* private window */ } },
  };

  /** The same tab keeps its identity (it gets its place in the room back after a reload). */
  function tabId() {
    let id = store.get('mp.tab');
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      store.set('mp.tab', id);
    }
    return id;
  }

  function readInviteFromLocation() {
    const hash = String(location.hash || '').replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const code = params.get('sala') || '';
    const invite = params.get('convite') || '';
    return code && invite ? { code: code.toUpperCase(), invite } : null;
  }

  /** Timers of a hidden tab slow down to one a second; a worker's don't. */
  function every(ms, run) {
    const url = URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},' + ms + ')'], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = run;
    closers.push(() => worker.terminate());
  }

  /** What the game holds: looks and behaves like a WebSocket. */
  class GameSocket {
    constructor() { this.readyState = 0; this.onopen = this.onmessage = this.onerror = this.onclose = null; this.out = null; this.end = null; this.listeners = new Map(); this.binaryType = 'blob'; this.bufferedAmount = 0; }
    addEventListener(type, fn) { if (typeof fn !== 'function') return; const list = this.listeners.get(type) || []; list.push(fn); this.listeners.set(type, list); }
    removeEventListener(type, fn) { const list = this.listeners.get(type) || []; this.listeners.set(type, list.filter((item) => item !== fn)); }
    emit(type, event) { const handler = this['on' + type]; if (typeof handler === 'function') handler.call(this, event); for (const fn of this.listeners.get(type) || []) fn.call(this, event); }
    send(text) { if (this.readyState === 1 && this.out) this.out(String(text)); }
    close() { if (this.readyState === 3) return; this.readyState = 3; if (this.end) this.end(); }
    // -- called by the transport
    opened() { if (this.readyState !== 0) return; this.readyState = 1; this.emit('open', { type: 'open', target: this }); }
    deliver(text) { if (this.readyState === 1) this.emit('message', { type: 'message', data: text, target: this }); }
    closed(code) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.emit('close', { type: 'close', code: code || 1006, wasClean: (code || 1006) === 1000, target: this });
    }
  }

  // ---------------------------------------------------------------- the host's side: what the online server does

  const hostPeers = new Map();
  let hostSignal = null;

  async function startHostSignal(code, invite) {
    if (!window.MP_SIGNAL) {
      console.warn('[direct] MP_SIGNAL não configurado; multiplayer entre dispositivos está indisponível');
      return;
    }
    try {
      const signal = await signalSocket((message, send) => {
        if (message.t === 'guest') {
          const peerId = String(message.peerId || '');
          if (!peerId) return;
          const pc = new RTCPeerConnection({ iceServers: ICE });
          const entry = { pc, invite: String(message.invite || ''), apply: null };
          hostPeers.set(peerId, entry);
          pc.onicecandidate = (event) => {
            if (event.candidate && hostSignal) hostSignal.send({ t: 'signal', peerId, data: { candidate: event.candidate } });
          };
          pc.ondatachannel = (event) => hostChannel(event.channel, { id: peerId, local: false, invite: entry.invite });
          return;
        }
        if (message.t === 'signal') {
          const peerId = String(message.peerId || '');
          const entry = hostPeers.get(peerId);
          if (!entry) return;
          if (!entry.apply) entry.apply = signalHandler(entry.pc, (data) => send({ t: 'signal', peerId, data }));
          entry.apply(message.data);
        }
      }, () => {});
      hostSignal = signal;
      signal.send({ t: 'host', code, invite });
    } catch (error) {
      console.warn('[direct] sinalização do host indisponível:', error);
    }
  }

  function stopHostSignal() {
    if (hostSignal) hostSignal.close();
    hostSignal = null;
    for (const { pc } of hostPeers.values()) pc.close();
    hostPeers.clear();
  }

  const hub = {
    room: null,
    code: '',
    inviteToken: '',
    sockets: new Map(), // player id -> connection

    /** A new connection (the host's own game or a guest's): send/close go back to it; returns what it receives. */
    connect(who, send, close) {
      const conn = { send, close, who, playerId: null, room: null, joining: false, replaced: false };
      return {
        message: (text) => this.message(conn, text).catch((e) => console.error('[direct] ' + (e && e.stack || e))),
        closed: () => this.gone(conn),
      };
    },

    reply(conn, msg) { conn.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); },

    closeIfPending() {
      const room = this.room;
      if (!room || !room.pendingClose) return;
      for (const conn of this.sockets.values()) conn.close(4001);
      this.sockets.clear();
      this.room = null;
    },

    async message(conn, text) {
      const { Room, HEARTBEAT, cleanCape, cleanHead, cleanHands, cleanMotion, cleanMap } = window.MpRoom;
      if (text === HEARTBEAT) return this.reply(conn, HEARTBEAT);
      if (text.length > MAX_MESSAGE && !conn.who.local) return;
      let msg;
      try { msg = JSON.parse(text); } catch (e) { return; }
      if (!msg || typeof msg.t !== 'string') return;
      const room = conn.room;
      if (room) {
        if (msg.t === 'settings' && conn.playerId === room.creatorId && room.phase === 'lobby' && typeof msg.password === 'string' && msg.password.length > 0) {
          await room.setPassword(msg.password);
        }
        if (room.handle(conn.playerId, msg) === 'kick') conn.close(4002);
        for (const id of room.takeKicked()) {
          const kicked = this.sockets.get(id);
          this.sockets.delete(id);
          if (kicked) kicked.close(4005);
        }
        return this.closeIfPending();
      }
      // The name is the identity: "direct:<name>" is what the game holds as its session.
      const named = (ticket) => String(ticket || '').replace(/^direct:/, '').trim().slice(0, 20);
      const alive = this.room && !this.room.pendingClose && this.room.creatorPresent ? this.room : null;
      switch (msg.t) {
        case 'auth':
        case 'login':
        case 'register': {
          const name = named(msg.token || msg.user) || 'Jogador';
          return this.reply(conn, { t: 'auth', name, token: 'direct:' + name });
        }
        case 'version':
          return this.reply(conn, { t: 'version', minBuild: 0, latestBuild: 0, url: '', text: '' });
        case 'list':
          return this.reply(conn, { t: 'rooms', rooms: alive ? [alive.summary()] : [] });
        case 'check': {
          const found = alive && alive.code === String(msg.code || '').toUpperCase();
          return this.reply(conn, found ? { t: 'check', code: alive.code, alive: true, summary: alive.summary() } : { t: 'check', code: msg.code, alive: false });
        }
        case 'logout':
          return;
        case 'create':
        case 'join':
          break;
        default:
          return this.reply(conn, { t: 'error', error: 'NOT_AVAILABLE' });
      }
      if (conn.joining) return;
      const name = named(msg.ticket);
      if (!name) return this.reply(conn, { t: 'error', error: 'AUTH_REQUIRED' });
      if (!conn.who.local) msg.invite = conn.who.invite || msg.invite || '';
      if (!conn.who.local && msg.invite !== this.inviteToken) {
        return this.reply(conn, { t: 'error', error: 'INVITE_REQUIRED' });
      }
      Object.assign(msg, {
        name, device: 'tab:' + conn.who.id, admin: false, frame: '', invite: conn.who.invite || '',
        cape: cleanCape(msg.cape), head: cleanHead(msg.head), hands: cleanHands(msg.hands), motion: cleanMotion(msg.motion),
      });
      conn.joining = true;
      try {
        let target = this.room;
        let role = 'player';
        if (msg.t === 'create') {
          // Only the host's own game opens the room, with the code of the link.
          if (!conn.who.local) return this.reply(conn, { t: 'error', error: 'NOT_AVAILABLE' });
          if (this.room) { this.room.close('ROOM_CLOSED'); this.closeIfPending(); }
          const created = await Room.create(this.code, Object.assign({}, msg, { creatorName: name, map: cleanMap(msg.map) }), ROOM_OPTIONS);
          if (created.error) return this.reply(conn, { t: 'error', error: created.error });
          target = this.room = created.room;
          this.inviteToken = created.inviteToken;
          role = 'creator';
          startHostSignal(this.code, this.inviteToken);
        } else {
          if (!target || String(msg.code || '').trim().toUpperCase() !== target.code) return this.reply(conn, { t: 'error', error: 'ROOM_NOT_FOUND' });
          role = await target.verifyAccess(msg);
          if (role !== 'creator' && role !== 'player') return this.reply(conn, { t: 'error', error: role });
        }
        const socketId = conn.who.id + '-' + Math.random().toString(36).slice(2, 8);
        conn.playerId = target.join(socketId, msg, (m) => this.reply(conn, m), role);
        if (conn.playerId) {
          conn.room = target;
          const old = this.sockets.get(conn.playerId);
          if (old && old !== conn) { old.replaced = true; old.close(4003); }
          this.sockets.set(conn.playerId, conn);
        }
      } finally {
        conn.joining = false;
      }
    },

    gone(conn) {
      const room = conn.room;
      conn.room = null;
      if (!room || conn.replaced || this.sockets.get(conn.playerId) !== conn) return;
      this.sockets.delete(conn.playerId);
      room.disconnect(conn.playerId);
      this.closeIfPending();
      if (this.room === room && room.isEmpty) this.room = null;
    },

    tick() {
      if (this.room) { this.room.expire(Date.now()); this.closeIfPending(); }
    },
  };

  // ---------------------------------------------------------------- frames between a guest and the host

  // One WebRTC channel per guest carries every socket the guest's game opens: [socket number, kind, text].
  const OPEN = 0, TEXT = 1, CLOSE = 2;

  function hostChannel(channel, who) {
    const links = new Map();
    const out = (n, kind, data) => { if (channel.readyState === 'open') channel.send(JSON.stringify([n, kind, data])); };
    channel.onmessage = (e) => {
      let frame;
      try { frame = JSON.parse(e.data); } catch (err) { return; }
      const [n, kind, data] = frame;
      if (kind === OPEN && links.size < 8) {
        links.set(n, hub.connect(who, (text) => out(n, TEXT, text), (code) => { out(n, CLOSE, code); const l = links.get(n); links.delete(n); if (l) l.closed(); }));
        out(n, OPEN);
      } else if (kind === TEXT && links.has(n) && typeof data === 'string') {
        links.get(n).message(data);
      } else if (kind === CLOSE && links.has(n)) {
        links.get(n).closed();
        links.delete(n);
      }
    };
    channel.onclose = () => { for (const link of links.values()) link.closed(); links.clear(); };
  }

  // ---------------------------------------------------------------- introductions (signaling)

  function signalSocket(onMessage, onClose) {
    return new Promise((resolve, reject) => {
      const ws = new window.WebSocket(window.MP_SIGNAL);
      const send = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
      const timer = setTimeout(() => { ws.close(); reject(new Error('SIGNAL')); }, 10000);
      ws.onopen = () => { clearTimeout(timer); resolve({ send, close: () => ws.close() }); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('SIGNAL')); };
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } onMessage(m, send); };
      ws.onclose = () => { if (onClose) onClose(); };
    });
  }

  /** Applies what the other side sends; candidates that come before the description wait for it. */
  function signalHandler(pc, reply) {
    const waiting = [];
    let chain = Promise.resolve();
    return (data) => {
      chain = chain.then(async () => {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          if (data.sdp.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            reply({ sdp: pc.localDescription });
          }
          for (const c of waiting.splice(0)) await pc.addIceCandidate(c);
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
          else waiting.push(data.candidate);
        }
      }).catch((e) => console.warn('[direct] signal: ' + e));
    };
  }

  // ------------- host

  async function startHost(mine) {
    // Modo solo: não abre WebSocket, não usa servidor de salas nem sinalização.
    if (mine !== session) throw new Error('STOPPED');
    const saved = store.get('mp.code');
    hub.code = saved || ('SOLO' + Math.random().toString(36).slice(2, 6).toUpperCase());
    hub.inviteToken = '';
    store.set('mp.code', hub.code);
    every(100, () => hub.tick());
    console.info('[direct] sessão solo local pronta');
    return hub.code;
  }

  // ------------- guest

  const guest = {
    link: null, // promise of { channel, sockets }
    next: 1,

    /** The connection to the host, made once and again after it drops. */
    connect() {
      if (this.link) return this.link;
      this.link = new Promise((resolve, reject) => {
        const pc = new RTCPeerConnection({ iceServers: ICE.concat(servers) });
        const channel = pc.createDataChannel(tabId());
        closers.push(() => pc.close());
        const sockets = new Map();
        let signal = null;
        let done = false;
        const fail = (reason) => {
          if (!done) { done = true; clearTimeout(timer); reject(new Error(reason)); }
          if (this.link === current) this.link = null;
          for (const s of sockets.values()) s.closed(1006);
          sockets.clear();
          if (signal) signal.close();
          pc.close();
        };
        const timer = setTimeout(() => fail('NO_DIRECT'), CONNECT_MS);
        channel.onopen = () => {
          done = true;
          clearTimeout(timer);
          if (signal) signal.close();
          resolve({ channel, sockets });
        };
        channel.onclose = () => fail('CLOSED');
        channel.onmessage = (e) => {
          const [n, kind, data] = JSON.parse(e.data);
          const s = sockets.get(n);
          if (!s) return;
          if (kind === OPEN) s.opened();
          else if (kind === TEXT) s.deliver(data);
          else { sockets.delete(n); s.closed(data); }
        };
        pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') fail('NO_DIRECT'); };
        let apply = null;
        signalSocket(async (m, send) => {
          if (m.t === 'joined') {
            if (m.ice) {
              servers = m.ice;
              try { pc.setConfiguration({ iceServers: ICE.concat(servers) }); } catch (e) { console.warn('[direct] relay: ' + e); }
            }
            const reply = (data) => send({ t: 'signal', data });
            apply = signalHandler(pc, reply);
            pc.onicecandidate = (e) => { if (e.candidate) reply({ candidate: e.candidate }); };
            await pc.setLocalDescription(await pc.createOffer());
            reply({ sdp: pc.localDescription });
          } else if (m.t === 'signal' && apply) {
            apply(m.data);
          } else if (m.t === 'error') {
            fail(m.error);
          }
      }).then((s) => { signal = s; s.send({ t: 'join', code: info.code, invite: info.invite }); }, () => fail('SIGNAL'));
      });
      const current = this.link;
      current.catch(() => { if (this.link === current) this.link = null; });
      return current;
    },

    socket() {
      const socket = new GameSocket();
      const n = this.next++;
      this.connect().then(({ channel, sockets }) => {
        if (socket.readyState === 3) return;
        sockets.set(n, socket);
        socket.out = (text) => { if (channel.readyState === 'open') channel.send(JSON.stringify([n, TEXT, text])); };
        socket.end = () => { sockets.delete(n); if (channel.readyState === 'open') channel.send(JSON.stringify([n, CLOSE])); };
        channel.send(JSON.stringify([n, OPEN]));
      }, () => socket.closed(1006));
      return socket;
    },
  };

  /** The host's own game: straight to the room, no network. */
  function localSocket() {
    const socket = new GameSocket();
    const link = hub.connect({ id: tabId(), local: true },
      (text) => setTimeout(() => socket.deliver(text), 0),
      (code) => setTimeout(() => { socket.closed(code); link.closed(); }, 0));
    socket.out = (text) => setTimeout(() => link.message(text), 0);
    socket.end = () => setTimeout(() => link.closed(), 0);
    setTimeout(() => socket.opened(), 0);
    return socket;
  }

  function stop() {
    session++;
    if (hub.room) { hub.room.close('ROOM_CLOSED'); hub.closeIfPending(); }
    // A moment for the goodbyes to leave before the connections close.
    const old = closers.splice(0);
    setTimeout(() => old.forEach((close) => { try { close(); } catch (e) { /* already closed */ } }), 300);
    stopHostSignal();
    hub.sockets.clear();
    hub.room = null;
    hub.code = '';
    hub.inviteToken = '';
    guest.link = null;
    info = null;
    status = '';
  }

  window.MpDirect = {
    /** Connects ('host' makes the room, 'guest' reaches the room of the code); follow with state(). */
    start(mode, name, code, invite) {
      stop();
      const mine = session;
      const fromLink = mode === 'guest' && (!code || !invite) ? readInviteFromLocation() : null;
      const roomCode = fromLink ? fromLink.code : (mode === 'guest' ? String(code || '').toUpperCase() : '');
      const inviteToken = fromLink ? fromLink.invite : String(invite || '');
      info = { mode, name, code: roomCode, invite: inviteToken };
      if (mode === 'guest' && (!info.code || !info.invite)) {
        status = 'error:INVITE_REQUIRED';
        return;
      }
      status = 'connecting';
      const ready = mode === 'host' ? startHost(mine).then((made) => { info.code = made; }) : guest.connect();
      ready.then(() => { if (mine === session) status = 'ready:' + info.code; },
        (error) => { if (mine === session) status = 'error:' + error.message; });
    },
    state: () => status,
    stop,
    info: () => info,
    link: (code) => {
      const roomCode = code || (info && info.code) || '';
      const invite = info && info.invite || hub.inviteToken || '';
      return location.origin + location.pathname + location.search + '#sala=' + encodeURIComponent(roomCode) + '&convite=' + encodeURIComponent(invite);
    },
    socket() {
      if (info && info.mode === 'host') return localSocket();
      if (info) return guest.socket();
      const none = new GameSocket();
      setTimeout(() => none.closed(1006), 0);
      return none;
    },
  };
})();
