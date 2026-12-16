/**
 * Dorados del dinero de las inscripciones (R3, E1; contrato §4). Cada fila es
 * una entrada (la inscripción, el rol, lo que se hace en la ventana de cobro)
 * y lo que tiene que pasar: lo que ofrece la fila, lo que sale hacia el back,
 * lo que dice el aviso, qué hace cada error. Las filas no saben de botones:
 * una sola columna, la lógica común (no hay dos temas, la pantalla A de torneos
 * se escribe sobre ella en E2).
 *
 * Se escribieron contra el comportamiento de hoy (`pay-pair-modal.tsx` y
 * `payment-modal.tsx`): `registration-payment-request.test.tsx` hace las filas
 * que marcan `today` también en esa ventana y compara lo que manda. Lo que
 * cambia a propósito (el contrato lo dice) lleva `today: false` con su porqué.
 *
 * Hoy es el jueves 17/12/2026. La inscripción es la pareja Ana López (titular)
 * y Bea Ruiz de Femenina 3.ª, a 30 € la pareja (15 € cada una).
 */
import { ApiError } from "@/lib/api";
import type { ClubStaffRole } from "@/lib/club-permissions";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type {
  BizumReceivers, PaidNotice, PayPairBody, RegistrationPaymentErrorKind,
} from "@/lib/utils/registration-payment";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminRegistration, RegistrationStatus } from "@/types";

export const TOURNAMENT_ID = "t1";
export const REGISTRATION_ID = "reg-1";
export const TITULAR_ID = "u-ana";
export const PARTNER_ID = "u-bea";

// ── La entrada ──────────────────────────────────────────────────────────────

export const ROLES: ClubStaffRole[] = ["OWNER", "MANAGER", "TOURNAMENTS", "RECEPTION", "RESULTS", "COACH"];
export const STATUSES: RegistrationStatus[] = ["CONFIRMED", "PENDING", "WAITLIST", "CANCELLED"];
/** Una inscripción de torneo o de liga (la pareja) o de rueda (a veces un suelto, que paga solo). */
export type RegistrationKind = "torneo" | "rueda";
export const KINDS: RegistrationKind[] = ["torneo", "rueda"];

/** Quién ha pagado: nadie, solo Ana (titular), solo Bea (compañera) o las dos. */
export type PaidState = "none" | "titular" | "partner" | "both";
export const PAID_STATES: PaidState[] = ["none", "titular", "partner", "both"];

export interface RegistrationContext {
  status: RegistrationStatus;
  paid:   PaidState;
  /** Lo que vale la pareja, en euros (30 por defecto). */
  price?: number;
  /** Sin compañero: un suelto de una rueda, o la inscripción de quien aún no tiene pareja. */
  solo?:  boolean;
}

const PAID_AT = "2026-12-16T10:00:00.000Z";

/** La inscripción tal y como la da el back en el listado. */
export function registrationFor({ status, paid, price = 30, solo = false }: RegistrationContext): AdminRegistration {
  const titularPaid = paid === "titular" || paid === "both";
  const partnerPaid = !solo && (paid === "partner" || paid === "both");
  return {
    id: REGISTRATION_ID, tournamentId: TOURNAMENT_ID, categoryId: "cat-1",
    userId: TITULAR_ID, partnerId: solo ? null : PARTNER_ID,
    user: { name: "Ana López", email: "ana@x.es" },
    partner: solo ? null : { name: "Bea Ruiz", email: "bea@x.es" },
    category: { gender: "F", level: "3a", price },
    status,
    paid: titularPaid,
    ...(titularPaid ? { paymentMethod: "CASH", paidAt: PAID_AT, paidAmountCents: Math.round((price * 100) / 2) } : {}),
    partnerPayment: solo ? null : partnerPaid
      ? { paid: true, paymentMethod: "BIZUM", bizumPartnerId: "s1", paidAt: PAID_AT, paidAmountCents: Math.round((price * 100) / 2) }
      : { paid: false },
    createdAt: "2026-12-01T10:00:00.000Z",
  };
}

// ── Qué ofrece la fila ──────────────────────────────────────────────────────

export type RegistrationOffer = "collect" | "correct";
const ORDER: RegistrationOffer[] = ["collect", "correct"];

export interface PermissionRow {
  context: RegistrationContext & { role: ClubStaffRole; kind: RegistrationKind };
  /** Lo que ofrece, en el orden «Cobrar», «Corregir cobro»; vacío, nada. */
  offers:  RegistrationOffer[];
}

/**
 * Lo que ofrece la fila a quien puede cobrar, según quién ha pagado. Es igual
 * en confirmada, por confirmar y en espera (el estado solo cambia el aviso al
 * cobrar) y en torneo y en rueda. «Cobrar» sale mientras falte pagar a alguien;
 * «Corregir cobro», mientras alguien haya pagado.
 */
const COLLECTOR_OFFERS: Record<PaidState, RegistrationOffer[]> = {
  none:    ["collect"],
  titular: ["collect", "correct"],
  partner: ["collect", "correct"],
  both:    ["correct"],
};

/**
 * Cobran y corrigen cobros Propietario, Gestor, Torneos y Recepción (caja o
 * torneos en escritura); Resultados y Entrenador, nada. Una cancelada ya no se
 * cobra, pero su cobro se corrige: es lo que deja borrar el torneo o la
 * categoría (409 `TOURNAMENT_HAS_PAYMENTS` / `CATEGORY_HAS_PAYMENTS`).
 */
function offersOf(role: ClubStaffRole, status: RegistrationStatus, paid: PaidState): RegistrationOffer[] {
  if (role === "RESULTS" || role === "COACH") return [];
  const offers = COLLECTOR_OFFERS[paid];
  return status === "CANCELLED" ? offers.filter((offer) => offer !== "collect") : offers;
}

export const PERMISSION_ROWS: PermissionRow[] = ROLES.flatMap((role) =>
  STATUSES.flatMap((status) =>
    PAID_STATES.flatMap((paid) =>
      KINDS.map((kind) => ({
        context: { role, status, paid, kind },
        offers: ORDER.filter((offer) => offersOf(role, status, paid).includes(offer)),
      })),
    ),
  ),
);

export interface ExtraPermissionRow {
  name:     string;
  context:  RegistrationContext & { role: ClubStaffRole; kind: RegistrationKind };
  offers:   RegistrationOffer[];
}

/** Los casos con su porqué que la tabla de arriba no cubre. */
export const EXTRA_PERMISSION_ROWS: ExtraPermissionRow[] = [
  {
    name: "un suelto sin cobrar: se cobra a él solo, y no hay compañero que traspasar",
    context: { role: "OWNER", status: "CONFIRMED", paid: "none", solo: true, kind: "rueda" }, offers: ["collect"],
  },
  {
    name: "un suelto cobrado: solo corregir su cobro",
    context: { role: "OWNER", status: "CONFIRMED", paid: "titular", solo: true, kind: "rueda" }, offers: ["correct"],
  },
  {
    name: "sin compañero en un torneo (invitación sin aceptar) y ya cobrado el titular: solo corregir",
    context: { role: "TOURNAMENTS", status: "PENDING", paid: "titular", solo: true, kind: "torneo" }, offers: ["correct"],
  },
  {
    name: "a 0 € y sin cobrar: se ofrece «Cobrar», es la única forma de confirmarla con «exigir el pago para confirmar»",
    context: { role: "OWNER", status: "PENDING", paid: "none", price: 0, kind: "torneo" }, offers: ["collect"],
  },
  {
    name: "a 0 € y cobrada: solo corregir",
    context: { role: "OWNER", status: "CONFIRMED", paid: "both", price: 0, kind: "torneo" }, offers: ["correct"],
  },
  {
    name: "una cancelada con cobro no se cobra pero se corrige (con el cobro, el torneo o la categoría no se borra: hay que quitarlo)",
    context: { role: "OWNER", status: "CANCELLED", paid: "both", kind: "torneo" }, offers: ["correct"],
  },
  {
    name: "una cancelada con el cobro de uno solo: se corrige ese, y al otro no se le cobra",
    context: { role: "OWNER", status: "CANCELLED", paid: "titular", kind: "torneo" }, offers: ["correct"],
  },
  {
    name: "una cancelada sin cobros no ofrece nada",
    context: { role: "OWNER", status: "CANCELLED", paid: "none", kind: "torneo" }, offers: [],
  },
  {
    name: "Recepción corrige el cobro de una cancelada de una rueda (caja)",
    context: { role: "RECEPTION", status: "CANCELLED", paid: "both", kind: "rueda" }, offers: ["correct"],
  },
  {
    name: "Resultados no corrige el cobro de una cancelada: leer no basta",
    context: { role: "RESULTS", status: "CANCELLED", paid: "both", kind: "torneo" }, offers: [],
  },
];

// ── El cuerpo de «Cobrar pareja» ────────────────────────────────────────────

export interface PayPairRow {
  name:         string;
  registration: RegistrationContext;
  /** En una rueda se cobra por jugador. */
  perPlayer?:   boolean;
  /** El club tiene el módulo Cuentas: un Bizum pregunta a qué móvil llegó. */
  accounts:     boolean;
  action: {
    method:   CounterPaymentMethod;
    /** Los lados marcados para cobrar. */
    players:  PaymentPlayer[];
    /** Lo cobrado a cada lado marcado, en céntimos. */
    amounts:  Partial<Record<PaymentPlayer, number>>;
    /** El móvil del Bizum de cada lado (`s1` es Marta; `null`, el del club). */
    receivers?: BizumReceivers;
    /** «Cobrar igualmente» tras el aviso de una inscripción cancelada. */
    confirmNewPayment?: true;
    /** Los lados cuyo cobro ya se traspasó. */
    skip?: PaymentPlayer[];
  };
  /** Lo que sale hacia `payPair`. */
  body: PayPairBody;
  /**
   * Cómo se hace hoy en `PayPairModal`: sin nada, igual que en la lógica común;
   * `{ conflict }`, pasando por el aviso de un cobro en una cancelada (la
   * primera llamada da 409 por esos lados y se elige traspasar o cobrar
   * igualmente); `false`: hoy no se puede o sale distinto, con el porqué.
   */
  today?: { conflict: { sides: PaymentPlayer[]; choose: "transfer" | "anyway" } } | false;
  why?:   string;
}

const BASE = { titularId: TITULAR_ID, partnerId: PARTNER_ID };
const BOTH: RegistrationContext = { status: "PENDING", paid: "none" };

export const PAY_PAIR_ROWS: PayPairRow[] = [
  {
    name: "los dos en efectivo, con la mitad del precio cada uno",
    registration: BOTH, accounts: false,
    action: { method: "CASH", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1500 } },
    body: { players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, ...BASE },
  },
  {
    name: "solo uno: el otro se desmarca y no se cobra",
    registration: BOTH, accounts: false,
    action: { method: "CARD", players: ["titular"], amounts: { titular: 1500 } },
    body: { players: ["titular"], paymentMethod: "CARD", paidAmountCents: 1500, ...BASE },
  },
  {
    name: "solo la compañera, porque Ana ya había pagado",
    registration: { status: "CONFIRMED", paid: "titular" }, accounts: false,
    action: { method: "TRANSFER", players: ["partner"], amounts: { partner: 1500 } },
    body: { players: ["partner"], paymentMethod: "TRANSFER", paidAmountCents: 1500, ...BASE },
  },
  {
    name: "Bizum con Cuentas: un móvil por jugador, Marta para Ana y el del club para Bea",
    registration: BOTH, accounts: true,
    action: {
      method: "BIZUM", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1500 },
      receivers: { titular: "s1", partner: null },
    },
    body: {
      players: ["titular", "partner"], paymentMethod: "BIZUM", bizumPartnerId: "s1", partnerBizumPartnerId: null,
      paidAmountCents: 1500, ...BASE,
    },
  },
  {
    name: "Bizum sin Cuentas: no pregunta a qué móvil llegó y no manda ninguno",
    registration: BOTH, accounts: false,
    action: { method: "BIZUM", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1500 } },
    body: { players: ["titular", "partner"], paymentMethod: "BIZUM", paidAmountCents: 1500, ...BASE },
  },
  {
    name: "Bizum con Cuentas solo a la compañera: manda su móvil y no el del titular",
    registration: { status: "CONFIRMED", paid: "titular" }, accounts: true,
    action: { method: "BIZUM", players: ["partner"], amounts: { partner: 1500 }, receivers: { partner: "s1" } },
    body: { players: ["partner"], paymentMethod: "BIZUM", partnerBizumPartnerId: "s1", paidAmountCents: 1500, ...BASE },
  },
  {
    name: "el mismo importe editado para los dos (12,50): una sola cifra",
    registration: BOTH, accounts: false,
    action: { method: "CASH", players: ["titular", "partner"], amounts: { titular: 1250, partner: 1250 } },
    body: { players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1250, ...BASE },
  },
  {
    name: "importe editado de uno solo cobrado (10,00 a la compañera)",
    registration: { status: "CONFIRMED", paid: "titular" }, accounts: false,
    action: { method: "CASH", players: ["partner"], amounts: { partner: 1000 } },
    body: { players: ["partner"], paymentMethod: "CASH", paidAmountCents: 1000, ...BASE },
  },
  {
    name: "importes distintos a los dos (15,00 y 10,00): el del titular en `paidAmountCents` y el de la compañera en `partnerPaidAmountCents`, en una sola llamada",
    registration: BOTH, accounts: false,
    action: { method: "CASH", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1000 } },
    body: { players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, partnerPaidAmountCents: 1000, ...BASE },
    today: false,
    why: "Hoy la ventana tiene un solo importe por jugador (D2 del contrato: `partnerPaidAmountCents`).",
  },
  {
    name: "suelto de una rueda: se cobra solo y con el precio por jugador (la mitad del de la pareja)",
    registration: { status: "CONFIRMED", paid: "none", solo: true }, accounts: false, perPlayer: true,
    action: { method: "CASH", players: ["titular"], amounts: { titular: 1500 } },
    body: { players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID },
  },
  {
    name: "precio impar (25 €): 12,50 € cada jugador",
    registration: { status: "PENDING", paid: "none", price: 25 }, accounts: false,
    action: { method: "CASH", players: ["titular", "partner"], amounts: { titular: 1250, partner: 1250 } },
    body: { players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1250, ...BASE },
  },
  {
    name: "«Cobrar igualmente» tras el aviso de un cobro en una cancelada: repite la misma llamada con `confirmNewPayment`",
    registration: BOTH, accounts: false,
    action: {
      method: "CASH", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1500 }, confirmNewPayment: true,
    },
    body: { players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, ...BASE, confirmNewPayment: true },
    today: { conflict: { sides: ["partner"], choose: "anyway" } },
  },
  {
    name: "traspasado el cobro de Bea: se cobra solo a Ana y sin `confirmNewPayment`",
    registration: BOTH, accounts: false,
    action: {
      method: "CASH", players: ["titular", "partner"], amounts: { titular: 1500, partner: 1500 }, skip: ["partner"],
    },
    body: { players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, ...BASE },
    today: { conflict: { sides: ["partner"], choose: "transfer" } },
  },
];

// ── El cuerpo de corregir el cobro de un jugador ────────────────────────────

export interface UpdatePaymentRow {
  name:  string;
  /** Lo que escribe quien corrige. */
  input: {
    player: PaymentPlayer; playerId: string; paid: boolean; method?: string; bizumPartnerId?: string | null;
    amountCents?: number | null; paidAt?: string; note?: string; confirmNewPayment?: boolean;
  };
  /** Lo que sale hacia `updatePayment` (sin las claves vacías: da igual `undefined` que ausente). */
  body: Record<string, unknown>;
}

export const UPDATE_PAYMENT_ROWS: UpdatePaymentRow[] = [
  {
    name: "cobrar a Ana en efectivo con su importe y la fecha de hoy",
    input: { player: "titular", playerId: TITULAR_ID, paid: true, method: "CASH", amountCents: 1500, paidAt: "2026-12-17" },
    body: { paid: true, paymentMethod: "CASH", paidAmountCents: 1500, paidAt: "2026-12-17", player: "titular", playerId: TITULAR_ID },
  },
  {
    name: "quitar el cobro: sin método, importe ni fecha, y la nota se guarda",
    input: {
      player: "partner", playerId: PARTNER_ID, paid: false, method: "BIZUM", amountCents: 1500, paidAt: "2026-12-16",
      note: "  Se equivocó de Bizum  ",
    },
    body: { paid: false, paymentNote: "Se equivocó de Bizum", player: "partner", playerId: PARTNER_ID },
  },
  {
    name: "cambiar a Bizum con Cuentas: manda el móvil elegido (null, el del club)",
    input: { player: "titular", playerId: TITULAR_ID, paid: true, method: "BIZUM", bizumPartnerId: null, amountCents: 1500 },
    body: { paid: true, paymentMethod: "BIZUM", bizumPartnerId: null, paidAmountCents: 1500, player: "titular", playerId: TITULAR_ID },
  },
  {
    name: "cobrar igualmente tras el aviso de un cobro en una cancelada",
    input: { player: "partner", playerId: PARTNER_ID, paid: true, method: "CASH", amountCents: 1500, confirmNewPayment: true },
    body: {
      paid: true, paymentMethod: "CASH", paidAmountCents: 1500, player: "partner", playerId: PARTNER_ID, confirmNewPayment: true,
    },
  },
];

// ── Importes ────────────────────────────────────────────────────────────────

/** Lo que paga cada jugador: la mitad del precio de la pareja, en céntimos (con precio impar, con los 50 céntimos). */
export const SHARE_ROWS: [priceEuros: number, shareCents: number][] = [
  [30, 1500], [25, 1250], [5, 250], [1, 50], [0, 0],
];

export interface TotalsRow {
  name: string;
  perPlayer?: boolean;
  /** Las inscripciones, a 30 €. */
  registrations: RegistrationContext[];
  /** Lo cobrado, lo pendiente y el total, en euros, con las parejas que tienen plaza. */
  totals: { collected: number; pending: number; total: number };
  /** El recuento de las parejas para un texto. */
  summary: string;
}

export const TOTALS_ROWS: TotalsRow[] = [
  {
    name: "la espera y las canceladas no suman, aunque estén cobradas",
    registrations: [
      { status: "CONFIRMED", paid: "both" },
      { status: "CONFIRMED", paid: "titular" },
      { status: "PENDING", paid: "none" },
      { status: "WAITLIST", paid: "both" },
      { status: "CANCELLED", paid: "both" },
    ],
    totals: { collected: 45, pending: 45, total: 90 },
    summary: "3 parejas inscritas (+1 en espera) · 1 cancelada",
  },
  {
    name: "sin inscripciones",
    registrations: [],
    totals: { collected: 0, pending: 0, total: 0 },
    summary: "0 parejas inscritas",
  },
  {
    name: "en una rueda, un suelto debe solo su mitad; en un torneo, la pareja entera",
    perPlayer: true,
    registrations: [{ status: "CONFIRMED", paid: "none", solo: true }, { status: "CONFIRMED", paid: "both" }],
    totals: { collected: 30, pending: 15, total: 45 },
    summary: "2 parejas inscritas",
  },
  {
    name: "en un torneo, sin compañero todavía, la pareja entera queda por cobrar",
    registrations: [{ status: "CONFIRMED", paid: "titular", solo: true }],
    totals: { collected: 15, pending: 15, total: 30 },
    summary: "1 pareja inscrita",
  },
];

// ── Avisos de fin ───────────────────────────────────────────────────────────

export interface NoticeRow {
  name: string;
  /** Lo que respondió `payPair` y cómo estaba la inscripción al cobrar. */
  paid: { confirmed: boolean; status: RegistrationStatus; single?: boolean };
  notice: PaidNotice;
}

export const NOTICE_ROWS: NoticeRow[] = [
  { name: "un pendiente cobrado de los dos queda confirmado", paid: { confirmed: true, status: "PENDING" }, notice: { tone: "success", message: "Cobrado y pareja confirmada" } },
  { name: "un suelto de una rueda no habla de la pareja", paid: { confirmed: true, status: "PENDING", single: true }, notice: { tone: "success", message: "Cobrado y confirmado" } },
  { name: "en la lista de espera se cobra pero no se confirma", paid: { confirmed: false, status: "WAITLIST" }, notice: { tone: "success", message: "Cobrado. Sigue en la lista de espera" } },
  {
    name: "un pendiente que no se confirma (el torneo exige que paguen los dos): atención, no éxito",
    paid: { confirmed: false, status: "PENDING" },
    notice: { tone: "warning", message: "Cobrado, pero la pareja sigue pendiente: este torneo exige que paguen los dos para confirmar" },
  },
  { name: "una ya confirmada, solo cobrada", paid: { confirmed: false, status: "CONFIRMED" }, notice: { tone: "success", message: "Cobrado" } },
];

export interface TransferNoticeRow {
  name: string;
  status: RegistrationStatus;
  notice: PaidNotice;
}

export const TRANSFER_NOTICE_ROWS: TransferNoticeRow[] = [
  { name: "traspasar no confirma: una pendiente sigue pendiente y lo dice", status: "PENDING", notice: { tone: "warning", message: "Cobro traspasado. La inscripción sigue pendiente: confírmala desde su estado" } },
  { name: "una confirmada, solo traspasado", status: "CONFIRMED", notice: { tone: "success", message: "Cobro traspasado" } },
  { name: "una en espera, solo traspasado", status: "WAITLIST", notice: { tone: "success", message: "Cobro traspasado" } },
];

// ── Errores 409/400 ─────────────────────────────────────────────────────────

/** Los cobros que el back dice que ya constan en una inscripción cancelada (el de Bea). */
export const CANCELLED_PAYMENTS = [{
  player: "partner", playerId: PARTNER_ID, playerName: "Bea Ruiz", fromRegistrationId: "reg-old",
  categoryLabel: "Femenina 3.ª", amountCents: 1500, paidAt: PAID_AT, method: "CASH",
}];

export interface ErrorRow {
  name:  string;
  error: () => Error;
  /** Qué clase de error es para el panel. */
  kind:  RegistrationPaymentErrorKind;
  /** Al cobrar con la ventana: si se recarga la lista y qué pasa con la ventana. */
  inDialog: { reloads: boolean; outcome: "rejects" | "prompt" };
}

export const ERROR_ROWS: ErrorRow[] = [
  {
    name: "doble toque o dos aparatos: los indicados ya están pagados (400 PAYMENT_PLAYER_REQUIRED)",
    error: () => new ApiError("Los jugadores indicados ya están pagados", 400, "PAYMENT_PLAYER_REQUIRED"),
    kind: "alreadyPaid", inDialog: { reloads: true, outcome: "rejects" },
  },
  {
    name: "ya pagó en una inscripción cancelada: abre el aviso con traspasar (409 PAYMENT_IN_CANCELLED_REGISTRATION)",
    error: () => new ApiError("Bea Ruiz ya pagó en una inscripción anulada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS }),
    kind: "cancelledPayment", inDialog: { reloads: false, outcome: "prompt" },
  },
  {
    name: "el mismo 409 sin sus cobros (un back que no los manda): un error cualquiera, no un aviso vacío",
    error: () => new ApiError("Ya pagó en una inscripción anulada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION"),
    kind: "other", inDialog: { reloads: false, outcome: "rejects" },
  },
  {
    name: "ya no se puede pasar a ese estado (409 REGISTRATION_INVALID_TRANSITION): cambió entretanto",
    error: () => new ApiError("La inscripción ya no está en ese estado", 409, "REGISTRATION_INVALID_TRANSITION"),
    kind: "changedMeanwhile", inDialog: { reloads: true, outcome: "rejects" },
  },
  {
    name: "le cambiaron la pareja o se la quitaron (400 PARTNER_NOT_FOUND): cambió entretanto",
    error: () => new ApiError("Esta inscripción no tiene pareja asignada", 400, "PARTNER_NOT_FOUND"),
    kind: "changedMeanwhile", inDialog: { reloads: true, outcome: "rejects" },
  },
  {
    name: "ya no existe (404 REGISTRATION_NOT_FOUND): cambió entretanto",
    error: () => new ApiError("Inscripción no encontrada", 404, "REGISTRATION_NOT_FOUND"),
    kind: "changedMeanwhile", inDialog: { reloads: true, outcome: "rejects" },
  },
  {
    name: "al cambiar la pareja, el que se va ya pagó (409 REGISTRATION_PAYMENT_CONFLICT): hay que traspasar su cobro",
    error: () => new ApiError("Bea Ruiz ya pagó: traspasa su cobro o quítalo antes", 409, "REGISTRATION_PAYMENT_CONFLICT"),
    kind: "paymentConflict", inDialog: { reloads: false, outcome: "rejects" },
  },
  {
    name: "sin red (un error sin código): se dice tal cual y no se recarga",
    error: () => new Error("Network Error"),
    kind: "other", inDialog: { reloads: false, outcome: "rejects" },
  },
];

// ── Estados ─────────────────────────────────────────────────────────────────

export interface StatusChipRow {
  status: RegistrationStatus;
  /** Su puesto en la cola, si está en espera. */
  waitPosition?: number;
  chip: { tone: string; label: string };
}

export const STATUS_CHIP_ROWS: StatusChipRow[] = [
  { status: "CONFIRMED", chip: { tone: "success", label: "Confirmada" } },
  { status: "PENDING", chip: { tone: "warning", label: "Por confirmar" } },
  { status: "WAITLIST", waitPosition: 1, chip: { tone: "info", label: "En espera · 1.ª" } },
  { status: "WAITLIST", waitPosition: 3, chip: { tone: "info", label: "En espera · 3.ª" } },
  { status: "WAITLIST", chip: { tone: "info", label: "En espera" } },
  { status: "CANCELLED", chip: { tone: "neutral", label: "Cancelada" } },
];

export interface PlayerChipRow {
  name: string;
  /** El jugador y su cobro (lo que da el back por jugador). */
  player: { name: string; payment: { paid: boolean; paymentMethod?: string | null; paidAmountCents?: number | null } };
  /** Lo que le toca pagar, en céntimos; sin él, no se sabe si falta. */
  shareCents?: number;
  chip: { tone: string; label: string };
}

export const PLAYER_CHIP_ROWS: PlayerChipRow[] = [
  { name: "cobrado por Bizum", player: { name: "Sergio", payment: { paid: true, paymentMethod: "BIZUM", paidAmountCents: 1500 } }, shareCents: 1500, chip: { tone: "success", label: "Sergio · Cobrado (Bizum)" } },
  { name: "cobrado en efectivo", player: { name: "Ana López", payment: { paid: true, paymentMethod: "CASH", paidAmountCents: 1500 } }, shareCents: 1500, chip: { tone: "success", label: "Ana López · Cobrado (Efectivo)" } },
  { name: "cobrado sin método (los datos de cobro se borran a los 6 años)", player: { name: "Ana López", payment: { paid: true, paymentMethod: null } }, shareCents: 1500, chip: { tone: "success", label: "Ana López · Cobrado" } },
  { name: "cobrado más que su mitad", player: { name: "Ana López", payment: { paid: true, paymentMethod: "CASH", paidAmountCents: 2000 } }, shareCents: 1500, chip: { tone: "success", label: "Ana López · Cobrado (Efectivo)" } },
  { name: "cobrado menos que su mitad", player: { name: "Pedro", payment: { paid: true, paymentMethod: "CASH", paidAmountCents: 1000 } }, shareCents: 1500, chip: { tone: "warning", label: "Pedro · Cobrado en parte" } },
  { name: "cobrado sin importe apuntado: no se sabe que falte", player: { name: "Pedro", payment: { paid: true, paymentMethod: "CASH", paidAmountCents: null } }, shareCents: 1500, chip: { tone: "success", label: "Pedro · Cobrado (Efectivo)" } },
  { name: "sin cobrar", player: { name: "Pedro", payment: { paid: false } }, shareCents: 1500, chip: { tone: "warning", label: "Pedro · Sin cobrar" } },
  { name: "sin cobrar y sin saber su mitad", player: { name: "Pedro", payment: { paid: false } }, chip: { tone: "warning", label: "Pedro · Sin cobrar" } },
  { name: "una inscripción de 0 €: no debe nada", player: { name: "Pedro", payment: { paid: false } }, shareCents: 0, chip: { tone: "neutral", label: "Pedro · Gratis" } },
];
