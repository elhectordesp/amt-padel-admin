import type { FeeToCollect } from "@/components/admin/escuela-a/fees-model";
import { formatDateShort, formatDateTimeShort } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import type { DebtItem, DebtPerson } from "@/lib/services/cash";
import { AREA_OF } from "@/lib/utils/club-money-actions";
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { UNPAID_PLAYER_EXPECTED } from "@/lib/utils/registration-payment";
import { zonedDayKey } from "@/lib/utils/time-zone";

/** La Caja y su vista de lo que se debe, que es donde enlazan los avisos de cobro. */
export const CAJA_HREF = "/caja";
export const PENDING_HREF = "/caja?vista=sin-cobrar";

/** Las dos vistas de la Caja: lo cobrado en un día y lo que se debe. */
export type CajaView = "dia" | "sin-cobrar";

/** La vista de `?vista=`: «sin-cobrar» o, con cualquier otra cosa, el día. */
export function viewFromParam(value: string | null): CajaView {
  return value === "sin-cobrar" ? "sin-cobrar" : "dia";
}

/** La dirección de la Caja con su vista y su día (`day` nulo: hoy). Sin nada que decir, `/caja`. */
export function cajaHref(view: CajaView, day: string | null): string {
  const params = new URLSearchParams();
  if (day) params.set("dia", day);
  if (view === "sin-cobrar") params.set("vista", view);
  const query = params.toString();
  return query ? `${CAJA_HREF}?${query}` : CAJA_HREF;
}

/** «lun 14 dic» («14 dic 2027» si es de otro año): el día de la caja en una frase. */
export function shortDay(day: string, today: string): string {
  return formatDateShort(`${day}T12:00:00Z`, "UTC", new Date(`${today}T12:00:00Z`));
}

/** La ficha de una reserva, donde se cobra una parte. */
export const bookingPath = (bookingId: string): string => `/mi-club/reservas/bookings/${bookingId}`;

/** La reserva a la que lleva un movimiento: la suya, o la de la parte o la venta que se cobró en ella. */
export function movementBookingId(m: { source: string; refId: string; bookingId?: string }): string | null {
  if (m.source === "BOOKING") return m.refId;
  if ((m.source === "BOOKING_PART" || m.source === "SALE") && m.bookingId) return m.bookingId;
  return null;
}

/** Lo que se cobra de «Sin cobrar», con quién lo debe. */
export interface PendingItem {
  person: DebtPerson;
  item: DebtItem;
}

/** Una línea de «Sin cobrar» se identifica por su origen, su id y, en una inscripción, el lado. */
export const itemKey = (item: DebtItem): string => `${item.source}-${item.refId}-${item.slot ?? ""}`;

type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/**
 * ¿Se cobra esta línea desde aquí y la puede cobrar quien mira? Cada origen se
 * cobra con su área (`AREA_OF`). Una parte de reserva se cobra en la hoja de su
 * reserva, no aquí; una cuota necesita al cliente de la persona y una clase
 * privada, su clase: sin ellos no hay a quién cobrar y el botón no sale.
 */
export function canPayItem(item: DebtItem, person: Pick<DebtPerson, "customerId">, can: Can): boolean {
  if (item.source === "BOOKING_PART") return false;
  if (!can(AREA_OF[item.source], "write")) return false;
  if (item.source === "SCHOOL_FEE") return person.customerId !== null;
  if (item.source === "PRIVATE_CLASS") return !!item.privateClassId;
  return true;
}

/** Las deudas del club de una persona que quien mira puede cobrar de una vez («Cobrar deudas»). */
export function payableClubDebts(person: DebtPerson, can: Can): DebtItem[] {
  return person.items.filter((i) => i.source === "CLUB_DEBT" && can(AREA_OF[i.source], "write"));
}

export const sumCents = (items: readonly Pick<DebtItem, "amountCents">[]): number =>
  items.reduce((sum, i) => sum + i.amountCents, 0);

/** De quién es el cobro, para el aviso: «Reserva de Carlos», «Inscripción de Luis»… */
export function itemSubject(item: DebtItem, personName: string): string {
  switch (item.source) {
    case "BOOKING": return `Reserva de ${personName}`;
    case "REGISTRATION": return `Inscripción de ${personName}`;
    case "VOUCHER": return `Bono de ${personName}`;
    case "SALE": return `Compra de ${personName}`;
    case "CLUB_DEBT": return `Deuda de ${personName}`;
    case "SCHOOL_FEE": return `Cuota de ${personName}`;
    case "PRIVATE_CLASS": return `Clase privada de ${personName}`;
    case "BOOKING_PART": return `Parte de ${personName}`;
  }
}

/**
 * Cobra a un jugador de una inscripción con el método y el importe elegidos
 * (`updatePayment`): el lado de la inscripción al que se debe (`slot`) y su id.
 * Un Bizum lleva a qué móvil llegó si se preguntó (módulo Cuentas).
 * Con la guarda de cobro: solo si ese jugador sigue sin cobrar. Si otro aparato lo ha
 * cobrado entretanto, o es un segundo toque, el back da 409 PAYMENT_CHANGED y no pisa
 * ese cobro; con `confirmNewPayment` también, es un cobro nuevo, no una corrección.
 * `confirmNewPayment`: cobrar aunque ese jugador ya tenga un cobro en una
 * cancelada del torneo (sin él, el back rechaza con
 * PAYMENT_IN_CANCELLED_REGISTRATION); solo se manda cuando se pide.
 */
export function registrationCollectRequest(
  item: DebtItem,
  method: CounterPaymentMethod,
  amountCents: number,
  bizumPartnerId?: string | null,
  confirmNewPayment?: boolean,
) {
  return adminService.registrations.updatePayment(item.refId, {
    paid: true,
    paymentMethod: method,
    paidAmountCents: amountCents,
    ...(method === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
    player: item.slot ?? "titular",
    playerId: item.playerId ?? "",
    expected: UNPAID_PLAYER_EXPECTED,
    ...(confirmNewPayment ? { confirmNewPayment: true } : {}),
  });
}

/**
 * La cuota que se cobra, a partir de su línea de «Sin cobrar»: el mes sale del
 * día 1 de la cuota (en la zona del club) y el grupo, del concepto que escribe
 * el back («Cuota Iniciación · 2026-11»); si no tiene esa forma, el concepto
 * entero. Lo que se debe es lo que falta de la cuota: se cobra entera o una parte.
 */
export function feeOfItem(person: Pick<DebtPerson, "name" | "customerId">, item: DebtItem, timeZone: string): FeeToCollect | null {
  if (!person.customerId) return null;
  const group = /^Cuota (.+) · \d{4}-\d{2}$/.exec(item.concept)?.[1] ?? item.concept;
  return {
    feeId: item.refId,
    clubCustomerId: person.customerId,
    customerName: person.name,
    groupName: group,
    month: zonedDayKey(item.date, timeZone).slice(0, 7),
    pendingCents: item.amountCents,
  };
}

/** Cuándo y qué clase privada es, para la ventana de cobro: «lun 9 nov, 17:00 · Clase privada Pista 2». */
export function privateClassSubtitle(item: Pick<DebtItem, "date" | "concept">, timeZone: string): string {
  return `${formatDateTimeShort(item.date, timeZone)} · ${item.concept}`;
}
