"use client";

import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { counterMethods } from "@/components/admin/reservas-a/booking-money";
import { notifyPaid } from "@/lib/notify-paid";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isMoneyConflict } from "@/lib/utils/money-conflict";

/**
 * Un cobro desde la ventana de cobro: si el back dice que no, la ventana lo
 * enseña con el texto en llano de Cuentas. El 409 de las guardas del dinero
 * (otro aparato ya movió el cobro) pasa tal cual, con su código: lo atiende
 * `onSubmitError`, que recarga, avisa y cierra, y la ventana no lo pinta.
 */
async function withPayFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isMoneyConflict(err)) throw err;
    throw new Error(accountsErrorText(err));
  }
}

/**
 * Cobrar algo de un cliente desde su ficha (R2b, E6): un bono sin cobrar o sus
 * deudas abiertas. Es la ventana de cobro de A (`PaymentDialog`) con una sola
 * línea de importe fijo (el back cobra el del bono o el de cada deuda: para
 * cambiarlo se edita antes, no al cobrar). El método es uno para todo lo que se
 * cobra y, con Cuentas, el Bizum pregunta a qué móvil llegó.
 *
 * Tras cobrar, el aviso trae «Deshacer» durante 10 s si quien abre la ventana
 * da el `undo` (`pay` lo devuelve); si el aviso llega tarde o falla, enlaza a
 * esta misma ficha, donde se deshace a mano. Si otro aparato ya había movido el
 * cobro (409), `onConflict` recarga y avisa con el mensaje del back y la
 * ventana se cierra.
 *
 * **Montarla es abrirla**: se monta con lo que se cobra y se desmonta en
 * `onClose` (empieza de cero cada vez).
 */
export function CustomerPayDialog({
  clubId,
  customerId,
  title,
  concept,
  payer,
  subject,
  pay,
  onConflict,
  onClose,
}: {
  clubId: string;
  /** La ficha donde se deshace a mano si el aviso falla o llega tarde. */
  customerId: string;
  /** «Cobrar bono», «Cobrar deuda». */
  title: string;
  /** Qué se cobra, debajo del título: «Bono 10 · 120,00 €». */
  concept: string;
  /** La única línea: lo que se cobra, entero (id, nombre para los lectores de pantalla e importe). */
  payer: { id: string; name: string; amountCents: number };
  /** De qué es el cobro, para el aviso: «Deuda de Ana», «Bono 10». */
  subject: string;
  /** El cobro: lo que hace `useVoucherPayment().collect` o `useDebtPayment().pay`. */
  pay: (values: PaymentValues) => Promise<PaymentResult>;
  /** El 409 de las guardas: recarga, avisa y dice `true`. */
  onConflict: (err: unknown) => boolean;
  /** Al cerrarse, con o sin cobro. */
  onClose: () => void;
}) {
  const { on, known } = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title={title}
      concept={concept}
      payers={[{ ...payer, selectable: false }]}
      // Hasta saber si el club tiene Cuentas no se ofrece el Bizum: se cobraría sin preguntar a qué móvil llegó
      methods={counterMethods(!known || on, receivers)}
      bizumPartners={on ? receivers : undefined}
      subject={subject}
      onSubmit={(values) => withPayFormError(pay(values))}
      onSubmitError={(err) => {
        if (!onConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) =>
        notifyPaid({
          ...outcome,
          href: `/mi-club/clientes/${customerId}`,
          hrefLabel: "Abrir la ficha del cliente",
          place: "la ficha del cliente",
        })
      }
    />
  );
}
