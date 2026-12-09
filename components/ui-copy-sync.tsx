"use client";

import { useEffect } from "react";
import { setUiCopy } from "@/lib/ui-copy";
import { useMe } from "@/lib/use-me";

/**
 * Corrige la copia en el aparato del ajuste «diseño nuevo» (cookie amt_ui)
 * cuando /auth/me trae otro valor: pasa si se cambió desde otro aparato. Sin
 * recargar: la pantalla abierta no salta y el cambio se ve al navegar. No
 * pinta nada. La montan los dos armazones del panel.
 */
export function UiCopySync() {
  const { data: me } = useMe();
  // Mientras no se sabe quién es (cargando, error o hidratando), no se toca
  const known = me !== undefined;
  const design = me?.panelDesign;

  useEffect(() => {
    if (known) setUiCopy(design);
  }, [known, design]);

  return null;
}
