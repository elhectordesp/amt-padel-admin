"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { InlineError, PartnerField, PaymentChoice } from "@/components/admin/cuentas-a/ledger-form-parts";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { formatAmountCents } from "@/lib/format";
import { ledgerService, type LedgerEntry, type LedgerPayment } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isDayKey, paymentOptions } from "@/lib/utils/ledger";

/** Cómo se puede pagar un gasto que estaba pendiente (sin «Pendiente» ni «Sin indicar»). */
const PAY_WAYS: readonly LedgerPayment[] = paymentOptions("EXPENSE", { allowPending: false })
  .map((o) => o.value)
  .filter((p) => p !== "UNKNOWN");

/** «Pagar» un gasto pendiente: cómo se pagó (y qué socio, si fue de su bolsillo) y el día del pago. */
export function LedgerPayDialog({
  clubId, entry, today, onClose, onDone,
}: { clubId: string; entry: LedgerEntry; today: string; onClose: () => void; onDone: () => void }) {
  const baseId = useId();
  const [payment, setPayment] = useState<LedgerPayment>("BANK");
  const [partnerId, setPartnerId] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [touched, setTouched] = useState(false);
  const pay = useMutation({
    mutationFn: () =>
      ledgerService.entries.pay(clubId, entry.id, { payment, partnerId: payment === "PARTNER" ? partnerId : null, paidOn }),
    onSuccess: () => {
      toast.success("Gasto pagado");
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const dateError = isDayKey(paidOn) ? undefined : "Elige un día válido";
  const partnerError = payment === "PARTNER" && !partnerId ? "Elige el socio" : undefined;

  const submit = () => {
    if (pay.isPending) return;
    setTouched(true);
    if (dateError || partnerError) return;
    pay.mutate();
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Pagar: ${entry.concept}`}
      description={`${formatAmountCents(entry.amountCents)} · ${entry.categoryName}`}
      busy={pay.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={pay.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={pay.isPending} loadingLabel="Guardando…" onClick={submit}>
              Marcar como pagado
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <PaymentChoice label="Cómo se pagó" value={payment} onChange={setPayment} payments={PAY_WAYS} />
        {payment === "PARTNER" && (
          <PartnerField clubId={clubId} label="¿Qué socio lo pagó?" value={partnerId} onChange={setPartnerId} error={touched ? partnerError : undefined} />
        )}
        <div>
          <DateField
            label="Día del pago"
            value={paidOn}
            onChange={setPaidOn}
            aria-describedby={touched && dateError ? `${baseId}-fecha-error` : undefined}
          />
          {touched && dateError && <InlineError id={`${baseId}-fecha-error`}>{dateError}</InlineError>}
        </div>
      </form>
    </Modal>
  );
}
