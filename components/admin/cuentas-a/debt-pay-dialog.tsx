"use client";

import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { counterMethods } from "@/components/admin/reservas-a/booking-money";
import { PersonName } from "@/components/ui/person-name";
import { notifyPaid } from "@/lib/notify-paid";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isMoneyConflict } from "@/lib/utils/money-conflict";

/** Donde se ven las deudas: el aviso del cobro enlaza ahí para deshacerlo a mano si el «Deshacer» falla. */
export const DEBTS_HREF = "/mi-club/cuentas?tab=deudas";

/**
 * Un cobro desde la ventana de cobro: si el back dice que no, la ventana lo
 * enseña con el texto en llano de Cuentas. El 409 de las guardas del dinero
 * (la deuda ya no está abierta) pasa tal cual, con su código: lo atiende
 * `onSubmitError`, que recarga, avisa y cierra, y la ventana no lo pinta.
 */
async function withDebtFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isMoneyConflict(err)) throw err;
    throw new Error(accountsErrorText(err));
  }
}

/**
 * Cobrar deudas del club (R4, E3b): la ventana de cobro de A (`PaymentDialog`)
 * con una sola línea, la suma de las deudas, que no se puede cambiar (el back
 * cobra el importe de cada deuda: para cambiarlo se edita antes la deuda). El
 * método es uno para todas y, con Cuentas, el Bizum pregunta a qué móvil llegó.
 * Tras cobrar, el aviso trae «Deshacer» durante 10 s; si otro aparato ya había
 * cobrado alguna (409), se recarga, se avisa en llano y la ventana se cierra.
 *
 * **Montarla es abrirla**: se monta con las deudas que se cobran y se desmonta
 * en `onClose` (empieza de cero cada vez).
 */
export function DebtPayDialog({
  clubId,
  person,
  detail,
  debts,
  onClose,
  onDone,
}: {
  clubId: string;
  /** A quién se cobra: «Ana». */
  person: string;
  /** Qué se cobra: el concepto de la deuda; sin él, «3 deudas». */
  detail?: string;
  /** Las deudas abiertas que se cobran (id e importe). */
  debts: readonly { id: string; amountCents: number }[];
  /** Al cerrarse, con o sin cobro. */
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const payment = useDebtPayment(clubId);
  const { on, known } = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);
  const totalCents = debts.reduce((sum, d) => sum + d.amountCents, 0);
  const what = detail ?? `${debts.length} ${debts.length === 1 ? "deuda" : "deudas"}`;
  const payers: Payer[] = [
    {
      id: "debts",
      name: person,
      display: <PersonName person={{ name: person }} />,
      amountCents: totalCents,
      selectable: false,
    },
  ];

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar deuda"
      concept={`${person} · ${what}`}
      payers={payers}
      // Hasta saber si el club tiene Cuentas no se ofrece el Bizum: se cobraría sin preguntar a qué móvil llegó
      methods={counterMethods(!known || on, receivers)}
      bizumPartners={on ? receivers : undefined}
      subject={debts.length === 1 ? `Deuda de ${person}` : `${debts.length} deudas de ${person}`}
      onSubmit={(values) => withDebtFormError(payment.pay(debts, values))}
      onSubmitError={(err) => {
        if (!payment.onConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => {
        notifyPaid({ ...outcome, href: DEBTS_HREF, hrefLabel: "Abrir las deudas", place: "la lista de deudas" });
        onDone?.();
      }}
    />
  );
}
