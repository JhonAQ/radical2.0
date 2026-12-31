/*
 * Permite abrir /puntos sin internet. Solo se registra con alcance /puntos: el resto del
 * sitio (inscripciones, pagos, panel) no pasa por aquí. Las anotaciones pendientes no se
 * guardan en este archivo sino en utils/score-queue.ts.
 */
const CACHE = "puntos-v1";
const WAIT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("puntos-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/_next/image") || url.pathname.startsWith("/assets/");

/** Guarda la página solo cuando ya están guardados todos los archivos que necesita. */
async function savePage(url, response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || []);
  await Promise.all(
    [...files].map(async (file) => {
      if (await cache.match(file)) return;
      const asset = await fetch(file);
      if (!asset.ok) throw new Error(file);
      await cache.put(file, asset);
    }),
  );
  await cache.put(url, response);
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "save-page") return;
  const url = event.data.url;
  event.waitUntil(
    (async () => {
      let ready = false;
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (response.ok) {
          await savePage(url, response);
          ready = true;
        }
      } catch {}
      // Sin internet ahora, pero guardada de antes: también está lista.
      if (!ready) ready = Boolean(await (await caches.open(CACHE)).match(url));
      event.ports[0]?.postMessage({ ready });
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (isStatic(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const saved = await cache.match(request.url);
        if (saved) return saved;
        const response = await fetch(request);
        if (response.ok) event.waitUntil(cache.put(request.url, response.clone()));
        return response;
      })(),
    );
    return;
  }

  if (request.mode !== "navigate") return;
  const key = url.origin + url.pathname;
  // Primero internet; si tarda o falla, la copia guardada. Con señal mala no se queda en blanco.
  const network = fetch(request);
  event.waitUntil(
    network.then((response) => (response.ok ? savePage(key, response.clone()) : undefined)).catch(() => {}),
  );
  event.respondWith(
    (async () => {
      const saved = await (await caches.open(CACHE)).match(key);
      try {
        const response = await (saved
          ? Promise.race([network, new Promise((_, reject) => setTimeout(() => reject(new Error("lento")), WAIT_MS))])
          : network);
        if (response.status < 500 || !saved) return response;
        return saved;
      } catch {
        return (
          saved ||
          new Response(
            '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sin internet</title><body style="font:18px system-ui;padding:2rem;color:#0b2d36"><h1>Sin internet</h1><p>Esta pantalla todavía no se guardó en el celular. Ábrela una vez con señal.</p><p><a href="">Reintentar</a></p>',
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
          )
        );
      }
    })(),
  );
});
