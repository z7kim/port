const CACHE_VERSION = "kzn-webgl-shell-v4-20261205";
const SHELL_CACHE = CACHE_VERSION;
const SHELL = [
  "/index.html",
  "/offline/room.js",
  "/offline/direct.js",
  "/js/h9oMsbVm.js",
  "/js/hiHldlSY.js",
  "/v4/player/load-config.json",
  "/v4/player/Build/ssrandomkzn.loader.js",
  "/v4/player/StreamingAssets/aa/settings.json",
  "/v4/WebGL/catalog_content.json",
  "/v4/WebGL/catalog_content.hash"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(SHELL_CACHE).then(function (cache) {
    return cache.addAll(SHELL).catch(function (error) {
      console.warn("[offline] shell cache skipped an item", error);
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== SHELL_CACHE; }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

function isSameOrigin(request) {
  try { return new URL(request.url).origin === self.location.origin; } catch (_) { return false; }
}

function isSmallEnough(response) {
  const length = Number(response.headers.get("content-length"));
  return !Number.isFinite(length) || length <= 30 * 1024 * 1024;
}

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET" || !isSameOrigin(request)) return;
  const url = new URL(request.url);
  if (url.pathname === "/service-worker.js" || url.pathname === "/healthz") return;

  // O cache HTTP do navegador já mantém data/wasm por muito tempo. Não copie
  // esses arquivos de centenas de MB para o Cache Storage, evitando duplicação.
  if (/\.(?:data|wasm)\.br$/i.test(url.pathname)) return;

  const isShell = SHELL.indexOf(url.pathname) !== -1;
  const isStaticAsset = /^(?:\/v4\/|\/js\/|\/css\/|\/fonts\/|\/locales\/|\/icon\/|\/images\/|\/offline\/)/.test(url.pathname);
  if (!isShell && !isStaticAsset) return;

  event.respondWith(caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (!response.ok || !isSmallEnough(response)) return response;
      const copy = response.clone();
      event.waitUntil(caches.open(SHELL_CACHE).then(function (cache) { return cache.put(request, copy); }));
      return response;
    });
  }).catch(function () {
    return caches.match(request);
  }));
});
