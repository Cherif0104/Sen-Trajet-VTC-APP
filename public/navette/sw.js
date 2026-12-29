// SEN TRAJET NAVETTE — service worker limité à /navette.
// Seuls les fichiers statiques sont mis en cache. Réservations, paiements et billets sont
// toujours demandés au serveur : rien n'est confirmé à partir d'une copie locale.
const CACHE = "navette-static-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("navette-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const OFFLINE_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hors connexion · SEN TRAJET NAVETTE</title></head>
<body style="margin:0;font-family:system-ui,sans-serif;background:#080808;color:#fff;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px">
<div><p style="color:#C99A32;font-weight:800;letter-spacing:.05em">SEN TRAJET NAVETTE</p><h1 style="font-size:1.3rem">Pas de connexion</h1>
<p style="color:#bbb;max-width:22rem">Vos réservations et billets sont vérifiés en ligne. Reconnectez-vous au réseau puis réessayez.</p>
<button onclick="location.reload()" style="margin-top:12px;background:#C99A32;color:#080808;border:0;border-radius:10px;padding:12px 20px;font-weight:700">Réessayer</button></div></body></html>`;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  if (req.mode === "navigate" && url.pathname.startsWith("/navette")) {
    event.respondWith(fetch(req).catch(() => new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
  }
});
