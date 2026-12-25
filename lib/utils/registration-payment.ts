/**
 * El dinero de una inscripción, sin pantalla (R3 E1): qué ofrece su fila para
 * cobrarla, quiénes pagan y cuánto, el cuerpo de «Cobrar pareja» (`payPair`) y
 * del cobro de un solo jugador (`updatePayment`), lo que dice el aviso al
 * terminar y qué hace cada error del back. Es el código de `pay-pair-modal.tsx`
 * y `payment-modal.tsx` movido sin cambiar su resultado, con lo que añade este
 * bloque aparte (el importe distinto por jugador, `partnerPaidAmountCents`).
 * Lo usan las pantallas de torneos y ruedas.
 */
import { ApiError } from "@/lib/api";
import { REGISTRATION_PAYMENT_AREAS, type AccessLevel, type ClubArea } from "@/lib/club-permissions";
import { cancelledPaymentsOf } from "@/lib/utils/cancelled-payment";
import { playerShareCents, type CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { isToday } from "@/lib/utils/time-zone";
import type { AdminRegistration, ExpectedRegistrationPayment, PlayerPayment, RegistrationStatus } from "@/types";

/** Lo que puede quien mira, en el club con el que trabaja (`useClubAccess().can`). */
type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/** Cuándo mira: la zona del CLUB (`null` si aún no se sabe; no la del torneo, que puede ser otra) y el reloj. */
export interface RegistrationClock {
  timeZone: string | null;
  now:      Date;
}

// ── Qué ofrece la fila ──────────────────────────────────────────────────────

/** Lo que la fila de una inscripción ofrece para el dinero; si todo es `false` o vacío, nada. */
export interface RegistrationPaymentActions {
  /** «Cobrar»: a quien aún no ha pagado, con la ventana de cobro. */
  collect:  boolean;
  /** «Corregir cobro»: de algún jugador (`correctPlayers` no está vacío). */
  correct:  boolean;
  /** Los jugadores cuyo cobro apuntado puede cambiar o quitar quien mira: el titular, el compañero, los dos o ninguno. */
  correctPlayers: PaymentPlayer[];
  /** Los que se cobraron otro día (o sin fecha) y quien mira no lleva las cuentas: se dice en vez de ofrecer corregirlo. */
  lockedPlayers:  PaymentPlayer[];
}

/**
 * Qué ofrece la fila de una inscripción para su dinero, según quién mira.
 *
 * - Una cancelada no se cobra, pero su cobro se puede corregir: un torneo o una
 *   categoría con cobros, también en canceladas, no se borra (409
 *   `TOURNAMENT_HAS_PAYMENTS` / `CATEGORY_HAS_PAYMENTS`) y la salida es quitar
 *   esos cobros una vez devuelto el dinero.
 * - Cobrar y corregir el cobro piden escribir en la caja o en los torneos
 *   (`REGISTRATION_PAYMENT_AREAS`, como los dos endpoints del back): lo hace
 *   también Recepción, que no inscribe.
 * - Corregir o quitar un cobro de otro día es de quien lleva las cuentas (área
 *   `accounts`: propietario y gestor), como en el back (`registration-payment-rules.ts`):
 *   ya está en una caja que pudo cerrarse. Sin ella (recepción y Torneos), solo el de
 *   **hoy**, en la zona del club; uno anterior, futuro o sin fecha (no se sabe de qué día
 *   es) no. Se decide por jugador: el titular y el compañero pueden haber pagado días
 *   distintos. Sin la zona del club (aún no se sabe qué día es hoy), no se ofrece,
 *   pero tampoco se dice que sea de otro día (`lockedPlayers` vacío).
 * - «Cobrar» sale mientras a alguno le falte pagar, también con 0 €: con
 *   «exigir el pago para confirmar» el back no da por pagado un 0 € y cobrarlo
 *   es la única forma de confirmar la inscripción. Una en la lista de espera
 *   también se cobra (no se confirma).
 */
export function registrationPaymentActions(reg: AdminRegistration, can: Can, clock: RegistrationClock): RegistrationPaymentActions {
  const canPay = REGISTRATION_PAYMENT_AREAS.some((area) => can(area, "write"));
  const canAccounts = can("accounts", "write");
  const players = pairPlayers(reg);
  const paid = canPay ? players.filter((p) => p.payment.paid) : [];
  const allowed = (p: { payment: PlayerPayment }) => canAccounts || isToday(p.payment.paidAt, clock.timeZone, clock.now);
  const correctPlayers = paid.filter(allowed).map((p) => p.player);
  return {
    collect: reg.status !== "CANCELLED" && canPay && players.some((p) => !p.payment.paid),
    correct: correctPlayers.length > 0,
    correctPlayers,
    lockedPlayers: clock.timeZone ? paid.filter((p) => !allowed(p)).map((p) => p.player) : [],
  };
}

/**
 * Lo que se dice en vez de ofrecer «Corregir cobro» de quien se cobró otro día y quien mira no
 * lleva las cuentas: la misma regla y el mismo tono que en reservas, partes, deudas y bonos.
 */
export function correctLockedText(names: readonly string[]): string {
  return `Se cobró otro día: corregir el cobro de ${names.join(" y ")} es del propietario o el gestor.`;
}

// ── Quiénes pagan y cuánto ──────────────────────────────────────────────────

/** Quien paga en la ventana de cobro de una inscripción: un lado de la pareja que aún no ha pagado. */
export interface RegistrationPayer {
  /** El lado: `titular` o `partner` (es lo que manda `payPair`). */
  id:          PaymentPlayer;
  name:        string;
  /** Lo que paga por defecto: la mitad del precio de la pareja. */
  amountCents: number;
}

/**
 * Los jugadores a los que se puede cobrar: los que aún no han pagado, con la
 * mitad del precio de la categoría (`playerShareCents`) como importe. En una
 * rueda el precio es el mismo de la pareja y cada jugador paga también su
 * mitad; un suelto, solo la suya.
 */
export function registrationPayers(reg: AdminRegistration): RegistrationPayer[] {
  const share = playerShareCents(reg.category.price);
  return pairPlayers(reg)
    .filter((p) => !p.payment.paid)
    .map((p) => ({ id: p.player, name: p.name.trim(), amountCents: share }));
}

// ── El cuerpo de «Cobrar pareja» ────────────────────────────────────────────

/** A qué móvil llegó el Bizum de cada lado (con Cuentas); `null`, al del club. Un lado sin clave no lo pregunta. */
export type BizumReceivers = Partial<Record<PaymentPlayer, string | null>>;

export interface PayPairInput {
  registration: Pick<AdminRegistration, "userId" | "partnerId">;
  /** Los lados marcados para cobrar. */
  players:      readonly PaymentPlayer[];
  method:       CounterPaymentMethod;
  /** Lo cobrado a cada lado marcado, en céntimos. */
  amounts:      Partial<Record<PaymentPlayer, number>>;
  /** Solo con Bizum y el módulo Cuentas. Sin él, no se manda ninguno. */
  receivers?:   BizumReceivers;
  /** «Cobrar igualmente» tras el aviso de un cobro en una inscripción cancelada. */
  confirmNewPayment?: boolean;
  /** Los lados cuyo cobro ya se traspasó: se dejan fuera (con todos los indicados ya pagados, el back responde 400). */
  skip?:        readonly PaymentPlayer[];
}

/** El cuerpo de `registrations.payPair`. */
export interface PayPairBody {
  players:         PaymentPlayer[];
  paymentMethod:   string;
  /** Con un solo importe, el de todos los indicados; con dos distintos, el del titular. */
  paidAmountCents?: number;
  /** El del compañero, solo si es distinto del del titular. */
  partnerPaidAmountCents?: number;
  bizumPartnerId?:        string | null;
  partnerBizumPartnerId?: string | null;
  titularId:       string;
  partnerId?:      string;
  confirmNewPayment?: true;
}

/**
 * El cuerpo de «Cobrar pareja»: los lados que se cobran (los marcados menos los
 * traspasados), el método, el importe, el móvil del Bizum de cada uno si se
 * pregunta y quiénes cree el panel que son el titular y el compañero (si la
 * pareja cambió entretanto, el back da 409).
 *
 * El importe: `paidAmountCents` es el de todos los indicados salvo que cobre a
 * los dos con importes distintos; entonces es el del titular y el del
 * compañero va en `partnerPaidAmountCents`, en la misma llamada.
 */
export function buildPayPairRequest({
  registration, players, method, amounts, receivers, confirmNewPayment, skip = [],
}: PayPairInput): PayPairBody {
  const charged = players.filter((p) => !skip.includes(p));
  // Un lado sin importe cobraría el del otro sin que nadie lo haya escrito
  const missing = charged.find((p) => amounts[p] === undefined);
  if (missing) throw new Error(`Falta el importe ${missing === "titular" ? "del titular" : "del compañero"}`);
  const titularCents = amounts.titular;
  const partnerCents = amounts.partner;
  const askReceivers = method === "BIZUM" && receivers !== undefined;
  const bothDiffer = charged.includes("titular") && charged.includes("partner") && titularCents !== partnerCents;
  const single = charged.includes("titular") ? titularCents : partnerCents;
  return {
    players:       [...charged],
    paymentMethod: method,
    ...(askReceivers && charged.includes("titular") ? { bizumPartnerId: receivers.titular as string | null } : {}),
    ...(askReceivers && charged.includes("partner") ? { partnerBizumPartnerId: receivers.partner as string | null } : {}),
    ...(bothDiffer
      ? { paidAmountCents: titularCents, partnerPaidAmountCents: partnerCents }
      : { paidAmountCents: single }),
    titularId:     registration.userId,
    partnerId:     registration.partnerId ?? undefined,
    ...(confirmNewPayment ? { confirmNewPayment: true as const } : {}),
  };
}

// ── El cuerpo del cobro de un solo jugador («Corregir cobro») ───────────────

/**
 * Cobrar a un jugador solo si sigue sin cobrar: la guarda de «Cobrar» (la Caja) y de cualquier
 * cobro a quien se veía sin pagar. Si otro aparato lo ha cobrado entretanto, el back da 409
 * PAYMENT_CHANGED en vez de pisar el primer cobro.
 */
export const UNPAID_PLAYER_EXPECTED: ExpectedRegistrationPayment = { paid: false };

/**
 * El cobro de un jugador tal como se ve, para corregirlo o quitarlo solo si sigue siendo ése. Va
 * **crudo**, tal como lo da el listado del back, porque es lo que el back compara: el método (ya
 * del catálogo: el listado normaliza el texto libre de las filas antiguas), la fecha (el ISO
 * exacto, `null` si no consta; nunca solo el día), el importe apuntado (`null` si no se apuntó:
 * no se rellena con la mitad del precio, que es lo que pinta la pantalla) y, si el listado lo
 * trae, a qué móvil llegó el Bizum. Sin cobrar, `{ paid: false }`.
 */
export function registrationPaymentExpected(p: PlayerPayment): ExpectedRegistrationPayment {
  if (!p.paid) return UNPAID_PLAYER_EXPECTED;
  return {
    paid: true,
    method: p.paymentMethod ?? null,
    paidAt: p.paidAt ?? null,
    amountCents: p.paidAmountCents ?? null,
    ...(p.bizumPartnerId !== undefined ? { bizumPartnerId: p.bizumPartnerId } : {}),
  };
}

export interface UpdatePaymentInput {
  /** De qué lado de la inscripción es el pago y quién cree el panel que está en él. */
  player:   PaymentPlayer;
  playerId: string;
  /** El cobro de ese jugador tal como se veía (la guarda): `registrationPaymentExpected` o `UNPAID_PLAYER_EXPECTED`. */
  expected: ExpectedRegistrationPayment;
  paid:     boolean;
  method?:  string;
  /** Solo con Bizum y Cuentas, y solo si cambia: sin dato, el back conserva el móvil del Bizum. */
  bizumPartnerId?: string | null;
  amountCents?: number | null;
  /** AAAA-MM-DD, solo si se ha cambiado: sin él, el back conserva el instante del pago. */
  paidAt?:  string;
  note?:    string;
  confirmNewPayment?: boolean;
}

/** El cuerpo de `registrations.updatePayment`. */
export interface UpdatePaymentBody {
  paid:             boolean;
  paymentMethod?:   string;
  bizumPartnerId?:  string | null;
  paidAmountCents?: number;
  paidAt?:          string;
  paymentNote?:     string;
  player:           PaymentPlayer;
  playerId:         string;
  expected:         ExpectedRegistrationPayment;
  confirmNewPayment?: true;
}

/**
 * El cuerpo de corregir el cobro de un jugador: sin cobrar, sin método, importe
 * ni fecha (no los de un pago que se desmarca); la nota se guarda siempre. Siempre
 * con `playerId` y con la guarda `expected`.
 */
export function buildUpdatePaymentRequest({
  player, playerId, expected, paid, method, bizumPartnerId, amountCents, paidAt, note, confirmNewPayment,
}: UpdatePaymentInput): UpdatePaymentBody {
  return {
    paid,
    paymentMethod: (paid && method) || undefined,
    ...(bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
    paidAmountCents: paid && amountCents != null ? amountCents : undefined,
    paidAt:        (paid && paidAt) || undefined,
    paymentNote:   note?.trim() || undefined,
    player,
    playerId,
    expected,
    ...(confirmNewPayment ? { confirmNewPayment: true as const } : {}),
  };
}

// ── Los avisos al terminar ──────────────────────────────────────────────────

export interface PaidNotice {
  tone:    "success" | "warning";
  message: string;
}

/**
 * Lo que dice el aviso tras «Cobrar pareja»: si cobrar confirmó la pareja (un
 * pendiente se confirma al cobrar), si sigue en la lista de espera (se cobra
 * pero no se confirma) o si queda pendiente porque el torneo exige que paguen
 * los dos y falta uno. `single`: un suelto de una rueda, que no habla de «la
 * pareja».
 */
export function paidNotice(
  { confirmed, status, single }: { confirmed: boolean; status: RegistrationStatus; single: boolean },
): PaidNotice {
  if (confirmed) return { tone: "success", message: single ? "Cobrado y confirmado" : "Cobrado y pareja confirmada" };
  if (status === "WAITLIST") return { tone: "success", message: "Cobrado. Sigue en la lista de espera" };
  if (status === "PENDING") {
    return { tone: "warning", message: "Cobrado, pero la pareja sigue pendiente: este torneo exige que paguen los dos para confirmar" };
  }
  return { tone: "success", message: "Cobrado" };
}

/** Lo que dice el aviso cuando todo lo que había que cobrar se resolvió traspasando cobros (el traspaso no confirma la pareja). */
export function transferredNotice(status: RegistrationStatus): PaidNotice {
  return status === "PENDING"
    ? { tone: "warning", message: "Cobro traspasado. La inscripción sigue pendiente: confírmala desde su estado" }
    : { tone: "success", message: "Cobro traspasado" };
}

// ── Los errores del back ────────────────────────────────────────────────────

/**
 * Lo que dice la API cuando la inscripción cambió desde que se abrió la ventana, o el cobro de ese
 * jugador (409 PAYMENT_CHANGED, la guarda de cobro: otro aparato cobró, deshizo o corrigió).
 */
const CHANGED_MEANWHILE = new Set(["REGISTRATION_INVALID_TRANSITION", "PARTNER_NOT_FOUND", "REGISTRATION_NOT_FOUND", "PAYMENT_CHANGED"]);

/**
 * Qué hace el panel con cada error al cobrar o al cambiar la pareja:
 * - `alreadyPaid` (400 PAYMENT_PLAYER_REQUIRED en «Cobrar pareja»): los
 *   jugadores indicados ya estaban pagados (otro aparato, o un doble toque);
 *   no se cobra otra vez, se recarga y se dice.
 * - `cancelledPayment` (409 PAYMENT_IN_CANCELLED_REGISTRATION con sus cobros):
 *   se abre el aviso para traspasar el cobro o cobrar igualmente.
 * - `changedMeanwhile`: la inscripción ya no es la que se veía (pareja
 *   cambiada, sin pareja, borrada) o el cobro de ese jugador ya no es el que se
 *   veía (409 PAYMENT_CHANGED); se recarga y se dice el mensaje del back.
 * - `paymentConflict` (409 REGISTRATION_PAYMENT_CONFLICT): al cambiar la pareja,
 *   el que se va ya pagó y su cobro no se pierde; hay que traspasarlo o quitarlo.
 * - `other`: se dice el mensaje del back, sin más.
 */
export type RegistrationPaymentErrorKind = "alreadyPaid" | "cancelledPayment" | "changedMeanwhile" | "paymentConflict" | "other";

export function registrationPaymentErrorKind(err: unknown): RegistrationPaymentErrorKind {
  if (!(err instanceof ApiError) || !err.code) return "other";
  if (err.code === "PAYMENT_PLAYER_REQUIRED") return "alreadyPaid";
  if (err.code === "PAYMENT_IN_CANCELLED_REGISTRATION") return cancelledPaymentsOf(err) ? "cancelledPayment" : "other";
  if (CHANGED_MEANWHILE.has(err.code)) return "changedMeanwhile";
  if (err.code === "REGISTRATION_PAYMENT_CONFLICT") return "paymentConflict";
  return "other";
}
