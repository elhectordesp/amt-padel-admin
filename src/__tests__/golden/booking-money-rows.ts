/**
 * Dorados del dinero de las reservas (R2a, E1; spec §2.9, «La lógica común,
 * antes de pintar dinero»). Cada fila es una entrada (la reserva o su hoja de
 * partes, el rol y si el club tiene Cuentas), una acción y lo que tiene que
 * pasar: lo que sale hacia el back (servicio y argumentos, en orden), lo que se
 * recarga después y lo que dice el aviso.
 *
 * Las filas no saben de botones: un test hace la acción en las pantallas y
 * compara. Lo que mandaban las pantallas de antes de R2a quedó en `calls`,
 * `refresh` y `toasts` de cada fila (E1b cambió las filas que tocan sus guardas,
 * una a una y con su porqué). `dorados-dinero.test.tsx` (E3) hace las mismas
 * filas en la ficha, en la hoja del calendario las que marca `hoja` y en su alta;
 * lo que cambia va en la columna `a` de la fila, con su porqué, y lo que solo
 * tiene el panel nuevo, en `A_ROWS` y `A_CONFLICT_ROWS`. Las filas de la Caja («Sin cobrar»), con su columna `a`,
 * las hace `caja.test.tsx` (R2b E7).
 *
 * Hoy es el miércoles 28/10/2026 a las 11:00 de Madrid. La reserva es la del
 * lunes 2/11 de 18:00 a 19:30 en la Pista 1, de 20,00 €, a nombre de Carlos.
 */
import { CLUB_STAFF_ROLES, type ClubStaffRole } from "@/lib/club-permissions";
import type { ClubPartner } from "@/lib/services/accounts";
import type { BookingPart, BookingPartsView } from "@/lib/services/booking-parts";
import type { SeriesOccurrence, SeriesPreview } from "@/lib/services/booking-series";
import type { Debts } from "@/lib/services/cash";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type { Booking } from "@/types/bookings";

export const NOW = "2026-10-28T10:00:00.000Z";
/**
 * Cuándo apunta el back un cobro hecho «ahora»: no es la hora del reloj de la
 * pantalla (1,5 s después, como pasa con el reloj del servidor). Lo que se deshace
 * es lo que devolvió el back, no la hora que tenga el navegador.
 */
export const BACK_PAID_AT = "2026-10-28T10:00:01.500Z";
export const CLUB_ID = "c1";
export const BOOKING_ID = "b1";
/** El hueco del alta: lunes 2/11 a las 18:00 de Madrid. */
export const SLOT = "2026-11-02T17:00:00.000Z";

// ── La entrada ──────────────────────────────────────────────────────────────

/**
 * Cómo está la reserva: sin cobrar, cobrada hoy, cobrada otro día, cobrada sin
 * fecha (reservas antiguas) o pagada con un bono.
 */
export type BookingState = "pending" | "paidToday" | "paidOtherDay" | "paidNoDate" | "voucher";
/**
 * Su hoja de partes: ninguna, cuatro sin cobrar, o la 1 cobrada (hoy u otro
 * día), a deber o invitada y las demás sin cobrar.
 */
export type PartsState = "none" | "pending" | "paidToday" | "paidOtherDay" | "debt" | "invited";

export interface GoldenContext {
  role:     ClubStaffRole;
  accounts: boolean;
  booking:  BookingState;
  parts:    PartsState;
}

const ctx = (patch: Partial<GoldenContext> = {}): GoldenContext => ({
  role: "OWNER", accounts: true, booking: "pending", parts: "none", ...patch,
});

const PAID_TODAY_AT = "2026-10-28T09:30:00.000Z";
const PAID_OTHER_DAY_AT = "2026-10-27T10:00:00.000Z";

const BASE_BOOKING = {
  id: BOOKING_ID, shortCode: "AMT-XP9W", clubId: CLUB_ID, courtId: "p1", creatorUserId: "staff",
  matchMode: "ADMIN_MANUAL", status: "CONFIRMED", isCompetitive: false,
  startsAt: SLOT, endsAt: "2026-11-02T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] },
  paymentMethod: "PENDING", paidAt: null, paidAmountCents: null, bizumPartnerName: null,
  openMatchSlotsRemaining: null, openMatchMinLspa: null, openMatchMaxLspa: null,
  notes: null, rulesAcceptedAt: null, rulesVersion: null, reminder24hSentAt: null, reminder2hSentAt: null,
  createdAt: "2026-10-28T08:00:00.000Z", updatedAt: "2026-10-28T08:00:00.000Z",
  court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  clubCustomerId: "cc1", clubCustomer: { id: "cc1", name: "Carlos", phone: null },
  participants: [], partsSummary: null, recurringGroupId: null,
};

const PAYMENT_OF: Record<BookingState, Record<string, unknown>> = {
  pending:      {},
  paidToday:    { paymentMethod: "CASH", paidAt: PAID_TODAY_AT, paidAmountCents: 2000 },
  paidOtherDay: { paymentMethod: "CASH", paidAt: PAID_OTHER_DAY_AT, paidAmountCents: 2000 },
  paidNoDate:   { paymentMethod: "CASH", paidAt: null, paidAmountCents: 2000 },
  voucher:      { paymentMethod: "VOUCHER", paidAt: PAID_TODAY_AT, paidAmountCents: 0 },
};

const part = (n: number, patch: Partial<BookingPart> = {}): BookingPart => ({
  id: `p${n}`, position: n, kind: "NORMAL", partPriceId: null, partPriceName: null, priceCents: 500, reason: null,
  status: "PENDING", clubCustomerId: null, customerName: null, label: null, isStudent: false, isMember: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null,
  refundedAt: null, refundAmountCents: null, debtId: null, debtStatus: null, ...patch,
});

/** La 2 ya tiene nombre (Ana): «Debe» no pregunta quién. */
const PENDING_PARTS = [part(1), part(2, { clubCustomerId: "cc2", customerName: "Ana" }), part(3), part(4)];
const paidFirst = (paidAt: string) => [
  part(1, { status: "PAID", paymentMethod: "CASH", paidAt, paidByName: "Gestor" }),
  ...PENDING_PARTS.slice(1),
];
const PARTS_OF: Record<PartsState, BookingPart[]> = {
  none:         [],
  pending:      PENDING_PARTS,
  paidToday:    paidFirst(PAID_TODAY_AT),
  paidOtherDay: paidFirst(PAID_OTHER_DAY_AT),
  debt:         [part(1, { status: "DEBT", clubCustomerId: "cc3", customerName: "Luis", debtId: "d1", debtStatus: "OPEN" }), ...PENDING_PARTS.slice(1)],
  invited:      [part(1, { status: "INVITED", clubCustomerId: "cc3", customerName: "Luis", reason: "Cortesía" }), ...PENDING_PARTS.slice(1)],
};

/** La reserva tal y como la da el back en su ficha. */
export function bookingFor(c: GoldenContext): Booking {
  const parts = PARTS_OF[c.parts];
  const count = (status: BookingPart["status"]) => parts.filter((p) => p.status === status).length;
  return {
    ...BASE_BOOKING,
    ...PAYMENT_OF[c.booking],
    partsSummary: parts.length > 0
      ? { count: parts.length, paid: count("PAID"), pending: count("PENDING"), debt: count("DEBT"), invited: count("INVITED") }
      : null,
  } as unknown as Booking;
}

/** Su hoja de partes, tal y como la da el back. */
export function partsViewFor(c: GoldenContext): BookingPartsView {
  const parts = PARTS_OF[c.parts];
  const cents = (status: BookingPart["status"]) => parts.filter((p) => p.status === status).reduce((s, p) => s + p.priceCents, 0);
  const collected = cents("PAID");
  const partsCents = parts.reduce((s, p) => s + p.priceCents, 0);
  return {
    bookingId: BOOKING_ID, priceCents: 2000, courtType: "DOUBLES", defaultCount: 4, status: "CONFIRMED", startsAt: SLOT,
    parts,
    totals: {
      partsCents, discountCents: 0, collectedCents: collected, pendingCents: cents("PENDING"),
      debtCents: cents("DEBT"), invitedCents: cents("INVITED"), adjustmentCents: parts.length > 0 ? partsCents - 2000 : 0,
    },
    priceOptions: [],
    member: { discountPercent: 10, offered: true },
  };
}

/** Los socios del club: Marta (activa) y uno de baja, que no sale como receptor de un Bizum. */
export const PARTNERS: ClubPartner[] = [
  { id: "s1", name: "Marta", active: true },
  { id: "s2", name: "Antiguo", active: false },
];

/** Los bonos de Carlos que valen para esta reserva. */
export const USABLE_VOUCHERS = [{
  id: "v1", name: "Bono 10", clubId: CLUB_ID, typeId: "t1", clubCustomerId: "cc1", sessions: 10, priceCents: 12000,
  paymentMethod: "CASH", paidAt: "2026-10-01T09:00:00.000Z", cancelledAt: null, refundAmountCents: null,
  cancelNotes: null, soldById: "u1", createdAt: "2026-10-01T09:00:00.000Z", paid: true,
  usedSessions: 3, remainingSessions: 7, status: "ACTIVE", uses: [], expiresAt: null,
}];

/** Los clientes que encuentra el buscador. */
export const CUSTOMERS = [
  { id: "cc1", name: "Hugo", phone: null },
  { id: "cc9", name: "Marta Ruiz", phone: "600" },
];

/** «Sin cobrar» de la Caja: la reserva de Carlos, ya jugada. */
export const CAJA_DEBTS: Debts = {
  people: [{
    key: "cc1", name: "Carlos", userId: null, customerId: "cc1", totalCents: 2000,
    items: [{ source: "BOOKING", refId: BOOKING_ID, concept: "Reserva · Pista 1", date: "2026-10-26T17:00:00.000Z", amountCents: 2000 }],
  }],
  totalCents: 2000,
};

const FREE_DATE: SeriesOccurrence = {
  date: "2026-11-02", startsAt: SLOT, endsAt: "2026-11-02T18:30:00.000Z", status: "FREE",
  courtId: "p1", courtName: "Pista 1", priceCents: 2000, reason: null,
};
/** La vista previa de una fija: una fecha libre. */
export const SERIES_PREVIEW: SeriesPreview = {
  weekday: 1, occurrences: [FREE_DATE], totals: { free: 1, otherCourt: 0, unavailable: 0, priceCents: 2000 },
};

// ── La acción ───────────────────────────────────────────────────────────────

/** A qué móvil llegó un Bizum: un socio por su nombre, o «Club». */
export type Receiver = "Marta" | "Club";

export type GoldenAction =
  /** Cobrar la reserva entera con su importe. */
  | { kind: "collect"; method: CounterPaymentMethod; receiver?: Receiver }
  /** Cobrar la reserva entera con otro importe. */
  | { kind: "collectAmount"; method: CounterPaymentMethod; euros: string; receiver?: Receiver }
  /**
   * Deshacer el cobro de la reserva entera. Con `changedTo`, otro aparato la
   * deja así entre que se abre la confirmación y se confirma: se deshace lo que
   * se veía al abrirla, no lo de ahora.
   */
  | { kind: "undo"; changedTo?: GoldenContext }
  | { kind: "voucherUse"; voucher: string }
  | { kind: "voucherRemove" }
  /** Repartir en partes (o cambiar el reparto si ya las hay). */
  | { kind: "split"; count: number }
  | { kind: "partPay"; part: number; method: "CASH" | "CARD" | "BIZUM"; receiver?: Receiver }
  /** «Todos efectivo» o «Todos tarjeta». */
  | { kind: "partsPayAll"; method: "CASH" | "CARD" }
  /** «Debe»: a quien ya tiene la parte, a un nombre escrito o a un cliente del club. */
  | { kind: "partDebt"; part: number; personName?: string; customer?: string }
  | { kind: "partInvite"; part: number; reason: string }
  /** Deshacer una parte (su cobro, su deuda o su invitación); `changedTo`, como en `undo`. */
  | { kind: "partUndo"; part: number; changedTo?: GoldenContext }
  | { kind: "partRefund"; part: number; euros: string; reason: string }
  | { kind: "partPrice"; part: number; price: "member" | { euros: string; reason: string } }
  /** «Volver a cobrar entera»: quitar las partes. */
  | { kind: "partsWhole" }
  /** «Nueva reserva» en el hueco del lunes a las 18:00. */
  | {
      kind: "create";
      customer?: string;
      open?: { minLspa: string };
      /** `receiver`, solo en A: el alta de antes no preguntaba a qué móvil llegó el Bizum. */
      payNow?: { method: CounterPaymentMethod; euros?: string; receiver?: Receiver };
    }
  /** Una fija: «Ver fechas» y, con `create`, también crearlas. */
  | { kind: "series"; customer: string; create: boolean };

// ── Lo que tiene que pasar ──────────────────────────────────────────────────

/** Una llamada a un servicio: su nombre («bookings.markPaid») y sus argumentos. */
export type ServiceCall = [service: string, ...args: unknown[]];
/** Un aviso; «undo» es el de un cobro con «Deshacer» de A (`toast.undo`). */
export type ToastCall = ["success" | "error" | "info" | "undo", string];

/**
 * La columna `a`: lo que cambia frente a los valores de la fila, con su porqué en
 * la fila. Lo que no dice es igual: la misma petición, la misma recarga y el
 * mismo aviso.
 */
export interface ColumnA {
  calls?:   ServiceCall[];
  refresh?: (readonly unknown[])[];
  stored?:  (readonly unknown[])[];
  toasts?:  ToastCall[];
  /** La fila se hace también en la hoja de la reserva del calendario (E3a), con lo mismo que en la ficha A. */
  hoja?:    true;
}

export interface GoldenRow {
  name:    string;
  /** Dónde se hace hoy: la ficha (con su hoja de partes), la Caja o el alta. La Caja se hace en `caja.test.tsx`. */
  screen:  "ficha" | "caja" | "alta";
  context: GoldenContext;
  action:  GoldenAction;
  /** Lo que sale hacia el back, en orden. */
  calls:   ServiceCall[];
  /** Las consultas que quedan por recargar. */
  refresh: (readonly unknown[])[];
  /** Las que se reescriben con lo que devuelve el back (la hoja de partes). */
  stored?: (readonly unknown[])[];
  /** Lo que dice el aviso. */
  toasts:  ToastCall[];
  /** Lo que cambia en A; sin ella, A hace lo mismo. */
  a?:      ColumnA;
}

const DETAIL = ["bookings", "detail", BOOKING_ID];
const LISTS = ["bookings", "list"];
const CASH = ["club-cash"];
const PARTS = ["booking-parts", CLUB_ID, BOOKING_ID];
const VOUCHERS = ["club-vouchers", CLUB_ID];
const SERIES = ["booking-series", CLUB_ID];
const CAJA = ["club-cash", CLUB_ID];
const REGISTRATIONS = ["registrations"];

const CLOSURES = ["cash-closure"];

/** Lo que recarga cobrar o deshacer en la ficha: la reserva, sus listas, la caja y el cierre de caja. */
const BOOKING_MONEY = [DETAIL, LISTS, CASH, CLOSURES];
const COBRADO: ToastCall[] = [["success", "Cobrado"]];

/**
 * Guarda de cobro (E1b): todo cobro de la reserva entera va «solo si sigue sin
 * cobrar y con el precio que se veía» (20,00 €, también cuando se cobra otro
 * importe). Sin ella, un segundo cobro (otro aparato, un doble toque) pisaba el
 * método del primero en silencio y un cambio de precio no se enteraba.
 */
const UNPAID = { expected: { method: "PENDING", amountCents: 2000 } };
/**
 * E1b: deshacer lleva el cobro que se ve (método, importe y fecha, `null` si
 * no la tiene). Sin él, deshacer desde la ficha cuando otro aparato ya lo había
 * deshecho, o vuelto a cobrar, deshacía ese otro cobro.
 */
const asSeen = (paidAt: string | null) => ({ expected: { method: "CASH", amountCents: 2000, paidAt } });
/** Lo mismo para una parte cobrada en efectivo (A): deshacer partes con guarda (`undo-payments`). */
const partSeen = (partId: string, paidAt: string) => ({ partId, expected: { method: "CASH", amountCents: 500, paidAt } });
/**
 * E1b: «Todos …» y «Cobrar todo» mandan las partes pendientes que se ven. Sin
 * ellas, el back cobraba las que le quedaran, también una que otro aparato
 * acabara de dejar a deber o de cobrar de otra forma.
 */
const SEEN_PENDING = { partIds: ["p1", "p2", "p3", "p4"] };

/**
 * El aviso de un cobro en A (`notifyPaid`, spec §4.18): con «Deshacer», y dice
 * cuánto, cómo y de quién en vez de «Cobrado». La petición y la recarga son las
 * de la fila.
 */
const paidA = (message: string): ColumnA => ({ toasts: [["undo", message]] });

/** Una escritura de la hoja de partes: guarda la hoja que devuelve el back y recarga lo demás. */
const partsWrite = (name: string, context: GoldenContext, action: GoldenAction, call: ServiceCall, a?: ColumnA): GoldenRow => ({
  name, screen: "ficha", context, action, calls: [call], stored: [PARTS], refresh: BOOKING_MONEY, toasts: [], ...(a ? { a } : {}),
});

const WITH_PARTS = ctx({ parts: "pending" });
const PART_PAID = ctx({ parts: "paidToday" });
const NO_ACCOUNTS = ctx({ accounts: false });
const ALTA = ctx();

/** Lo que manda el alta en el hueco del lunes a las 18:00, sin más. */
const CREATE_BASE = { courtId: "p1", startsAt: SLOT, durationMinutes: 90, isCompetitive: false };
const SERIES_PLAN = {
  courtId: "p1", clubCustomerId: "cc1", startDate: "2026-11-02", endDate: "2027-06-30", startTime: "18:00", durationMinutes: 90,
};

export const ROWS: GoldenRow[] = [
  // ── Reserva entera ──
  // Con Cuentas, la hoja de cobro manda solo el método (el back pone el precio);
  // sin Cuentas, la ventana de cobro manda también el importe. Son las dos
  // formas de hoy y no se unifican en R2a (contrato, «Fuera de R2a»). En A,
  // las dos van por la ventana de cobro en línea (`PaymentForm`) y su aviso es
  // el de `paidA`.
  {
    name: "entera con Cuentas, en efectivo: solo el método",
    screen: "ficha", context: ctx(), action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", ...UNPAID }]],
    refresh: [PARTS, ...BOOKING_MONEY], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € en efectivo · Reserva de Carlos"), hoja: true },
  },
  {
    name: "entera con Cuentas, por Bizum a un socio",
    screen: "ficha", context: ctx(), action: { kind: "collect", method: "BIZUM", receiver: "Marta" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", bizumPartnerId: "s1", ...UNPAID }]],
    refresh: [PARTS, ...BOOKING_MONEY], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos"), hoja: true },
  },
  {
    name: "entera con Cuentas, por Bizum al club",
    screen: "ficha", context: ctx(), action: { kind: "collect", method: "BIZUM", receiver: "Club" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", bizumPartnerId: null, ...UNPAID }]],
    refresh: [PARTS, ...BOOKING_MONEY], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € por Bizum al móvil del club · Reserva de Carlos"), hoja: true },
  },
  {
    name: "entera con Cuentas, otro importe con tarjeta",
    screen: "ficha", context: ctx(), action: { kind: "collectAmount", method: "CARD", euros: "15" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CARD", amountCents: 1500, ...UNPAID }]],
    refresh: [PARTS, ...BOOKING_MONEY], toasts: COBRADO,
    a: { ...paidA("Cobrado: 15,00 € con tarjeta · Reserva de Carlos"), hoja: true },
  },
  {
    name: "entera con Cuentas, otro importe por Bizum a un socio",
    screen: "ficha", context: ctx(), action: { kind: "collectAmount", method: "BIZUM", euros: "15", receiver: "Marta" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", amountCents: 1500, bizumPartnerId: "s1", ...UNPAID }]],
    refresh: [PARTS, ...BOOKING_MONEY], toasts: COBRADO,
    a: { ...paidA("Cobrado: 15,00 € por Bizum a Marta · Reserva de Carlos"), hoja: true },
  },
  // Sin Cuentas, A cobra con el mismo `collectWithUndo` que con ellas, que
  // recarga también la hoja de partes: sin partes no hay ninguna en pantalla y
  // no se pide nada al back
  {
    name: "entera sin Cuentas, en efectivo: método e importe",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", amountCents: 2000, ...UNPAID }]],
    refresh: BOOKING_MONEY, toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € en efectivo · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY], hoja: true },
  },
  {
    name: "entera sin Cuentas, por Bizum: no pregunta a qué móvil",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "collect", method: "BIZUM" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", amountCents: 2000, ...UNPAID }]],
    refresh: BOOKING_MONEY, toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € por Bizum · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY], hoja: true },
  },
  {
    name: "entera sin Cuentas, otro importe",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "collectAmount", method: "TRANSFER", euros: "15" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "TRANSFER", amountCents: 1500, ...UNPAID }]],
    refresh: BOOKING_MONEY, toasts: COBRADO,
    a: { ...paidA("Cobrado: 15,00 € por transferencia · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY], hoja: true },
  },
  // Deshacer recarga también la caja (arreglo de E1): antes solo la ficha y las
  // listas, y la Caja enseñaba el cobro deshecho hasta medio minuto
  {
    name: "deshacer el cobro de hoy (propietario)",
    screen: "ficha", context: ctx({ booking: "paidToday" }), action: { kind: "undo" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(PAID_TODAY_AT) }]],
    refresh: BOOKING_MONEY, toasts: [["success", "Cobro deshecho"]],
    a: { hoja: true },
  },
  {
    name: "deshacer el cobro de hoy (recepción)",
    screen: "ficha", context: ctx({ booking: "paidToday", role: "RECEPTION" }), action: { kind: "undo" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(PAID_TODAY_AT) }]],
    refresh: BOOKING_MONEY, toasts: [["success", "Cobro deshecho"]],
  },
  {
    name: "deshacer el cobro de otro día (gestor)",
    screen: "ficha", context: ctx({ booking: "paidOtherDay", role: "MANAGER" }), action: { kind: "undo" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(PAID_OTHER_DAY_AT) }]],
    refresh: BOOKING_MONEY, toasts: [["success", "Cobro deshecho"]],
  },
  // E1b: el cobro sin fecha también va con la guarda, con `paidAt: null`
  {
    name: "deshacer un cobro antiguo, sin fecha (propietario)",
    screen: "ficha", context: ctx({ booking: "paidNoDate" }), action: { kind: "undo" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(null) }]],
    refresh: BOOKING_MONEY, toasts: [["success", "Cobro deshecho"]],
    a: { hoja: true },
  },

  // ── Bono ──
  {
    name: "pagar con bono",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "voucherUse", voucher: "Bono 10" },
    calls: [["vouchers.use", CLUB_ID, BOOKING_ID, "v1"]],
    refresh: [...BOOKING_MONEY, VOUCHERS], toasts: [["success", "Reserva cobrada con bono"]],
    // En A, «Bono» es un método más de la ventana de cobro (en la ficha y en la
    // hoja): su aviso dice de quién, como los demás, y sin «Deshacer» (se quita
    // con «Quitar el bono»)
    a: { toasts: [["success", "Cobrado con bono · Reserva de Carlos"]], hoja: true },
  },
  // Quitar el bono es dejar la reserva pendiente (`PATCH payment`), con el bono que se veía como guarda:
  // sin ella, quitaba el que otro aparato hubiera puesto después
  {
    name: "quitar el bono",
    screen: "ficha", context: ctx({ booking: "voucher" }), action: { kind: "voucherRemove" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", expected: { method: "VOUCHER", amountCents: 0, paidAt: PAID_TODAY_AT } }]],
    refresh: [...BOOKING_MONEY, VOUCHERS],
    toasts: [["success", "Bono quitado: la sesión vuelve al bono y la reserva queda sin cobrar"]],
    a: { hoja: true },
  },

  // ── Partes ──
  partsWrite("repartir en 4", ctx(), { kind: "split", count: 4 }, ["parts.split", CLUB_ID, BOOKING_ID, 4]),
  partsWrite("cambiar el reparto a 3", WITH_PARTS, { kind: "split", count: 3 }, ["parts.split", CLUB_ID, BOOKING_ID, 3]),
  // Cobrar partes, en A: una parte a un toque en su fila, y «Todos …» y
  // «Cobrar todo» son «Cobrar lo que queda» con su método; el aviso, el de `paidA`
  partsWrite(
    "una parte en efectivo", WITH_PARTS, { kind: "partPay", part: 1, method: "CASH" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p1"], method: "CASH" }],
    paidA("Cobrado: 5,00 € en efectivo · Parte 1 · Reserva de Carlos"),
  ),
  partsWrite(
    "una parte con tarjeta", WITH_PARTS, { kind: "partPay", part: 3, method: "CARD" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p3"], method: "CARD" }],
    paidA("Cobrado: 5,00 € con tarjeta · Parte 3 · Reserva de Carlos"),
  ),
  partsWrite(
    "una parte por Bizum a un socio", WITH_PARTS, { kind: "partPay", part: 1, method: "BIZUM", receiver: "Marta" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p1"], method: "BIZUM", bizumPartnerId: "s1" }],
    paidA("Cobrado: 5,00 € por Bizum a Marta · Parte 1 · Reserva de Carlos"),
  ),
  partsWrite(
    "una parte por Bizum al club", WITH_PARTS, { kind: "partPay", part: 1, method: "BIZUM", receiver: "Club" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p1"], method: "BIZUM", bizumPartnerId: null }],
    paidA("Cobrado: 5,00 € por Bizum al móvil del club · Parte 1 · Reserva de Carlos"),
  ),
  partsWrite(
    "«Todos efectivo»", WITH_PARTS, { kind: "partsPayAll", method: "CASH" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "CASH" }],
    { ...paidA("Cobrado: 20,00 € en efectivo · Reserva de Carlos"), hoja: true },
  ),
  partsWrite(
    "«Todos tarjeta»", WITH_PARTS, { kind: "partsPayAll", method: "CARD" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "CARD" }],
    paidA("Cobrado: 20,00 € con tarjeta · Reserva de Carlos"),
  ),
  partsWrite(
    "«Cobrar todo» con partes, por Bizum a un socio", WITH_PARTS, { kind: "collect", method: "BIZUM", receiver: "Marta" },
    ["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "BIZUM", bizumPartnerId: "s1" }],
    { ...paidA("Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos"), hoja: true },
  ),
  partsWrite(
    "a deber, a quien ya tiene la parte", WITH_PARTS, { kind: "partDebt", part: 2 },
    ["parts.debt", CLUB_ID, BOOKING_ID, "p2", {}],
  ),
  partsWrite(
    "a deber, a un nombre escrito", WITH_PARTS, { kind: "partDebt", part: 1, personName: "Pepe" },
    ["parts.debt", CLUB_ID, BOOKING_ID, "p1", { personName: "Pepe" }],
  ),
  partsWrite(
    "a deber, a un cliente del club", WITH_PARTS, { kind: "partDebt", part: 1, customer: "Marta Ruiz" },
    ["parts.debt", CLUB_ID, BOOKING_ID, "p1", { clubCustomerId: "cc9" }],
  ),
  partsWrite(
    "invitar una parte", WITH_PARTS, { kind: "partInvite", part: 1, reason: "Cumpleaños" },
    ["parts.invite", CLUB_ID, BOOKING_ID, "p1", "Cumpleaños"],
  ),
  // Deshacer una parte va siempre con lo que se veía al abrir la confirmación: si
  // otro aparato ya la ha deshecho o cambiado, 409 y no se toca nada. En los dos
  // temas manda el estado (cobrada, a deber, invitada); en A, el cobro de una
  // parte cobrada va, además, con su método, importe y fecha (`undo-payments`)
  partsWrite(
    "deshacer una parte cobrada", PART_PAID, { kind: "partUndo", part: 1 },
    ["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "PAID" }],
    { calls: [["parts.undoPayments", CLUB_ID, BOOKING_ID, [partSeen("p1", PAID_TODAY_AT)]]] },
  ),
  partsWrite(
    "quitar la deuda de una parte", ctx({ parts: "debt" }), { kind: "partUndo", part: 1 },
    ["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "DEBT" }],
  ),
  partsWrite(
    "quitar la invitación de una parte", ctx({ parts: "invited" }), { kind: "partUndo", part: 1 },
    ["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "INVITED" }],
  ),
  partsWrite(
    "devolver parte de una parte", PART_PAID, { kind: "partRefund", part: 1, euros: "3", reason: "Lluvia" },
    ["parts.refund", CLUB_ID, BOOKING_ID, "p1", 300, "Lluvia"],
  ),
  partsWrite(
    "precio de socio", WITH_PARTS, { kind: "partPrice", part: 1, price: "member" },
    ["parts.update", CLUB_ID, BOOKING_ID, "p1", { kind: "MEMBER" }],
  ),
  partsWrite(
    "otro precio, con motivo", WITH_PARTS, { kind: "partPrice", part: 1, price: { euros: "4", reason: "Amigo" } },
    ["parts.update", CLUB_ID, BOOKING_ID, "p1", { kind: "CUSTOM", priceCents: 400, reason: "Amigo" }],
  ),
  partsWrite("volver a cobrar entera", WITH_PARTS, { kind: "partsWhole" }, ["parts.removeAll", CLUB_ID, BOOKING_ID]),

  // ── Caja («Sin cobrar») ──
  {
    name: "Caja, en efectivo",
    screen: "caja", context: ctx(), action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", amountCents: 2000, ...UNPAID }]],
    refresh: [CAJA, LISTS, REGISTRATIONS], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € en efectivo · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY] },
  },
  {
    name: "Caja con Cuentas, por Bizum a un socio",
    screen: "caja", context: ctx(), action: { kind: "collect", method: "BIZUM", receiver: "Marta" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", amountCents: 2000, bizumPartnerId: "s1", ...UNPAID }]],
    refresh: [CAJA, LISTS, REGISTRATIONS], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY] },
  },
  {
    name: "Caja sin Cuentas, por Bizum: no pregunta a qué móvil",
    screen: "caja", context: NO_ACCOUNTS, action: { kind: "collect", method: "BIZUM" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "BIZUM", amountCents: 2000, ...UNPAID }]],
    refresh: [CAJA, LISTS, REGISTRATIONS], toasts: COBRADO,
    a: { ...paidA("Cobrado: 20,00 € por Bizum · Reserva de Carlos"), refresh: [PARTS, ...BOOKING_MONEY] },
  },

  // ── Alta ──
  {
    name: "alta por teléfono con cliente",
    screen: "alta", context: ALTA, action: { kind: "create", customer: "Hugo" },
    calls: [["bookings.create", { ...CREATE_BASE, clubCustomerId: "cc1", matchMode: "ADMIN_MANUAL" }]],
    refresh: [LISTS], toasts: [["success", "Reserva creada"]],
  },
  // Crearla ya cobrada recarga también la caja (arreglo de E1): antes solo las
  // listas, y el cobro tardaba hasta medio minuto en salir en la Caja. Y el
  // cierre de caja, que cuenta ese cobro en lo esperado del día
  {
    name: "alta cobrada ahora en efectivo",
    screen: "alta", context: ALTA, action: { kind: "create", customer: "Hugo", payNow: { method: "CASH" } },
    calls: [["bookings.create", {
      ...CREATE_BASE, clubCustomerId: "cc1", payNow: { method: "CASH", amountCents: 2000 }, matchMode: "ADMIN_MANUAL",
    }]],
    refresh: [LISTS, CASH, CLOSURES], toasts: [["success", "Reserva creada"]],
  },
  {
    // Sin receptor: el Bizum del alta va a «Club». En A, con Cuentas, pregunta a
    // qué móvil llegó (E3-4) y sin elegirlo no crea: lo pide junto al campo. Con
    // el móvil elegido, en `A_ROWS`
    name: "alta cobrada ahora por Bizum: no pregunta a qué móvil",
    screen: "alta", context: ALTA, action: { kind: "create", payNow: { method: "BIZUM" } },
    calls: [["bookings.create", { ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000 }, matchMode: "ADMIN_MANUAL" }]],
    refresh: [LISTS, CASH, CLOSURES], toasts: [["success", "Reserva creada"]],
    a: { calls: [], refresh: [], toasts: [] },
  },
  {
    name: "alta cobrada ahora con otro importe",
    screen: "alta", context: ALTA, action: { kind: "create", payNow: { method: "CARD", euros: "15" } },
    calls: [["bookings.create", { ...CREATE_BASE, payNow: { method: "CARD", amountCents: 1500 }, matchMode: "ADMIN_MANUAL" }]],
    refresh: [LISTS, CASH, CLOSURES], toasts: [["success", "Reserva creada"]],
  },
  {
    name: "alta abierta con nivel mínimo",
    screen: "alta", context: ALTA, action: { kind: "create", open: { minLspa: "45" } },
    calls: [["bookings.create", { ...CREATE_BASE, matchMode: "OPEN", openMatchMinLspa: 45 }]],
    refresh: [LISTS], toasts: [["success", "Reserva creada"]],
  },
  {
    name: "fija: vista previa",
    screen: "alta", context: ALTA, action: { kind: "series", customer: "Hugo", create: false },
    calls: [["series.preview", CLUB_ID, SERIES_PLAN]],
    refresh: [], toasts: [],
  },
  {
    name: "fija: vista previa y creación",
    screen: "alta", context: ALTA, action: { kind: "series", customer: "Hugo", create: true },
    calls: [["series.preview", CLUB_ID, SERIES_PLAN], ["series.create", CLUB_ID, SERIES_PLAN]],
    refresh: [LISTS, SERIES], toasts: [["success", "Reserva fija creada: 1 reserva"]],
  },
];

// ── Guarda de cobro: el 409 (E1b) ───────────────────────────────────────────

/** Los dos 409 de la guarda, con el mensaje que manda el back. */
const CHANGED = { code: "PAYMENT_CHANGED", message: "Este cobro ha cambiado desde que lo viste: revisa la reserva" } as const;
const LOCKED = { code: "BOOKING_PARTS_LOCKED", message: "Alguna parte ya no está pendiente: no se ha cobrado ninguna" } as const;
/** Deshacer partes con guarda (A) cuando alguna ya no está como se vio: no se deshace ninguna. */
const PARTS_CHANGED = {
  code: "PAYMENT_CHANGED", message: "Algún cobro ha cambiado desde que lo viste: no se ha deshecho ninguno. Revisa la reserva",
} as const;
/** Deshacer una parte cobrada, a deber o invitada que otro aparato ya ha cobrado, deshecho o cambiado. */
const PART_CHANGED = { code: "PAYMENT_CHANGED", message: "Esta parte ha cambiado desde que la viste: revisa la reserva" } as const;

type Rejection = { service: string; code: "PAYMENT_CHANGED" | "BOOKING_PARTS_LOCKED"; message: string };

/**
 * Otro aparato ha cobrado o deshecho entretanto: la escritura de la fila da
 * 409. No se reescribe nada; se recarga la reserva (y su hoja de partes, o la
 * Caja), sale el mensaje del back y no queda ninguna ventana abierta.
 */
export interface GoldenConflictRow extends GoldenRow {
  /** La escritura que responde 409. */
  rejects: Rejection;
  /** En A, también la escritura que responde 409, si es otra. */
  a?:      ColumnA & { rejects?: Rejection };
}

/** Lo que recarga un 409 en la ficha: la reserva, su hoja de partes, sus listas y la caja. */
const RELOADED = [PARTS, ...BOOKING_MONEY];

export const CONFLICT_ROWS: GoldenConflictRow[] = [
  {
    name: "entera con Cuentas, ya cobrada en otro aparato",
    screen: "ficha", context: ctx(), action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  {
    name: "entera con Cuentas, otro importe, ya cobrada en otro aparato",
    screen: "ficha", context: ctx(), action: { kind: "collectAmount", method: "CARD", euros: "15" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CARD", amountCents: 1500, ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  // El precio cambió entretanto: la guarda lleva el precio que se veía (20,00 €),
  // aunque se cobre otro importe, y el back responde 409 y no cobra
  {
    name: "entera con Cuentas, con el precio cambiado entretanto",
    screen: "ficha", context: ctx(), action: { kind: "collect", method: "CARD" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CARD", ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  {
    name: "entera sin Cuentas, otro importe, con el precio cambiado entretanto",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "collectAmount", method: "CARD", euros: "15" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CARD", amountCents: 1500, ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  {
    name: "entera sin Cuentas, ya cobrada en otro aparato",
    screen: "ficha", context: NO_ACCOUNTS, action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", amountCents: 2000, ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  {
    name: "deshacer un cobro que otro aparato ya ha deshecho o cambiado",
    screen: "ficha", context: ctx({ booking: "paidToday" }), action: { kind: "undo" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(PAID_TODAY_AT) }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  {
    name: "una parte que otro aparato ya ha cobrado",
    screen: "ficha", context: WITH_PARTS, action: { kind: "partPay", part: 1, method: "CASH" },
    calls: [["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p1"], method: "CASH" }]],
    rejects: { service: "parts.pay", ...LOCKED },
    refresh: RELOADED, toasts: [["error", LOCKED.message]],
  },
  {
    name: "«Todos efectivo» con alguna parte ya cobrada en otro aparato",
    screen: "ficha", context: WITH_PARTS, action: { kind: "partsPayAll", method: "CASH" },
    calls: [["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "CASH" }]],
    rejects: { service: "parts.pay", ...LOCKED },
    refresh: RELOADED, toasts: [["error", LOCKED.message]],
    a: { hoja: true },
  },
  // Los dos temas mandan el estado que se veía y el back lo para si ya es otro; A,
  // además, manda el cobro (método, importe y fecha) de una parte cobrada
  {
    name: "deshacer una parte cobrada que otro aparato ya ha deshecho",
    screen: "ficha", context: PART_PAID, action: { kind: "partUndo", part: 1 },
    calls: [["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "PAID" }]],
    rejects: { service: "parts.undo", ...PART_CHANGED },
    refresh: RELOADED, toasts: [["error", PART_CHANGED.message]],
    a: {
      calls: [["parts.undoPayments", CLUB_ID, BOOKING_ID, [partSeen("p1", PAID_TODAY_AT)]]],
      rejects: { service: "parts.undoPayments", ...PARTS_CHANGED },
      toasts: [["error", PARTS_CHANGED.message]],
    },
  },
  {
    name: "quitar la deuda de una parte que otro aparato ya ha cambiado",
    screen: "ficha", context: ctx({ parts: "debt" }), action: { kind: "partUndo", part: 1 },
    calls: [["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "DEBT" }]],
    rejects: { service: "parts.undo", ...PART_CHANGED },
    refresh: RELOADED, toasts: [["error", PART_CHANGED.message]],
  },
  {
    name: "quitar la invitación de una parte que otro aparato ya ha cambiado",
    screen: "ficha", context: ctx({ parts: "invited" }), action: { kind: "partUndo", part: 1 },
    calls: [["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "INVITED" }]],
    rejects: { service: "parts.undo", ...PART_CHANGED },
    refresh: RELOADED, toasts: [["error", PART_CHANGED.message]],
  },
  // La confirmación se abre con el cobro de las 09:30 y, antes de confirmar, otro
  // aparato lo deja como cobro de otro día: se manda lo que se veía al abrirla
  // (no lo de ahora) y el back, que ya no lo encuentra así, responde 409
  {
    name: "deshacer un cobro con la confirmación abierta mientras otro aparato lo cambia",
    screen: "ficha", context: ctx({ booking: "paidToday" }),
    action: { kind: "undo", changedTo: ctx({ booking: "paidOtherDay" }) },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "PENDING", ...asSeen(PAID_TODAY_AT) }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: RELOADED, toasts: [["error", CHANGED.message]],
    a: { hoja: true },
  },
  // Lo mismo con una parte: se abre con la parte cobrada y, antes de confirmar,
  // otro aparato la deja a deber
  {
    name: "deshacer una parte con la confirmación abierta mientras otro aparato la cambia",
    screen: "ficha", context: PART_PAID, action: { kind: "partUndo", part: 1, changedTo: ctx({ parts: "debt" }) },
    calls: [["parts.undo", CLUB_ID, BOOKING_ID, "p1", { status: "PAID" }]],
    rejects: { service: "parts.undo", ...PART_CHANGED },
    refresh: RELOADED, toasts: [["error", PART_CHANGED.message]],
    a: {
      calls: [["parts.undoPayments", CLUB_ID, BOOKING_ID, [partSeen("p1", PAID_TODAY_AT)]]],
      rejects: { service: "parts.undoPayments", ...PARTS_CHANGED },
      toasts: [["error", PARTS_CHANGED.message]],
    },
  },
  {
    name: "Caja, ya cobrada en otro aparato",
    screen: "caja", context: ctx(), action: { kind: "collect", method: "CASH" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CASH", amountCents: 2000, ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: [CAJA, LISTS, REGISTRATIONS], toasts: [["error", CHANGED.message]],
    a: { refresh: RELOADED },
  },
  {
    name: "Caja, con el precio cambiado entretanto",
    screen: "caja", context: ctx(), action: { kind: "collect", method: "CARD" },
    calls: [["bookings.markPaid", BOOKING_ID, { method: "CARD", amountCents: 2000, ...UNPAID }]],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: [CAJA, LISTS, REGISTRATIONS], toasts: [["error", CHANGED.message]],
    a: { refresh: RELOADED },
  },
];

// ── Solo en A ───────────────────────────────────────────────────────────────

/** Lo que solo tiene el panel nuevo: el «Deshacer» del aviso tras el cobro de `after`. */
export type GoldenAAction = GoldenAction | { kind: "toastUndo"; after: GoldenAction };

export interface GoldenARow extends Omit<GoldenRow, "screen" | "action" | "a"> {
  screen: "ficha" | "alta";
  action: GoldenAAction;
  /** También en la hoja de la reserva del calendario, con lo mismo. */
  hoja?:  true;
}

/**
 * El «Deshacer» del aviso deshace ese cobro y no otro: manda lo que devolvió el
 * back al cobrar (su hora, `BACK_PAID_AT`, no la del reloj de la pantalla), en
 * efectivo.
 */
const PAID_NOW = { method: "CASH", amountCents: 2000, paidAt: BACK_PAID_AT };
const UNDO_REST: ServiceCall = ["parts.undoPayments", CLUB_ID, BOOKING_ID, SEEN_PENDING.partIds.map((id) => partSeen(id, BACK_PAID_AT))];

export const A_ROWS: GoldenARow[] = [
  // Con Cuentas, el Bizum del alta dice a qué móvil llegó, como en la ficha
  {
    name: "alta cobrada ahora por Bizum a un socio",
    screen: "alta", context: ALTA, action: { kind: "create", payNow: { method: "BIZUM", receiver: "Marta" } },
    calls: [["bookings.create", {
      ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: "s1" }, matchMode: "ADMIN_MANUAL",
    }]],
    refresh: [LISTS, CASH, CLOSURES], toasts: [["success", "Reserva creada"]],
  },
  {
    name: "alta cobrada ahora por Bizum al móvil del club",
    screen: "alta", context: ALTA, action: { kind: "create", payNow: { method: "BIZUM", receiver: "Club" } },
    calls: [["bookings.create", {
      ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: null }, matchMode: "ADMIN_MANUAL",
    }]],
    refresh: [LISTS, CASH, CLOSURES], toasts: [["success", "Reserva creada"]],
  },
  // Deshacer recarga lo mismo que cobrar
  {
    name: "«Deshacer» del aviso tras cobrar entera",
    screen: "ficha", hoja: true, context: ctx(), action: { kind: "toastUndo", after: { kind: "collect", method: "CASH" } },
    calls: [
      ["bookings.markPaid", BOOKING_ID, { method: "CASH", ...UNPAID }],
      ["bookings.markPaid", BOOKING_ID, { method: "PENDING", expected: PAID_NOW }],
    ],
    refresh: [...RELOADED, ...RELOADED], toasts: [["undo", "Cobrado: 20,00 € en efectivo · Reserva de Carlos"]],
  },
  // También tras cobrar otro importe o por Bizum: se deshace ese cobro, con su
  // importe y, en el Bizum, el móvil al que llegó
  {
    name: "«Deshacer» del aviso tras cobrar otro importe",
    screen: "ficha", hoja: true, context: ctx(),
    action: { kind: "toastUndo", after: { kind: "collectAmount", method: "CARD", euros: "15" } },
    calls: [
      ["bookings.markPaid", BOOKING_ID, { method: "CARD", amountCents: 1500, ...UNPAID }],
      ["bookings.markPaid", BOOKING_ID, { method: "PENDING", expected: { method: "CARD", amountCents: 1500, paidAt: BACK_PAID_AT } }],
    ],
    refresh: [...RELOADED, ...RELOADED], toasts: [["undo", "Cobrado: 15,00 € con tarjeta · Reserva de Carlos"]],
  },
  {
    name: "«Deshacer» del aviso tras cobrar por Bizum a un socio",
    screen: "ficha", hoja: true, context: ctx(),
    action: { kind: "toastUndo", after: { kind: "collect", method: "BIZUM", receiver: "Marta" } },
    calls: [
      ["bookings.markPaid", BOOKING_ID, { method: "BIZUM", bizumPartnerId: "s1", ...UNPAID }],
      [
        "bookings.markPaid", BOOKING_ID,
        { method: "PENDING", expected: { method: "BIZUM", amountCents: 2000, paidAt: BACK_PAID_AT, bizumPartnerId: "s1" } },
      ],
    ],
    refresh: [...RELOADED, ...RELOADED], toasts: [["undo", "Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos"]],
  },
  {
    name: "«Deshacer» del aviso tras cobrar una parte",
    screen: "ficha", context: WITH_PARTS, action: { kind: "toastUndo", after: { kind: "partPay", part: 1, method: "CASH" } },
    calls: [
      ["parts.pay", CLUB_ID, BOOKING_ID, { partIds: ["p1"], method: "CASH" }],
      ["parts.undoPayments", CLUB_ID, BOOKING_ID, [partSeen("p1", BACK_PAID_AT)]],
    ],
    stored: [PARTS, PARTS], refresh: [...BOOKING_MONEY, ...BOOKING_MONEY],
    toasts: [["undo", "Cobrado: 5,00 € en efectivo · Parte 1 · Reserva de Carlos"]],
  },
  {
    name: "«Deshacer» del aviso tras cobrar lo que queda: todas o ninguna",
    screen: "ficha", hoja: true, context: WITH_PARTS, action: { kind: "toastUndo", after: { kind: "partsPayAll", method: "CASH" } },
    calls: [["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "CASH" }], UNDO_REST],
    stored: [PARTS, PARTS], refresh: [...BOOKING_MONEY, ...BOOKING_MONEY],
    toasts: [["undo", "Cobrado: 20,00 € en efectivo · Reserva de Carlos"]],
  },
];

/**
 * Otro aparato cambia el cobro entre cobrar y tocar «Deshacer» en el aviso: el
 * deshacer da 409 y no toca nada. Se recarga la reserva con su hoja de partes y
 * el «Deshacer» rechaza con el mensaje del back, que es lo que enseña el aviso.
 */
export interface GoldenAConflictRow extends GoldenARow {
  action:  Extract<GoldenAAction, { kind: "toastUndo" }>;
  /** La escritura del «Deshacer» que responde 409. */
  rejects: Rejection;
}

export const A_CONFLICT_ROWS: GoldenAConflictRow[] = [
  {
    name: "«Deshacer» del aviso tras cobrar entera, ya cambiada en otro aparato",
    screen: "ficha", hoja: true, context: ctx(), action: { kind: "toastUndo", after: { kind: "collect", method: "CASH" } },
    calls: [
      ["bookings.markPaid", BOOKING_ID, { method: "CASH", ...UNPAID }],
      ["bookings.markPaid", BOOKING_ID, { method: "PENDING", expected: PAID_NOW }],
    ],
    rejects: { service: "bookings.markPaid", ...CHANGED },
    refresh: [...RELOADED, ...RELOADED], toasts: [["undo", "Cobrado: 20,00 € en efectivo · Reserva de Carlos"]],
  },
  {
    name: "«Deshacer» del aviso tras cobrar lo que queda, con alguna ya cambiada en otro aparato",
    screen: "ficha", hoja: true, context: WITH_PARTS, action: { kind: "toastUndo", after: { kind: "partsPayAll", method: "CASH" } },
    calls: [["parts.pay", CLUB_ID, BOOKING_ID, { ...SEEN_PENDING, method: "CASH" }], UNDO_REST],
    rejects: { service: "parts.undoPayments", ...PARTS_CHANGED },
    stored: [PARTS], refresh: [...BOOKING_MONEY, ...RELOADED],
    toasts: [["undo", "Cobrado: 20,00 € en efectivo · Reserva de Carlos"]],
  },
];

// ── Permisos ────────────────────────────────────────────────────────────────

/** Lo que la ficha ofrece para cobrar una reserva entera. */
export type PaymentOffer =
  | "sheet"          // la hoja de cobro (Cuentas o partes)
  | "collect"        // «Cobrar» con su ventana (sin Cuentas)
  | "voucher"        // «Pagar con bono»
  | "removeVoucher"  // «Quitar el bono»
  | "undo"           // «Deshacer el cobro»
  | "undoLocked";    // «Se cobró otro día: deshacer el cobro es del propietario o el gestor.»

export interface PermissionRow {
  context: GoldenContext;
  offers:  PaymentOffer[];
}

type ByRole = Partial<Record<ClubStaffRole, PaymentOffer[]>>;
/** Propietario, gestor y recepción ven lo mismo; el resto (entrenador, Torneos y Resultados), nada. */
const staff = (offers: PaymentOffer[]): ByRole => ({ OWNER: offers, MANAGER: offers, RECEPTION: offers });

const PERMISSION_TABLE: { booking: BookingState; accounts: boolean; offers: ByRole }[] = [
  { booking: "pending", accounts: true, offers: staff(["sheet", "voucher"]) },
  { booking: "pending", accounts: false, offers: staff(["collect", "voucher"]) },
  { booking: "paidToday", accounts: true, offers: staff(["undo"]) },
  { booking: "paidToday", accounts: false, offers: staff(["undo"]) },
  // Recepción solo deshace cobros de hoy: el de otro día es del área «accounts»
  { booking: "paidOtherDay", accounts: true, offers: { OWNER: ["undo"], MANAGER: ["undo"], RECEPTION: ["undoLocked"] } },
  { booking: "paidOtherDay", accounts: false, offers: { OWNER: ["undo"], MANAGER: ["undo"], RECEPTION: ["undoLocked"] } },
  { booking: "voucher", accounts: true, offers: staff(["removeVoucher"]) },
  { booking: "voucher", accounts: false, offers: staff(["removeVoucher"]) },
];

/** Los 6 roles × Cuentas sí o no × sin cobrar, cobrada hoy, cobrada otro día o con bono. */
export const PERMISSION_ROWS: PermissionRow[] = PERMISSION_TABLE.flatMap((t) =>
  CLUB_STAFF_ROLES.map((role) => ({
    context: ctx({ role, accounts: t.accounts, booking: t.booking }),
    offers: t.offers[role] ?? [],
  })),
);

/** Lo que la hoja de partes ofrece en una parte ya cobrada. */
export type PartOffer = "refund" | "undo";

export interface PartPermissionRow {
  context: GoldenContext;
  /** Lo que ofrece la parte 1, cobrada. */
  offers:  PartOffer[];
}

export const PART_PERMISSION_ROWS: PartPermissionRow[] = [
  { context: ctx({ role: "MANAGER", parts: "paidToday" }), offers: ["refund", "undo"] },
  { context: ctx({ role: "MANAGER", parts: "paidOtherDay" }), offers: ["refund", "undo"] },
  { context: ctx({ role: "RECEPTION", parts: "paidToday" }), offers: ["refund", "undo"] },
  // Devolver o deshacer un cobro de otro día es del área «accounts»
  { context: ctx({ role: "RECEPTION", parts: "paidOtherDay" }), offers: [] },
];
