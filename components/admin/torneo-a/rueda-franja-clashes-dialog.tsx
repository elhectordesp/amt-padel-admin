"use client";

import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import type { FranjaClashes } from "@/lib/utils/rueda-franja-clashes";
import { FranjaClashesList } from "./franja-clashes-list";

/**
 * El 409 COURT_BLOCK_HAS_CONFLICTS en el tema A: lo que ya ocupa las pistas de
 * la rueda a su hora (código o nombre, pista, día y hora) y el enlace al
 * calendario de ese día. El back no manda nombres de clientes: el código de la
 * reserva se busca en el calendario. Se queda abierta hasta cerrarla (un aviso
 * que se va solo no da tiempo a leer ni a apuntar la lista) y el enlace se abre
 * en otra pestaña: quien crea la rueda no pierde lo que lleva escrito.
 */
export function RuedaFranjaClashesDialog({
  message,
  clashes,
  courtNames,
  timeZone,
  onClose,
}: {
  /** Lo que dice el back de este caso: se enseña tal cual. */
  message: string;
  clashes: FranjaClashes;
  /** Nombre de cada pista por su id. */
  courtNames: ReadonlyMap<string, string>;
  /** La zona del club: en ella se leen el día y la hora. */
  timeZone: string;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Las pistas ya están ocupadas"
      description={message}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose}>
              Cerrar
            </Button>
          }
        />
      }
    >
      <FranjaClashesList clashes={clashes} courtNames={courtNames} timeZone={timeZone} />
    </Modal>
  );
}
