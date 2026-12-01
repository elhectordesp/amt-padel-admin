/**
 * Lo cobrado en las inscripciones anuladas de una rueda. Anular una inscripción
 * (o cancelar la rueda) no devuelve nada: el dinero sigue en la caja y quien
 * lleva la rueda decide aparte si se devuelve. Por eso, aunque ya no ocupen
 * plaza, las anuladas con algún cobro se siguen enseñando, con quién pagó, cuánto
 * y cómo, y su dinero se cuenta en «Cobrado».
 */

import { playerShareCents } from "@/lib/utils/payment-methods";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

/** Quien pagó en una inscripción anulada y lo que consta de su pago. */
export interface CancelledPayer {
  player:    PaymentPlayer;
  name:      string;
  /** Lo cobrado, en céntimos. Sin importe registrado, la mitad del precio de la pareja (lo que debía). */
  cents:     number;
  /** El importe no consta en el cobro: `cents` es lo que debía, no lo que se anotó. */
  estimated: boolean;
  /** Null: el cobro se marcó sin método (no pasó por la caja). */
  method:    string | null;
}

/** Los jugadores de la inscripción que pagaron, con lo que consta de su cobro. */
export function cancelledPayers(reg: AdminRegistration): CancelledPayer[] {
  return pairPlayers(reg)
    .filter(({ payment }) => payment.paid)
    .map(({ player, name, payment }) => ({
      player,
      name,
      cents:     payment.paidAmountCents ?? playerShareCents(reg.category.price),
      estimated: payment.paidAmountCents == null,
      method:    payment.paymentMethod ?? null,
    }));
}

/** Las inscripciones anuladas en las que pagó algún jugador, en el orden en que llegan. */
export function cancelledWithPayment(regs: readonly AdminRegistration[]): AdminRegistration[] {
  return regs.filter((r) => r.status === "CANCELLED" && cancelledPayers(r).length > 0);
}

/** Lo cobrado en esas inscripciones anuladas, en euros. */
export function cancelledCollected(regs: readonly AdminRegistration[]): number {
  const cents = regs.reduce((sum, r) => sum + cancelledPayers(r).reduce((s, p) => s + p.cents, 0), 0);
  return cents / 100;
}
