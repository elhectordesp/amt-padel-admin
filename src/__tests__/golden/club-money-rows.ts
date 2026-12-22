/**
 * Dorados del dinero común de R2b (E2): las deudas, los bonos, las ventas de la
 * tienda y el cierre de caja. Cada fila es una entrada (el rol, si el club tiene
 * Cuentas y cómo está lo que se toca), una acción y lo que tiene que pasar: lo
 * que sale hacia el back (servicio y argumentos, en orden), lo que se recarga y
 * lo que dice el aviso.
 *
 * Patrón de `booking-money-rows.ts`: las filas no saben de botones, cada
 * pantalla es una columna. La de hoy es `club-money-hoy.test.tsx`: hace con los
 * componentes de hoy las filas que siguen en pie (`customer-debts-section` y
 * `customer-vouchers-section`) y fija lo que mandan HOY, sacado del código antes
 * de que nadie lo reescriba. Quien reescribe una pantalla (E3 la venta, E6 los
 * bonos y las deudas de la ficha, E7 la Caja, E8 la ficha) hace las mismas filas
 * en la suya y compara con `hoy` más lo que dice `a`. La venta (`venta.test.tsx`)
 * y la Caja con su cierre (`caja.test.tsx`) ya lo hicieron: de sus filas, `hoy`
 * queda como lo que mandaban los componentes viejos, ya borrados.
 *
 * - `hoy`: lo que pasa con los componentes de hoy. `null`: la fila hoy no existe
 *   (no hay «Deshacer» ni guarda `expected`), y entonces `a` lleva todo lo que
 *   tiene que pasar.
 * - `a`: lo que cambia en A frente a hoy, con su porqué. Lo que no dice es igual:
 *   la misma petición, la misma recarga y el mismo aviso. Un aviso `["undo", null]`
 *   es el de `notifyPaid` con «Deshacer»: su texto lo fija quien monta la pantalla
 *   con `paymentDoneMessage` (no es de la lógica común), y aquí solo se mira que
 *   sea ese aviso y no un «Cobrado» suelto. Las diferencias de aquí son las que
 *   vienen de las guardas (`expected`), el lote, el «Deshacer» y el 409; las de
 *   texto o de pintado las añade quien reescribe la pantalla en su fila.
 *
 * Hoy es el miércoles 28/10/2026 a las 11:00 de Madrid. Un cobro «de hoy» se
 * hizo a las 10:30 de Madrid; uno «de ayer», el martes 27/10.
 */
import type { ClubStaffRole } from "@/lib/club-permissions";
import type { Debts } from "@/lib/services/cash";
import type { CashClosure, CashClosureState } from "@/lib/services/cash-closure";
import type { ClubDebt, DebtPersonGroup, PaidDebts } from "@/lib/services/club-debts";
import type { ClubVoucher, ClubVoucherType } from "@/lib/services/club-vouchers";
import type { ShopProduct, ShopSale } from "@/lib/services/shop";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { CLUB_ID } from "./booking-money-rows";

export { BACK_PAID_AT, CLUB_ID, NOW, PARTNERS } from "./booking-money-rows";

/** Lo que se toca: sin cobrar, cobrado hoy (10:30 de Madrid) o cobrado ayer. */
export type MoneyState = "unpaid" | "paidToday" | "paidYesterday";

export interface MoneyContext {
  role:     ClubStaffRole;
  accounts: boolean;
  /** Cómo está la deuda, el bono o la venta de la fila. */
  state:    MoneyState;
  /** El día de la caja del cierre: sin cerrar o ya cerrado. */
  closure:  "open" | "closed";
}

const ctx = (patch: Partial<MoneyContext> = {}): MoneyContext => ({
  role: "OWNER", accounts: true, state: "unpaid", closure: "open", ...patch,
});

export const PAID_TODAY_AT = "2026-10-28T09:30:00.000Z";
export const PAID_YESTERDAY_AT = "2026-10-27T10:00:00.000Z";
/** Cuándo cuenta el back un cobro hecho «ahora» (no es la hora del reloj de la pantalla). */
export const SOLD_AT = "2026-10-28T10:00:01.500Z";

export const paidAtOf = (state: MoneyState): string | null =>
  state === "paidToday" ? PAID_TODAY_AT : state === "paidYesterday" ? PAID_YESTERDAY_AT : null;

// ── Las entradas ────────────────────────────────────────────────────────────

/** Una deuda del club de Ana, abierta (día 3 de su plazo). */
export const debtOf = (id: string, amountCents: number, patch: Partial<ClubDebt> = {}): ClubDebt => ({
  id, origin: "MANUAL", concept: "Bolas", amountCents, debtDate: "2026-10-26", status: "OPEN", longTerm: false,
  notes: null, dayNumber: 3, expiresOn: null, warnToday: false, lastDay: false, paymentMethod: null,
  bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null, closedAt: null, bookingId: null,
  saleId: null, createdByName: "Gestor", ...patch,
});

/** La Caja («Sin cobrar»): Ana debe una deuda del club de 6,00 €. */
export const CAJA_DEBTS: Debts = {
  people: [{
    key: "cc2", name: "Ana", userId: null, customerId: "cc2", totalCents: 600,
    items: [{
      source: "CLUB_DEBT", refId: "d1", concept: "Bolas", date: "2026-10-26T00:00:00.000Z", amountCents: 600,
      dayNumber: 3, lastDay: false, expiryDays: 10, longTerm: false,
    }],
  }],
  totalCents: 600,
};

/** La ficha de Ana: tres deudas abiertas (6,00 €, 4,00 € y 5,00 €). */
export const CUSTOMER_DEBTS: DebtPersonGroup[] = [{
  key: "cc2", name: "Ana", clubCustomerId: "cc2", openCents: 1500,
  debts: [debtOf("d1", 600), debtOf("d2", 400, { concept: "Grips" }), debtOf("d3", 500, { concept: "Agua" })],
}];

/** La ficha de Ana con su deuda d1 ya cobrada en efectivo, hoy o ayer. */
export const paidCustomerDebtsOf = (state: MoneyState): DebtPersonGroup[] => [{
  key: "cc2", name: "Ana", clubCustomerId: "cc2", openCents: 0,
  debts: [debtOf("d1", 600, { status: "PAID", paymentMethod: "CASH", paidAt: paidAtOf(state), paidByName: "Gestor" })],
}];

/** Lo que devuelve el back al cobrar estas deudas, ya cobradas. */
export function paidDebtsOf(ids: string[], method: CounterPaymentMethod, bizumPartnerId?: string | null): PaidDebts {
  const debts = ids.map((id) =>
    debtOf(id, id === "d1" ? 600 : id === "d2" ? 400 : 500, {
      status: "PAID", paymentMethod: method, paidAt: SOLD_AT, paidByName: "Gestor",
      ...(method === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
    }));
  return { paid: debts.length, totalCents: debts.reduce((s, d) => s + d.amountCents, 0), debts };
}

export const VOUCHER_TYPES: ClubVoucherType[] = [{
  id: "t1", clubId: CLUB_ID, name: "Bono 10", kind: "COURT", sessions: 10, priceCents: 12000, validDays: 30,
  active: true, createdAt: "2026-10-01T09:00:00.000Z", updatedAt: "2026-10-01T09:00:00.000Z",
}];

/** El bono de Carlos (10 sesiones, 120,00 €, 3 gastadas), sin cobrar o cobrado en efectivo. */
export const voucherOf = (state: MoneyState): ClubVoucher => ({
  id: "v1", clubId: CLUB_ID, typeId: "t1", clubCustomerId: "cc1", name: "Bono 10", kind: "COURT", sessions: 10,
  priceCents: 12000, paymentMethod: state === "unpaid" ? null : "CASH", paidAt: paidAtOf(state), bizumPartnerId: null,
  expiresAt: "2026-12-18T22:59:59.999Z", cancelledAt: null, refundAmountCents: null, cancelNotes: null,
  soldById: "u1", createdAt: "2026-10-01T09:00:00.000Z", paid: state !== "unpaid", archived: false,
  usedSessions: 3, remainingSessions: 7, status: "ACTIVE", uses: [],
});

/** Lo que devuelve el back al cobrar el bono con ese método, y al venderlo cobrado. */
export const paidVoucherOf = (method: CounterPaymentMethod, bizumPartnerId?: string | null): ClubVoucher => ({
  ...voucherOf("paidToday"), paymentMethod: method, paidAt: SOLD_AT,
  ...(method === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
});

export const PRODUCTS: ShopProduct[] = [{
  id: "p1", name: "Bolas", priceCents: 300, costCents: null, unitsPerBox: 24, minStock: null, active: true,
  displayOrder: 0, stockTracked: true, stock: 48, lowStock: false,
}];

/** La venta de la fila: una unidad de Bolas (3,00 €), pendiente, cobrada hoy o cobrada ayer. */
export const saleOf = (state: MoneyState, patch: Partial<ShopSale> = {}): ShopSale => ({
  id: "s1", productName: "Bolas", quantity: 1, unitPriceCents: 300, amountCents: 300, bookingId: "b1", personName: null,
  status: state === "unpaid" ? "PENDING" : "PAID", paymentMethod: state === "unpaid" ? null : "CASH",
  bizumPartnerName: null, paidAt: paidAtOf(state), debtId: null, debtStatus: null, cancelledAt: null,
  refundAmountCents: null, soldByName: "Gestor", createdAt: "2026-10-28T09:00:00.000Z", ...patch,
});

/** Los clientes que encuentra el buscador de la venta. */
export const SALE_CUSTOMERS = [{ id: "cc1", name: "Hugo", phone: null }];

/** El día de la caja del cierre (hoy en el club). */
export const CLOSURE_DATE = "2026-10-28";
const CURRENT = { expectedByMethod: { CASH: 12000, CARD: 8000 }, expectedCashCents: 12000, expectedCardCents: 8000 };
export const CLOSURE: CashClosure = {
  id: "cl1", date: CLOSURE_DATE, expectedByMethod: { CASH: 12000, CARD: 8000 }, expectedCashCents: 12000,
  countedCashCents: 12000, cashDiffCents: 0, expectedCardCents: 8000, cardTerminalCents: null, cardDiffCents: null,
  notes: null, closedByName: "Marta", closedAt: "2026-10-28T09:00:00.000Z",
};
export const closureStateOf = (closure: MoneyContext["closure"]): CashClosureState => ({
  date: CLOSURE_DATE, closure: closure === "closed" ? CLOSURE : null, current: CURRENT, changedSinceClose: false, changes: [],
});

// ── La acción ───────────────────────────────────────────────────────────────

/** A qué móvil llegó un Bizum: un socio por su nombre, o «Club». */
export type Receiver = "Marta" | "Club";

/** Qué se elige en «Cómo se cobra» de la venta. */
export type SaleWay = CounterPaymentMethod | "DEBT" | "PENDING";

export type MoneyAction =
  /** Cobrar la deuda de la Caja con ese método. */
  | { kind: "debtPay"; method: CounterPaymentMethod; receiver?: Receiver }
  /** «Cobrar todo» de la ficha: las tres deudas abiertas con un método. */
  | { kind: "debtPayAll"; method: CounterPaymentMethod }
  /** Vender un bono del catálogo: cobrado con un método o, sin él, «más tarde». */
  | { kind: "voucherSell"; pay?: { method: CounterPaymentMethod; receiver?: Receiver } }
  /** Marcar cobrado un bono pendiente. */
  | { kind: "voucherCollect"; method: CounterPaymentMethod }
  /** «Quitar el cobro» del bono, con su confirmación. */
  | { kind: "voucherUncollect" }
  /** «Cancelar bono» con la devolución que se propone y sin más. */
  | { kind: "voucherCancel" }
  /**
   * Vender un producto. `who`: un cliente por su nombre o un nombre escrito.
   * `inBooking`: dentro de una reserva (con o sin cliente).
   */
  | { kind: "saleSell"; way: SaleWay; receiver?: Receiver; who?: { customer: string } | { label: string }; inBooking?: { hasCustomer: boolean } }
  /** Cobrar una venta pendiente de la lista. */
  | { kind: "saleCollect"; method: CounterPaymentMethod }
  /** «Anular» una venta con la confirmación (y el motivo, si estaba cobrada). */
  | { kind: "saleCancel"; reason?: string }
  /** Cerrar el día con el efectivo contado y, si hay descuadre, la nota (y confirmando el descuadre). */
  | { kind: "closeDay"; counted: string; note?: string }
  /** Con descuadre y sin nota: «Confirmar cierre» no se deja pulsar. */
  | { kind: "closeDayNoNote"; counted: string }
  | { kind: "reopenDay" }
  /**
   * Cobrar y deshacer el cobro desde el aviso: hecho el cobro, se toca el
   * «Deshacer» del aviso. No existe hoy: solo lo hacen las pantallas de A.
   */
  | { kind: "payThenUndo"; what: "debt" | "voucher" | "sale"; method: CounterPaymentMethod; from: "notice" }
  /** «Deshacer el cobro» de una deuda ya cobrada, desde la ficha. */
  | { kind: "debtUndoCard" }
  /** No se ofrece este botón (por el rol o por el día del cobro). */
  | { kind: "absent"; button: string };

// ── Lo que tiene que pasar ──────────────────────────────────────────────────

/** Una llamada a un servicio: su nombre («debts.pay») y sus argumentos. */
export type ServiceCall = [service: string, ...args: unknown[]];
/** Un aviso. «undo» es el de un cobro con «Deshacer» (`toast.undo`). */
export type ToastCall = ["success" | "error" | "info" | "warning" | "undo", string];
export type ToastA = ["success" | "error" | "info" | "warning" | "undo", string | null];
export type QueryKeys = (readonly unknown[])[];

export interface Outcome {
  calls:   ServiceCall[];
  refresh: QueryKeys;
  toasts:  ToastCall[];
}

/** Lo que cambia en A, con su porqué. */
export interface ColumnA {
  calls?:   ServiceCall[];
  refresh?: QueryKeys;
  toasts?:  ToastA[];
  why:      string;
}

export interface MoneyRow {
  name:    string;
  group:   "Deudas" | "Bonos" | "Ventas" | "Cierre";
  /** Dónde se hace hoy: la Caja, la ficha (deudas o bonos), el diálogo de vender, la lista de ventas o el cierre. */
  screen:  "caja" | "ficha-deudas" | "ficha-bonos" | "venta" | "ventas" | "cierre";
  context: MoneyContext;
  action:  MoneyAction;
  /** El back responde con este 409 a la escritura de la fila. */
  rejects?: { service: string; code: string; message: string };
  hoy:     Outcome | null;
  a?:      ColumnA;
}

// ── Las recargas ────────────────────────────────────────────────────────────

const DEBTS = ["club-debts", CLUB_ID];
const CASH_OF_CLUB = ["club-cash", CLUB_ID];
/** Todas las cajas: lo que invalida un hook común (el prefijo `["club-cash"]` cubre cualquier club). */
const CASH = ["club-cash"];
const OPEN_ACCOUNTS = ["ledger", CLUB_ID, "open-accounts"];
const CUSTOMER_VOUCHERS = ["club-vouchers", CLUB_ID, "customer", "cc1"];
const VOUCHERS = ["club-vouchers", CLUB_ID];
const SHOP = ["club-shop", CLUB_ID];
const CLOSURES = ["cash-closure", CLUB_ID];

/** Lo que recarga hoy cobrar o deshacer una deuda desde la Caja o la ficha. */
const DEBT_HOY: QueryKeys = [DEBTS, CASH_OF_CLUB];
/** Lo que recarga `useDebtPayment`: las deudas, todas las cajas, las cuentas abiertas y el cierre de caja. */
const DEBT_A: QueryKeys = [DEBTS, CASH, OPEN_ACCOUNTS, CLOSURES];
const VOUCHER_HOY: QueryKeys = [CUSTOMER_VOUCHERS, CASH_OF_CLUB];
const VOUCHER_A: QueryKeys = [VOUCHERS, CASH, CLOSURES];
const SALE_HOY: QueryKeys = [SHOP, CASH_OF_CLUB];
const SALE_A: QueryKeys = [SHOP, CASH, CLOSURES];

const WHY_CASH = "Invalida `[\"club-cash\"]` (todas las cajas), no la de este club: lección de R2a E1.";
const WHY_UNDO_NOTICE = "El cobro sale con aviso «Deshacer» (spec §4.18); hoy el aviso es un «Cobrado» sin deshacer.";
const WHY_VOUCHER_REFRESH = "Recarga los bonos de todo el club y todas las cajas (R2a E1), no solo los del cliente.";

// ── Deudas ──────────────────────────────────────────────────────────────────

const DEBT_STATE_MESSAGE = "Alguna deuda ya no está abierta: no se ha cobrado ninguna";

/** Lo que el hook manda al deshacer el cobro de la deuda d1 cobrada en efectivo «ahora». */
const UNDO_D1_CASH: ServiceCall = [
  "debts.undoPayMany", CLUB_ID, [{ debtId: "d1", expected: { method: "CASH", paidAt: SOLD_AT } }],
];

const DEBTS_ROWS: MoneyRow[] = [
  {
    name: "cobrar una en efectivo",
    group: "Deudas", screen: "caja", context: ctx(), action: { kind: "debtPay", method: "CASH" },
    hoy: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1"], method: "CASH" }]], refresh: DEBT_HOY,
      toasts: [["success", "Deuda cobrada"]],
    },
    a: {
      refresh: DEBT_A, toasts: [["undo", null]],
      why: `Recarga también las cuentas abiertas (el cobro de una deuda las mueve). ${WHY_CASH} ${WHY_UNDO_NOTICE}`,
    },
  },
  {
    name: "cobrar por Bizum a un socio",
    group: "Deudas", screen: "caja", context: ctx(), action: { kind: "debtPay", method: "BIZUM", receiver: "Marta" },
    hoy: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "s1" }]], refresh: DEBT_HOY,
      toasts: [["success", "Deuda cobrada"]],
    },
    a: { refresh: DEBT_A, toasts: [["undo", null]], why: `Como cobrar en efectivo: la misma petición. ${WHY_CASH} ${WHY_UNDO_NOTICE}` },
  },
  {
    name: "cobrar por Bizum al móvil del club",
    group: "Deudas", screen: "caja", context: ctx(), action: { kind: "debtPay", method: "BIZUM", receiver: "Club" },
    hoy: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: null }]], refresh: DEBT_HOY,
      toasts: [["success", "Deuda cobrada"]],
    },
    a: {
      refresh: DEBT_A, toasts: [["undo", null]],
      why: `Como cobrar en efectivo: la misma petición, con \`bizumPartnerId: null\`. ${WHY_CASH} ${WHY_UNDO_NOTICE}`,
    },
  },
  {
    name: "«Cobrar todo» de 3",
    group: "Deudas", screen: "ficha-deudas", context: ctx(), action: { kind: "debtPayAll", method: "CASH" },
    hoy: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1", "d2", "d3"], method: "CASH" }]], refresh: DEBT_HOY,
      toasts: [["success", "Deudas cobradas"]],
    },
    a: {
      refresh: DEBT_A, toasts: [["undo", null]],
      why: `Es todo o nada (409 CLUB_DEBT_STATE si alguna ya no está abierta) y el aviso deshace las 3 a la vez. ${WHY_CASH} ${WHY_UNDO_NOTICE}`,
    },
  },
  {
    name: "deshacer desde el aviso (lote con expected)",
    group: "Deudas", screen: "caja", context: ctx(),
    action: { kind: "payThenUndo", what: "debt", method: "CASH", from: "notice" },
    hoy: null,
    a: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1"], method: "CASH" }], UNDO_D1_CASH],
      refresh: [...DEBT_A, ...DEBT_A], toasts: [["undo", null]],
      why: "No existe hoy. Deshace en una sola petición (`POST …/debts/undo-pay`) con el cobro que se veía (método y fecha que dijo el back): si otro aparato ya lo había deshecho o cambiado, 409 PAYMENT_CHANGED y no se deshace ninguna. El aviso recarga también si el cobro había cambiado y rechaza para que `toast.undo` diga el mensaje del back.",
    },
  },
  {
    name: "deshacer desde la ficha (lote de 1)",
    group: "Deudas", screen: "ficha-deudas", context: ctx({ state: "paidToday" }), action: { kind: "debtUndoCard" },
    hoy: null,
    a: {
      calls: [["debts.undoPayMany", CLUB_ID, [{ debtId: "d1", expected: { method: "CASH", paidAt: PAID_TODAY_AT } }]]],
      refresh: DEBT_A, toasts: [],
      why: "No existe hoy en la ficha («Deshacer el cobro» con confirmación, spec §5.4). Es un lote de 1 con lo que se veía: la guarda protege del doble toque entre aparatos. Quien confirma atiende el 409 con `onError` del hook.",
    },
  },
  {
    name: "recepción, cobro de ayer: sin «Deshacer el cobro»",
    group: "Deudas", screen: "ficha-deudas", context: ctx({ role: "RECEPTION", state: "paidYesterday" }),
    action: { kind: "absent", button: "Deshacer el cobro" },
    hoy: null,
    a: {
      calls: [], refresh: [], toasts: [],
      why: "No existe hoy. Recepción solo deshace los cobros de hoy en la zona del club (el back da 403 si no): con el cobro de otro día, el botón no sale. `debtActions` lo decide.",
    },
  },
  {
    name: "409 CLUB_DEBT_STATE al cobrar",
    group: "Deudas", screen: "caja", context: ctx(), action: { kind: "debtPay", method: "CASH" },
    rejects: { service: "debts.pay", code: "CLUB_DEBT_STATE", message: DEBT_STATE_MESSAGE },
    hoy: {
      calls: [["debts.pay", CLUB_ID, { debtIds: ["d1"], method: "CASH" }]], refresh: [],
      toasts: [["error", DEBT_STATE_MESSAGE]],
    },
    a: {
      refresh: DEBT_A,
      why: "Otro aparato ya la cobró o la perdonó: se recarga para ver cómo está y se dice el mensaje del back (hoy se queda con lo de antes en pantalla). Lo hace `onConflict` del hook, que recibe `onSubmitError` de la ventana de cobro.",
    },
  },
];

// ── Bonos ───────────────────────────────────────────────────────────────────

const VOUCHER_CHANGED_MESSAGE = "Este cobro ha cambiado desde que lo viste: revisa el bono";
const UNPAID = { method: "PENDING" };

const VOUCHERS_ROWS: MoneyRow[] = [
  {
    name: "vender cobrado en efectivo",
    group: "Bonos", screen: "ficha-bonos", context: ctx(),
    action: { kind: "voucherSell", pay: { method: "CASH" } },
    hoy: {
      calls: [["vouchers.sell", CLUB_ID, "cc1", { typeId: "t1", method: "CASH" }]], refresh: VOUCHER_HOY,
      toasts: [["success", "Bono vendido y cobrado"]],
    },
    a: { refresh: VOUCHER_A, why: `La misma petición. ${WHY_VOUCHER_REFRESH}` },
  },
  {
    name: "vender por Bizum a un socio",
    group: "Bonos", screen: "ficha-bonos", context: ctx(),
    action: { kind: "voucherSell", pay: { method: "BIZUM", receiver: "Marta" } },
    hoy: {
      calls: [["vouchers.sell", CLUB_ID, "cc1", { typeId: "t1", method: "BIZUM", bizumPartnerId: "s1" }]],
      refresh: VOUCHER_HOY, toasts: [["success", "Bono vendido y cobrado"]],
    },
    a: { refresh: VOUCHER_A, why: `La misma petición. ${WHY_VOUCHER_REFRESH}` },
  },
  {
    name: "vender «más tarde»",
    group: "Bonos", screen: "ficha-bonos", context: ctx(), action: { kind: "voucherSell" },
    hoy: {
      calls: [["vouchers.sell", CLUB_ID, "cc1", { typeId: "t1" }]], refresh: VOUCHER_HOY,
      toasts: [["success", "Bono vendido, sin cobrar"]],
    },
    a: { refresh: VOUCHER_A, why: `La misma petición, sin método. ${WHY_VOUCHER_REFRESH}` },
  },
  {
    name: "cobrar un pendiente (expected: PENDING)",
    group: "Bonos", screen: "ficha-bonos", context: ctx(), action: { kind: "voucherCollect", method: "CASH" },
    hoy: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "CASH"]], refresh: VOUCHER_HOY, toasts: [["success", "Bono cobrado"]],
    },
    a: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "CASH", undefined, UNPAID]], refresh: VOUCHER_A, toasts: [["undo", null]],
      why: `Cobra solo si sigue sin cobrar (\`expected: { method: "PENDING" }\`): un segundo cobro desde otro aparato da 409 PAYMENT_CHANGED en vez de pisar el método del primero. ${WHY_VOUCHER_REFRESH} ${WHY_UNDO_NOTICE}`,
    },
  },
  {
    name: "quitar el cobro (expected visto)",
    group: "Bonos", screen: "ficha-bonos", context: ctx({ state: "paidToday" }), action: { kind: "voucherUncollect" },
    hoy: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "PENDING"]], refresh: VOUCHER_HOY,
      toasts: [["success", "Cobro quitado: el bono vuelve a estar sin cobrar"]],
    },
    a: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "PENDING", undefined, { method: "CASH", paidAt: PAID_TODAY_AT }]],
      refresh: VOUCHER_A,
      why: `Quita el cobro que se ve (método y fecha): si otro aparato ya lo había quitado o cambiado, 409 PAYMENT_CHANGED. Hoy un \`PENDING\` a ciegas quita el cobro que haya en ese momento. ${WHY_VOUCHER_REFRESH}`,
    },
  },
  {
    name: "deshacer desde el aviso",
    group: "Bonos", screen: "ficha-bonos", context: ctx(),
    action: { kind: "payThenUndo", what: "voucher", method: "CASH", from: "notice" },
    hoy: null,
    a: {
      calls: [
        ["vouchers.setPayment", CLUB_ID, "v1", "CASH", undefined, UNPAID],
        ["vouchers.setPayment", CLUB_ID, "v1", "PENDING", undefined, { method: "CASH", paidAt: SOLD_AT }],
      ],
      refresh: [...VOUCHER_A, ...VOUCHER_A], toasts: [["undo", null]],
      why: "No existe hoy. Quita el cobro que acaba de hacer, con lo que dijo el back (método y fecha): si ya había cambiado, 409 y el aviso dice el mensaje del back.",
    },
  },
  {
    name: "cancelar con devolución",
    group: "Bonos", screen: "ficha-bonos", context: ctx({ state: "paidToday" }), action: { kind: "voucherCancel" },
    hoy: {
      // Un bono cobrado: el club propone la parte proporcional a las 7 sesiones sin gastar (84,00 €)
      calls: [["vouchers.cancel", CLUB_ID, "v1", { refundAmountCents: 8400 }]], refresh: VOUCHER_HOY,
      toasts: [["success", "Bono cancelado"]],
    },
    a: { refresh: VOUCHER_A, why: `La misma petición. ${WHY_VOUCHER_REFRESH}` },
  },
  {
    name: "recepción, bono cobrado ayer: sin «Quitar el cobro»",
    group: "Bonos", screen: "ficha-bonos", context: ctx({ role: "RECEPTION", state: "paidYesterday" }),
    action: { kind: "absent", button: "Quitar el cobro" },
    hoy: { calls: [], refresh: [], toasts: [] },
  },
  {
    name: "409 PAYMENT_CHANGED al cobrar",
    group: "Bonos", screen: "ficha-bonos", context: ctx(), action: { kind: "voucherCollect", method: "CASH" },
    rejects: { service: "vouchers.setPayment", code: "PAYMENT_CHANGED", message: VOUCHER_CHANGED_MESSAGE },
    hoy: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "CASH"]], refresh: [], toasts: [["error", VOUCHER_CHANGED_MESSAGE]],
    },
    a: {
      calls: [["vouchers.setPayment", CLUB_ID, "v1", "CASH", undefined, UNPAID]], refresh: VOUCHER_A,
      why: "Hoy el 409 no existe (no se manda `expected`) y cualquier error deja la ventana con lo de antes. Con la guarda, otro aparato ya lo cobró: se recarga para verlo y se dice el mensaje del back (`onConflict`).",
    },
  },
];

// ── Ventas ──────────────────────────────────────────────────────────────────

const SALE_LOCKED_MESSAGE = "La venta ya está anulada";
const SOLD: ToastCall[] = [["success", "Vendido: 1 × Bolas · 3,00 €"]];
const WHY_SALE_REFRESH = "Recarga la tienda y todas las cajas (R2a E1).";
const SELL_CASH = { productId: "p1", quantity: 1, payment: { method: "CASH" } };

const SALES_ROWS: MoneyRow[] = [
  {
    name: "producto en efectivo, sin persona",
    group: "Ventas", screen: "venta", context: ctx(), action: { kind: "saleSell", way: "CASH" },
    hoy: {
      // Sin cliente ni nombre: ni `clubCustomerId` ni `label`
      calls: [["shop.sell", CLUB_ID, SELL_CASH]], refresh: SALE_HOY, toasts: SOLD,
    },
    a: {
      refresh: SALE_A, toasts: [["undo", null]],
      why: `La misma petición. ${WHY_SALE_REFRESH} Una venta cobrada sale con «Deshacer» = anularla con el motivo «Deshecha desde el aviso» (spec §4.18).`,
    },
  },
  {
    name: "con cliente",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "saleSell", way: "CASH", who: { customer: "Hugo" } },
    hoy: {
      calls: [["shop.sell", CLUB_ID, { ...SELL_CASH, clubCustomerId: "cc1" }]], refresh: SALE_HOY, toasts: SOLD,
    },
    a: { refresh: SALE_A, toasts: [["undo", null]], why: `La misma petición. ${WHY_SALE_REFRESH} Con «Deshacer».` },
  },
  {
    name: "con texto libre",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "saleSell", way: "CASH", who: { label: "Un amigo" } },
    hoy: {
      calls: [["shop.sell", CLUB_ID, { ...SELL_CASH, label: "Un amigo" }]], refresh: SALE_HOY, toasts: SOLD,
    },
    a: { refresh: SALE_A, toasts: [["undo", null]], why: `La misma petición. ${WHY_SALE_REFRESH} Con «Deshacer».` },
  },
  {
    name: "a deber con cliente",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "saleSell", way: "DEBT", who: { customer: "Hugo" } },
    hoy: {
      calls: [["shop.sell", CLUB_ID, { productId: "p1", quantity: 1, clubCustomerId: "cc1", payment: { debt: true } }]],
      refresh: SALE_HOY, toasts: SOLD,
    },
    a: {
      refresh: SALE_A,
      why: `La misma petición. ${WHY_SALE_REFRESH} Sin «Deshacer»: a deber no mueve dinero ahora (se anula desde la lista, con su confirmación).`,
    },
  },
  {
    name: "en una reserva, «con la reserva»",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "saleSell", way: "PENDING", inBooking: { hasCustomer: true } },
    hoy: {
      calls: [["shop.sell", CLUB_ID, { productId: "p1", quantity: 1, bookingId: "b1", payment: { pending: true } }]],
      refresh: SALE_HOY, toasts: SOLD,
    },
    a: { refresh: SALE_A, why: `La misma petición. ${WHY_SALE_REFRESH} Sin «Deshacer»: pendiente no mueve dinero ahora.` },
  },
  {
    name: "a deber en una reserva sin elegir a nadie",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "saleSell", way: "DEBT", inBooking: { hasCustomer: true } },
    hoy: {
      // Sin cliente ni nombre en el diálogo: el back apunta la deuda a quien reservó
      calls: [["shop.sell", CLUB_ID, { productId: "p1", quantity: 1, bookingId: "b1", payment: { debt: true } }]],
      refresh: SALE_HOY, toasts: SOLD,
    },
    a: { refresh: SALE_A, why: `La misma petición. ${WHY_SALE_REFRESH} Sin «Deshacer».` },
  },
  {
    name: "cobrar una pendiente",
    group: "Ventas", screen: "ventas", context: ctx(), action: { kind: "saleCollect", method: "CASH" },
    hoy: {
      calls: [["shop.pay", CLUB_ID, "s1", { method: "CASH" }]], refresh: SALE_HOY, toasts: [["success", "Cobrado"]],
    },
    a: {
      refresh: SALE_A,
      why: "La misma petición. Cobrar una venta pendiente no se deshace desde un aviso (no hay «quitar el cobro», solo anular): el aviso no ofrece «Deshacer» y dice lo mismo que hoy. Un segundo cobro da 409 ACCOUNTS_SALE_LOCKED (`onConflict`).",
    },
  },
  {
    name: "anular una cobrada con motivo",
    group: "Ventas", screen: "ventas", context: ctx({ state: "paidToday" }),
    action: { kind: "saleCancel", reason: "Se equivocó de producto" },
    hoy: {
      calls: [["shop.cancel", CLUB_ID, "s1", "Se equivocó de producto"]], refresh: SALE_HOY, toasts: [["success", "Venta anulada"]],
    },
    a: { refresh: SALE_A, why: `La misma petición (el motivo, recortado). ${WHY_SALE_REFRESH}` },
  },
  {
    name: "«Deshacer» (motivo fijo)",
    group: "Ventas", screen: "venta", context: ctx(),
    action: { kind: "payThenUndo", what: "sale", method: "CASH", from: "notice" },
    hoy: null,
    a: {
      calls: [
        ["shop.sell", CLUB_ID, SELL_CASH],
        ["shop.cancel", CLUB_ID, "s1", "Deshecha desde el aviso"],
      ],
      refresh: [...SALE_A, ...SALE_A], toasts: [["undo", null]],
      why: "No existe hoy. Deshacer una venta cobrada es anularla (devolución entera): el back pide un motivo de 3 letras o más y queda dicho en el historial qué pasó.",
    },
  },
  {
    name: "409 ACCOUNTS_SALE_LOCKED al anular",
    group: "Ventas", screen: "ventas", context: ctx({ state: "paidToday" }),
    action: { kind: "saleCancel", reason: "Se equivocó de producto" },
    rejects: { service: "shop.cancel", code: "ACCOUNTS_SALE_LOCKED", message: SALE_LOCKED_MESSAGE },
    hoy: {
      calls: [["shop.cancel", CLUB_ID, "s1", "Se equivocó de producto"]], refresh: [], toasts: [["error", SALE_LOCKED_MESSAGE]],
    },
    a: {
      refresh: SALE_A,
      why: "Otro aparato ya la anuló: se recarga para ver cómo está y se dice el mensaje del back (hoy se queda con lo de antes). Lo hace `onError` del hook.",
    },
  },
];

// ── Cierre ──────────────────────────────────────────────────────────────────

const CLOSURE_ROWS: MoneyRow[] = [
  {
    name: "cerrar sin descuadre",
    group: "Cierre", screen: "cierre", context: ctx(), action: { kind: "closeDay", counted: "120,00" },
    hoy: {
      calls: [["closure.close", CLUB_ID, { date: CLOSURE_DATE, countedCashCents: 12000, cardTerminalCents: null }]],
      refresh: [CLOSURES], toasts: [["success", "Día cerrado"]],
    },
  },
  {
    name: "cerrar con descuadre y nota",
    group: "Cierre", screen: "cierre", context: ctx(),
    action: { kind: "closeDay", counted: "118,50", note: "Un cambio mal dado" },
    hoy: {
      calls: [[
        "closure.close", CLUB_ID,
        { date: CLOSURE_DATE, countedCashCents: 11850, cardTerminalCents: null, notes: "Un cambio mal dado" },
      ]],
      refresh: [CLOSURES], toasts: [["success", "Día cerrado"]],
    },
  },
  {
    name: "descuadre sin nota (no envía)",
    group: "Cierre", screen: "cierre", context: ctx(), action: { kind: "closeDayNoNote", counted: "118,50" },
    hoy: { calls: [], refresh: [], toasts: [] },
  },
  {
    name: "reabrir con accounts",
    group: "Cierre", screen: "cierre", context: ctx({ closure: "closed" }), action: { kind: "reopenDay" },
    hoy: {
      calls: [["closure.reopen", CLUB_ID, CLOSURE_DATE]], refresh: [CLOSURES], toasts: [["success", "Día reabierto"]],
    },
  },
  {
    name: "recepción, sin «Reabrir el día»",
    group: "Cierre", screen: "cierre", context: ctx({ role: "RECEPTION", closure: "closed" }),
    action: { kind: "absent", button: "Reabrir el día" },
    hoy: { calls: [], refresh: [], toasts: [] },
  },
];

export const ROWS: MoneyRow[] = [...DEBTS_ROWS, ...VOUCHERS_ROWS, ...SALES_ROWS, ...CLOSURE_ROWS];
