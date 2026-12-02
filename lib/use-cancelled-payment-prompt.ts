"use client";

import { useState } from "react";
import { cancelledPaymentsOf, type CancelledPayment } from "@/lib/utils/cancelled-payment";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";

/** Lo que el diálogo necesita saber de la operación de cobro rechazada. */
export interface CancelledPaymentContext {
  /** La inscripción que se cobra: el destino de los traspasos. */
  registrationId: string;
  /**
   * Tras traspasar los cobros: seguir con lo que quedaba de la operación.
   * `transferred` son los lados que ya quedan pagados con el traspaso. Un
   * cobro suelto ya está resuelto; «Cobrar pareja» repite con los lados que
   * quedan (o, si no queda ninguno, solo avisa).
   */
  onTransferred: (transferred: PaymentPlayer[]) => void;
  /**
   * «Cobrar igualmente»: repetir la operación original con `confirmNewPayment`.
   * `transferred` son los lados que ya se habían traspasado antes (un traspaso
   * de varios que falló a medias): ya están pagados y no se vuelven a cobrar.
   */
  onChargeAnyway: (transferred: PaymentPlayer[]) => void;
}

export interface CancelledPaymentPromptState extends CancelledPaymentContext {
  payments: CancelledPayment[];
}

/**
 * El diálogo de «Cobro en una inscripción anulada» de una operación de cobro
 * rechazada con 409 PAYMENT_IN_CANCELLED_REGISTRATION (como
 * useGroupsLockedPrompt con GROUPS_LOCKED). Sus botones o traspasan el cobro
 * o repiten ESA operación una sola vez con `confirmNewPayment`.
 */
export function useCancelledPaymentPrompt() {
  const [pending, setPending] = useState<CancelledPaymentPromptState | null>(null);
  return {
    /** El diálogo abierto (null: cerrado). */
    pending,
    /**
     * Si el error es el 409 PAYMENT_IN_CANCELLED_REGISTRATION, abre el diálogo
     * y devuelve true (el error ya está atendido).
     */
    onError: (err: unknown, context: CancelledPaymentContext) => {
      const payments = cancelledPaymentsOf(err);
      if (!payments) return false;
      setPending({ ...context, payments });
      return true;
    },
    close: () => setPending(null),
  };
}
