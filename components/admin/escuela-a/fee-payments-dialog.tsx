"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { feeWho, paymentMethodText, undoConsequences } from "@/components/admin/escuela-a/fees-model";
import { useSchoolPayment } from "@/lib/use-school-payment";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { formatAmountCents, formatDateTimeShort } from "@/lib/format";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { methodLabel } from "@/lib/utils/payment-methods";
import { canUndoPaymentOf, feeHasPayment } from "@/lib/utils/school-fee-actions";
import { monthLabel } from "@/lib/utils/school-billing";
import type { SchoolFee, SchoolFeePayment } from "@/types/school-billing";

/**
 * Los pagos de una cuota (R4, E2): cuándo, cómo y quién cobró cada parte, con
 * «Deshacer este cobro», que borra los pagos de ese cobro en todas las cuotas
 * que tocó. Recepción deshace los de hoy; los de otro día, el propietario y el
 * gestor (el área «accounts»): sin permiso se dice y no se ofrece. Una cuota
 * antigua cobrada entera antes de los pagos por partes no tiene lista; se le
 * quita el cobro desde su fila.
 */
export function FeePaymentsDialog({
  clubId,
  fee,
  timeZone,
  onClose,
}: {
  clubId: string;
  fee: SchoolFee;
  timeZone: string;
  onClose: () => void;
}) {
  const { can } = useClubAccess();
  const payment = useSchoolPayment(clubId);
  const [undoing, setUndoing] = useState<SchoolFeePayment | null>(null);
  const now = new Date();

  const undo = useMutation({
    mutationFn: (collectionId: string) => payment.undoCollection(collectionId),
    onSuccess: () => {
      toast.success("Cobro deshecho");
      setUndoing(null);
      onClose();
    },
    onError: (err: unknown) => {
      payment.onError(err);
      setUndoing(null);
    },
  });
  // Cobrada entera antes de los pagos por partes: tiene cobro (como el back lo cuenta) pero ningún pago apuntado
  const legacyPaid = fee.payments.length === 0 && feeHasPayment(fee);
  const canWrite = can("school", "write");

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Pagos de la cuota"
      description={`${fee.customerName ?? "Alumno"} · ${fee.groupName} · ${monthLabel(fee.month)} · ${formatAmountCents(fee.paidCents)} de ${formatAmountCents(fee.amountCents)}`}
      busy={undo.isPending}
      footer={
        <ModalFooter
          primary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={undo.isPending}>
              Cerrar
            </Button>
          }
        />
      }
    >
      {legacyPaid ? (
        <p className="text-sm text-muted-foreground">
          Cobrada entera ({methodLabel(fee.paymentMethod)}
          {fee.paidAt ? `, ${formatDateTimeShort(fee.paidAt, timeZone, now)}` : ""}) antes de los cobros por partes. Para
          deshacerlo, quita el cobro de la cuota desde su fila.
        </p>
      ) : fee.payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta cuota aún no tiene pagos.</p>
      ) : (
        <ul aria-label="Pagos" className="divide-y divide-border rounded-lg border border-border text-sm">
          {fee.payments.map((p) => {
            const allowed = canUndoPaymentOf(p.paidAt, can, { timeZone, now });
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold">
                    {formatAmountCents(p.amountCents)} · {paymentMethodText(p)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDateTimeShort(p.paidAt, timeZone, now)} · {p.paidByName}
                  </span>
                  {canWrite && !allowed && (
                    <span className="block text-xs text-muted-foreground">
                      Es de otro día: lo deshace el propietario o el gestor.
                    </span>
                  )}
                </span>
                {allowed && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={undo.isPending}
                    onClick={() => setUndoing(p)}
                    aria-label={`Deshacer el cobro de ${formatAmountCents(p.amountCents)} de ${feeWho(fee)}`}
                  >
                    Deshacer este cobro
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={undoing !== null}
        title="¿Deshacer este cobro?"
        description="Se borran los pagos de este cobro en todas las cuotas que tocó, y esas cuotas vuelven a deber ese dinero. Úsalo solo si lo cobraste por error."
        consequences={undoing ? undoConsequences([undoing], timeZone, now) : undefined}
        confirmLabel="Deshacer el cobro"
        focusCancel
        loading={undo.isPending}
        onClose={() => {
          if (!undo.isPending) setUndoing(null);
        }}
        onConfirm={() => undoing && undo.mutate(undoing.collectionId)}
      />
    </Modal>
  );
}
