"use client";

import { useState } from "react";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { useCancelRegistration } from "@/lib/use-cancel-registration";
import { pairNames, refundLines } from "@/lib/utils/registration-cancel";
import type { PairRegistration } from "@/lib/utils/registration-pairs";

/**
 * «Cancelar inscripción» en A (R3 E2, decisión O2 del dueño): confirmación con
 * consecuencia (`ConfirmModal`, `alertdialog`) que dice a quién se le había
 * cobrado y cuánto («Había cobrado 20,00 € a Pedro: devuélveselo.»: cancelar
 * no devuelve el dinero, lo hace quien atiende el mostrador) y deja marcada la
 * casilla «Avisar a los jugadores» (desmarcarla manda `notify: false`).
 *
 * Se monta al abrirse, con la pareja de ese momento; al terminar, `onClose`.
 */
export function CancelRegistrationDialog({
  pair,
  tournamentId,
  onClose,
}: {
  pair: Pick<PairRegistration, "ids" | "primary">;
  tournamentId: string;
  onClose: () => void;
}) {
  const [notify, setNotify] = useState(true);
  const cancel = useCancelRegistration({ tournamentId, onDone: onClose });
  const refunds = refundLines(pair.primary);
  const names = pairNames(pair.primary);

  return (
    <ConfirmModal
      open
      danger
      title={`Cancelar la inscripción de ${names}`}
      description="La pareja sale de la lista de inscritas y deja libre su plaza. Podrás reactivarla desde su fila."
      confirmLabel="Cancelar inscripción"
      cancelLabel="Volver"
      consequences={refunds.length > 0 ? [...refunds, "El cobro no se devuelve solo: queda anotado en la inscripción cancelada."] : undefined}
      loading={cancel.pending}
      onClose={onClose}
      onConfirm={() => cancel.cancel(pair.ids, notify)}
    >
      <Checkbox label="Avisar a los jugadores" checked={notify} onCheckedChange={setNotify} disabled={cancel.pending} />
      {cancel.error && <Banner tone="danger">{cancel.error}</Banner>}
    </ConfirmModal>
  );
}
