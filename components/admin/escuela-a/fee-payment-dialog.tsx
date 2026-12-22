"use client";

import { FEES_HREF, feeSubject, type FeeToCollect } from "@/components/admin/escuela-a/fees-model";
import { useSchoolPaySetup, withSchoolFormError } from "@/components/admin/escuela-a/fees-pay-shared";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PersonName } from "@/components/ui/person-name";
import { notifyPaid } from "@/lib/notify-paid";
import { monthLabel } from "@/lib/utils/school-billing";

/**
 * Cobrar lo que falta de una cuota de la escuela (R4, E2): la ventana de cobro de
 * A (`PaymentDialog`) con el importe de lo pendiente, que se puede bajar para un
 * cobro parcial pero no subir, y el aviso con «Deshacer» de 10 s. Es autónoma:
 * cobra, avisa, recarga la escuela y la Caja (`invalidateSchoolBilling`) y se
 * cierra sola; quien la monta solo decide cuándo.
 *
 * **Montarla es abrirla**: se monta cuando hay una cuota que cobrar y se
 * desmonta en `onClose` (empieza de cero cada vez). Con una cuota guardada en
 * estado:
 *
 * ```tsx
 * {collecting && (
 *   <FeePaymentDialog
 *     clubId={clubId}
 *     fee={feeToCollect(collecting)}        // o {feeId, clubCustomerId, customerName, groupName, month, pendingCents}
 *     onClose={() => setCollecting(null)}
 *     onDone={() => void refetch()}         // opcional: tras cobrar, además de lo que ya recarga
 *   />
 * )}
 * ```
 *
 * Con el módulo Cuentas, el Bizum pregunta a qué móvil llegó. Si otro aparato la
 * ha cobrado o anulado entretanto, el back da 409 (o 400 si ya no queda nada
 * pendiente): se recarga, se avisa en llano y la ventana se cierra. Si queda algo,
 * pero menos que el importe, se recarga y la ventana se queda abierta con el
 * motivo del back, para bajarlo.
 */
export function FeePaymentDialog({
  clubId,
  fee,
  onClose,
  onDone,
}: {
  clubId: string;
  fee: FeeToCollect;
  /** Al cerrarse, con o sin cobro. */
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const { payment, partners, methods } = useSchoolPaySetup(clubId);
  const who = fee.customerName ?? "Alumno";
  const payers: Payer[] = [
    {
      id: fee.clubCustomerId,
      name: who,
      display: <PersonName person={{ name: who }} />,
      amountCents: fee.pendingCents,
      selectable: false,
    },
  ];

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar cuota"
      concept={`${who} · ${fee.groupName} · ${monthLabel(fee.month)}`}
      payers={payers}
      methods={methods}
      amountsEditable
      bizumPartners={partners}
      subject={feeSubject(fee)}
      onSubmit={(values) =>
        withSchoolFormError(
          payment.collectFees({
            clubCustomerId: fee.clubCustomerId,
            feeIds: [fee.feeId],
            maxCents: fee.pendingCents,
            values,
          }),
        )
      }
      onSubmitError={(err) => {
        if (!payment.onCollectConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => {
        notifyPaid({ ...outcome, href: FEES_HREF, hrefLabel: "Abrir las cuotas", place: "la lista de cuotas" });
        onDone?.();
      }}
    />
  );
}
