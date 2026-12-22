/**
 * El pago de una reserva en su detalle. A los 6 años del cobro el back borra
 * sus datos de cobro (RGPD, lo que dice /privacidad): el método llega vacío
 * (null) y no consta.
 */
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import type { BookingPart } from "@/lib/services/booking-parts";
import type { Booking, BookingPaymentMethod, ExpectedBookingPayment } from "@/types/bookings";
import { formatCents } from "@/lib/utils/booking-price";
import { methodLabel } from "@/lib/utils/payment-methods";
import { isBeforeToday } from "@/lib/utils/time-zone";

/**
 * Cómo se cobró, para leer; sin método, que no consta (antes salía «()»).
 * Los métodos son los del catálogo único (lib/utils/payment-methods.ts); las
 * reservas antiguas pueden llevar «En el club» o «Cobrada».
 */
export function paymentMethodLabel(method: BookingPaymentMethod | null): string {
  return method ? methodLabel(method) : "sin datos de cobro";
}

/**
 * Qué puede hacer el club con el pago: marcarla pagada si está pendiente,
 * como no pagada si consta un cobro, o quitarle el bono si se pagó con uno (la
 * sesión vuelve al bono). Sin método, nada: sus datos de cobro se borraron y
 * marcarla los volvería a crear.
 */
export function paymentAction(
  method: BookingPaymentMethod | null,
): "markPaid" | "markUnpaid" | "removeVoucher" | null {
  // Varios: cobrada por partes; se deshace parte a parte
  if (method === null || method === "MIXED") return null;
  if (method === "VOUCHER") return "removeVoucher";
  return method === "PENDING" ? "markPaid" : "markUnpaid";
}

// ── Guarda de cobro (R2a) ──────────────────────────────────────────────────

/**
 * Cobrar una reserva entera solo si sigue sin cobrar y con el precio que ve
 * quien cobra: un segundo cobro (otro aparato, un doble toque) o un precio que
 * otro aparato ha cambiado entretanto dan 409 en vez de cobrar otra cifra. El
 * back compara lo cobrado (`paidAmountCents ?? priceCents`) y una reserva sin
 * cobrar no tiene `paidAmountCents`: es su precio.
 */
export function unpaidExpected(priceCents: number): ExpectedBookingPayment {
  return { method: "PENDING", amountCents: priceCents };
}

/** Lo que se sabe del cobro de una reserva: lo que da su ficha o lo que devuelve el cobro. */
export type BookingPaymentSeen = Pick<Booking, "paymentMethod" | "paidAt" | "paidAmountCents" | "priceCents" | "bizumPartnerId">;

/**
 * El cobro de una reserva tal como se ve, para deshacerlo solo si sigue siendo
 * ése: el método, lo cobrado (como el back: lo apuntado o, sin ello, el precio),
 * cuándo (`null` si no consta: el back la pide siempre) y, si es Bizum y se
 * sabe, a qué móvil llegó. Sin cobrar, «sin cobrar» con su precio. Sin datos de cobro
 * (borrados por antigüedad), nada que comparar: el back ya no deja tocarlo.
 */
export function bookingPaymentExpected(b: BookingPaymentSeen): ExpectedBookingPayment | undefined {
  if (b.paymentMethod === null) return undefined;
  if (b.paymentMethod === "PENDING") return unpaidExpected(b.priceCents);
  return {
    method: b.paymentMethod,
    amountCents: b.paidAmountCents ?? b.priceCents,
    paidAt: b.paidAt,
    ...(b.paymentMethod === "BIZUM" && b.bizumPartnerId !== undefined ? { bizumPartnerId: b.bizumPartnerId } : {}),
  };
}

/**
 * Los 409 de la guarda de cobro: el cobro de la reserva (PAYMENT_CHANGED) o
 * alguna de sus partes (BOOKING_PARTS_LOCKED) ya no está como se veía, porque
 * otro aparato lo ha tocado. Se recarga y se enseña el mensaje del back.
 */
export function isPaymentConflict(err: unknown): boolean {
  const code = (err as { code?: unknown }).code;
  return code === "PAYMENT_CHANGED" || code === "BOOKING_PARTS_LOCKED";
}

/** Lo que puede quien mira, en el club con el que trabaja (`useClubAccess().can`). */
type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/**
 * El `can` de quien aún no se sabe qué puede (`useClubAccess().known` es false): no puede nada. El de
 * verdad lo concede todo mientras tanto y se montaría la hoja de cobro, con sus peticiones (partes, socios
 * del Bizum, bonos), que el back niega con 403 al entrenador y a Torneos.
 */
export const cannotYet: Can = () => false;

/** Qué ofrece la ficha para el cobro de una reserva entera. */
export interface BookingPaymentActions {
  /** La hoja de cobro (`BookingPaymentSection`). */
  sheet:         boolean;
  /** «Cobrar», con su ventana: sin la hoja. */
  collect:       boolean;
  /** «Pagar con bono». */
  voucher:       boolean;
  /** «Quitar el bono». */
  removeVoucher: boolean;
  /** «Deshacer el cobro». */
  undo:          boolean;
  /** Se cobró otro día y quien mira no lleva las cuentas: lo dice en vez de ofrecer deshacerlo. */
  undoLocked:    boolean;
}

/**
 * Qué se puede hacer con el cobro de una reserva entera, según quién mira y el
 * club, en los dos temas. Mover, cancelar y cobrar la reserva son del área
 * «bookings»; pagar con bono es un cobro de caja: el área «cash», como la hoja
 * de cobro (el back lo exige igual). Deshacer un cobro de otro día es del área
 * «accounts»: ya está en una caja que pudo cerrarse.
 *
 * `accountsOn`: el módulo Cuentas, con el que cobrar es la hoja de partes.
 * `timeZone`: la del club, para saber si el cobro es de hoy.
 */
export function bookingPaymentActions(
  b: Pick<Booking, "status" | "paymentMethod" | "partsSummary" | "clubCustomerId" | "paidAt">,
  can: Can,
  { accountsOn, timeZone, now }: { accountsOn: boolean; timeZone: string | null; now: Date },
): BookingPaymentActions {
  const canWrite = can("bookings", "write");
  const canVoucher = can("cash", "write");
  const canAccounts = can("accounts", "write");
  const payment = b.status === "CANCELLED" ? null : paymentAction(b.paymentMethod);
  // Con partes, la reserva se cobra, se deshace y se devuelve parte a parte (el back responde 409 si no)
  const hasParts = b.partsSummary != null;
  // Con el módulo apagado, una reserva que ya tiene partes sigue con su hoja
  const sheet =
    canVoucher && b.status !== "CANCELLED" && (hasParts || (accountsOn && payment === "markPaid"));
  // Sin fecha de cobro no se sabe de qué día es: como de otro día (el back hace lo mismo)
  const paidToday = !!b.paidAt && !isBeforeToday(b.paidAt, timeZone, now);
  const undoLocked = canWrite && payment === "markUnpaid" && !hasParts && !canAccounts && !paidToday;
  return {
    sheet,
    collect: canWrite && payment === "markPaid" && !hasParts && !sheet,
    // Un bono solo paga reservas de su dueño: sin cliente, no hay bono que elegir
    voucher: canVoucher && payment === "markPaid" && !hasParts && !!b.clubCustomerId,
    removeVoucher: canVoucher && payment === "removeVoucher",
    undo: canWrite && payment === "markUnpaid" && !hasParts && !undoLocked,
    undoLocked,
  };
}

/**
 * Qué se puede hacer con el cobro de una parte ya resuelta: devolverlo o
 * deshacerlo. El de hoy, con la caja; el de otro día (o sin fecha), solo con
 * el área «accounts», como en el back.
 */
export function partPaymentActions(
  part: Pick<BookingPart, "paidAt">,
  can: Can,
  { timeZone, now }: { timeZone: string | null; now: Date },
): { refund: boolean; undo: boolean } {
  const allowed = can("accounts", "write") || (!!part.paidAt && !isBeforeToday(part.paidAt, timeZone, now));
  return { refund: allowed, undo: allowed };
}

/**
 * Lo que pasa de verdad al deshacer el cobro de una reserva (el back la deja
 * «Sin cobrar»), y solo lo que es cierto en este club y para este cobro: sin
 * `paidAt` (reservas antiguas) el cobro nunca salió en la caja, el cierre de
 * caja solo existe con «Cuentas» y la cuenta del socio solo se mueve con la
 * tesorería encendida.
 */
export function undoPaymentText(b: Booking, club: { accountsOn: boolean; treasuryOn: boolean }): string {
  const amount = formatCents(b.paidAmountCents ?? b.priceCents);
  const bizum = b.paymentMethod === "BIZUM";
  const how = bizum ? `Bizum · ${b.bizumPartnerName ?? "Club"}` : paymentMethodLabel(b.paymentMethod);
  const parts = [`Cobro de ${amount} (${how}). La reserva vuelve a quedar sin cobrar.`];
  if (b.paidAt) {
    parts.push("Ese cobro deja de salir en la caja del día en que se cobró; no se apunta como una devolución.");
    if (club.accountsOn) parts.push("Si ese día ya estaba cerrado, su cierre saldrá como «Ha cambiado después del cierre».");
  }
  if (bizum && b.bizumPartnerName) {
    parts.push(`Lo recibió ${b.bizumPartnerName} en su Bizum.`);
    if (club.treasuryOn) parts.push("Si ese día no está cuadrado, también sale de su cuenta con el club.");
  }
  parts.push("Podrás volver a cobrarla.");
  return parts.join(" ");
}

/** Lo que pasa al quitar el bono de una reserva: la sesión vuelve al bono y la reserva queda sin cobrar. */
export function removeVoucherText(b: Booking): string {
  return `Reserva de ${formatCents(b.priceCents)} pagada con una sesión de un bono. La sesión vuelve al bono y la reserva queda sin cobrar. El bono no movió dinero, así que la caja no cambia de importe. Podrás volver a cobrarla.`;
}
