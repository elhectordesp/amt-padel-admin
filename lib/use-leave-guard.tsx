"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/admin/confirm-modal";

/**
 * Aviso al salir con cambios sin guardar (spec §4.20, R2b E1). Mientras `dirty`:
 *
 * - **Recargar o cerrar la pestaña:** `beforeunload`, el aviso del navegador.
 * - **Un enlace de la página:** se captura el clic en `document` (antes de que
 *   lo vea `<Link>`) y, en vez de navegar, se abre la ventana. Se dejan pasar
 *   los que no cambian de pantalla: otra pestaña del navegador (`target`,
 *   `download`, Ctrl o Cmd), otro sitio (ahí actúa `beforeunload`) y la misma
 *   dirección con otro `#`.
 * - **«Atrás» del navegador:** se mete una entrada de historia de la misma
 *   dirección, y el «atrás» se la come en vez de salir: así se puede preguntar
 *   antes de irse. Si se sigue editando, se vuelve a meter.
 *
 * Devuelve la ventana de confirmación: **hay que pintarla** en la pantalla
 * (`const leaveGuard = useLeaveGuard(dirty); … {leaveGuard}`).
 * «Seguir editando» (la opción segura, con el foco) o Escape la cierran; «Salir
 * sin guardar» deja salir adonde se iba.
 *
 * No cubre por sí solo las navegaciones que hace el código (`router.push` de una acción): esas
 * las decide la pantalla, salvo las que pasan por `askBeforeLeaving` (el buscador). Queda una
 * entrada de historia de más (la misma dirección) si se guarda y se sigue en la página: «atrás»
 * pide entonces dos pulsaciones.
 *
 * (Es `.tsx` y no `.ts`: devolver la ventana con JSX es lo que acepta la regla de refs de
 * React Compiler para los manejadores que leen `leaving`.)
 *
 * @param dirty hay cambios sin guardar.
 * @param message lo que se pierde, en la ventana; por defecto, un texto general.
 */
export function useLeaveGuard(dirty: boolean, message?: string): React.ReactElement {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  // Ya se ha decidido salir: ni el aviso del navegador ni el «atrás» vuelven a pararlo
  const leaving = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    leaving.current = false;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (leaving.current) return;
      const href = leavingHref(e);
      if (!href) return;
      e.preventDefault();
      e.stopPropagation();
      setPending({ kind: "link", href });
    };
    // Lo que pregunta a esta pantalla cuando navega el código (`askBeforeLeaving`)
    const ask = (href: string) => {
      if (leaving.current) return false;
      setPending({ kind: "link", href });
      return true;
    };
    document.addEventListener("click", onClick, true);
    askers.add(ask);
    return () => {
      document.removeEventListener("click", onClick, true);
      askers.delete(ask);
      setPending(null);
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    if (!isSentinelOnTop()) pushSentinel();
    const onPopState = () => {
      if (leaving.current) return;
      setPending({ kind: "back" });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dirty]);

  function keepEditing() {
    // El «atrás» se comió la entrada: se repone para el siguiente
    if (pending?.kind === "back") pushSentinel();
    setPending(null);
  }

  function leave() {
    if (!pending) return;
    leaving.current = true;
    setPending(null);
    if (pending.kind === "back") {
      window.history.back();
      return;
    }
    const { href } = pending;
    if (!isSentinelOnTop()) {
      router.push(href);
      return;
    }
    // Se quita la entrada que metimos antes de ir, para que la historia quede como si no hubiera estado
    window.addEventListener("popstate", () => router.push(href), { once: true });
    window.history.back();
  }

  return (
    <ConfirmModal
      open={pending !== null && dirty}
      title="Tienes cambios sin guardar. ¿Salir?"
      description={message ?? "Si sales ahora, los cambios que no hayas guardado se perderán."}
      confirmLabel="Salir sin guardar"
      cancelLabel="Seguir editando"
      danger
      onClose={keepEditing}
      onConfirm={leave}
    />
  );
}

type Pending = { kind: "link"; href: string } | { kind: "back" };

/** Las pantallas con cambios sin guardar ahora mismo, a las que preguntar cuando navega el código. */
const askers = new Set<(href: string) => boolean>();

/**
 * Para quien navega con `router.push` en vez de con un enlace (el buscador, Ctrl K): si alguna
 * pantalla tiene cambios sin guardar, abre su aviso en vez de ir y devuelve `true` (si se
 * confirma, el aviso va solo a `href`; quien llama no navega). Si no hay nada que perder, o
 * `href` es la pantalla en la que ya se está, devuelve `false` y navega quien llama.
 */
export function askBeforeLeaving(href: string): boolean {
  if (askers.size === 0 || !leavingTo(new URL(href, window.location.href))) return false;
  let asked = false;
  for (const ask of askers) asked = ask(href) || asked;
  return asked;
}

/** La marca de la entrada de historia que mete el aviso (la de `history.state`). */
const SENTINEL = "amtLeaveGuard";

function isSentinelOnTop(): boolean {
  return Boolean(window.history.state?.[SENTINEL]);
}

/**
 * Sin dirección nueva: Next copia su estado interno a la entrada y no cambia de
 * pantalla (`pushState` sin URL no avisa al router).
 */
function pushSentinel() {
  window.history.pushState({ [SENTINEL]: true }, "");
}

/**
 * A dónde llevaría este clic dentro de la aplicación (`ruta?consulta#ancla`), o
 * `null` si no cambia de pantalla y no hay nada que preguntar.
 */
function leavingHref(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const anchor = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  return leavingTo(new URL(anchor.href, window.location.href));
}

/** `ruta?consulta#ancla` si `url` es otra pantalla de la aplicación; `null` si es otro sitio o la misma pantalla. */
function leavingTo(url: URL): string | null {
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
