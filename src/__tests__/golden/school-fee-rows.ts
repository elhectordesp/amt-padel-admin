/**
 * Dorados de lo que ofrece una cuota de la escuela (R4, E0; contrato §7): una
 * tabla de filas, una por rol, estado de la cuota y zona del club, con lo que
 * tiene que ofrecer. Las filas no saben de botones: la columna de lógica pura es
 * `school-fee-actions.test.ts`, contra `lib/utils/school-fee-actions.ts`, y la
 * tabla de cuotas de A (`fees-section.test.tsx`) hace las mismas filas con sus
 * botones y compara.
 *
 * La regla es la del back (`school-fees.service.ts:372-400` anular, `:294-303`
 * recalcular, `:239-260` editar, `:646-684` y `:687-745` quitar cobros,
 * `:788-831` quién puede qué) y la decisión del dueño del 24/11 (memoria
 * `decision_24_11_recepcion_ajustes_escuela`):
 * - recepción cobra, quita un cobro de HOY (zona del club), anula y cambia la
 *   nota;
 * - solo propietario y gestor (área «accounts») quitan cobros de otro día,
 *   recalculan y cambian el importe;
 * - recalcular y anular piden una cuota sin pagos ni cobro;
 * - anulada y archivada no admiten nada, ni al propietario;
 * - el entrenador no toca las cuotas.
 *
 * Desvíos del contrato, comprobados en el back y no inventados:
 * - **anular** lo ofrece también recepción: el back solo pide escribir la
 *   escuela en `cancel` (no llama a `assertManagesAccounts`, sí lo hace
 *   `recalculate`) y la decisión del 24/11 no lo reserva a «accounts»; el
 *   contrato decía lo contrario por una cita de líneas que no es de ahí;
 * - el módulo **Cuentas** con o sin no es una dimensión de lo que se ofrece
 *   (`canManageAccounts` mira roles, `school-access.ts:39-44`): solo cambia la
 *   ventana de cobro, que prueban `fee-payment-dialog.test.tsx` y los demás;
 * - se añade la oferta `edit` (la nota la cambia recepción; el importe, solo
 *   «accounts»: lo decide la ventana).
 *
 * Hoy es el martes 15/12/2026 a las 11:00 de Madrid (10:00 UTC).
 */
import type { ClubStaffRole } from "@/lib/club-permissions";
import type { SchoolFee, SchoolFeePayment, SchoolFeeStatus } from "@/types/school-billing";

export const NOW = new Date("2026-12-15T10:00:00.000Z");
export const MADRID = "Europe/Madrid";

// ── Cuándo se cobró ─────────────────────────────────────────────────────────

/** Hoy, a las 10:30 de Madrid. */
export const PAID_TODAY_AT = "2026-12-15T09:30:00.000Z";
/** Ayer, a las 11:00 de Madrid. */
export const PAID_YESTERDAY_AT = "2026-12-14T10:00:00.000Z";
/** Hoy a las 00:30 de Madrid: ayer en UTC, pero es de hoy en el club. */
export const PAID_TODAY_EARLY_AT = "2026-12-14T23:30:00.000Z";
/** Ayer a las 23:00 de Madrid: hoy en UTC (22:00), pero es de ayer en el club. */
export const PAID_YESTERDAY_LATE_AT = "2026-12-14T22:00:00.000Z";
/** Una cuota cobrada hace tiempo, antes de los pagos por partes. */
export const PAID_OLD_AT = "2026-11-02T10:00:00.000Z";

// ── La entrada ──────────────────────────────────────────────────────────────

export const ROLES: ClubStaffRole[] = ["OWNER", "MANAGER", "RECEPTION", "COACH"];

/** La zona del club, o `null` si aún no se sabe. */
export type Zone = typeof MADRID | null;
export const ZONES: Zone[] = [MADRID, null];

/**
 * Cómo está la cuota (de 45,00 €):
 * - `pending` y `overdue`: sin pagos, dentro de plazo y atrasada;
 * - `partialToday` y `partialYesterday`: con 20,00 € pagados ese día;
 * - `overduePartial`: atrasada con 20,00 € pagados hoy («Atrasada» gana a «Parcial»);
 * - `mixedDays`: 20,00 € de ayer y 10,00 € de hoy;
 * - `paidToday` y `paidYesterday`: pagada entera ese día;
 * - `paidOld`: pagada entera hace tiempo, sin pagos (antes de los pagos por partes);
 * - `paidOldToday`: pagada entera sin pagos, con `paidAt` de hoy;
 * - `cancelled` y `archived`.
 */
export type FeeState =
  | "pending" | "overdue" | "partialToday" | "partialYesterday" | "overduePartial" | "mixedDays"
  | "paidToday" | "paidYesterday" | "paidOld" | "paidOldToday" | "cancelled" | "archived";

export const FEE_STATES: FeeState[] = [
  "pending", "overdue", "partialToday", "partialYesterday", "overduePartial", "mixedDays",
  "paidToday", "paidYesterday", "paidOld", "paidOldToday", "cancelled", "archived",
];

const payment = (n: number, amountCents: number, paidAt: string, collectionId = `col-${n}`): SchoolFeePayment => ({
  id: `p${n}`, collectionId, amountCents, paymentMethod: "CASH", bizumPartnerName: null, paidAt, paidByName: "Recepción",
});

const BASE: SchoolFee = {
  id: "f1", groupId: "g1", groupName: "Iniciación", clubCustomerId: "cc1", customerName: "Marta", month: "2026-12",
  amountCents: 4500, listCents: 4500, discountCents: null, prorationNote: null, paidCents: 0, pendingCents: 4500,
  status: "PENDING", dueDate: "2026-12-10", paymentMethod: null, paidAt: null, cancelledAt: null, cancelReason: null,
  note: null, createdAt: "2026-12-01T10:00:00.000Z", createdByName: "Gestor", payments: [],
};

const partial = (status: SchoolFeeStatus, payments: SchoolFeePayment[]): SchoolFee => {
  const paidCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
  return { ...BASE, status, paidCents, pendingCents: BASE.amountCents - paidCents, payments };
};

const paid = (payments: SchoolFeePayment[], paidAt: string | null): SchoolFee => ({
  ...BASE, status: "PAID", paidCents: 4500, pendingCents: 0, paymentMethod: "CASH", paidAt, payments,
});

/** La cuota de la fila, tal como la da el back. */
export function feeOf(state: FeeState): SchoolFee {
  switch (state) {
    case "pending": return BASE;
    case "overdue": return { ...BASE, status: "OVERDUE" };
    case "partialToday": return partial("PARTIAL", [payment(1, 2000, PAID_TODAY_AT)]);
    case "partialYesterday": return partial("PARTIAL", [payment(1, 2000, PAID_YESTERDAY_AT)]);
    case "overduePartial": return partial("OVERDUE", [payment(1, 2000, PAID_TODAY_AT)]);
    case "mixedDays": return partial("PARTIAL", [payment(1, 2000, PAID_YESTERDAY_AT), payment(2, 1000, PAID_TODAY_AT)]);
    case "paidToday": return paid([payment(1, 4500, PAID_TODAY_AT)], PAID_TODAY_AT);
    case "paidYesterday": return paid([payment(1, 4500, PAID_YESTERDAY_AT)], PAID_YESTERDAY_AT);
    case "paidOld": return paid([], PAID_OLD_AT);
    case "paidOldToday": return paid([], PAID_TODAY_AT);
    case "cancelled":
      return { ...BASE, status: "CANCELLED", cancelledAt: "2026-12-05T10:00:00.000Z", cancelReason: "LEFT" };
    case "archived":
      return { ...BASE, month: "2020-10", status: "ARCHIVED", pendingCents: 0, dueDate: "2020-10-10" };
  }
}

// ── Qué ofrece ──────────────────────────────────────────────────────────────

export type FeeOffer = "collect" | "undo" | "undoLocked" | "recalculate" | "cancel" | "edit" | "none";
export const OFFER_ORDER: FeeOffer[] = ["collect", "undo", "undoLocked", "recalculate", "cancel", "edit", "none"];

export interface FeeRow {
  role:   ClubStaffRole;
  state:  FeeState;
  zone:   Zone;
  /** Lo que ofrece, en el orden de `OFFER_ORDER`. */
  offers: FeeOffer[];
}

/** Propietario y gestor (área «accounts»): la zona del club no cambia nada. */
const WITH_ACCOUNTS: Record<FeeState, FeeOffer[]> = {
  pending:          ["collect", "recalculate", "cancel", "edit"],
  overdue:          ["collect", "recalculate", "cancel", "edit"],
  partialToday:     ["collect", "undo", "edit"],
  partialYesterday: ["collect", "undo", "edit"],
  overduePartial:   ["collect", "undo", "edit"],
  mixedDays:        ["collect", "undo", "edit"],
  paidToday:        ["undo", "edit"],
  paidYesterday:    ["undo", "edit"],
  paidOld:          ["undo", "edit"],
  paidOldToday:     ["undo", "edit"],
  cancelled:        ["none"],
  archived:         ["none"],
};

/**
 * Recepción, con la zona del club: no recalcula, y solo quita lo cobrado hoy
 * (todos los pagos de la cuota, como el back: con uno de ayer, `undoLocked`).
 */
const RECEPTION: Record<FeeState, FeeOffer[]> = {
  ...WITH_ACCOUNTS,
  pending:          ["collect", "cancel", "edit"],
  overdue:          ["collect", "cancel", "edit"],
  partialYesterday: ["collect", "undoLocked", "edit"],
  mixedDays:        ["collect", "undoLocked", "edit"],
  paidYesterday:    ["undoLocked", "edit"],
  paidOld:          ["undoLocked", "edit"],
};

/** Recepción sin la zona del club: no se sabe de qué día es nada, todo cobro es de otro día. */
const RECEPTION_NO_ZONE: Record<FeeState, FeeOffer[]> = {
  ...RECEPTION,
  partialToday:   ["collect", "undoLocked", "edit"],
  overduePartial: ["collect", "undoLocked", "edit"],
  paidToday:      ["undoLocked", "edit"],
  paidOldToday:   ["undoLocked", "edit"],
};

const offersOf = (role: ClubStaffRole, state: FeeState, zone: Zone): FeeOffer[] => {
  if (role === "COACH") return ["none"];
  if (role === "RECEPTION") return (zone === null ? RECEPTION_NO_ZONE : RECEPTION)[state];
  return WITH_ACCOUNTS[state];
};

export const FEE_ROWS: FeeRow[] = ROLES.flatMap((role) =>
  FEE_STATES.flatMap((state) =>
    ZONES.map((zone) => ({ role, state, zone, offers: offersOf(role, state, zone) })),
  ),
);

export interface ExtraFeeRow {
  name:   string;
  role:   ClubStaffRole;
  fee:    SchoolFee;
  offers: FeeOffer[];
}

/** Los casos con su porqué que la tabla de arriba no cubre. */
export const EXTRA_FEE_ROWS: ExtraFeeRow[] = [
  {
    name: "un cobro de las 00:30 de hoy en Madrid (ayer en UTC) es de hoy: recepción lo quita",
    role: "RECEPTION", fee: partial("PARTIAL", [payment(1, 2000, PAID_TODAY_EARLY_AT)]), offers: ["collect", "undo", "edit"],
  },
  {
    name: "un cobro de las 23:00 de ayer en Madrid (hoy en UTC) es de ayer: recepción no lo quita",
    role: "RECEPTION", fee: partial("PARTIAL", [payment(1, 2000, PAID_YESTERDAY_LATE_AT)]), offers: ["collect", "undoLocked", "edit"],
  },
  {
    name: "una cuota a 0 € sin pagos: nada que cobrar, pero se puede recalcular, anular y editar",
    role: "OWNER", fee: { ...BASE, amountCents: 0, pendingCents: 0, status: "PAID" }, offers: ["recalculate", "cancel", "edit"],
  },
  {
    name: "una cuota pagada entera sin pagos ni fecha (solo el método): tiene cobro, ni se recalcula ni se anula",
    role: "OWNER", fee: { ...BASE, status: "PAID", pendingCents: 0, paidCents: 4500, paymentMethod: "CASH" }, offers: ["undo", "edit"],
  },
  {
    name: "una cuota archivada con importes de cobro: sigue sin ofrecer nada, ni al propietario",
    role: "OWNER", fee: { ...feeOf("archived"), pendingCents: 4500 }, offers: ["none"],
  },
];
