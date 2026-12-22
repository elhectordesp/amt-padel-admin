"use client";

/**
 * El marco de los diálogos de una reserva fija (ver, ampliar, resultado de
 * terminar), sobre la ventana base (`Modal`): cabecera con su cierre, cuerpo que
 * se desplaza, pie de botones fijo y el foco atrapado. Se cierra con Escape y
 * pulsando fuera, salvo mientras trabaja (`busy`).
 */

import { Modal } from "@/components/ui/modal";

interface Props {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Mientras guarda, no se cierra ni con Escape ni pulsando fuera. */
  busy?: boolean;
  /** Más ancho, para una lista. */
  wide?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function SeriesDialogShell({ title, subtitle, onClose, busy = false, wide = false, footer, children }: Props) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={subtitle}
      busy={busy}
      size={wide ? "lg" : "md"}
      footer={footer && <div className="flex items-center justify-end gap-2">{footer}</div>}
    >
      {children}
    </Modal>
  );
}
