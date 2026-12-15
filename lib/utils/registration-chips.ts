/**
 * Los chips de una inscripción en las pantallas A (spec §5.3 y R3): su estado y
 * el cobro de cada jugador. Textos y tonos de la tabla de estados de la spec:
 * «Confirmada», «Por confirmar», «En espera · 1.ª» y «Cancelada»; y «Sergio ·
 * Cobrado (Bizum)», «Pedro · Sin cobrar», «Pedro · Cobrado en parte».
 *
 * No toca `REGISTRATION_STATUS_CONFIG` (`lib/constants.ts`): las pantallas de
 * hoy siguen con «Confirmado / Pendiente / Cancelado» hasta R5. El visor
 * público no lo usa (solo `TOURNAMENT_STATUS_LABEL`), así que cambiar los
 * textos aquí no le llega.
 */
import type { StatusTone } from "@/lib/status";
import { methodLabel, playerShareCents } from "@/lib/utils/payment-methods";
import { pairPlayers } from "@/lib/utils/registration-pairs";
import type { AdminRegistration, PlayerPayment, RegistrationStatus } from "@/types";

export interface RegistrationChip {
  tone:  StatusTone;
  label: string;
}

/**
 * El estado de una inscripción. `waitPosition`: su puesto en la cola de la
 * categoría (1 = la siguiente en subir, `waitlistPositions`); sin él, «En
 * espera» a secas.
 */
export function registrationStatusChip(status: RegistrationStatus, waitPosition?: number): RegistrationChip {
  switch (status) {
    case "CONFIRMED": return { tone: "success", label: "Confirmada" };
    case "PENDING":   return { tone: "warning", label: "Por confirmar" };
    case "WAITLIST":  return { tone: "info", label: waitPosition ? `En espera · ${waitPosition}.ª` : "En espera" };
    case "CANCELLED": return { tone: "neutral", label: "Cancelada" };
  }
}

/**
 * El cobro de un jugador de la pareja, con su nombre: «Sergio · Cobrado
 * (Bizum)», «Pedro · Sin cobrar», «Pedro · Cobrado en parte» (cobró menos que
 * su mitad, `shareCents`). Con 0 € y sin cobro, «Gratis» en tono apagado: no se
 * le debe nada. Sin método (los datos de cobro se borran a los 6 años), solo
 * «Cobrado».
 */
export function playerPaymentChip(
  { name, payment }: { name: string; payment: PlayerPayment },
  shareCents?: number,
): RegistrationChip {
  const who = name.trim();
  if (!payment.paid) {
    return shareCents === 0
      ? { tone: "neutral", label: `${who} · Gratis` }
      : { tone: "warning", label: `${who} · Sin cobrar` };
  }
  const partial = shareCents !== undefined && payment.paidAmountCents != null && payment.paidAmountCents < shareCents;
  if (partial) return { tone: "warning", label: `${who} · Cobrado en parte` };
  return { tone: "success", label: payment.paymentMethod ? `${who} · Cobrado (${methodLabel(payment.paymentMethod)})` : `${who} · Cobrado` };
}

/** Los chips de cobro de una inscripción: uno por jugador (el titular y, si lo hay, el compañero), con su mitad del precio. */
export function registrationPaymentChips(reg: AdminRegistration): RegistrationChip[] {
  const share = playerShareCents(reg.category.price);
  return pairPlayers(reg).map((p) => playerPaymentChip(p, share));
}
