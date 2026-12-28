// Bell Wallet v4.5.1 — Offline App-Shell Service Worker (Zero External CDNs)
const CACHE = "bell-wallet-shell-v4.5.1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./i18n.js?v=4.5.1",
  "./native-bridge.js?v=4.5.1",
  "../styles.css?v=4.5.1",
  "../wallet.js?v=4.5.1",
  "../soroban-client.js?v=4.5.1",
  "../crypto-ux.js?v=4.5.1",
  "../config.js?v=4.5.1",
  "../assets/logo.svg",
  "../assets/icon-192.png",
  "../assets/icon-512.png",
  "../vendor/pq-bundle.js",
  "../vendor/stellar-sdk.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  // Never cache Relayer API, Soroban RPC, or Friendbot network traffic
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
