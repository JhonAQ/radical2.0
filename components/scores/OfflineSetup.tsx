"use client";

import { useEffect, useState } from "react";
import { Download, WifiOff } from "lucide-react";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

/** Guarda esta pantalla para abrirla sin internet y ofrece instalarla como app. */
export function OfflineSetup() {
  const [ready, setReady] = useState(false);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    };
    const onInstalled = () => setInstall(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    let alive = true;
    async function prepare() {
      if (/iphone|ipad/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches) setIosHint(true);
      // En desarrollo los archivos cambian sin cambiar de nombre: guardarlos mostraría código viejo.
      if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
      try {
        const registration = await navigator.serviceWorker.register("/puntos-sw.js", { scope: "/puntos", updateViaCache: "none" });
        // Pide al navegador no borrar lo pendiente si falta espacio.
        void navigator.storage?.persist?.();
        const worker = registration.active ?? (await activeWorker(registration));
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => {
          if (alive) setReady(Boolean(event.data.ready));
        };
        worker.postMessage({ type: "save-page", url: location.origin + location.pathname }, [channel.port2]);
      } catch {
        // Sin service worker se puede seguir anotando mientras la página esté abierta.
      }
    }
    void prepare();
    // Si se abrió con mala señal, se completa cuando vuelva.
    window.addEventListener("online", prepare);
    return () => {
      alive = false;
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", prepare);
    };
  }, []);

  return (
    <div className="mb-3 space-y-2 text-sm text-[#46605f]">
      <p role="status" className="flex items-start gap-2 px-1">
        <WifiOff size={16} className="mt-0.5 shrink-0" aria-hidden />
        {ready ? "Lista para usar sin internet." : "Preparando para usar sin internet. No la cierres todavía."}
      </p>
      {install && (
        <button
          type="button"
          onClick={() => void install.prompt().then(() => setInstall(null))}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#cbd8d3] bg-white font-bold text-[#0a3039]"
        >
          <Download size={17} aria-hidden />
          Instalar en este celular
        </button>
      )}
      {iosHint && <p className="px-1">En iPhone: toca Compartir y luego «Agregar a inicio». Ábrela desde ahí una vez con internet.</p>}
    </div>
  );
}

function activeWorker(registration: ServiceWorkerRegistration) {
  return new Promise<ServiceWorker>((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting;
    if (!worker) return reject(new Error("sin service worker"));
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") resolve(worker);
      if (worker.state === "redundant") reject(new Error("service worker descartado"));
    });
  });
}
