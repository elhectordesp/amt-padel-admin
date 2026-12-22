"use client";

import { useRef, useState } from "react";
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
 * pinta una vez en la pantalla. Si se pregunta con otra pregunta aún sin responder,
 * ésta se da por no confirmada (su `onCancel`) antes de sustituirla: quien la espera
 * no se queda colgado.
 *
 * ```tsx
 * const force = useForceConfirm();
 * onError: (err) => /Confirma para/i.test(err.message) ? force.ask(err.message, retry) : toast.error(...)
 * return <>…{force.dialog}</>;
 * ```
 */
export function useForceConfirm() {
  const [pending, setPending] = useState<ForceAsk | null>(null);
  // La pregunta sin responder, al instante: dos `ask` antes de volver a pintar no pueden verse entre sí por el estado
  const pendingRef = useRef<ForceAsk | null>(null);
  const show = (next: ForceAsk | null) => {
    pendingRef.current = next;
    setPending(next);
  };

  return {
    ask: (
      message: string,
      retry: () => void,
      options: { title?: string; confirmLabel?: string; consequences?: string[]; onCancel?: () => void } = {},
    ) => {
      const replaced = pendingRef.current;
      // Sin esto, quien espera la respuesta de la pregunta que se pisa (el arrastre del calendario de liga) no la recibe nunca
      replaced?.onCancel?.();
      show({
        message,
        retry,
        title: options.title ?? "¿Continuar de todas formas?",
        confirmLabel: options.confirmLabel ?? "Continuar",
        consequences: options.consequences,
        onCancel: options.onCancel,
      });
    },
    dialog: (
      <ConfirmModal
        open={!!pending}
        title={pending?.title ?? ""}
        description={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel}
        consequences={pending?.consequences}
        onClose={() => {
          const cancel = pendingRef.current?.onCancel;
          show(null);
          cancel?.();
        }}
        onConfirm={() => {
          const retry = pendingRef.current?.retry;
          show(null);
          retry?.();
        }}
      />
    ),
  };
}
