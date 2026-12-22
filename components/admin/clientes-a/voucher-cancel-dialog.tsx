"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Field } from "@/components/ui/field";
import { MoneyInput, Textarea } from "@/components/ui/input";
import type { ClubVoucher } from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import type { useVoucherPayment } from "@/lib/use-voucher-payment";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";
import {
  VOUCHER_REFUND_BLOCK_TEXT,
  checkRefund,
  futureSessionCount,
  proportionalRefundCents,
  type VoucherRefundBlock,
} from "@/lib/utils/voucher";

/** Qué pasa con las sesiones del bono al cancelarlo, dicho tal cual hace el back. `offersRefund`: si se propone devolver dinero. */
function cancelDescription(voucher: ClubVoucher, offersRefund: boolean): string {
  const future = futureSessionCount(voucher);
  const past = voucher.usedSessions - future;
  const what = voucher.kind === "PRIVATE_CLASS" || voucher.kind === "SCHOOL_CLASS" ? "clases" : "reservas";
  const parts: string[] = [];
  if (past > 0)
    parts.push(
      `Las ${past} ${past === 1 ? "sesión ya gastada se queda" : "sesiones ya gastadas se quedan"} (sus ${what} siguen cobradas).`,
    );
  if (future === 1)
    parts.push(
      `${what === "clases" ? "La clase" : "La reserva"} que aún no ha empezado vuelve al bono y queda sin cobrar.`,
    );
  else if (future > 1)
    parts.push(`Las ${future} ${what} que aún no han empezado vuelven al bono y quedan sin cobrar.`);
  const lost = voucher.remainingSessions + future;
  parts.push(
    lost === 0
      ? "No quedan sesiones sin gastar."
      : lost === 1
        ? "La sesión sin gastar se pierde."
        : `Las ${lost} sesiones sin gastar se pierden.`,
  );
  parts.push(
    offersRefund
      ? "La devolución que se propone es proporcional a las sesiones sin gastar; cámbiala si el club decide otra cosa."
      : "",
  );
  return parts.filter(Boolean).join(" ");
}

/**
 * «Cancelar bono» (R2b, E6): devolución manual, sobre `ConfirmModal`. Solo se
 * puede devolver de un bono cobrado y hasta lo que costó; lo ya gastado se
 * queda. Se propone la parte proporcional a las sesiones sin gastar
 * (`proportionalRefundCents`) y el club la cambia a mano. Si el back no admite
 * devolver (bono archivado, o cobrado otro día y sin el área «accounts»:
 * `refundBlock`), no se ofrece: se dice por qué y se cancela sin devolver.
 *
 * **Montarla es abrirla**: se monta con el bono y se desmonta en `onClose`. Si
 * otro aparato ya lo había cancelado o archivado (409), recarga, avisa con el
 * mensaje del back y se cierra.
 */
export function VoucherCancelDialog({
  voucher,
  refundBlock,
  payment,
  onClose,
}: {
  voucher: ClubVoucher;
  /** Por qué no se puede devolver dinero, o `null` si sí (`voucherRefundBlock`). */
  refundBlock: VoucherRefundBlock | null;
  /** El hook de dinero de bonos de quien la abre: cancela con él y avisa con su manera. */
  payment: Pick<ReturnType<typeof useVoucherPayment>, "cancel" | "onError">;
  onClose: () => void;
}) {
  const offersRefund = voucher.paid && refundBlock === null;
  const [refund, setRefund] = useState(offersRefund ? centsToEurosInput(proportionalRefundCents(voucher)) : "");
  const [notes, setNotes] = useState("");
  const checked = checkRefund(refund, voucher.priceCents);
  // Mal escrito o de más: lo dice el propio campo, con su error
  const unreadable = refund.trim() !== "" && eurosToCents(refund) === null;

  const cancel = useMutation({
    mutationFn: () => {
      if (!checked.ok) throw new Error(checked.message);
      return payment.cancel(voucher.id, {
        ...(checked.value > 0 ? { refundAmountCents: checked.value } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
    },
    onSuccess: () => {
      toast.success("Bono cancelado");
      onClose();
    },
    onError: (err: unknown) => {
      payment.onError(err);
      if (isMoneyConflict(err)) onClose();
    },
  });

  return (
    <ConfirmModal
      open
      danger
      title={`Cancelar el bono «${voucher.name}»`}
      description={cancelDescription(voucher, offersRefund)}
      confirmLabel="Cancelar bono"
      cancelLabel="Volver"
      loading={cancel.isPending}
      onClose={onClose}
      onConfirm={() => {
        if (!checked.ok) {
          toast.error(checked.message);
          return;
        }
        cancel.mutate();
      }}
    >
      {offersRefund && (
        <Field label="Importe devuelto (a mano)" error={!checked.ok ? checked.message : undefined}>
          <MoneyInput
            value={refund}
            onValueChange={setRefund}
            aria-invalid={unreadable || !checked.ok ? true : undefined}
            disabled={cancel.isPending}
          />
        </Field>
      )}
      {refundBlock && <p className="text-sm text-muted-foreground">{VOUCHER_REFUND_BLOCK_TEXT[refundBlock]}</p>}
      <Field label="Notas de la cancelación" optional>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} disabled={cancel.isPending} />
      </Field>
    </ConfirmModal>
  );
}
