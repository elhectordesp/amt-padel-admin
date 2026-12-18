"use client";

import { useState } from "react";
import { ConfirmModal } from "@/components/admin/confirm-modal";

interface ForceAsk {
  message: string;
  retry: () => void;
  title: string;
  confirmLabel: string;
  consequences?: string[];
  onCancel?: () => void;
}

/**
 * El «Confirma para…» del back (torneo que no está en curso, siguiente ronda
 * ya jugada, categoría con datos…) preguntado en un diálogo del panel y no con
 * el `confirm()` del navegador (R3 E3, contrato §E3). `ask` abre la pregunta con
 * el mensaje del back y cómo repetir la petición forzada (con `consequences`,
 * cada punto del aviso en su línea; con `onCancel`, lo que pasa si se cierra sin
 * confirmar, para quien necesita esperar la respuesta); `dialog` es lo que se
 * pinta una vez en la pantalla.
 *
 * ```tsx
 * const force = useForceConfirm();
 * onError: (err) => /Confirma para/i.test(err.message) ? force.ask(err.message, retry) : toast.error(...)
 * return <>…{force.dialog}</>;
 * ```
 */
export function useForceConfirm() {
  const [pending, setPending] = useState<ForceAsk | null>(null);

  return {
    ask: (
      message: string,
      retry: () => void,
      options: { title?: string; confirmLabel?: string; consequences?: string[]; onCancel?: () => void } = {},
    ) =>
      setPending({
        message,
        retry,
        title: options.title ?? "¿Continuar de todas formas?",
        confirmLabel: options.confirmLabel ?? "Continuar",
        consequences: options.consequences,
        onCancel: options.onCancel,
      }),
    dialog: (
      <ConfirmModal
        open={!!pending}
        title={pending?.title ?? ""}
        description={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel}
        consequences={pending?.consequences}
        onClose={() => {
          const cancel = pending?.onCancel;
          setPending(null);
          cancel?.();
        }}
        onConfirm={() => {
          const retry = pending?.retry;
          setPending(null);
          retry?.();
        }}
      />
    ),
  };
}
