"use client";

import { useRef } from "react";
import { FEES_HREF } from "@/components/admin/escuela-a/fees-model";
import { useSchoolPaySetup, withSchoolFormError } from "@/components/admin/escuela-a/fees-pay-shared";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import { formatCount } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import { toast } from "@/lib/toast";
import { monthLabel, pendingCentsOf } from "@/lib/utils/school-billing";
import type { PayPendingFeesResult, SchoolFee } from "@/types/school-billing";

/**
 * «Cobrar todo lo pendiente del mes» (R4, E2): cobra de una vez las cuotas con
 * algo pendiente del mes, de un grupo o de todos, con un mismo método (y, con
 * Cuentas, un mismo receptor del Bizum). El importe es el total que se ve: no se
 * puede cambiar, porque el back cobra lo pendiente de cada cuota.
 *
 * El número de cuotas, el total y la lista que viaja al back salen de las mismas
 * `fees`: la ventana no recibe cifras sueltas que puedan separarse de lo que se
 * manda. Viajan como guarda (`expectedFees`, cada cuota con lo que le falta, y
 * `expectedTotalCents`, su suma): si al cobrar lo pendiente ya no es
 * exactamente eso (otro aparato ha cobrado, deshecho o generado cuotas, aunque
 * salga la misma suma), el back responde 409 y no cobra nada; `onConflict`
 * recarga y avisa, y la ventana se cierra para volver a abrirla con las cuotas
 * nuevas. Por eso lo cobrado es siempre lo que decía la ventana. El back no
 * devuelve el cobro como tal, así que este aviso no lleva «Deshacer»: cada pago
 * se quita desde su cuota («Ver pagos»).
 *
 * Las `fees` son las de cuando se pulsó el botón, guardadas por quien la monta.
 * No son la lista viva: una recarga con la ventana abierta (al volver a la
 * pestaña, por ejemplo) no puede colar en la guarda una cuota que nadie ha visto.
 *
 * Como las otras ventanas de cobro de la escuela, **montarla es abrirla**:
 *
 * ```tsx
 * <Button onClick={() => setPayingAll(feesWithPending(list))}>Cobrar todo lo pendiente</Button>
 * {payingAll && (
 *   <FeesPayAll clubId={clubId} month="2026-12" groupId={groupId || undefined} groupName="Iniciación"
 *     fees={payingAll} onClose={() => setPayingAll(null)} />
 * )}
 * ```
 */
export function FeesPayAll({
  clubId,
  month,
  groupId,
  groupName,
  fees,
  onClose,
  onDone,
}: {
  clubId: string;
  /** «AAAA-MM». */
  month: string;
  /** Solo las de este grupo; sin él, las de todos. */
  groupId?: string;
  /** El nombre del grupo, para el texto; sin él, «todos los grupos». */
  groupName?: string;
  /** Las cuotas con algo pendiente al pulsar el botón (`feesWithPending`), no la lista viva: son las que se cobran, y de ellas salen el número y el total. */
  fees: readonly SchoolFee[];
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const { payment, partners, methods } = useSchoolPaySetup(clubId);
  const count = fees.length;
  const totalCents = pendingCentsOf(fees);
  // Lo que el back dice que ha cobrado, para el aviso
  const charged = useRef<PayPendingFeesResult | null>(null);
  const scope = groupName ?? "todos los grupos";
  const payers: Payer[] = [
    {
      id: "pending-fees",
      name: `Cuotas pendientes de ${monthLabel(month).toLowerCase()}`,
      amountCents: totalCents,
      selectable: false,
    },
  ];

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar todo lo pendiente"
      concept={`${monthLabel(month)} · ${scope}`}
      notice={{
        tone: "info",
        text: `${formatCount(count, "cuota sin cobrar", "cuotas sin cobrar")}. Se cobran todas con el mismo método: cada una paga lo que le falta.`,
      }}
      payers={payers}
      methods={methods}
      bizumPartners={partners}
      subject={`Cuotas de ${monthLabel(month).toLowerCase()} (${scope})`}
      onSubmit={async (values) => {
        charged.current = null;
        const result = await withSchoolFormError(payment.payPending({ month, groupId, seenFees: fees, values }));
        charged.current = result;
        return {};
      }}
      onSubmitError={(err) => {
        if (!payment.onConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => {
        const result = charged.current;
        if (result && result.paid === 0) toast.info("No quedaba ninguna cuota por cobrar");
        else notifyPaid({ ...outcome, href: FEES_HREF, hrefLabel: "Abrir las cuotas", place: "la lista de cuotas" });
        onDone?.();
      }}
    />
  );
}
