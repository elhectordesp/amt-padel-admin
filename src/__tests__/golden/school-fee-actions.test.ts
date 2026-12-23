/**
 * Dorados de lo que ofrece una cuota de la escuela (R4, E0): la columna de
 * lógica pura. `schoolFeeActions` contra la tabla de `school-fee-rows.ts` con los
 * permisos de verdad de cada rol (`club-permissions.ts`), y el resto de la
 * lógica que decide el dinero de las cuotas: quitar un pago concreto, el mes
 * anterior, el cobro que se puede deshacer y los 409 de la escuela.
 */
import { describe, it, expect } from "vitest";
import { canAccess, type AccessLevel, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import { ApiError } from "@/lib/api";
import {
  canUndoPaymentOf, collectionOf, feeHasPayment, isNothingPending, isPreviousMonthFee, isSchoolMoneyConflict, isStaleCollect,
  privateClassUnpayActions, schoolFeeActions, schoolMoneyErrorText,
} from "@/lib/utils/school-fee-actions";
import type { SchoolFee } from "@/types/school-billing";
import {
  EXTRA_FEE_ROWS, FEE_ROWS, FEE_STATES, MADRID, NOW, OFFER_ORDER, PAID_OLD_AT, PAID_TODAY_AT, PAID_TODAY_EARLY_AT,
  PAID_YESTERDAY_AT, PAID_YESTERDAY_LATE_AT, ROLES, ZONES, feeOf, type ExtraFeeRow, type FeeOffer, type FeeRow, type Zone,
} from "./school-fee-rows";

const canOf = (role: ClubStaffRole) => (area: ClubArea, level: AccessLevel = "read") => canAccess([role], area, level);

function offersFor(role: ClubStaffRole, fee: SchoolFee, zone: Zone): FeeOffer[] {
  const actions = schoolFeeActions(fee, canOf(role), { timeZone: zone, now: NOW });
  return OFFER_ORDER.filter((offer) => actions[offer]);
}

const label = ({ role, state, zone }: FeeRow) => `${role} · ${state} · ${zone ?? "sin zona del club"}`;
const rowsOf = (pick: (r: FeeRow) => boolean) => FEE_ROWS.filter(pick);

describe("schoolFeeActions: lo que ofrece cada cuota", () => {
  it.each(FEE_ROWS.map((row) => [label(row), row] as const))("%s", (_name, row) => {
    expect(offersFor(row.role, feeOf(row.state), row.zone)).toEqual(row.offers);
  });

  it.each(EXTRA_FEE_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row: ExtraFeeRow) => {
    expect(offersFor(row.role, row.fee, MADRID)).toEqual(row.offers);
  });

  it("la tabla cubre los 4 roles, los 12 estados de la cuota y con y sin la zona del club", () => {
    expect(FEE_ROWS).toHaveLength(ROLES.length * FEE_STATES.length * ZONES.length);
    expect(FEE_ROWS).toHaveLength(4 * 12 * 2);
  });

  it("el entrenador nunca ve nada para hacer con una cuota", () => {
    const rows = rowsOf((r) => r.role === "COACH");
    expect(rows).toHaveLength(FEE_STATES.length * ZONES.length);
    expect(rows.every((r) => r.offers.length === 1 && r.offers[0] === "none")).toBe(true);
  });

  it("anulada y archivada no ofrecen nada, ni al propietario", () => {
    for (const state of ["cancelled", "archived"] as const) {
      for (const role of ROLES) {
        for (const zone of ZONES) expect(offersFor(role, feeOf(state), zone)).toEqual(["none"]);
      }
    }
  });

  it("recepción no recalcula nunca: cambia el importe y el descuento, es de «accounts»", () => {
    const rows = rowsOf((r) => r.role === "RECEPTION");
    expect(rows.some((r) => r.offers.includes("recalculate"))).toBe(false);
    expect(rowsOf((r) => r.role === "OWNER" && r.offers.includes("recalculate")).length).toBeGreaterThan(0);
  });

  it("recepción anula una cuota sin pagos (el back solo pide escribir la escuela) y no una con pagos", () => {
    expect(offersFor("RECEPTION", feeOf("pending"), MADRID)).toContain("cancel");
    for (const state of ["partialToday", "partialYesterday", "overduePartial", "mixedDays", "paidToday", "paidOld"] as const) {
      expect(offersFor("RECEPTION", feeOf(state), MADRID)).not.toContain("cancel");
    }
  });

  it("recepción quita un cobro solo si TODOS sus pagos son de hoy, y si no lo dice (`undoLocked`)", () => {
    const today = ["partialToday", "overduePartial", "paidToday", "paidOldToday"] as const;
    const other = ["partialYesterday", "mixedDays", "paidYesterday", "paidOld"] as const;
    for (const state of today) expect(offersFor("RECEPTION", feeOf(state), MADRID)).toContain("undo");
    for (const state of other) {
      const offers = offersFor("RECEPTION", feeOf(state), MADRID);
      expect(offers).toContain("undoLocked");
      expect(offers).not.toContain("undo");
    }
  });

  it("propietario y gestor quitan cualquier cobro, de hoy o de otro día, y nunca ven `undoLocked`", () => {
    for (const role of ["OWNER", "MANAGER"] as const) {
      for (const state of FEE_STATES) {
        expect(offersFor(role, feeOf(state), MADRID)).not.toContain("undoLocked");
      }
      expect(offersFor(role, feeOf("paidYesterday"), MADRID)).toContain("undo");
      expect(offersFor(role, feeOf("paidOld"), null)).toContain("undo");
    }
  });

  it("sin la zona del club no se sabe de qué día es un cobro: recepción no lo quita (lo estricto)", () => {
    expect(offersFor("RECEPTION", feeOf("paidToday"), null)).toEqual(["undoLocked", "edit"]);
    expect(offersFor("RECEPTION", feeOf("paidToday"), MADRID)).toEqual(["undo", "edit"]);
  });
});

describe("feeHasPayment: como `unpay` y `assertNoPayments` del back", () => {
  const base: Pick<SchoolFee, "payments" | "paidAt" | "paymentMethod"> = { payments: [], paidAt: null, paymentMethod: null };

  it("sin pagos, sin fecha ni método: sin cobro", () => {
    expect(feeHasPayment(base)).toBe(false);
  });

  it.each<[string, Partial<typeof base>]>([
    ["con un pago apuntado", { payments: feeOf("partialToday").payments }],
    ["con la fecha de cuando se pagó entera", { paidAt: PAID_OLD_AT }],
    ["con solo el método del resumen", { paymentMethod: "CASH" }],
  ])("%s: con cobro", (_name, patch) => {
    expect(feeHasPayment({ ...base, ...patch })).toBe(true);
  });
});

describe("canUndoPaymentOf: quitar un pago concreto desde «Pagos de la cuota»", () => {
  const clock = { timeZone: MADRID, now: NOW };

  it.each<[ClubStaffRole, string, boolean]>([
    ["OWNER", PAID_TODAY_AT, true],
    ["OWNER", PAID_YESTERDAY_AT, true],
    ["MANAGER", PAID_OLD_AT, true],
    ["RECEPTION", PAID_TODAY_AT, true],
    ["RECEPTION", PAID_TODAY_EARLY_AT, true],
    ["RECEPTION", PAID_YESTERDAY_AT, false],
    ["RECEPTION", PAID_YESTERDAY_LATE_AT, false],
    ["COACH", PAID_TODAY_AT, false],
  ])("%s · %s: %s", (role, paidAt, expected) => {
    expect(canUndoPaymentOf(paidAt, canOf(role), clock)).toBe(expected);
  });

  it("sin la zona del club, recepción no lo quita; propietario y gestor, sí", () => {
    expect(canUndoPaymentOf(PAID_TODAY_AT, canOf("RECEPTION"), { timeZone: null, now: NOW })).toBe(false);
    expect(canUndoPaymentOf(PAID_TODAY_AT, canOf("OWNER"), { timeZone: null, now: NOW })).toBe(true);
  });
});

describe("privateClassUnpayActions: quitar el cobro de un alumno de una clase privada, como el back", () => {
  const clock = { timeZone: MADRID, now: NOW };
  const paid = (paidAt: string | null) => ({ paid: true, paidAt });
  const offers = (role: ClubStaffRole, student: { paid: boolean; paidAt: string | null }, c: { timeZone: string | null; now: Date } = clock) =>
    privateClassUnpayActions(student, canOf(role), c);

  it.each<[ClubStaffRole, string, "undo" | "undoLocked"]>([
    ["OWNER", PAID_TODAY_AT, "undo"],
    ["OWNER", PAID_OLD_AT, "undo"],
    ["MANAGER", PAID_YESTERDAY_AT, "undo"],
    ["RECEPTION", PAID_TODAY_AT, "undo"],
    ["RECEPTION", PAID_TODAY_EARLY_AT, "undo"],
    ["RECEPTION", PAID_YESTERDAY_AT, "undoLocked"],
    ["RECEPTION", PAID_YESTERDAY_LATE_AT, "undoLocked"],
    ["RECEPTION", PAID_OLD_AT, "undoLocked"],
  ])("%s · cobrado %s: %s", (role, paidAt, offered) => {
    expect(offers(role, paid(paidAt))).toEqual({ undo: offered === "undo", undoLocked: offered === "undoLocked" });
  });

  it("un cobro sin fecha cuenta como de otro día: lo quita quien lleva las cuentas, no recepción", () => {
    expect(offers("RECEPTION", paid(null))).toEqual({ undo: false, undoLocked: true });
    expect(offers("OWNER", paid(null))).toEqual({ undo: true, undoLocked: false });
  });

  it("sin la zona del club no se sabe qué es «hoy»: recepción no lo quita; propietario y gestor, sí", () => {
    const noZone = { timeZone: null, now: NOW };
    expect(offers("RECEPTION", paid(PAID_TODAY_AT), noZone)).toEqual({ undo: false, undoLocked: true });
    expect(offers("MANAGER", paid(PAID_TODAY_AT), noZone)).toEqual({ undo: true, undoLocked: false });
  });

  it("sin cobro no hay nada que quitar, ni el aviso; y quien no escribe la escuela (el entrenador) no ve nada", () => {
    expect(offers("OWNER", { paid: false, paidAt: null })).toEqual({ undo: false, undoLocked: false });
    expect(offers("COACH", paid(PAID_TODAY_AT))).toEqual({ undo: false, undoLocked: false });
  });
});

describe("isPreviousMonthFee: «Mes anterior»", () => {
  it.each<[string, string, boolean]>([
    ["el mes de hoy", "2026-12", false],
    ["el mes pasado", "2026-11", true],
    ["el año pasado", "2025-12", true],
    ["un mes futuro", "2027-01", false],
  ])("%s (%s): %s", (_name, month, expected) => {
    expect(isPreviousMonthFee({ month }, { timeZone: MADRID, now: NOW })).toBe(expected);
  });

  it("el día 1 de madrugada en Madrid ya es el mes nuevo, aunque en UTC sea el anterior", () => {
    const now = new Date("2026-11-30T23:30:00.000Z");
    expect(isPreviousMonthFee({ month: "2026-11" }, { timeZone: MADRID, now })).toBe(true);
  });

  it("sin la zona del club no se sabe: no se marca", () => {
    expect(isPreviousMonthFee({ month: "2020-01" }, { timeZone: null, now: NOW })).toBe(false);
  });
});

describe("collectionOf: el cobro que se acaba de hacer, para su «Deshacer»", () => {
  const pay = (id: string, collectionId: string, amountCents: number, paymentMethod = "CASH") => ({
    id, collectionId, amountCents, paymentMethod, bizumPartnerName: null, paidAt: PAID_TODAY_AT, paidByName: "Recepción",
  });

  it("una cuota, un cobro nuevo: su collectionId", () => {
    expect(collectionOf([{ payments: [pay("p1", "old", 1000), pay("p2", "new", 2000)] }], { amountCents: 2000, method: "CASH" })).toBe("new");
  });

  it("varias cuotas: el cobro que está en todas y suma el total", () => {
    const touched = [
      { payments: [pay("p1", "new", 3000)] },
      { payments: [pay("p2", "older", 500), pay("p3", "new", 1500)] },
    ];
    expect(collectionOf(touched, { amountCents: 4500, method: "CASH" })).toBe("new");
  });

  it("un cobro de otro aparato con un paidAt posterior no se confunde con el nuestro", () => {
    const touched = [{ payments: [pay("p1", "ours", 2000), { ...pay("p2", "theirs", 500), paidAt: "2026-12-15T10:00:05.000Z" }] }];
    expect(collectionOf(touched, { amountCents: 2000, method: "CASH" })).toBe("ours");
  });

  it("si otro aparato cobró lo mismo a la vez (dos cobros iguales), no hay «Deshacer»: no se sabe cuál es", () => {
    const touched = [{ payments: [pay("p1", "a", 2000), pay("p2", "b", 2000)] }];
    expect(collectionOf(touched, { amountCents: 2000, method: "CASH" })).toBeNull();
  });

  it("si el método o el total no coinciden con lo que se cobró, no hay «Deshacer»", () => {
    const touched = [{ payments: [pay("p1", "a", 2000)] }];
    expect(collectionOf(touched, { amountCents: 2000, method: "CARD" })).toBeNull();
    expect(collectionOf(touched, { amountCents: 1500, method: "CASH" })).toBeNull();
  });

  it("un cobro que no llega a todas las cuotas tocadas no es el nuestro", () => {
    const touched = [{ payments: [pay("p1", "a", 1000)] }, { payments: [pay("p2", "b", 1000)] }];
    expect(collectionOf(touched, { amountCents: 2000, method: "CASH" })).toBeNull();
  });

  it("sin cuotas tocadas, nada", () => {
    expect(collectionOf([], { amountCents: 2000, method: "CASH" })).toBeNull();
  });
});

describe("los 409 de la escuela", () => {
  const conflict = (code: string, message = "Mensaje del back") => new ApiError(message, 409, code);

  it.each([
    "SCHOOL_FEE_PAID", "SCHOOL_FEE_CANCELLED", "SCHOOL_FEE_ARCHIVED", "SCHOOL_FEE_PENDING_CHANGED",
    "SCHOOL_PRIVATE_CLASS_PAID", "SCHOOL_PRIVATE_CLASS_CANCELLED",
  ])(
    "%s es un conflicto: recarga y avisa",
    (code) => {
      expect(isSchoolMoneyConflict(conflict(code))).toBe(true);
    },
  );

  it("incluye también los de las guardas del dinero de R2a y R2b (el bono archivado de una clase privada)", () => {
    expect(isSchoolMoneyConflict(conflict("CLUB_VOUCHER_ARCHIVED"))).toBe(true);
    expect(isSchoolMoneyConflict(conflict("PAYMENT_CHANGED"))).toBe(true);
  });

  it("un 400 de validación, un 403 de rol o una caída de red no son un conflicto", () => {
    expect(isSchoolMoneyConflict(new ApiError("El importe supera lo pendiente", 400, "SCHOOL_FEE_OVERPAID"))).toBe(false);
    expect(isSchoolMoneyConflict(new ApiError("Tu rol no permite esta acción", 403, "CLUB_ROLE_FORBIDDEN"))).toBe(false);
    expect(isSchoolMoneyConflict(new Error("Network Error"))).toBe(false);
    expect(isSchoolMoneyConflict(null)).toBe(false);
  });

  it("«ya cobrada» y «anulada» se dicen en llano y dicen que se ha recargado, no «quítale el cobro antes»", () => {
    expect(schoolMoneyErrorText(conflict("SCHOOL_FEE_PAID", "La cuota ya está cobrada: quítale el cobro antes"))).toBe(
      "Esta cuota ya estaba cobrada: otro aparato la ha cobrado. Hemos recargado la lista.",
    );
    expect(schoolMoneyErrorText(conflict("SCHOOL_FEE_CANCELLED"))).toBe("Esta cuota se ha anulado desde otro aparato. Hemos recargado la lista.");
    expect(schoolMoneyErrorText(conflict("SCHOOL_FEE_PENDING_CHANGED"))).toBe(
      "Las cuotas pendientes han cambiado desde otro aparato; revísalas. Hemos recargado la lista.",
    );
    expect(schoolMoneyErrorText(conflict("SCHOOL_PRIVATE_CLASS_PAID"))).toContain("ya había pagado la clase");
    expect(schoolMoneyErrorText(conflict("SCHOOL_PRIVATE_CLASS_CANCELLED"))).toContain("cancelado");
  });

  it("cobrar un importe a un alumno que otro aparato ya había cobrado (400 sin nada pendiente o con menos) pide recargar, sin ser un conflicto de guarda", () => {
    const invalid = new ApiError("No hay nada pendiente", 400, "SCHOOL_FEE_INVALID");
    const overpaid = new ApiError("El importe supera lo pendiente", 400, "SCHOOL_FEE_OVERPAID");
    expect(isStaleCollect(invalid)).toBe(true);
    expect(isStaleCollect(overpaid)).toBe(true);
    expect(isSchoolMoneyConflict(invalid)).toBe(false);
    expect(isSchoolMoneyConflict(overpaid)).toBe(false);
  });

  it("«ya no queda nada pendiente» (400 SCHOOL_FEE_INVALID) es lo que cierra la ventana; «queda menos» (SCHOOL_FEE_OVERPAID), no", () => {
    expect(isNothingPending(new ApiError("No hay nada pendiente", 400, "SCHOOL_FEE_INVALID"))).toBe(true);
    expect(isNothingPending(new ApiError("El importe supera lo pendiente", 400, "SCHOOL_FEE_OVERPAID"))).toBe(false);
    expect(isNothingPending(new ApiError("Importe inválido", 400, "VALIDATION_ERROR"))).toBe(false);
    expect(isNothingPending(new ApiError("Ya cobrada", 409, "SCHOOL_FEE_PAID"))).toBe(false);
    expect(isNothingPending(new ApiError("Pendiente", 500, "SCHOOL_FEE_INVALID"))).toBe(false);
    expect(isNothingPending(new Error("Network Error"))).toBe(false);
    expect(isNothingPending(null)).toBe(false);
  });

  it("un importe que no es válido por otra causa, un 409 o una caída de red no piden recargar el cobro", () => {
    expect(isStaleCollect(new ApiError("Importe inválido", 400, "VALIDATION_ERROR"))).toBe(false);
    expect(isStaleCollect(new ApiError("Ya cobrada", 409, "SCHOOL_FEE_PAID"))).toBe(false);
    expect(isStaleCollect(new ApiError("Pendiente", 500, "SCHOOL_FEE_INVALID"))).toBe(false);
    expect(isStaleCollect(new Error("Network Error"))).toBe(false);
    expect(isStaleCollect(null)).toBe(false);
  });

  it("«archivada» sale con el texto del módulo Cuentas, y un error sin código conocido, con el mensaje del back", () => {
    expect(schoolMoneyErrorText(conflict("SCHOOL_FEE_ARCHIVED"))).toBe(
      "La cuota tiene más de 6 años: está archivada y solo se puede consultar.",
    );
    expect(schoolMoneyErrorText(new ApiError("Tu rol en este club no permite esta acción", 403, "CLUB_ROLE_FORBIDDEN"))).toBe(
      "Tu rol en este club no permite esta acción",
    );
  });
});
