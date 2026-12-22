"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { formatAmountCents } from "@/lib/format";
import { schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { useSchoolPayment } from "@/lib/use-school-payment";
import { eurosToCents } from "@/lib/utils/payment-methods";
import { monthLabel } from "@/lib/utils/school-billing";
import { schoolMoneyErrorText } from "@/lib/utils/school-fee-actions";
import { SCHOOL_MAX_PRICE_CENTS, centsToFieldText } from "@/lib/utils/school-money";
import type { SchoolFee } from "@/types/school-billing";

/** Lo que el back admite de la nota de una cuota. */
const NOTE_MAX = 200;

/** El problema del importe escrito, o `null` si vale. */
function amountProblem(text: string, paidCents: number): string | null {
  const cents = eurosToCents(text);
  if (cents === null) return "Escribe un importe válido (por ejemplo 45 o 45,50)";
  if (cents > SCHOOL_MAX_PRICE_CENTS) return "El importe no puede pasar de 100.000 €";
  if (cents < paidCents) return `Ya lleva cobrados ${formatAmountCents(paidCents)}: el importe no puede ser menor`;
  return null;
}

/**
 * Cambiar el importe o la nota de una cuota abierta (un descuento puntual, un mes
 * a medias). Recepción solo cambia la nota: el importe es de quien lleva las
 * cuentas (`canAdjust`, el área «accounts»). El importe no baja de lo ya
 * cobrado, y una cuota antigua cobrada antes de los pagos por partes no cambia
 * de importe sin quitar el cobro.
 */
export function FeeEditDialog({
  clubId,
  fee,
  canAdjust,
  onClose,
}: {
  clubId: string;
  fee: SchoolFee;
  canAdjust: boolean;
  onClose: () => void;
}) {
  const payment = useSchoolPayment(clubId);
  const formId = useId();
  const [amount, setAmount] = useState(centsToFieldText(fee.amountCents));
  const [note, setNote] = useState(fee.note ?? "");
  const [showError, setShowError] = useState(false);
  // Una cuota cobrada antes de los pagos por partes no cambia de importe sin quitar el cobro
  const legacyPaid = fee.payments.length === 0 && fee.paidAt !== null;
  const amountLocked = !canAdjust || legacyPaid;
  const problem = amountLocked ? null : amountProblem(amount, fee.paidCents);

  const save = useMutation({
    mutationFn: () => {
      const cents = eurosToCents(amount);
      if (cents === null) throw new Error("Escribe un importe válido (por ejemplo 45 o 45,50)");
      return schoolBillingService.fees.update(clubId, fee.id, {
        ...(!amountLocked && cents !== fee.amountCents ? { amountCents: cents } : {}),
        note: note.trim() || null,
      });
    },
    onSuccess: () => {
      payment.refresh();
      toast.success("Cuota guardada");
      onClose();
    },
    onError: (err: unknown) => {
      // Un 409 (la cuota anulada o archivada desde otro aparato): ya no es lo que se veía, se recarga, se dice y se cierra
      if (payment.onConflict(err)) onClose();
      // Cualquier otro (un importe que el back no admite): su mensaje, y la ventana sigue para corregirlo
      else toast.error(schoolMoneyErrorText(err));
    },
  });

  const submit = () => {
    if (problem) {
      setShowError(true);
      return;
    }
    save.mutate();
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Editar cuota"
      description={`${fee.customerName ?? "Alumno"} · ${fee.groupName} · ${monthLabel(fee.month)}`}
      busy={save.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={formId} size="md" loading={save.isPending} loadingLabel="Guardando…">
              Guardar cuota
            </Button>
          }
        />
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <Field
          label="Importe de la cuota"
          error={showError ? problem : null}
          hint={
            legacyPaid
              ? "Está cobrada: quítale el cobro para cambiar el importe."
              : !canAdjust
                ? "El importe lo cambia el propietario o el gestor; tú puedes cambiar la nota."
                : fee.paidCents > 0
                  ? `Ya lleva cobrados ${formatAmountCents(fee.paidCents)}: el importe no puede ser menor.`
                  : undefined
          }
        >
          <MoneyInput
            value={amount}
            onValueChange={(text) => {
              setAmount(text);
              setShowError(false);
            }}
            disabled={save.isPending || amountLocked}
          />
        </Field>
        <Field label="Nota" optional>
          <Input type="text" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={save.isPending} />
        </Field>
      </form>
    </Modal>
  );
}
