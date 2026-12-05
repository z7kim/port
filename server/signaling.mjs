import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT || 8080);
// Ten players total: one host plus up to nine guests.
const maxGuests = Math.max(1, Math.min(9, Number(process.env.MAX_GUESTS || 9)));
const roomTtlMs = 4 * 60 * 60 * 1000;
const rooms = new Map();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

function id() {
  return crypto.randomBytes(12).toString("hex");
}

function text(value, max = 256) {
  return String(value ?? "").slice(0, max);
}

function send(socket, message) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

function close(socket, code = 1000) {
  try { socket.close(code); } catch {}
}

function validCode(code) {
  return /^[A-Z0-9]{4,32}$/.test(code);
}

function validInvite(invite) {
  return /^[a-f0-9]{24,128}$/i.test(invite);
}

function staticFile(urlPath) {
  if (["/", "/index.html", "/spacestationcn", "/spacestationcn/"].includes(urlPath)) return path.join(DIST, "index.html");
  if (urlPath === "/icon/favicon.svg") return path.join(DIST, "original/ss.randomkzn.com/icon/subway/favicon.svg");
  const parts = urlPath.split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) return null;
  if (urlPath === "/api/verify") return path.join(DIST, "api-cache/verify.txt");
  if (urlPath === "/api/wordhunt") return path.join(DIST, "api-cache/wordhunt.json");
  if (parts[0] === "offline") return path.join(DIST, "offline", ...parts.slice(1));
  if (parts[0] === "v4") return path.join(DIST, "original/cdn.ss.randomkzn.com", ...parts);
  if (parts[0] === "WebGL" || parts[0] === "player") return path.join(DIST, "original/cdn.ss.randomkzn.com", "v4", ...parts);
  if (["js", "css", "fonts", "locales", "icon", "images"].includes(parts[0])) return path.join(DIST, "original/ss.randomkzn.com", ...parts);
  if (parts[0] === "ss.randomkzn.com" || parts[0] === "cdn.ss.randomkzn.com") return path.join(DIST, "original", ...parts);
  return null;
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js") || filePath.endsWith(".js.br")) return "application/javascript; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  if (filePath.endsWith(".wasm") || filePath.endsWith(".wasm.br")) return "application/wasm";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

function serveStatic(request, response) {
  const urlPath = new URL(request.url || "/", "http://railway.local").pathname;
  const blocked = new Set(["/js/RGCClZxW.js", "/js/room.js", "/js/direct.js", "/room.js", "/direct.js", "/player/room.js", "/player/direct.js", "/ssmultiplayer/player/room.js", "/ssmultiplayer/player/direct.js"]);
  if (blocked.has(urlPath)) { response.writeHead(410); response.end(); return; }
  const filePath = staticFile(urlPath);
  if (!filePath || !filePath.startsWith(`${DIST}${path.sep}`) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  const headers = { "content-type": contentType(filePath) };
  if (/\.(wasm|wasm\.br|data\.br|framework\.js\.br|loader\.js)$/.test(filePath)) headers["cache-control"] = "public, max-age=31536000, immutable";
  response.writeHead(200, headers);
  let body = fs.readFileSync(filePath);
  if (urlPath === "/v4/player/load-config.json") {
    const scheme = String(request.headers["x-forwarded-proto"] || "https").split(",", 1)[0].trim();
    const origin = `${scheme === "http" ? "http" : "https"}://${request.headers.host}`;
    body = Buffer.from(body.toString("utf8").replaceAll("https://offlinekzn.vercel.app/WebGL", `${origin}/WebGL`));
  }
  if (request.method !== "HEAD") response.end(body);
  else response.end();
}

function removeSocket(socket) {
  const room = rooms.get(socket.roomCode);
  if (!room) return;
  if (room.host === socket) {
    for (const guest of room.guests.values()) {
      send(guest, { t: "error", error: "HOST_LEFT" });
      close(guest, 4001);
    }
    rooms.delete(room.code);
    return;
  }
  room.guests.delete(socket.id);
  if (room.host) send(room.host, { t: "guest-left", peerId: socket.id });
  if (room.guests.size === 0 && Date.now() - room.createdAt > roomTtlMs) rooms.delete(room.code);
}

function relaySignal(socket, message) {
  const room = rooms.get(socket.roomCode);
  if (!room) return send(socket, { t: "error", error: "ROOM_NOT_FOUND" });
  const data = message.data;
  if (!data || typeof data !== "object") return send(socket, { t: "error", error: "INVALID_SIGNAL" });

  if (socket.role === "guest") {
    send(room.host, { t: "signal", peerId: socket.id, data });
    return;
  }

  const guest = room.guests.get(text(message.peerId, 64));
  if (guest) send(guest, { t: "signal", peerId: socket.id, data });
}

const httpServer = createServer((request, response) => {
  if (new URL(request.url || "/", "http://railway.local").pathname === "/healthz") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, service: "offlinekzn", signaling: true, static: true }));
    return;
  }
  serveStatic(request, response);
});

const wss = new WebSocketServer({ server: httpServer });
wss.on("connection", (socket) => {
  socket.id = id();
  socket.roomCode = "";
  socket.role = "";

  socket.on("message", (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return send(socket, { t: "error", error: "INVALID_JSON" }); }
    if (!message || typeof message !== "object") return send(socket, { t: "error", error: "INVALID_MESSAGE" });
    const type = text(message.t || message.type || message.action, 32).toLowerCase();
    if (!type) return send(socket, { t: "error", error: "INVALID_MESSAGE" });

    if (type === "host" || type === "create") {
      const code = text(message.code, 32).toUpperCase();
      const invite = text(message.invite, 128);
      if (!validCode(code) || !validInvite(invite)) return send(socket, { t: "error", error: "INVALID_ROOM" });
      if (rooms.has(code)) return send(socket, { t: "error", error: "ROOM_EXISTS" });
      rooms.set(code, { code, invite, host: socket, guests: new Map(), createdAt: Date.now() });
      socket.roomCode = code;
      socket.role = "host";
      return send(socket, { t: "hosted", code });
    }

    if (type === "join" || type === "connect") {
      const code = text(message.code, 32).toUpperCase();
      const invite = text(message.invite, 128);
      const room = rooms.get(code);
      if (!room) return send(socket, { t: "error", error: "ROOM_NOT_FOUND" });
      if (!validInvite(invite) || invite !== room.invite) return send(socket, { t: "error", error: "INVITE_REQUIRED" });
      if (room.guests.size >= maxGuests) return send(socket, { t: "error", error: "ROOM_FULL" });
      room.guests.set(socket.id, socket);
      socket.roomCode = code;
      socket.role = "guest";
      send(socket, { t: "joined", code, peerId: socket.id });
      return send(room.host, { t: "guest", peerId: socket.id, invite });
    }

    if (type === "signal" || type === "ice" || type === "offer" || type === "answer") return relaySignal(socket, message);
    if (type === "leave" || type === "close") return close(socket);
    if (type === "ping") return send(socket, { t: "pong" });
    send(socket, { t: "error", error: "NOT_AVAILABLE" });
  });

  socket.on("close", () => removeSocket(socket));
  socket.on("error", () => removeSocket(socket));
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.createdAt > roomTtlMs && room.guests.size === 0) rooms.delete(code);
  }
}, 60_000).unref();

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`offlinekzn WebRTC signaling listening on :${port}`);
});
