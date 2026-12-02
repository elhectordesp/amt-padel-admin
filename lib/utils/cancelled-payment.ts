import { ApiError } from "@/lib/api";
import { formatCents } from "@/lib/utils/booking-price";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import { formatInTimeZone } from "@/lib/utils/time-zone";

/**
 * Un cobro que un jugador ya tiene en una inscripción ANULADA del mismo torneo
 * y que el back avisa antes de cobrarle otra vez (409
 * PAYMENT_IN_CANCELLED_REGISTRATION, en `details.cancelledPayments`). Se puede
 * traspasar a la inscripción que se cobra o confirmar que es un cobro nuevo.
 */
export interface CancelledPayment {
  /** El lado de la inscripción que se cobra al que corresponde. */
  player:             PaymentPlayer;
  playerId:           string;
  playerName:         string;
  /** La inscripción anulada donde está el cobro. */
  fromRegistrationId: string;
  categoryLabel:      string;
  amountCents:        number | null;
  /** Instante del cobro (ISO). */
  paidAt:             string | null;
  method:             string | null;
}

/**
 * Los cobros en inscripciones anuladas con que el back rechaza un cobro (409
 * PAYMENT_IN_CANCELLED_REGISTRATION); null si el error es otro. Se leen con
 * cuidado: un `details` mal formado no puede dejar el diálogo sin cobros que
 * traspasar (se trataría como un error cualquiera).
 */
export function cancelledPaymentsOf(err: unknown): CancelledPayment[] | null {
  if (!(err instanceof ApiError) || err.code !== "PAYMENT_IN_CANCELLED_REGISTRATION") return null;
  const raw = (err.details as { cancelledPayments?: unknown } | null | undefined)?.cancelledPayments;
  if (!Array.isArray(raw)) return null;
  const payments = raw.filter(isCancelledPayment);
  return payments.length > 0 && payments.length === raw.length ? payments : null;
}

function isCancelledPayment(value: unknown): value is CancelledPayment {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    (p.player === "titular" || p.player === "partner") &&
    typeof p.playerId === "string" &&
    typeof p.playerName === "string" &&
    typeof p.fromRegistrationId === "string" &&
    typeof p.categoryLabel === "string"
  );
}

/** «28/11/2026»: el día del cobro en la zona del torneo. */
export function paymentDayText(paidAt: string | null | undefined, timeZone: string): string {
  return formatInTimeZone(paidAt, timeZone, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** «Ana ya pagó 15,00 € el 28/11/2026 en una inscripción anulada (Masculina 3.ª)». */
export function cancelledPaymentText(p: CancelledPayment, timeZone: string): string {
  const amount = p.amountCents === null ? "" : ` ${formatCents(p.amountCents)}`;
  const day = paymentDayText(p.paidAt, timeZone);
  return `${p.playerName} ya pagó${amount}${day ? ` el ${day}` : ""} en una inscripción anulada (${p.categoryLabel})`;
}
