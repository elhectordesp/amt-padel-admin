"use client";

import { Modal } from "@/components/ui/modal";

/**
 * Marco de los diálogos de la escuela, sobre la ventana base (`Modal`): mismo
 * aspecto que antes en el tema actual, con el foco atrapado, Escape y pulsar
 * fuera para cerrar (salvo mientras guarda). `wide` es la anchura `lg`.
 */
export function SchoolDialog({
  title,
  onClose,
  busy = false,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      busy={busy}
      size={wide ? "lg" : "md"}
    >
      {children}
    </Modal>
  );
}

export const schoolInputCls = "rounded border border-border bg-background px-2 py-1.5 text-sm";
