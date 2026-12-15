"use client";

import { useRef } from "react";
import { FEES_HREF } from "@/components/admin/escuela-a/fees-model";
import { useSchoolPaySetup, withSchoolFormError } from "@/components/admin/escuela-a/fees-pay-shared";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import { formatAmountCents, formatCount } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import { toast } from "@/lib/toast";
import { monthLabel } from "@/lib/utils/school-billing";
import type { PayPendingFeesResult } from "@/types/school-billing";

/**
 * «Cobrar todo lo pendiente del mes» (R4, E2): cobra de una vez las cuotas con
 * algo pendiente del mes, de un grupo o de todos, con un mismo método (y, con
 * Cuentas, un mismo receptor del Bizum). El importe es el total que se ve: no se
 * puede cambiar, porque el back cobra lo pendiente de cada cuota.
 *
 * El back cobra lo que quede **en ese momento**: si otro aparato ha cobrado
 * alguna cuota entretanto, se cobra menos que lo que decía la ventana, y el
 * aviso dice lo cobrado de verdad. El back no devuelve el cobro como tal, así que
 * este aviso no lleva «Deshacer»: cada pago se quita desde su cuota («Ver
 * pagos»).
 *
 * Como las otras ventanas de cobro de la escuela, **montarla es abrirla**:
 *
 * ```tsx
 * {payingAll && (
 *   <FeesPayAll clubId={clubId} month="2026-12" groupId={groupId || undefined} groupName="Iniciación"
 *     count={totals.pendingCount} totalCents={totals.pendingCents} onClose={() => setPayingAll(false)} />
 * )}
 * ```
 */
export function FeesPayAll({
  clubId,
  month,
  groupId,
  groupName,
  count,
  totalCents,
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
  /** Cuántas cuotas tienen algo pendiente. */
  count: number;
  /** Lo que falta por cobrar de ellas, en céntimos: lo que se ve y lo que se cobra. */
  totalCents: number;
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const { payment, partners, methods } = useSchoolPaySetup(clubId);
  // Lo que el back dice que ha cobrado, para el aviso: puede ser menos que lo que se veía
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
        const result = await withSchoolFormError(payment.payPending({ month, groupId, seenTotalCents: totalCents, values }));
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
        else if (result && result.totalCents !== totalCents) {
          // Otro aparato cobró alguna entretanto: el aviso dice lo que se ha cobrado de verdad
          toast.success(`Cobrado: ${formatAmountCents(result.totalCents)} de ${formatCount(result.paid, "cuota", "cuotas")} · ${scope}`);
        } else notifyPaid({ ...outcome, href: FEES_HREF, hrefLabel: "Abrir las cuotas", place: "la lista de cuotas" });
        onDone?.();
      }}
    />
  );
}
