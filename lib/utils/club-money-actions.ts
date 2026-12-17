/**
 * Lo que se puede hacer con el dinero de una deuda o un bono del club, y lo que
 * hace falta saber para pedírselo al back (R2b, E2). Puro: sin red ni
 * navegador. Es lo que hoy decide cada pantalla (la ficha del cliente, Cuentas
 * y la Caja), en un solo sitio para que las tres digan lo mismo.
 *
 * Quién puede qué, como el back (`club-debts.controller.ts`,
 * `club-vouchers.service.ts`):
 * - cobrar, apuntar y deshacer un cobro **de hoy** son de la caja («cash»);
 * - deshacer o quitar un cobro de **otro día** (o sin fecha, que no se sabe de
 *   qué día es) es del área «accounts»: ya está en una caja que pudo cerrarse;
 * - perdonar y reabrir una deuda son del área «accounts»;
 * - un bono archivado (más de 6 años) no se cobra ni se le quita el cobro.
 */
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import type { DebtItem } from "@/lib/services/cash";
import type { ClubDebt, ExpectedDebtPayment } from "@/lib/services/club-debts";
import type { ClubVoucher } from "@/lib/services/club-vouchers";
import { PAYMENT_METHOD_OPTIONS, type CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { isBeforeToday } from "@/lib/utils/time-zone";
import { isVoucherOpen } from "@/lib/utils/voucher";
import type { ExpectedBookingPayment } from "@/types/bookings";

/** Lo que puede quien mira, en el club con el que trabaja (`useClubAccess().can`). */
type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/** Quien mira y cuándo: la zona del club (`null` si aún no se sabe) y el reloj. */
interface Clock {
  timeZone: string | null;
  now:      Date;
}

/**
 * ¿Se cobró hoy, en la zona del club? Sin fecha de cobro no se sabe de qué día
 * es: cuenta como de otro día (el back hace lo mismo), y sin la zona, también.
 */
function paidToday(paidAt: string | null, { timeZone, now }: Clock): boolean {
  return !!paidAt && !isBeforeToday(paidAt, timeZone, now);
}

// ── Quién cobra cada origen ─────────────────────────────────────────────────

/**
 * El área que escribe cada cobro de «Sin cobrar» en el back: la reserva,
 * «bookings»; la inscripción, la parte, el bono, la venta y la deuda del club,
 * «cash»; la escuela, «school». Es lo que decide quién ve «Cobrar» en cada fila
 * de la Caja.
 */
export const AREA_OF: Record<DebtItem["source"], "bookings" | "cash" | "school"> = {
  BOOKING:       "bookings",
  BOOKING_PART:  "cash",
  REGISTRATION:  "cash",
  VOUCHER:       "cash",
  SALE:          "cash",
  SCHOOL_FEE:    "school",
  PRIVATE_CLASS: "school",
  CLUB_DEBT:     "cash",
};

// ── Deudas ──────────────────────────────────────────────────────────────────

/** Qué ofrece una deuda del club. */
export interface DebtActions {
  /** «Cobrar»: está abierta. */
  pay:        boolean;
  /**
   * «Deshacer el cobro»: está cobrada, consta cómo se cobró (si no, no hay guarda con la que
   * pedírselo al back) y es de hoy o quien mira lleva las cuentas.
   */
  undo:       boolean;
  /** Se cobró otro día y quien mira no lleva las cuentas: lo dice en vez de ofrecerlo. */
  undoLocked: boolean;
  /** «Perdonar»: está abierta; es del área «accounts». */
  forgive:    boolean;
  /** «Reabrir»: está perdonada o perdida; es del área «accounts». */
  reopen:     boolean;
}

const NO_DEBT_ACTIONS: DebtActions = { pay: false, undo: false, undoLocked: false, forgive: false, reopen: false };

/**
 * Qué se puede hacer con una deuda del club, según quién mira. Las deudas son
 * del módulo Cuentas: apagado (`accountsOn: false`), no hay nada que hacer (el
 * back responde 403 ACCOUNTS_DISABLED).
 */
export function debtActions(
  d: Pick<ClubDebt, "status" | "paidAt" | "paymentMethod" | "bizumPartnerId">,
  can: Can,
  { accountsOn, timeZone, now }: Clock & { accountsOn: boolean },
): DebtActions {
  if (!accountsOn) return NO_DEBT_ACTIONS;
  const canCash = can("cash", "write");
  const canAccounts = can("accounts", "write");
  // Cobrada, pero sin método ni fecha (se borraron por antigüedad): nadie la deshace, ni se dice «de otro día»
  const undoable = debtPaymentExpected(d) !== undefined;
  const sameDay = paidToday(d.paidAt, { timeZone, now });
  return {
    pay: canCash && d.status === "OPEN",
    undo: canCash && undoable && (canAccounts || sameDay),
    undoLocked: canCash && undoable && !canAccounts && !sameDay,
    forgive: canAccounts && d.status === "OPEN",
    reopen: canAccounts && (d.status === "FORGIVEN" || d.status === "LOST"),
  };
}

/** De un método escrito por el back a uno de los del mostrador; `null` si no lo es o no consta. */
function counterMethodOf(method: string | null): CounterPaymentMethod | null {
  return PAYMENT_METHOD_OPTIONS.find((o) => o.value === method)?.value ?? null;
}

/**
 * El cobro de una deuda tal como se ve, para deshacerlo solo si sigue siendo
 * ése (la guarda del lote): el método, cuándo (`null` si no consta) y, si fue
 * Bizum y se sabe, a qué móvil llegó. `undefined` si no hay cobro que comparar:
 * la deuda no está cobrada, o sus datos de cobro se borraron por antigüedad y,
 * sin guarda, no se deshace.
 */
export function debtPaymentExpected(
  d: Pick<ClubDebt, "status" | "paymentMethod" | "paidAt" | "bizumPartnerId">,
): ExpectedDebtPayment | undefined {
  if (d.status !== "PAID") return undefined;
  const method = counterMethodOf(d.paymentMethod);
  if (!method) return undefined;
  return {
    method,
    paidAt: d.paidAt,
    ...(method === "BIZUM" && d.bizumPartnerId !== undefined ? { bizumPartnerId: d.bizumPartnerId } : {}),
  };
}

// ── Bonos ───────────────────────────────────────────────────────────────────

/** Qué ofrece un bono de un cliente. */
export interface VoucherActions {
  /** «Cobrar»: está sin cobrar. */
  collect:          boolean;
  /** «Quitar el cobro»: está cobrado, consta cómo se cobró y es de hoy o quien mira lleva las cuentas. */
  removeCollection: boolean;
  /** Se cobró otro día y quien mira no lleva las cuentas: lo dice en vez de ofrecerlo. */
  removeLocked:     boolean;
  /** «Cancelar bono». También el archivado: se cancela sin devolver. */
  cancel:           boolean;
  /** «+1 clase»: un bono de la escuela, activo y con clases. */
  addClass:         boolean;
  /** «Quitar la última»: hay una clase apuntada a mano. */
  removeLastClass:  boolean;
}

const NO_VOUCHER_ACTIONS: VoucherActions = {
  collect: false, removeCollection: false, removeLocked: false, cancel: false, addClass: false, removeLastClass: false,
};

/** El último uso apuntado a mano (el más reciente): lo único que «Quitar la última» puede quitar. */
export function lastManualUse(v: Pick<ClubVoucher, "uses">): ClubVoucher["uses"][number] | null {
  const manual = v.uses.filter((u) => u.type === "MANUAL");
  if (manual.length === 0) return null;
  return manual.reduce((last, u) => (u.usedAt > last.usedAt ? u : last));
}

/**
 * Qué se puede hacer con un bono, según quién mira. Un bono cancelado no se toca.
 * Uno archivado (más de 6 años: sin datos de cobro) no se cobra ni se le quita
 * el cobro, tampoco el propietario (el back da 409 CLUB_VOUCHER_ARCHIVED). Sin
 * fecha de cobro, el cobro cuenta como de otro día.
 */
export function voucherActions(
  v: Pick<
    ClubVoucher,
    "status" | "paid" | "archived" | "paidAt" | "paymentMethod" | "bizumPartnerId" | "kind" | "remainingSessions" | "uses"
  >,
  can: Can,
  clock: Clock,
): VoucherActions {
  if (!can("cash", "write") || !isVoucherOpen(v)) return NO_VOUCHER_ACTIONS;
  const canAccounts = can("accounts", "write");
  // Cobrado, pero sin método (sus datos de cobro ya no constan): sin guarda, el back no lo quita
  const removable = !v.archived && v.paid && voucherPaymentExpected(v) !== undefined;
  const locked = removable && !canAccounts && !paidToday(v.paidAt, clock);
  return {
    collect: !v.archived && !v.paid,
    removeCollection: removable && !locked,
    removeLocked: locked,
    cancel: true,
    addClass: v.kind === "SCHOOL_CLASS" && v.remainingSessions > 0 && v.status === "ACTIVE",
    removeLastClass: lastManualUse(v) !== null,
  };
}

/** Un bono sin cobrar, para cobrarlo solo si sigue así (la guarda de cobro). */
export const UNPAID_VOUCHER_EXPECTED: ExpectedBookingPayment = { method: "PENDING" };

/**
 * El cobro de un bono tal como se ve, para quitarlo solo si sigue siendo ése:
 * el método, cuándo (`null` si no consta) y, si fue Bizum y se sabe, a qué móvil
 * llegó. `undefined` si no hay cobro que comparar: sin cobrar, o archivado.
 */
export function voucherPaymentExpected(
  v: Pick<ClubVoucher, "paymentMethod" | "paidAt" | "bizumPartnerId">,
): ExpectedBookingPayment | undefined {
  const method = counterMethodOf(v.paymentMethod);
  if (!method) return undefined;
  return {
    method,
    paidAt: v.paidAt,
    ...(method === "BIZUM" && v.bizumPartnerId !== undefined ? { bizumPartnerId: v.bizumPartnerId } : {}),
  };
}

// ── De la ventana de cobro al back ──────────────────────────────────────────

/** Lo que el back toma de un cobro en el mostrador: el método y, con Bizum, a qué móvil llegó. */
export interface CounterPayment {
  method:          CounterPaymentMethod;
  bizumPartnerId?: string | null;
}

/**
 * Lo que la ventana de cobro (`PaymentValues`) dice, en lo que piden el cobro de
 * una deuda, de un bono o de una venta. «Queda a deber» y «Bono» no son
 * métodos del mostrador: la ventana no los ofrece donde no valen, y si llegan,
 * es un fallo de quien la abrió y se dice, no se cobra por otro. El receptor del
 * Bizum, solo si se preguntó (con Cuentas).
 */
export function counterPaymentOf(values: Pick<PaymentValues, "method" | "receiverId">): CounterPayment {
  const { method } = values;
  if (method === "DEBT" || method === "VOUCHER") throw new Error("Este cobro no admite ese método");
  return { method, ...(method === "BIZUM" && values.receiverId !== undefined ? { bizumPartnerId: values.receiverId } : {}) };
}

/**
 * El importe de la ventana tiene que ser lo que se cobra de verdad: las deudas,
 * los bonos y las ventas se cobran enteros, el back cobra el importe del
 * registro y no el de la ventana. Si no coinciden, no se cobra: quien lo ve en
 * la ventana no es lo que se cobra.
 */
export function assertChargedTotal(values: Pick<PaymentValues, "totalCents">, chargedCents: number): void {
  if (values.totalCents !== chargedCents)
    throw new Error("El importe de la ventana no es el de lo que se cobra. Ciérrala y vuelve a abrirla.");
}
