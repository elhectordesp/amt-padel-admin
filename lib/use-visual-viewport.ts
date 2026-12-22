"use client";

import { useLayoutEffect } from "react";

/**
 * Lo que se ve de la página con el teclado abierto (spec §4.14). En Safari del
 * iPhone `dvh` no descuenta el teclado y una ventana fija a la pantalla queda
 * tapada por él; con `window.visualViewport` se sabe cuánto se ve de verdad.
 *
 * Mientras alguien lo usa, escribe en `:root`:
 * - `--vv-height`: el alto visible;
 * - `--vv-bottom`: lo que tapa el teclado por abajo (0 sin teclado).
 *
 * Se actualizan al redimensionar y al desplazar, y se quitan cuando lo deja de
 * usar el último (dos hojas abiertas a la vez comparten las mismas variables).
 * Sin `visualViewport` no escribe nada: quien las usa lleva un valor por defecto.
 */
let users = 0;
let stopWatching: (() => void) | null = null;

function watch(viewport: VisualViewport): () => void {
  const root = document.documentElement;
  const write = () => {
    root.style.setProperty("--vv-height", `${viewport.height}px`);
    const covered = window.innerHeight - viewport.height - viewport.offsetTop;
    root.style.setProperty("--vv-bottom", `${Math.max(0, covered)}px`);
  };
  write();
  viewport.addEventListener("resize", write);
  viewport.addEventListener("scroll", write);
  return () => {
    viewport.removeEventListener("resize", write);
    viewport.removeEventListener("scroll", write);
    root.style.removeProperty("--vv-height");
    root.style.removeProperty("--vv-bottom");
  };
}

/** Con `enabled`, mantiene `--vv-height` y `--vv-bottom` en `:root` (ver arriba). */
export function useVisualViewport(enabled: boolean): void {
  // Antes de pintar: la hoja sale ya con su alto, sin un fotograma con el de por defecto
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    users += 1;
    if (users === 1) stopWatching = watch(viewport);
    return () => {
      users -= 1;
      if (users === 0) {
        stopWatching?.();
        stopWatching = null;
      }
    };
  }, [enabled]);
}
