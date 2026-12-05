// Generated from Server/room.js by atualizar.py: change it there.
window.MpRoom = (function () {
'use strict';
var module = { exports: {} };
'use strict';

// Room logic only: knows nothing about sockets. A transport (server.js on the LAN, worker/ on Cloudflare) calls
// verifyAccess/join/handle/disconnect/leaveRoom, gives each player a send(obj|string) function and calls expire()
// from time to time. After every call it checks room.pendingClose: when set, the room is over (error code for the
// players) and the transport closes every connection.
// Both transports run this same file: change the room here, then restart the LAN relay AND deploy the Worker.

// Bump PROTOCOL_VERSION on any incompatible message change, and MIN_CLIENT_VERSION when old game builds must be
// refused ("reload the page"). The game sends its version in create/join (MultiplayerProtocol.Version).
const PROTOCOL_VERSION = 3;
const MIN_CLIENT_VERSION = 3;
// Multiplayer remains invite-only and never updates account-like rewards or progression.
const INVITE_ONLY = true;
const MULTIPLAYER_REWARDS_ENABLED = false;

const MAX_PLAYERS = 10;
// A moderator may open a room with more places (set by the Hub, never by the client).
const ADMIN_MAX_PLAYERS = 64;
const COUNTDOWN_MS = 3000;
// The players are told this long before a limited room closes.
const CLOSE_WARN_MS = 5 * 60 * 1000;
// "Ready" during the countdown still gets into the round while at least this long is left before the start.
const LATE_JOIN_MARGIN_MS = 250;
const NAME_MAX = 20;
const PASSWORD_MAX = 64;
const RATES = [15, 20, 30, 60];
const MIN_RUNNERS = 2;
const START_COOLDOWN_MS = 1000;
const DEFAULT_RATE = 30;
const CHAT_MAX = 120;
const CHAT_BURST = 5;
const CHAT_REFILL_MS = 1000;
// Chat anti-spam. Stickers (:eN:) and quick phrases (:qN:) are the easiest thing to flood with, so they get their own
// stricter allowance; text has a smaller burst, and repeating the same line is dropped. Every dropped message is a
// strike (they fade with time); too many strikes mute the player in the chat for a growing time (30 s, 1, 3, 5 min).
// Moderators are exempt. The client keeps the same numbers (a little looser) so that nothing is dropped silently.
const REACT_BURST = 3;
const REACT_REFILL_MS = 3000;
const TEXT_BURST = 4;
const TEXT_REFILL_MS = 1500;
const SAME_TEXT_MS = 10000;
const STRIKE_LIMIT = 5;
const STRIKE_DECAY_MS = 8000;
const AUTO_MUTE_MS = [30000, 60000, 180000, 300000];
const MUTE_LEVEL_RESET_MS = 600000;
// Round time limit in seconds: 0 = none, or any value from MIN to MAX (the page offers presets and a custom one).
const TIME_LIMIT_MIN = 30;
const TIME_LIMIT_MAX = 1800;
const WIN_RULES = ['score', 'distance'];
// Headstart: '' each player's choice, 'auto' used by everyone with the same timing (no manual use), 'off' nobody.
const HEADSTART_RULES = ['', 'auto', 'off'];
// Speed of the run: '' the game's normal ramp, 'turbo' a higher speed from the start, 'accel' a shorter ramp,
// 'fast' starts at the normal game's maximum speed (an option instead of the headstart in the training modes).
const SPEED_RULES = ['', 'turbo', 'accel', 'fast'];

// The maps of the Android game (Barcelona is the one every build has; the others come with newer builds). The room's map
// is a rule of the room: players follow it. An old build only knows Barcelona: it sends and plays Barcelona whatever the
// room says, and a room without a map (or with one that is not on this list) is Barcelona, so nothing changes for it.
const DEFAULT_MAP = 'themes/barcelona';
const ALLOWED_MAPS = ['themes/barcelona', 'themes/miami', 'themes/neworleans', 'themes/zurich', 'themes/sanfrancisco', 'themes/buenosaires', 'themes/paris', 'themes/beijing', 'themes/arabia', 'themes/hongkong', 'themes/bangkok', 'themes/berlin', 'themes/atlanta', 'themes/mexico', 'themes/havana', 'themes/newyork', 'themes/monaco'];
// Maps and training routes only newer games have (they send "ct": 1 in create/join). An older game would show another
// map or build another route, so it can't be in a room that uses them.
const NEW_MAPS = ['themes/newyork', 'themes/monaco'];
const NEW_ROUTES = [4, 5, 7];

function cleanMap(value, fallback) {
  const map = String(value === undefined || value === null ? '' : value);
  return ALLOWED_MAPS.includes(map) ? map : (fallback === undefined ? DEFAULT_MAP : fallback);
}

// Training variants that exist in the game (TrainingSettings / BlockerModeManager). Obstacle modes only apply to the
// "only impossible" route; god mode only to the routes that support it.
const TRAINING_ROUTES = 9;
// Android: the training variants this game offers (0 full route, 1 row with obstacle, 2 only impossible, 3 only the 3 rows,
// 4 tunnel, 5 moving train, 7 "racha cuca").
const ALLOWED_TRAINING_ROUTES = [0, 1, 2, 3, 4, 5, 7];
// "Only impossible" obstacle modes this game offers: 0 closed, 1 barriers, 2 open, 3 alternating, 4 open random (BlockerModeManager).
const ALLOWED_BLOCKER_MODES = [0, 1, 2, 3, 4];
// The last runner (or the last team still running) has already outlasted everyone: after this network grace their
// run is stopped and the round decided.
const DECIDE_GRACE_MS = 500;
// After leaving a room, the same device waits this long before joining it again.
const JOIN_COOLDOWN_MS = 3000;
// Two survival times closer than this are a tie (no round winner).
const TIE_SECONDS = 0.05;
const ONLY_IMPOSSIBLE_ROUTE = 2;
const BLOCKER_MODES = 6;
const GOD_MODE_ROUTES = [2, 8];

// A player whose connection drops mid-round keeps their place this long (rejoin with their token).
const RECONNECT_GRACE_MS = 30000;
// A runner whose game never started (tab in the background at the start, another screen open...) or that stopped
// sending poses (tab hidden mid-run) would hold the round forever: after these delays they are out of the round.
const NO_START_MS = 20000;
const STALLED_MS = 60000;
// A runner who is alive but has sent nothing for this long (frozen, app in the background) is out of the round; a
// runner whose connection dropped is out after DROPPED_END_MS unless the game reconnects first. Without these the
// others waited a full minute for a result that was never coming.
const STALLED_ALIVE_MS = 30000;
const DROPPED_END_MS = 10000;
// The creator controls the room: if their connection drops (or they never arrive after creating it) the room waits
// this long for them, then closes. An explicit "leave" closes it at once (after the running round).
const CREATOR_GRACE_MS = 5 * 60 * 1000;
// The host away this long between rounds: another player becomes the host (handOffHost).
const HOST_HANDOFF_MS = Number((typeof process !== 'undefined' && process.env && process.env.HOST_HANDOFF_MS) || 0) || 60 * 1000;
// Rooms don't live forever: total lifetime, and lobby time without anything happening.
const ROOM_MAX_AGE_MS = 4 * 60 * 60 * 1000;
const LOBBY_IDLE_MS = 30 * 60 * 1000;
// Messages per player: 60 snapshots/s + chat/ping bursts fit easily. Over the limit messages are dropped; a
// client that keeps flooding is disconnected.
const MSG_REFILL_PER_S = 100;
const MSG_BURST = 150;
const MSG_KICK_DEBT = 300;

// Keep-alive, answered by the transport without waking the room (Durable Object auto-response). Exact string.
const HEARTBEAT = '{"t":"hb"}';

function randomSeed() {
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

function randomToken(bytesCount) {
  const bytes = new Uint8Array(bytesCount || 12);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function noop() {}

function cleanName(name) {
  const text = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, NAME_MAX);
  return text || 'Jogador';
}

function cleanChat(text) {
  return String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CHAT_MAX);
}

function cleanInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) ? n : fallback;
}

function cleanDevice(value) {
  const text = String(value || '');
  // A browser id, or "acc:<account name>" set by the transport (the account is the identity).
  return /^[^\s]{3,64}$/.test(text) ? text : '';
}

function cleanFrame(value) {
  const text = String(value || '');
  return /^[a-z0-9]{1,8}$/.test(text) ? text : '';
}

// Capes (cosmetic). A cape is either a catalog id (unlocked by account stats, checked by the transport that knows the
// account) or a drawn design "CD1:" + base64 (the game's CapeDesignCodec: version, shape, pattern, colors, text, RLE of
// a 24x48 grid, CRC16) or "CD2:" (the same header, then vector shapes written by an AI instead of the grid), which are
// validated here byte by byte so a player can never relay anything else to the others.
const CAPE_GOALS = {
  estelar: ['rounds', 3],
  grafite: ['rounds', 20],
  diamante: ['wins', 3],
  teia: ['rounds', 60],
  chamas: ['best', 90],
  blood: ['wins', 15],
  aurora: ['best', 240],
  metal: ['rounds', 150],
  premium_fenix: ['rounds', 300],
  premium_kzn: ['wins', 40],
  premium_batman: ['best', 420],
  premium_raio: ['wins', 80],
  premium_lobo: ['best', 600],
  premium_random: ['rounds', 500],
  // Premium accessories of the back slot: it shares the cape's field (one thing on the back), harder than any cape.
  back_twin_blades: ['best', 1800],
};
// Head accessories (their own field next to the cape), the hardest of all to earn. Keep in step with OnlineAccessories.
const HEAD_GOALS = {
  head_celestial_halo: ['wins', 100],
  head_obsidian_horns: ['rounds', 700],
  head_sovereign_crown: ['wins', 200],
};
const CAPE_DESIGN_MAX = 600;
const CAPE_CELLS = 24 * 48;

function capeCrc16(bytes, length) {
  let crc = 0xffff;
  for (let i = 0; i < length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
    }
  }
  return crc;
}

function validCapeDesign(text) {
  if (typeof text !== 'string' || text.length > CAPE_DESIGN_MAX || text.length < 8) return false;
  const vector = text.startsWith('CD2:');
  if (!vector && !text.startsWith('CD1:')) return false;
  const b64 = text.slice(4);
  if (b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return false;
  let raw;
  try {
    raw = atob(b64);
  } catch (e) {
    return false;
  }
  if (btoa(raw) !== b64) return false;
  const n = raw.length;
  if (n < 15 || n > 447) return false;
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = raw.charCodeAt(i);
  // Flags 1: four bytes of text style follow the text (size 1-4, color 0-11, x 0-100, y 0-100); 3: two more (rotation 0-3, outline 0-1).
  if (bytes[0] !== (vector ? 2 : 1) || bytes[1] > 8 || bytes[2] > 6 || bytes[3] === 2 || bytes[3] > 3) return false;
  const extra = bytes[3] === 3 ? 6 : (bytes[3] === 1 ? 4 : 0);
  const textLength = bytes[10];
  if (textLength > 36 || 11 + textLength + extra + 2 > n) return false;
  if (textLength > 0) {
    let label;
    try {
      label = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(11, 11 + textLength));
    } catch (e) {
      return false;
    }
    if (label.length > 12 || !/^[\p{L}\p{N} ]*$/u.test(label)) return false;
  }
  const start = 11 + textLength + extra;
  if (extra) {
    const st = 11 + textLength;
    if (bytes[st] < 1 || bytes[st] > 4 || bytes[st + 1] > 11 || bytes[st + 2] > 100 || bytes[st + 3] > 100) return false;
    if (extra === 6 && (bytes[st + 4] > 3 || bytes[st + 5] > 1)) return false;
  }
  if (vector) {
    // Count (1-48), then per shape: kind, R G B, its numbers (rect 4, circle 3, ellipse 4, polygon 3-16 points, line 5, arc 6).
    let i = start;
    if (i >= n - 2) return false;
    const count = bytes[i++];
    if (count < 1 || count > 48) return false;
    const numbersOf = { 1: 4, 2: 3, 3: 4, 5: 5, 6: 6 };
    for (let k = 0; k < count; k++) {
      if (i + 4 > n - 2) return false;
      const kind = bytes[i];
      i += 4;
      let numbers;
      if (kind === 4) {
        if (i >= n - 2) return false;
        const points = bytes[i++];
        if (points < 3 || points > 16) return false;
        numbers = points * 2;
      } else if (Object.prototype.hasOwnProperty.call(numbersOf, kind)) {
        numbers = numbersOf[kind];
      } else {
        return false;
      }
      if (i + numbers > n - 2) return false;
      i += numbers;
    }
    if (i !== n - 2) return false;
    return capeCrc16(bytes, n - 2) === ((bytes[n - 2] << 8) | bytes[n - 1]);
  }
  const rle = n - 2 - start;
  if (rle < 2 || rle % 2 !== 0) return false;
  let cells = 0;
  for (let i = start; i < n - 2; i += 2) {
    if (bytes[i] < 1 || bytes[i + 1] > 11) return false;
    cells += bytes[i];
  }
  if (cells !== CAPE_CELLS) return false;
  return capeCrc16(bytes, n - 2) === ((bytes[n - 2] << 8) | bytes[n - 1]);
}

// The hand effects and the feet/footprints/jump effects (Assets/Accessories/HandEffects and MotionEffects). Cosmetic, one of each
// kind at a time, each with its unlock goal (the same shape as CAPE_GOALS: [stat, value]). Keep in step with OnlineEffects.
const HAND_GOALS = {
  hands_phoenix: ['rounds', 25],
  hands_violet_lightning: ['wins', 8],
  hands_blue_ice: ['rounds', 60],
  hands_neon_ink: ['best', 150],
  hands_crimson_shadow: ['wins', 25],
  hands_stellar: ['rounds', 120],
  hand_right_solar_flare: ['best', 300],
  hand_right_violet_nebula: ['wins', 50],
};
const MOTION_GOALS = {
  feet_solar_flames: ['rounds', 15],
  footprints_blue_ice: ['wins', 5],
  jump_arcane_ring: ['rounds', 40],
  feet_blue_comet: ['best', 120],
  feet_violet_flames: ['wins', 20],
  footprints_amethyst: ['rounds', 90],
  footprints_snowflake: ['best', 240],
  jump_solar_burst: ['wins', 40],
  jump_runic_seal: ['rounds', 200],
};
const HAND_EFFECTS = Object.keys(HAND_GOALS);
const MOTION_EFFECTS = Object.keys(MOTION_GOALS);

/** A hand effect as relayed: a known id, otherwise empty. */
function cleanHands(value) {
  const text = String(value || '');
  return HAND_EFFECTS.includes(text) ? text : '';
}

/** A feet/footprints/jump effect as relayed: a known id, otherwise empty. */
function cleanMotion(value) {
  const text = String(value || '');
  return MOTION_EFFECTS.includes(text) ? text : '';
}

/** A head accessory as relayed: a known id, otherwise empty (unlocks are checked by the transport, like the cape's). */
function cleanHead(value) {
  const text = String(value || '');
  return Object.prototype.hasOwnProperty.call(HEAD_GOALS, text) ? text : '';
}

/** A cape as relayed: a known catalog id or a valid design, otherwise empty. */
function cleanCape(value) {
  const text = String(value || '');
  if (Object.prototype.hasOwnProperty.call(CAPE_GOALS, text)) return text;
  return validCapeDesign(text) ? text : '';
}

function cleanBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function defaultRules() {
  return {
    noCoin: false,
    revives: true,
    // The last runner left keeps running (the others watch) instead of being stopped as the winner at once.
    lastRuns: false,
    keys: true,
    hoverboards: true,
    powerups: true,
    pause: false,
    timeLimit: 0,
    win: 'score',
    headstart: '',
    speed: '',
    // Training: god mode for everyone (routes 2 and 8), and which training options the creator may change from
    // the game's own settings popup (the room popup can always change them between rounds).
    godMode: false,
    inGameRoute: true,
    inGameBlocker: true,
    inGameGodMode: true,
    // Impossible modes: two hits almost at the same moment count as one.
    forgiveDouble: true,
  };
}

function cleanRules(rules, current) {
  const base = current || defaultRules();
  const r = rules || {};
  const timeLimit = cleanInt(r.timeLimit, base.timeLimit);
  return enforceModeRules({
    noCoin: cleanBool(r.noCoin, base.noCoin),
    revives: cleanBool(r.revives, base.revives),
    keys: cleanBool(r.keys, base.keys),
    hoverboards: cleanBool(r.hoverboards, base.hoverboards),
    powerups: cleanBool(r.powerups, base.powerups),
    pause: cleanBool(r.pause, base.pause),
    timeLimit: timeLimit === 0 || (timeLimit >= TIME_LIMIT_MIN && timeLimit <= TIME_LIMIT_MAX) ? timeLimit : base.timeLimit,
    win: WIN_RULES.includes(r.win) ? r.win : base.win,
    headstart: HEADSTART_RULES.includes(r.headstart) ? r.headstart : (HEADSTART_RULES.includes(base.headstart) ? base.headstart : ''),
    speed: SPEED_RULES.includes(r.speed) ? r.speed : (SPEED_RULES.includes(base.speed) ? base.speed : ''),
    godMode: cleanBool(r.godMode, base.godMode),
    lastRuns: cleanBool(r.lastRuns, base.lastRuns),
    inGameRoute: cleanBool(r.inGameRoute, base.inGameRoute),
    inGameBlocker: cleanBool(r.inGameBlocker, base.inGameBlocker),
    inGameGodMode: cleanBool(r.inGameGodMode, base.inGameGodMode),
    forgiveDouble: cleanBool(r.forgiveDouble, base.forgiveDouble),
  });
}

/**
 * No Coin is a game of survival (longest without taking a coin or crashing): nothing may give extra time, so the
 * rules that would (revives, keys, hoverboards, power-ups, pause) are forced off whatever the creator sent.
 */
function enforceModeRules(rules) {
  // Turbo starts at the maximum speed: a headstart has nothing to add, so it is off whatever the creator sent.
  // "fast" (start at the normal game's maximum speed) replaces the headstart the same way.
  if (String(rules.speed).startsWith('turbo') || rules.speed === 'fast') {
    rules.headstart = 'off';
  }
  return rules;
}

class Room {
  // config: map, mode, trainingRoute, blockerMode, maxPlayers, teams, rate, rules, visibility, creatorName.
  // options.defaultRate: snapshot rate of new rooms (LAN 60, online 30).
  // options.batch: poses per snapshot message (online 2 halves the messages; LAN 1).
  constructor(code, config, options) {
    const c = config || {};
    const now = Date.now();
    this.code = code;
    this.seed = randomSeed();
    this.map = cleanMap(c.map, DEFAULT_MAP);
    this.mode = 'original';
    this.trainingRoute = -1;
    this.blockerMode = -1;
    this.maxPlayers = 2;
    this.maxCap = c.adminCreator === true ? ADMIN_MAX_PLAYERS : MAX_PLAYERS;
    this.teams = false;
    // options.maxRate: ceiling for the snapshot rate (online 30: more updates cost more requests).
    this.maxRate = cleanInt(options && options.maxRate, 60);
    const defaultRate = cleanInt(options && options.defaultRate, DEFAULT_RATE);
    this.rate = this.cleanRate(defaultRate, DEFAULT_RATE);
    this.batch = Math.min(4, Math.max(1, cleanInt(options && options.batch, 1)));
    this.rules = defaultRules();
    this.visibility = 'public';
    this.creatorName = cleanName(c.creatorName || c.name);
    this.creatorId = null;
    this.creatorGoneAt = 0;
    this.creatorLeft = false;
    this.creatorHash = null;
    this.inviteHash = null;
    this.passwordHash = null;
    this.passwordSalt = null;
    this.round = 0;
    this.roundStartAt = 0;
    // Kicked by the creator: their browsers (device) and places can't come back to this room.
    this.bannedDevices = [];
    // Players kicked since the transport last asked (it closes their connections).
    this.kickedIds = [];
    this.phase = 'lobby'; // lobby | running
    this.createdAt = now;
    this.lastActivityAt = now;
    this.pendingClose = null;
    // The creator's daily limit (set by the online server): at closeAt the room closes, but never during a round (the
    // running round ends first). 0 = no limit. closeWarned: the "closes in 5 minutes" notice went out.
    this.closeAt = 0;
    this.closeWarned = false;
    // id -> { id, token, name, character, outfit, team, ready, playing, ended, score, distance, connected, goneAt, send, ... }
    this.players = new Map();
    // Session table of this room (name -> { name, wins, rounds, best, last }) and the round decision deadline.
    this.stats = new Map();
    this.decideAt = 0;
    this.decidedStop = false;
    this.applySettings(c, true);
  }

  /**
   * Creates a room with its secrets: creatorToken (the creator's pass to the room), inviteToken (private rooms
   * without typing the password) and the password. Only hashes are kept. Returns { room, creatorToken, inviteToken }
   * or { error }.
   */
  static async create(code, config, options) {
    const room = new Room(code, config, options);
    const creatorToken = randomToken(16);
    const inviteToken = randomToken(12);
    room.creatorHash = await sha256Hex('creator:' + code + ':' + creatorToken);
    room.inviteHash = await sha256Hex('invite:' + code + ':' + inviteToken);
    if (config && config.visibility === 'private') {
      const password = String(config.password || '');
      if (!password) {
        return { error: 'PASSWORD_REQUIRED' };
      }
      await room.setPassword(password);
      room.visibility = 'private';
    }
    return { room, creatorToken, inviteToken };
  }

  async setPassword(password) {
    const text = String(password || '').slice(0, PASSWORD_MAX);
    if (!text) {
      this.passwordHash = null;
      this.passwordSalt = null;
      return;
    }
    this.passwordSalt = randomToken(8);
    this.passwordHash = await sha256Hex('password:' + this.passwordSalt + ':' + text);
  }

  /**
   * Checks the credentials of a join (before join()). Returns 'creator', 'player' or an error code. A rejoin with
   * the player's own token is checked by join() itself.
   */
  async verifyAccess(profile) {
    const p = profile || {};
    if (p.creatorToken && this.creatorHash && sameHex(await sha256Hex('creator:' + this.code + ':' + p.creatorToken), this.creatorHash)) {
      return 'creator';
    }
    if (p.rejoinId && p.token) {
      const kept = this.players.get(String(p.rejoinId));
      if (kept && kept.token === String(p.token)) {
        return kept.id === this.creatorId ? 'creator' : 'player';
      }
    }
    // Same account (the transport sets device from the signed-in account): the game was closed, froze or lost its
    // connection and comes back with no room secrets; it takes its own place back (the creator stays the creator).
    const sameAccount = this.placeOfDevice(p.device);
    if (sameAccount) {
      return sameAccount.id === this.creatorId ? 'creator' : 'player';
    }
    if (p.invite && this.inviteHash && sameHex(await sha256Hex('invite:' + this.code + ':' + p.invite), this.inviteHash)) {
      return 'player';
    }
    if (INVITE_ONLY) {
      return 'INVITE_REQUIRED';
    }
    if (this.visibility !== 'private') {
      return 'player';
    }
    if (p.password && this.passwordHash && sameHex(await sha256Hex('password:' + this.passwordSalt + ':' + String(p.password).slice(0, PASSWORD_MAX)), this.passwordHash)) {
      return 'player';
    }
    return p.password ? 'BAD_PASSWORD' : 'PASSWORD_REQUIRED';
  }

  /** Everything needed to rebuild the room (a Durable Object can be evicted); sockets are not included. */
  toJSON() {
    return {
      code: this.code,
      seed: this.seed,
      map: this.map,
      mode: this.mode,
      trainingRoute: this.trainingRoute,
      blockerMode: this.blockerMode,
      maxPlayers: this.maxPlayers,
      maxCap: this.maxCap,
      teams: this.teams,
      rate: this.rate,
      batch: this.batch,
      rules: this.rules,
      visibility: this.visibility,
      creatorName: this.creatorName,
      creatorId: this.creatorId,
      creatorGoneAt: this.creatorGoneAt,
      creatorLeft: this.creatorLeft,
      creatorHash: this.creatorHash,
      inviteHash: this.inviteHash,
      passwordHash: this.passwordHash,
      passwordSalt: this.passwordSalt,
      round: this.round,
      roundStartAt: this.roundStartAt,
      bannedDevices: this.bannedDevices,
      stats: this.statsList(),
      phase: this.phase,
      createdAt: this.createdAt,
      lastActivityAt: this.lastActivityAt,
      pendingClose: this.pendingClose,
      closeAt: this.closeAt,
      closeWarned: this.closeWarned,
      players: Array.from(this.players.values()).map((p) => Object.assign(this.publicPlayer(p), { token: p.token, goneAt: p.goneAt, device: p.device || '', ev: p.ev ? 1 : 0 })),
    };
  }

  /** A valid rate, never above this server's ceiling (maxRate). */
  cleanRate(rate, fallback) {
    const value = RATES.includes(rate) ? rate : fallback;
    return Math.min(value, this.maxRate);
  }

  /**
   * Rebuilds a saved room. sendFor(id) returns the send function of a still-connected player, or null. Players
   * without a connection keep their place mid-round (rejoin) and the creator keeps theirs during the creator grace.
   */
  /**
   * Rebuilds a saved room (toJSON). keepAway: the server itself restarted, so nobody is connected yet: every place is
   * kept for its owner to come back to (the usual reconnection grace), instead of only the creator's and the runners'.
   */
  static fromJSON(data, options, sendFor, keepAway) {
    const now = Date.now();
    const room = new Room(data.code, { map: data.map, creatorName: data.creatorName }, options);
    Object.assign(room, {
      seed: data.seed,
      mode: data.mode,
      trainingRoute: data.trainingRoute,
      blockerMode: data.blockerMode,
      maxPlayers: data.maxPlayers,
      maxCap: Math.max(room.maxCap, cleanInt(data.maxCap, 0), cleanInt(data.maxPlayers, 0)),
      teams: data.teams,
      rate: room.cleanRate(cleanInt(data.rate, room.rate), room.rate),
      batch: data.batch || room.batch,
      rules: cleanRules(data.rules, defaultRules()),
      visibility: data.visibility === 'private' ? 'private' : 'public',
      creatorId: data.creatorId || null,
      creatorGoneAt: data.creatorGoneAt || 0,
      creatorLeft: !!data.creatorLeft,
      creatorHash: data.creatorHash || null,
      inviteHash: data.inviteHash || null,
      passwordHash: data.passwordHash || null,
      passwordSalt: data.passwordSalt || null,
      round: data.round,
      roundStartAt: data.roundStartAt || 0,
      bannedDevices: Array.isArray(data.bannedDevices) ? data.bannedDevices.slice(0, 64) : [],
      phase: data.phase === 'running' ? 'running' : 'lobby',
      createdAt: data.createdAt || now,
      lastActivityAt: data.lastActivityAt || now,
      pendingClose: data.pendingClose || null,
      closeAt: Number(data.closeAt) || 0,
      closeWarned: !!data.closeWarned,
    });
    for (const p of data.players || []) {
      const send = sendFor(p.id);
      const isCreator = p.id === room.creatorId;
      if (!send && !isCreator && !keepAway && (room.phase !== 'running' || p.ended)) {
        continue;
      }
      room.players.set(p.id, Object.assign({}, p, {
        connected: !!send,
        goneAt: send ? 0 : (keepAway ? now : (p.goneAt || now)),
        // A runner's last pose is not saved: counted from now, so the restart doesn't end their run.
        lastPoseAt: p.playing && !p.ended ? now : 0,
        send: send || noop,
        chatTokens: CHAT_BURST,
        chatAt: now,
        msgTokens: MSG_BURST,
        msgAt: now,
      }));
      if (isCreator && !send && !room.creatorGoneAt) {
        room.creatorGoneAt = now;
      }
    }
    for (const row of Array.isArray(data.stats) ? data.stats : []) {
      if (row && typeof row.name === 'string') {
        room.stats.set(row.name, { name: row.name, wins: cleanInt(row.wins, 0), rounds: cleanInt(row.rounds, 0), best: Number(row.best) || -1, last: Number(row.last) || -1 });
      }
    }
    if (room.phase === 'running') {
      room.finishIfAllEnded();
    }
    return room;
  }

  get isEmpty() {
    return this.players.size === 0;
  }

  get isFull() {
    return this.players.size >= this.maxPlayers;
  }

  get creatorPresent() {
    const creator = this.players.get(this.creatorId);
    return !!creator && creator.connected;
  }

  touch() {
    this.lastActivityAt = Date.now();
  }

  close(reason) {
    if (!this.pendingClose) {
      this.pendingClose = reason;
      this.broadcast({ t: 'error', error: reason }, null);
    }
  }

  uniqueName(name, exceptId) {
    const base = cleanName(name);
    const taken = (n) => Array.from(this.players.values()).some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase());
    if (!taken(base)) return base;
    for (let i = 2; i < 100; i++) {
      const candidate = base.slice(0, NAME_MAX - 3) + ' ' + i;
      if (!taken(candidate)) return candidate;
    }
    return base;
  }

  /**
   * First message of a connection, after verifyAccess() (role 'creator' or 'player'). profile.rejoinId +
   * profile.token take back a kept place. Returns the player id for this connection, or null when refused.
   */
  join(socketId, profile, send, role) {
    const p0 = profile || {};
    if (cleanInt(p0.v, 0) < MIN_CLIENT_VERSION) {
      send({ t: 'error', error: 'OUTDATED_CLIENT' });
      return null;
    }
    if (this.pendingClose) {
      send({ t: 'error', error: this.pendingClose });
      return null;
    }
    const content = cleanInt(p0.ct, 0);
    if (content < 1 && this.usesNewContent(this.map, this.mode, this.trainingRoute)) {
      send({ t: 'error', error: 'OUTDATED_CLIENT' });
      return null;
    }
    let kept = null;
    if (p0.rejoinId && p0.token) {
      const candidate = this.players.get(String(p0.rejoinId));
      if (candidate && candidate.token === String(p0.token)) {
        kept = candidate;
      }
    }
    if (!kept && role === 'creator' && this.creatorId && this.players.has(this.creatorId)) {
      // The creator came back (new tab, reload): their place, whatever the connection.
      kept = this.players.get(this.creatorId);
    }
    if (!kept) {
      // Same account still holding a place (maybe a dead connection the server hasn't noticed yet): take it over.
      kept = this.placeOfDevice(p0.device);
    }
    if (kept) {
      kept.admin = !!p0.admin;
      kept.frame = cleanFrame(p0.frame);
      kept.cape = cleanCape(p0.cape);
      kept.head = cleanHead(p0.head);
      kept.hands = cleanHands(p0.hands);
      kept.motion = cleanMotion(p0.motion);
      kept.send = send;
      kept.connected = true;
      kept.goneAt = 0;
      kept.msgTokens = MSG_BURST;
      kept.msgAt = Date.now();
      kept.ev = p0.ev ? 1 : 0;
      kept.ct = content;
      if (kept.id === this.creatorId) {
        this.creatorGoneAt = 0;
      }
      send(Object.assign({ t: 'room', you: kept.id, token: kept.token, rejoined: true }, this.describe()));
      this.broadcastPlayers();
      this.syncEv(kept.id);
      if (this.phase === 'running' && this.decidedStop && kept.playing && !kept.ended) {
        // The round was decided while they were away (everyone else out): they stop now, they don't play on alone.
        kept.send(JSON.stringify({ t: 'stop' }));
      }
      return kept.id;
    }
    // One place per browser: the game sends an anonymous id of this browser (device); a second connection from the
    // same one is refused (the creator is exempt: a new tab takes over their place, see above).
    const device = cleanDevice(p0.device);
    // p0.admin is set by the transport (the moderator's account), never taken from the game.
    const admin = !!p0.admin;
    if (this.isBanned(device) && role !== 'creator' && !admin) {
      send({ t: 'error', error: 'KICKED' });
      return null;
    }
    if (device && role !== 'creator') {
      for (const other of this.players.values()) {
        if (other.device === device && other.connected) {
          send({ t: 'error', error: 'ALREADY_IN_ROOM' });
          return null;
        }
      }
    }
    if (device && role !== 'creator' && !admin && this.recentLeaves) {
      const leftAt = this.recentLeaves.get(device) || 0;
      if (Date.now() - leftAt < JOIN_COOLDOWN_MS) {
        // Leaving and coming straight back (or tapping join over and over) is what broke rooms: wait a moment.
        send({ t: 'error', error: 'JOIN_WAIT' });
        return null;
      }
    }
    if (role !== 'creator' && this.isFull && !admin) {
      send({ t: 'error', error: 'ROOM_FULL' });
      return null;
    }
    const now = Date.now();
    const player = {
      id: socketId,
      token: randomToken(12),
      team: this.smallerTeam(),
      ready: false,
      // Arriving mid-round: watch, play the next one.
      playing: false,
      ended: this.phase === 'running',
      score: 0,
      distance: 0,
      connected: true,
      goneAt: 0,
      device,
      admin,
      // The account's achievement frame (checked by the transport).
      frame: cleanFrame(p0.frame),
      cape: cleanCape(p0.cape),
      head: cleanHead(p0.head),
      hands: cleanHands(p0.hands),
      motion: cleanMotion(p0.motion),
      // This build can draw sparse poses (see evOn).
      ev: p0.ev ? 1 : 0,
      ct: content,
      chatTokens: CHAT_BURST,
      chatAt: now,
      msgTokens: MSG_BURST,
      msgAt: now,
      send,
    };
    this.applyProfile(player, p0);
    this.players.set(player.id, player);
    if (role === 'creator') {
      this.creatorId = player.id;
      this.creatorGoneAt = 0;
      this.creatorName = player.name;
      if (this.players.size > this.maxPlayers) {
        this.maxPlayers = Math.min(this.maxCap, this.players.size);
      }
    }
    this.touch();
    send(Object.assign({ t: 'room', you: player.id, token: player.token }, this.describe()));
    this.broadcastPlayers();
    this.syncEv(player.id);
    return player.id;
  }

  /**
   * Sparse poses: a game that says ev:1 when joining can send poses only where its path bends (plus a heartbeat) and
   * draw the others' that way. The room turns it on only while EVERY player here can draw them (a build without it would
   * see a stuttering ghost): ev in the "room" message, then {t:'ev', on} when it changes.
   */
  evOn() {
    if (this.players.size === 0) {
      return false;
    }
    for (const p of this.players.values()) {
      if (!p.ev) {
        return false;
      }
    }
    return true;
  }

  /** Tells the players who understand it when the room-wide switch changed ("except" got it in its "room" message). */
  syncEv(except) {
    const on = this.evOn();
    if (on === this.evSent) {
      return;
    }
    this.evSent = on;
    for (const p of this.players.values()) {
      if (p.ev && p.id !== except && p.connected) {
        p.send({ t: 'ev', on });
      }
    }
  }

  /** The connection closed (not an explicit leave). */
  disconnect(id) {
    const player = this.players.get(id);
    if (!player) {
      return;
    }
    if (id === this.creatorId) {
      // The creator's place (and the room) wait for them: CREATOR_GRACE_MS.
      player.connected = false;
      player.goneAt = Date.now();
      player.send = noop;
      this.creatorGoneAt = Date.now();
      this.broadcastPlayers();
      return;
    }
    if (this.phase === 'running' && player.playing && !player.ended) {
      player.connected = false;
      player.goneAt = Date.now();
      player.send = noop;
      this.broadcastPlayers();
      return;
    }
    this.leave(id);
  }

  /**
   * The player pressed "leave". The host chooses: msg.to = hand the room to that player and leave as anyone else,
   * msg.close = end the room for everyone now. Without either (older games) the room closes after the running round.
   */
  leaveRoom(id, msg) {
    if (id !== this.creatorId) {
      this.leave(id);
      return;
    }
    const m = msg || {};
    if (m.close === true) {
      this.close('ROOM_ENDED');
      return;
    }
    let next = m.to ? this.players.get(String(m.to)) : null;
    if (m.to && !(next && next.id !== id && next.connected)) {
      // The chosen one just dropped: the room goes to someone who is here instead of closing on everyone.
      next = Array.from(this.players.values()).find((p) => p.id !== id && p.connected) || null;
    }
    if (next && next.id !== id && next.connected) {
      this.transferHost(next);
      this.leave(id);
      return;
    }
    this.creatorLeft = true;
    if (this.phase === 'lobby') {
      this.close('ROOM_CLOSED');
      return;
    }
    this.leave(id);
  }

  /** The place held by this device (account), or null. */
  placeOfDevice(rawDevice) {
    const device = cleanDevice(rawDevice);
    if (!device) return null;
    for (const p of this.players.values()) {
      if (p.device === device) return p;
    }
    return null;
  }

  isBanned(device) {
    return !!device && this.bannedDevices.includes(device);
  }

  /** The creator removes a player for good: their browser can't join this room again. */
  kick(targetId, reason) {
    const target = this.players.get(targetId);
    if (!target || targetId === this.creatorId || (target.admin && !reason)) {
      return;
    }
    if (target.device && !this.bannedDevices.includes(target.device)) {
      this.bannedDevices.push(target.device);
    }
    target.send({ t: 'error', error: reason || 'KICKED' });
    this.kickedIds.push(targetId);
    this.leave(targetId);
  }

  /**
   * Moderation removes a player (reason: the error code they get). The host is handed over first, or the room ends
   * when nobody else is connected.
   */
  adminRemove(targetId, reason) {
    const target = this.players.get(targetId);
    if (!target) {
      return;
    }
    if (targetId === this.creatorId) {
      const next = Array.from(this.players.values()).find((p) => p.id !== targetId && p.connected);
      if (!next) {
        this.close('ROOM_ADMIN_CLOSED');
        return;
      }
      this.transferHost(next);
    }
    this.kick(targetId, reason || 'KICKED_ADMIN');
  }

  /** The place of an account (device "acc:<name>"), for moderation. */
  playerOfAccount(name) {
    return this.placeOfDevice('acc:' + String(name || '').toLowerCase());
  }

  /** A moderation notice shown to everyone here. */
  announce(text) {
    const clean = cleanChat(text);
    if (clean) {
      this.broadcast({ t: 'announce', text: clean }, null);
    }
  }

  /** Ids kicked since the last call: the transport closes their connections. */
  takeKicked() {
    const ids = this.kickedIds;
    this.kickedIds = [];
    return ids;
  }

  leave(id) {
    const leaving = this.players.get(id);
    if (!this.players.delete(id)) {
      return;
    }
    if (leaving && leaving.device) {
      this.recentLeaves = this.recentLeaves || new Map();
      this.recentLeaves.set(leaving.device, Date.now());
      // Old entries go (the map stays small).
      for (const [d, at] of this.recentLeaves) {
        if (Date.now() - at >= JOIN_COOLDOWN_MS) this.recentLeaves.delete(d);
      }
    }
    this.broadcast({ t: 'left', id }, null);
    this.syncEv(null);
    if (this.phase === 'running') {
      // The others keep running; the round ends when everyone left has finished.
      this.finishIfAllEnded();
    }
    this.broadcastPlayers();
  }

  /**
   * Housekeeping, called by the transport: drops players whose grace ended and closes the room when its creator is
   * gone for good, it is too old or idle. Sets and returns pendingClose (null while the room goes on).
   */
  expire(now) {
    this.stopDecided(now);
    for (const p of Array.from(this.players.values())) {
      if (!p.connected && p.goneAt && now - p.goneAt >= RECONNECT_GRACE_MS && p.id !== this.creatorId) {
        this.leave(p.id);
      }
    }
    if (this.phase === 'running') {
      for (const p of Array.from(this.players.values())) {
        if (!p.playing || p.ended || !this.players.has(p.id)) {
          continue;
        }
        const neverStarted = !p.lastPoseAt && now >= this.roundStartAt + NO_START_MS;
        const stalled = p.lastPoseAt && now - p.lastPoseAt >= (p.dead ? STALLED_MS : STALLED_ALIVE_MS);
        const dropped = !p.connected && p.goneAt && now - p.goneAt >= DROPPED_END_MS;
        if (neverStarted || stalled || dropped) {
          if (this.survivalOf(p) < 0) {
            this.setSurvival(p, p.lastPoseAt ? (p.lastPoseAt - this.roundStartAt) / 1000 : 0);
          }
          this.onEnd(p, { score: p.score, distance: p.distance });
        }
      }
    }
    this.handOffHost(now);
    if (this.closeAt) {
      if (!this.closeWarned && now >= this.closeAt - CLOSE_WARN_MS) {
        this.closeWarned = true;
        const minutes = Math.max(1, Math.round((this.closeAt - now) / 60000));
        this.announce('Esta sala fecha em ' + minutes + ' min (limite diário de quem criou). A corrida em andamento termina normalmente.');
      }
      if (now >= this.closeAt && this.phase === 'lobby') {
        this.close('HOST_LIMIT');
        return this.pendingClose;
      }
    }
    const creatorGone = this.creatorId ? (!this.creatorPresent && this.creatorGoneAt && now - this.creatorGoneAt >= CREATOR_GRACE_MS) : now - this.createdAt >= CREATOR_GRACE_MS;
    if (creatorGone && this.phase === 'lobby') {
      this.close('ROOM_CLOSED');
    } else if (now - this.createdAt >= ROOM_MAX_AGE_MS) {
      this.close('ROOM_EXPIRED');
    } else if (this.phase === 'lobby' && now - this.lastActivityAt >= LOBBY_IDLE_MS) {
      this.close('ROOM_IDLE');
    }
    return this.pendingClose;
  }

  /**
   * The host (creator) dropped and didn't come back within HOST_HANDOFF_MS while the room waits between rounds: the
   * longest-connected player still here becomes the host, so the others can go on playing. The old host coming back
   * is an ordinary player.
   */
  handOffHost(now) {
    if (this.phase !== 'lobby' || !this.creatorId || this.creatorPresent || !this.creatorGoneAt || now - this.creatorGoneAt < HOST_HANDOFF_MS) {
      return;
    }
    let next = null;
    for (const p of this.players.values()) {
      if (p.id !== this.creatorId && p.connected) {
        next = p;
        break;
      }
    }
    if (!next) {
      return;
    }
    const old = this.players.get(this.creatorId);
    if (old && !old.connected) {
      // Their place goes; they can join again by code as a player.
      this.players.delete(old.id);
    }
    this.transferHost(next);
  }

  /**
   * next becomes the host. The creator's secret stops working (the old host's game must not take the new host's
   * place by reconnecting with it); the new host comes back through their own token or account like anyone.
   */
  transferHost(next) {
    this.creatorId = next.id;
    this.creatorGoneAt = 0;
    this.creatorName = next.name;
    this.creatorLeft = false;
    this.creatorHash = null;
    this.touch();
    this.broadcastPlayers();
  }

  /** When expire() has something to do next (ms timestamp), for timers/alarms. */
  nextDeadline() {
    let next = this.createdAt + ROOM_MAX_AGE_MS;
    if (this.closeAt) {
      next = Math.min(next, this.closeWarned ? this.closeAt : this.closeAt - CLOSE_WARN_MS);
    }
    if (this.phase === 'lobby') {
      next = Math.min(next, this.lastActivityAt + LOBBY_IDLE_MS);
    }
    if (!this.creatorId) {
      next = Math.min(next, this.createdAt + CREATOR_GRACE_MS);
    } else if (this.creatorGoneAt) {
      next = Math.min(next, this.creatorGoneAt + HOST_HANDOFF_MS, this.creatorGoneAt + CREATOR_GRACE_MS);
    }
    this.players.forEach((p) => {
      if (!p.connected && p.goneAt && p.id !== this.creatorId) next = Math.min(next, p.goneAt + RECONNECT_GRACE_MS);
      if (this.phase === 'running' && p.playing && !p.ended) {
        next = Math.min(next, p.lastPoseAt ? p.lastPoseAt + STALLED_MS : this.roundStartAt + NO_START_MS);
      }
    });
    return next;
  }

  /** Message rate per player: 'ok', 'drop' (over the limit) or 'kick' (flooding: close the connection). */
  allowMessage(player) {
    const now = Date.now();
    player.msgTokens = Math.min(MSG_BURST, player.msgTokens + (now - player.msgAt) * MSG_REFILL_PER_S / 1000);
    player.msgAt = now;
    player.msgTokens -= 1;
    if (player.msgTokens >= 0) return 'ok';
    return player.msgTokens <= -MSG_KICK_DEBT ? 'kick' : 'drop';
  }

  /** Returns 'kick' when the transport must close this player's connection. */
  handle(id, msg) {
    const player = this.players.get(id);
    if (!player || !msg || typeof msg.t !== 'string') {
      return undefined;
    }
    const allowed = this.allowMessage(player);
    if (allowed !== 'ok') {
      return allowed === 'kick' ? 'kick' : undefined;
    }
    const isCreator = id === this.creatorId;
    switch (msg.t) {
      case 's':
      case 'S':
      case 'died':
      case 'revived':
        if (this.phase === 'running' && player.playing) {
          if (msg.t === 'died' || msg.t === 'revived') {
            player.dead = msg.t === 'died';
            if (msg.t === 'died' && this.survivalOf(player) < 0) {
              this.setSurvival(player, msg.rt);
            }
          } else {
            player.lastPoseAt = Date.now();
          }
          msg.id = id;
          this.broadcast(msg, id);
        }
        break;
      case 'hb':
        player.send(HEARTBEAT);
        break;
      case 'ping':
        // Clock sync: the client estimates the server time from c (its send time) and s.
        player.send({ t: 'pong', c: Number(msg.c) || 0, s: Date.now() });
        break;
      case 'chat':
        this.touch();
        this.onChat(player, msg);
        break;
      case 'cape': {
        // The transport already checked it against the account (the room knows nothing of unlocks): here it only has
        // to be well-formed, and not changed more than once a second.
        const now = Date.now();
        if (now - (player.capeAt || 0) < 1000) {
          break;
        }
        player.capeAt = now;
        const cape = cleanCape(msg.cape);
        // The head accessory travels with it (a game without accessories sends none: that one is left as it is).
        const head = msg.head === undefined ? (player.head || '') : cleanHead(msg.head);
        // So do the hand and the feet effects (a game without them sends none).
        const hands = msg.hands === undefined ? (player.hands || '') : cleanHands(msg.hands);
        const motion = msg.motion === undefined ? (player.motion || '') : cleanMotion(msg.motion);
        if (cape !== (player.cape || '') || head !== (player.head || '') || hands !== (player.hands || '') || motion !== (player.motion || '')) {
          player.cape = cape;
          player.head = head;
          player.hands = hands;
          player.motion = motion;
          this.broadcastPlayers();
        }
        break;
      }
      case 'profile':
        this.touch();
        this.applyProfile(player, msg);
        this.broadcastPlayers();
        break;
      case 'team':
        this.touch();
        this.changeTeam(player, msg);
        break;
      case 'ready':
        if (this.phase !== 'lobby') {
          this.joinLate(player, msg);
          return undefined;
        }
        // Ready only on this round's route: a game that built another one (missed the "seed") gets it again and
        // answers "ready" once rebuilt. (Older games don't send the seed.)
        if (msg.ready && msg.seed !== undefined && Number(msg.seed) !== this.seed) {
          player.send({ t: 'seed', seed: this.seed });
          break;
        }
        // Same state again (play pressed twice, key held down): nothing to tell anyone.
        if (player.ready === !!msg.ready) {
          break;
        }
        this.touch();
        player.ready = !!msg.ready;
        this.broadcastPlayers();
        break;
      case 'start':
        // At most one attempt a second (play pressed repeatedly).
        if (isCreator && this.phase === 'lobby' && Date.now() - (this.lastStartAt || 0) >= START_COOLDOWN_MS) {
          this.lastStartAt = Date.now();
          this.touch();
          this.startRound(player);
        }
        break;
      case 'end':
        this.touch();
        this.onEnd(player, msg);
        break;
      case 'kick':
        if (isCreator) {
          this.touch();
          this.kick(String(msg.id || ''));
        }
        break;
      case 'leave':
        this.leaveRoom(id, msg);
        break;
      case 'slots':
        // Moderation changes the room's size, host or not (player.admin comes from the transport, never from the game).
        if (player.admin) {
          this.touch();
          this.setSlots(cleanInt(msg.max, this.maxPlayers));
        }
        break;
      case 'settings':
        if (!isCreator || this.phase !== 'lobby') {
          return undefined;
        }
        this.touch();
        this.onSettings(msg);
        break;
      default:
        break;
    }
    return undefined;
  }

  /** A new size chosen by a moderator, in any phase: never below who is here, and above the normal limit if needed. */
  setSlots(wanted) {
    const max = Math.max(this.players.size, 2, Math.min(ADMIN_MAX_PLAYERS, wanted));
    if (max === this.maxPlayers) {
      return;
    }
    this.maxCap = Math.max(this.maxCap, max);
    this.maxPlayers = max;
    // Teams need an even room of four or more; a round that is running keeps them.
    if (this.teams && this.phase === 'lobby') {
      this.teams = this.maxPlayers >= 4 && this.maxPlayers % 2 === 0;
      if (this.teams) {
        this.balanceTeams();
      }
    }
    // Nothing about the race changes: nobody loses "ready" and no game loads again.
    this.broadcast(Object.assign({ t: 'settings', reload: false, seed: this.seed }, this.describeSettings()), null);
    this.broadcastPlayers();
  }

  /**
   * "Ready" that arrived during the countdown (pressed late, or on the way when the host started): still runs. Only for
   * games that say they understand the late "go" (lj): an older one would ignore it and be counted in a race it never
   * runs, holding the round until it is given up on.
   */
  joinLate(player, msg) {
    const left = this.roundStartAt - Date.now();
    if (this.phase !== 'running' || !msg.ready || !msg.lj || player.playing || !player.connected || left < LATE_JOIN_MARGIN_MS) {
      return;
    }
    if (msg.seed !== undefined && Number(msg.seed) !== this.seed) {
      player.send({ t: 'seed', seed: this.seed });
      return;
    }
    this.touch();
    player.playing = true;
    player.ended = false;
    player.ready = false;
    player.survival = null;
    player.dead = false;
    player.lastPoseAt = 0;
    player.score = 0;
    player.distance = 0;
    const runners = Array.from(this.players.values()).filter((p) => p.playing).map((p) => p.id);
    player.send({ t: 'go', late: true, round: this.round, delayMs: left, at: this.roundStartAt, seed: this.seed, runners });
    this.broadcastPlayers();
  }

  /**
   * Host settings (lobby only). Map or mode changes make every game load again (reload: true); training changes
   * apply in place. A non-empty password is hashed by the transport (setPassword) before this runs; an empty one
   * means "unchanged" (the game always sends every field).
   */
  onSettings(msg) {
    const wantedMap = msg.map === undefined ? this.map : cleanMap(msg.map, this.map);
    const wantedMode = msg.mode === 'training' || msg.mode === 'original' ? msg.mode : this.mode;
    const wantedRoute = cleanInt(msg.trainingRoute, this.trainingRoute);
    if (this.usesNewContent(wantedMap, wantedMode, wantedRoute) && Array.from(this.players.values()).some((p) => !(p.ct >= 1))) {
      // Someone's game doesn't have it: nothing changes, and whoever asked is told (and gets the room's rules again).
      const host = this.players.get(this.creatorId);
      if (host) {
        host.send({ t: 'notice', text: 'OLD_PLAYERS' });
        host.send(Object.assign({ t: 'settings', reload: false, seed: this.seed }, this.describeSettings()));
      }
      return;
    }
    const before = this.map + '|' + this.mode;
    const unchanged = JSON.stringify(this.describeSettings());
    this.applySettings(msg, false);
    // "Apply" pressed again with nothing new: no broadcast, nobody loses "ready".
    if (JSON.stringify(this.describeSettings()) === unchanged && !(typeof msg.password === 'string' && msg.password.length > 0)) {
      return;
    }
    const reload = before !== this.map + '|' + this.mode;
    this.players.forEach((p) => { p.ready = false; });
    if (reload) {
      // New map or mode: a new route too.
      this.seed = randomSeed();
    }
    this.broadcast(Object.assign({ t: 'settings', reload, seed: this.seed }, this.describeSettings()), null);
    this.broadcastPlayers();
  }

  /** A map or a training route that older games don't have. */
  usesNewContent(map, mode, route) {
    return NEW_MAPS.includes(map) || (mode === 'training' && NEW_ROUTES.includes(route));
  }

  applySettings(settings, initial) {
    const s = settings || {};
    if (s.map !== undefined) {
      // A map this server doesn't know leaves the room's map as it is.
      this.map = cleanMap(s.map, this.map);
    }
    if (s.mode === 'training' || s.mode === 'original') {
      this.mode = s.mode;
    }
    if (this.mode === 'training') {
      const route = cleanInt(s.trainingRoute, this.trainingRoute < 0 ? 0 : this.trainingRoute);
      this.trainingRoute = ALLOWED_TRAINING_ROUTES.includes(route) ? route : 0;
      // The obstacle mode only exists in "only impossible"; every other variant has none (0).
      const blocker = cleanInt(s.blockerMode, this.blockerMode < 0 ? 0 : this.blockerMode);
      this.blockerMode = this.trainingRoute === ONLY_IMPOSSIBLE_ROUTE && ALLOWED_BLOCKER_MODES.includes(blocker) ? blocker : 0;
    } else {
      this.trainingRoute = -1;
      this.blockerMode = -1;
    }
    const maxPlayers = cleanInt(s.maxPlayers, this.maxPlayers);
    // Never below the players already in the room.
    this.maxPlayers = Math.max(this.players.size, 2, Math.min(this.maxCap, maxPlayers));
    this.teams = cleanBool(s.teams, this.teams) && this.maxPlayers >= 4 && this.maxPlayers % 2 === 0;
    this.rate = this.cleanRate(cleanInt(s.rate, this.rate), this.rate);
    if (s.rules) {
      this.rules = cleanRules(s.rules, this.rules);
    }
    if (!(this.mode === 'training' && GOD_MODE_ROUTES.includes(this.trainingRoute))) {
      this.rules.godMode = false;
    }
    if (!initial && (s.visibility === 'public' || (s.visibility === 'private' && this.passwordHash))) {
      this.visibility = s.visibility;
    }
    if (this.teams) {
      this.balanceTeams();
    }
  }

  applyProfile(player, profile) {
    player.name = this.uniqueName(profile && profile.name, player.id);
    player.character = String((profile && profile.character) || '').slice(0, 64);
    player.outfit = cleanInt(profile && profile.outfit, 0);
    // back ornament (0 = none, 1..170); old clients don't send it
    player.ornament = Math.max(0, Math.min(255, cleanInt(profile && profile.ornament, 0)));
    // Connection type shown in the room's list (older games don't send it).
    player.net = profile && ['wifi', 'cell', 'eth'].includes(profile.net) ? profile.net : '';
    // What they play with, shown beside it (touch or keyboard; older games don't send it).
    player.ctl = profile && ['touch', 'keys'].includes(profile.ctl) ? profile.ctl : '';
  }

  teamSize(team) {
    let n = 0;
    this.players.forEach((p) => { if (p.team === team) n += 1; });
    return n;
  }

  smallerTeam() {
    return this.teamSize(1) < this.teamSize(0) ? 1 : 0;
  }

  /** After switching to teams (or lowering the size), nobody can be in a team over half the room. */
  balanceTeams() {
    const half = this.maxPlayers / 2;
    this.players.forEach((p) => {
      if (p.team !== 0 && p.team !== 1) {
        p.team = 0;
      }
      if (this.teamSize(p.team) > half) {
        p.team = 1 - p.team;
      }
    });
  }

  changeTeam(player, msg) {
    if (!this.teams || this.phase !== 'lobby') {
      return;
    }
    const team = cleanInt(msg.team, -1);
    if ((team !== 0 && team !== 1) || team === player.team || this.teamSize(team) >= this.maxPlayers / 2) {
      return;
    }
    player.team = team;
    player.ready = false;
    this.broadcastPlayers();
  }

  /**
   * The creator starts the round: everyone ready (and connected) runs, the others watch and play the next one. A
   * player who is not ready never blocks the others.
   */
  startRound(creator) {
    if (this.closeAt && Date.now() >= this.closeAt) {
      creator.send({ t: 'notice', text: 'HOST_LIMIT' });
      return;
    }
    const runners = Array.from(this.players.values()).filter((p) => p.connected && p.ready);
    // A round is a race: at least two ready players (the creator counts when ready).
    if (runners.length < MIN_RUNNERS) {
      creator.send({ t: 'notice', text: runners.length === 0 ? 'NO_READY' : 'NEED_OPPONENT' });
      return;
    }
    this.round += 1;
    this.phase = 'running';
    this.decideAt = 0;
    this.decidedStop = false;
    // The round clock: survival times (No Coin) count from the instant everyone starts.
    this.roundStartAt = Date.now() + COUNTDOWN_MS;
    // The route was announced before (room, "seed" after the last round): every game already built it in the lobby,
    // so nobody rebuilds during the countdown. "go" repeats it so each game can check.
    this.players.forEach((p) => {
      p.playing = runners.includes(p);
      p.survival = null;
      p.dead = false;
      p.lastPoseAt = 0;
      p.ended = !p.playing;
      p.ready = false;
      p.score = 0;
      p.distance = 0;
    });
    // "at" (server clock) lets every client start on the same instant whatever its latency; delayMs is the
    // fallback for a client that has no clock sync yet.
    this.broadcast({ t: 'go', round: this.round, delayMs: COUNTDOWN_MS, at: this.roundStartAt, seed: this.seed, runners: runners.map((p) => p.id) }, null);
    this.broadcastPlayers();
  }

  onChat(player, msg) {
    let text = cleanChat(msg.text);
    if (!text) {
      return;
    }
    const now = Date.now();
    const reaction = /^:[eq][1-9]:$/.test(text);
    if (!reaction) {
      // A long run of the same character ("aaaaaaaaaa", "!!!!!!!!") is cut down.
      text = text.replace(/(.)\1{5,}/gu, '$1$1$1');
    }
    if (!player.admin) {
      const verdict = this.chatVerdict(player, text, reaction, now);
      if (verdict) {
        this.chatDropped(player, verdict, now);
        return;
      }
    }
    // The last lines go with a report (moderation sees what was said).
    this.chatLog = (this.chatLog || []).concat({ name: player.name, text, at: now }).slice(-20);
    this.broadcast({ t: 'chat', id: player.id, name: player.name, team: player.team, text, admin: !!player.admin }, null);
  }

  /** null when the message may go through (and is counted), otherwise why it was dropped. */
  chatVerdict(player, text, reaction, now) {
    const s = player.spam || (player.spam = {
      reactTokens: REACT_BURST, reactAt: now, textTokens: TEXT_BURST, textAt: now, last: '', lastAt: 0,
      strikes: 0, strikeAt: now, mutedUntil: 0, level: 0, lastMuteAt: 0, warnedAt: 0,
    });
    if (s.mutedUntil > now) {
      return 'muted';
    }
    if (reaction) {
      s.reactTokens = Math.min(REACT_BURST, s.reactTokens + (now - s.reactAt) / REACT_REFILL_MS);
      s.reactAt = now;
      if (s.reactTokens < 1) {
        return 'slow';
      }
      s.reactTokens -= 1;
      return null;
    }
    const same = text.toLowerCase() === s.last && now - s.lastAt < SAME_TEXT_MS;
    s.textTokens = Math.min(TEXT_BURST, s.textTokens + (now - s.textAt) / TEXT_REFILL_MS);
    s.textAt = now;
    if (same) {
      return 'same';
    }
    if (s.textTokens < 1) {
      return 'slow';
    }
    s.textTokens -= 1;
    s.last = text.toLowerCase();
    s.lastAt = now;
    return null;
  }

  /** A dropped message: one strike, a short notice for the sender, and a mute when the strikes pile up. */
  chatDropped(player, verdict, now) {
    const s = player.spam;
    if (verdict === 'muted') {
      if (now - s.warnedAt > 3000) {
        s.warnedAt = now;
        player.send({ t: 'notice', text: 'CHAT_MUTED:' + Math.ceil((s.mutedUntil - now) / 1000) });
      }
      return;
    }
    s.strikes = Math.max(0, s.strikes - (now - s.strikeAt) / STRIKE_DECAY_MS) + 1;
    s.strikeAt = now;
    if (s.strikes >= STRIKE_LIMIT) {
      if (now - s.lastMuteAt > MUTE_LEVEL_RESET_MS) {
        s.level = 0;
      }
      const ms = AUTO_MUTE_MS[Math.min(s.level, AUTO_MUTE_MS.length - 1)];
      s.level += 1;
      s.lastMuteAt = now;
      s.mutedUntil = now + ms;
      s.strikes = 0;
      s.warnedAt = now;
      player.send({ t: 'notice', text: 'CHAT_MUTED:' + Math.ceil(ms / 1000) });
      return;
    }
    if (now - s.warnedAt > 2000) {
      s.warnedAt = now;
      player.send({ t: 'notice', text: verdict === 'same' ? 'CHAT_SAME' : 'CHAT_SLOW' });
    }
  }

  onEnd(player, msg) {
    if (this.phase !== 'running' || !player.playing || player.ended) {
      return;
    }
    player.ended = true;
    player.score = Math.max(0, cleanInt(msg.score, 0));
    player.distance = Math.max(0, cleanInt(msg.distance, 0));
    if (this.survivalOf(player) < 0) {
      this.setSurvival(player, msg.rt);
    }
    player.dead = true;
    this.broadcast({ t: 'ended', id: player.id, score: player.score, distance: player.distance, survival: this.survivalOf(player) }, null);
    // Everyone's table shows who is out right away (the game also learns its own state from it).
    if (this.phase === 'running') {
      this.broadcastPlayers();
    }
    this.finishIfAllEnded();
    this.checkDecided();
  }

  /** Runners still in the round. */
  runners() {
    return Array.from(this.players.values()).filter((p) => p.playing && !p.ended);
  }

  /**
   * The round is decided when everyone still running is the last player (or, with teams, all on one team) and someone
   * already stopped: they have outlasted everyone. After a short network grace (their own crash may be on the way)
   * expire() sends them "stop" and their run ends.
   */
  checkDecided() {
    if (this.phase !== 'running' || this.decideAt || (this.rules && this.rules.lastRuns)) {
      return;
    }
    const playing = Array.from(this.players.values()).filter((p) => p.playing);
    const left = playing.filter((p) => !p.ended);
    if (left.length === 0 || left.length === playing.length) {
      return;
    }
    const decided = this.teams ? left.every((p) => p.team === left[0].team) : left.length === 1;
    if (decided) {
      this.decideAt = Date.now() + DECIDE_GRACE_MS;
    }
  }

  /** Sends "stop" to the runners left once the decision grace is over (called by expire()). */
  stopDecided(now) {
    if (!this.decideAt || now < this.decideAt) {
      return;
    }
    this.decideAt = 0;
    if (this.phase !== 'running') {
      return;
    }
    // Remembered: a runner whose connection was down when this went out gets it when they come back (see the rejoin).
    this.decidedStop = true;
    for (const p of this.runners()) {
      p.send(JSON.stringify({ t: 'stop' }));
    }
  }

  /**
   * Round winner: the longest survival (a tie within TIE_SECONDS has no winner). With teams the winner is that
   * player's team. Updates the room's session table (by name: it survives reconnections).
   */
  scoreRound() {
    const playing = Array.from(this.players.values()).filter((p) => p.playing);
    let best = null;
    let second = -1;
    for (const p of playing) {
      const s = this.survivalOf(p);
      if (!best || s > this.survivalOf(best)) {
        if (best) second = Math.max(second, this.survivalOf(best));
        best = p;
      } else {
        second = Math.max(second, s);
      }
    }
    const winner = best && this.survivalOf(best) >= 0 && this.survivalOf(best) - second >= TIE_SECONDS ? best : null;
    const winnerTeam = winner && this.teams ? winner.team : -1;
    const outcome = [];
    for (const p of playing) {
      const s = this.survivalOf(p);
      const won = !!winner && (winnerTeam >= 0 ? p.team === winnerTeam : p === winner);
      outcome.push({ device: p.device || '', won, survival: s, players: playing.length });
    }
    // Keep the winner only for round flow/UI. Multiplayer wins never become account rewards,
    // achievements, unlocks, or persistent progression in this build.
    this.outcomes = MULTIPLAYER_REWARDS_ENABLED ? (this.outcomes || []).concat([outcome]) : [];
    return { winner: winner ? winner.id : '', winnerTeam };
  }

  /** Rounds decided since the last call: [[{ device, won, survival }]]. */
  takeOutcomes() {
    const list = this.outcomes || [];
    this.outcomes = [];
    return list;
  }

  statsList() {
    if (!MULTIPLAYER_REWARDS_ENABLED) return [];
    return Array.from(this.stats.values()).sort((a, b) => b.wins - a.wins || b.best - a.best);
  }

  /**
   * No Coin: how long the player lasted, in seconds from the round start. The game reports it on its own round clock
   * (rt, so the network delay does not count); without a sane value the server's own clock is used. A time limit caps
   * it, so everyone who reaches the limit ties exactly.
   */
  setSurvival(player, reported) {
    const elapsed = Math.max(0, (Date.now() - this.roundStartAt) / 1000);
    let seconds = Number(reported);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > elapsed + 2) {
      seconds = elapsed;
    }
    if (this.rules.timeLimit > 0) {
      seconds = Math.min(seconds, this.rules.timeLimit);
    }
    player.survival = Math.round(seconds * 1000) / 1000;
  }

  survivalOf(player) {
    return player.survival == null || player.survival < 0 ? -1 : player.survival;
  }

  finishIfAllEnded() {
    for (const p of this.players.values()) {
      if (!p.ended) {
        return;
      }
    }
    this.phase = 'lobby';
    this.decideAt = 0;
    this.decidedStop = false;
    this.touch();
    const outcome = this.scoreRound();
    this.broadcast({ t: 'result', round: this.round, winner: outcome.winner, winnerTeam: outcome.winnerTeam, players: this.playerList().filter((p) => p.playing), stats: this.statsList() }, null);
    // Every round is a new route: announced now, while everyone is back in the lobby.
    this.seed = randomSeed();
    this.broadcast({ t: 'seed', seed: this.seed }, null);
    this.broadcastPlayers();
    // The creator left during the round: the room ends with it. If they only dropped, the grace decides (expire).
    if (this.creatorLeft) {
      this.close('ROOM_CLOSED');
    } else if (this.closeAt && Date.now() >= this.closeAt) {
      // The creator's time ran out during the round: it was played to the end, now the room closes.
      this.close('HOST_LIMIT');
    }
  }

  describeSettings() {
    return {
      map: this.map,
      mode: this.mode,
      trainingRoute: this.trainingRoute,
      blockerMode: this.blockerMode,
      maxPlayers: this.maxPlayers,
      teams: this.teams,
      rate: this.rate,
      rules: this.rules,
      visibility: this.visibility,
    };
  }

  describe() {
    return Object.assign({
      v: PROTOCOL_VERSION,
      code: this.code,
      seed: this.seed,
      host: this.creatorId,
      creatorName: this.creatorName,
      phase: this.phase,
      round: this.round,
      // Milliseconds since the running round started (negative during its countdown; 0 between rounds).
      elapsed: this.phase === 'running' ? Date.now() - this.roundStartAt : 0,
      batch: this.batch,
      ev: this.evOn() ? 1 : 0,
      players: this.playerList(),
      stats: this.statsList(),
    }, this.describeSettings());
  }

  /** What the room list and the entry page may show (no secrets, no player ids). */
  summary() {
    // Places taken, including someone reconnecting: the same count that makes the room full.
    const connected = this.players.size;
    return {
      code: this.code,
      map: this.map,
      mode: this.mode,
      trainingRoute: this.trainingRoute,
      blockerMode: this.blockerMode,
      visibility: this.visibility,
      players: connected,
      maxPlayers: this.maxPlayers,
      teams: this.teams,
      noCoin: !!this.rules.noCoin,
      phase: this.phase,
      creatorName: this.creatorName,
      creatorPresent: this.creatorPresent,
      createdAt: this.createdAt,
    };
  }

  publicPlayer(p) {
    return {
      id: p.id,
      name: p.name,
      character: p.character,
      outfit: p.outfit,
      ornament: p.ornament || 0,
      team: p.team,
      ready: p.ready,
      playing: !!p.playing,
      ended: p.ended,
      score: p.score,
      distance: p.distance,
      survival: this.survivalOf(p),
      dead: !!p.dead,
      creator: p.id === this.creatorId,
      disconnected: !p.connected,
      admin: !!p.admin,
      frame: p.frame || '',
      cape: p.cape || '',
      head: p.head || '',
      hands: p.hands || '',
      motion: p.motion || '',
      net: p.net || '',
      ctl: p.ctl || '',
    };
  }

  playerList() {
    return Array.from(this.players.values()).map((p) => this.publicPlayer(p));
  }

  broadcastPlayers() {
    this.broadcast({ t: 'players', host: this.creatorId, creatorPresent: this.creatorPresent, phase: this.phase, players: this.playerList() }, null);
  }

  broadcast(msg, exceptId) {
    const text = typeof msg === 'string' ? msg : JSON.stringify(msg);
    this.players.forEach((p) => {
      if (p.id !== exceptId && p.connected) {
        p.send(text);
      }
    });
  }
}

module.exports = { Room, cleanMap, ALLOWED_MAPS, DEFAULT_MAP, MAX_PLAYERS, ADMIN_MAX_PLAYERS, HEARTBEAT, PROTOCOL_VERSION, RECONNECT_GRACE_MS, CREATOR_GRACE_MS, CAPE_GOALS, HEAD_GOALS, HAND_GOALS, MOTION_GOALS, HAND_EFFECTS, MOTION_EFFECTS, cleanCape, cleanHead, cleanHands, cleanMotion, validCapeDesign };

return module.exports;
})();
