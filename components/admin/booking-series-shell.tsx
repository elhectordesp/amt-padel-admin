"use client";

/**
 * El marco de los diálogos de una reserva fija (ver, ampliar, resultado de
 * terminar), sobre la ventana base (`Modal`): en el tema actual, el mismo
 * aspecto que antes (cabecera con el icono de la fija y su cierre, cuerpo que
 * se desplaza y pie de botones fijo), y ahora con el foco atrapado. Se cierra
 * con Escape y pulsando fuera, salvo mientras trabaja (`busy`).
 */

import { Repeat } from "lucide-react";
import { Modal, type ModalCurrentTheme } from "@/components/ui/modal";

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

/** El marco que tenía, hecho a mano, en el tema actual. */
const CURRENT_THEME: ModalCurrentTheme = {
  icon: <Repeat className="h-5 w-5 text-[#D4AF37]" aria-hidden />,
  classNames: {
    popup: "relative flex max-h-[90vh] w-full flex-col rounded-xl border border-border bg-card shadow-2xl outline-none",
    header: "flex shrink-0 items-center justify-between border-b border-border px-5 py-4",
    title: "text-sm font-semibold text-foreground",
    description: "text-xs text-muted-foreground",
    close: "rounded-md p-1.5 text-muted-foreground hover:bg-secondary max-[1024px]:p-3",
    closeIcon: "h-4 w-4",
    body: "min-h-0 flex-1 space-y-3 overflow-y-auto p-5",
    footer: "shrink-0 border-t border-border px-5 py-4",
  },
};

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
      currentTheme={CURRENT_THEME}
      footer={footer && <div className="flex items-center justify-end gap-2">{footer}</div>}
    >
      {children}
    </Modal>
  );
}
