"use client";

import { useEffect } from "react";
import { setUiCopy } from "@/lib/ui-copy";
import { servedInAByCopy } from "@/lib/ui-routes";
import { useUiScope } from "@/lib/ui-scope";
import { useMe } from "@/lib/use-me";

/**
 * Corrige la copia en el aparato del ajuste «diseño nuevo» (cookie amt_ui)
 * cuando /auth/me trae otro valor: pasa si se cambió desde otro aparato. Sin
 * recargar: la pantalla abierta no salta y el cambio se ve al navegar. No
 * pinta nada. La montan los dos armazones del panel.
 *
 * Una excepción: si la pantalla abierta está pintada en A solo por la copia
 * (una ruta en `window` de la tabla de `lib/ui-routes.ts`; hoy no queda ninguna)
 * y la cuenta ya no está en NEW, se recarga. Sin la copia, el servidor sirve la
 * versión de siempre en esa URL, y el router mezclaría los dos árboles (un 404
 * al precargar la pantalla A).
 */
export function UiCopySync() {
  const { data: me } = useMe();
  const scope = useUiScope();
  // Mientras no se sabe quién es (cargando, error o hidratando), no se toca
  const known = me !== undefined;
  const design = me?.panelDesign;

  useEffect(() => {
    if (!known) return;
    setUiCopy(design);
    if (scope === "a" && design !== "NEW" && servedInAByCopy(window.location.pathname)) {
      window.location.reload();
    }
  }, [known, design, scope]);

  return null;
}
