import { playerShareCents } from "@/lib/utils/payment-methods";
import { pairPlayers, type PairRegistration } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

/**
 * Los cobros de las inscripciones de un torneo, para la mesa. La regla es la
 * de Finanzas del back (collectedByPair): precio por pareja y pago por
 * jugador (decisión del 18-10). El precio de la categoría es el de la pareja
 * y cada jugador paga la mitad; sin compañero, su mitad queda pendiente (la
 * pagará quien entre).
 */

/** Lo cobrado de una pareja y lo que vale, en euros. */
export interface PairAmount {
  paid:  number;
  total: number;
}

/** Lo cobrado, lo pendiente y el total de varias parejas, en euros. */
export interface PaymentTotals {
  collected: number;
  pending:   number;
  total:     number;
}

/**
 * Cómo se cuenta lo que vale una inscripción sin compañero: en un torneo, la
 * pareja entera (su mitad queda pendiente: la pagará quien entre); en una
 * rueda (`perPlayer`), solo la de su jugador, porque se apunta cada jugador y
 * se juntan los sueltos antes de empezar.
 */
export interface AmountOptions {
  perPlayer?: boolean;
}

/** Lo que vale la inscripción (el precio de su categoría) y lo que han pagado sus jugadores. */
export function pairAmount(reg: AdminRegistration, { perPlayer = false }: AmountOptions = {}): PairAmount {
  const players = pairPlayers(reg);
  const share = reg.category.price / 2;
  const paidPlayers = players.filter(({ payment }) => payment.paid).length;
  return { paid: share * paidPlayers, total: perPlayer ? share * players.length : reg.category.price };
}

/**
 * Lo que ya han pagado los jugadores de la inscripción, en céntimos: el importe
 * apuntado en cada cobro o, si no lo lleva, la mitad del precio de la categoría
 * (como `pairAmount`).
 */
export function paidCentsOf(reg: AdminRegistration): number {
  const share = playerShareCents(reg.category.price);
  return pairPlayers(reg)
    .filter(({ payment }) => payment.paid)
    .reduce((sum, { payment }) => sum + (payment.paidAmountCents ?? share), 0);
}

/**
 * Una inscripción gratuita: la categoría vale 0 € y nadie ha pagado nada. No
 * debe nada, así que no está «Sin cobrar»; en cuanto alguien tiene un cobro
 * apuntado deja de serlo y se ve como cualquier otra.
 */
export function isFreeRegistration(reg: AdminRegistration): boolean {
  return reg.category.price === 0 && !pairPlayers(reg).some(({ payment }) => payment.paid);
}

/**
 * Las parejas que la mesa tiene que cobrar: las que tienen plaza (pendientes y
 * confirmadas), como Finanzas. Ni las canceladas ni las de la lista de espera,
 * que quizá nunca entren.
 */
function hasSpot(status: PairRegistration["status"]): boolean {
  return status !== "CANCELLED" && status !== "WAITLIST";
}

/**
 * «Sin cobrar»: una pareja con plaza a la que le falta pagar a alguno de sus
 * jugadores (el titular y, si lo hay, el compañero). La misma regla que
 * «exigir el pago para confirmar» del back.
 */
export function isUnpaidPair(pair: Pick<PairRegistration, "status" | "primary">): boolean {
  return hasSpot(pair.status) && pairPlayers(pair.primary).some(({ payment }) => !payment.paid);
}

/** Lo cobrado, lo pendiente y el total del torneo: las parejas con plaza. */
export function paymentTotals(pairs: Pick<PairRegistration, "status" | "primary">[], options: AmountOptions = {}): PaymentTotals {
  let collected = 0;
  let total = 0;
  for (const pair of pairs) {
    if (!hasSpot(pair.status)) continue;
    const amount = pairAmount(pair.primary, options);
    collected += amount.paid;
    total += amount.total;
  }
  return { collected, pending: total - collected, total };
}

// Como los importes de Finanzas: coma decimal y siempre dos decimales
const EUR = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Un importe en euros para leer: «12,50 €». */
export function formatEuros(euros: number): string {
  return `${EUR.format(euros)} €`;
}
