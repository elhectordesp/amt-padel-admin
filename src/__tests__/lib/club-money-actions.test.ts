/**
 * Lo que se puede hacer con una deuda o un bono (R2b E2), con los 6 roles del
 * club, con Cuentas o sin él y con el cobro de hoy o de otro día (en la hora del
 * club), y lo que la guarda compara de un cobro. Puro: sin red ni navegador.
 */
import { describe, it, expect } from "vitest";
import { CLUB_STAFF_ROLES, canAccess, type ClubStaffRole } from "@/lib/club-permissions";
import type { ClubDebt } from "@/lib/services/club-debts";
import type { ClubVoucher, ClubVoucherUse } from "@/lib/services/club-vouchers";
import type { DebtItem } from "@/lib/services/cash";
import {
  AREA_OF, UNPAID_VOUCHER_EXPECTED, assertChargedTotal, counterPaymentOf, debtActions, debtPaymentExpected, lastManualUse,
  voucherActions, voucherPaymentExpected,
} from "@/lib/utils/club-money-actions";

/** Miércoles 28/10/2026 a las 11:00 de Madrid. */
const NOW = new Date("2026-10-28T10:00:00.000Z");
const TZ = "Europe/Madrid";
const CLOCK = { timeZone: TZ, now: NOW };
const TODAY = "2026-10-28T09:30:00.000Z";
const YESTERDAY = "2026-10-27T10:00:00.000Z";
/** 00:30 del 28 en Madrid: hoy en el club, ayer en UTC. */
const JUST_AFTER_MIDNIGHT = "2026-10-27T23:30:00.000Z";

const canOf = (role: ClubStaffRole) => (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
  canAccess([role], area, level);

/** Los roles que escriben en la caja y en las cuentas, como la tabla de permisos. */
const CASH: ClubStaffRole[] = ["OWNER", "MANAGER", "RECEPTION"];
const ACCOUNTS: ClubStaffRole[] = ["OWNER", "MANAGER"];

const debt = (patch: Partial<ClubDebt> = {}) => ({
  status: "OPEN" as ClubDebt["status"], paidAt: null as string | null,
  paymentMethod: null as string | null, bizumPartnerId: null as string | null, ...patch,
});
/** Una deuda cobrada con sus datos de cobro (método y fecha). */
const paidDebt = (paidAt: string | null) => debt({ status: "PAID", paymentMethod: "CASH", paidAt });

describe("debtActions: los 6 roles, con Cuentas, hoy y otro día", () => {
  const NONE = { pay: false, undo: false, undoLocked: false, forgive: false, reopen: false };

  it.each(CLUB_STAFF_ROLES)("%s con una deuda abierta", (role) => {
    const actions = debtActions(debt(), canOf(role), { ...CLOCK, accountsOn: true });
    expect(actions).toEqual({ ...NONE, pay: CASH.includes(role), forgive: ACCOUNTS.includes(role) });
  });

  it.each(CLUB_STAFF_ROLES)("%s con una deuda cobrada hoy: quien escribe en la caja la deshace", (role) => {
    const actions = debtActions(paidDebt(TODAY), canOf(role), { ...CLOCK, accountsOn: true });
    expect(actions).toEqual({ ...NONE, undo: CASH.includes(role) });
  });

  it.each(CLUB_STAFF_ROLES)("%s con una deuda cobrada otro día: solo con «accounts»; recepción lo ve dicho", (role) => {
    const actions = debtActions(paidDebt(YESTERDAY), canOf(role), { ...CLOCK, accountsOn: true });
    expect(actions).toEqual({
      ...NONE,
      undo: ACCOUNTS.includes(role),
      undoLocked: role === "RECEPTION",
    });
  });

  it("un cobro sin fecha cuenta como de otro día: recepción no lo deshace", () => {
    const paid = paidDebt(null);
    expect(debtActions(paid, canOf("RECEPTION"), { ...CLOCK, accountsOn: true })).toMatchObject({ undo: false, undoLocked: true });
    expect(debtActions(paid, canOf("MANAGER"), { ...CLOCK, accountsOn: true })).toMatchObject({ undo: true, undoLocked: false });
  });

  it("hoy es el día en la hora del club, no en UTC: a las 00:30 de Madrid sigue siendo de hoy", () => {
    const paid = paidDebt(JUST_AFTER_MIDNIGHT);
    expect(debtActions(paid, canOf("RECEPTION"), { ...CLOCK, accountsOn: true })).toMatchObject({ undo: true, undoLocked: false });
  });

  it("sin saber la zona del club, lo estricto: recepción no deshace", () => {
    const paid = paidDebt(TODAY);
    expect(debtActions(paid, canOf("RECEPTION"), { timeZone: null, now: NOW, accountsOn: true })).toMatchObject({
      undo: false, undoLocked: true,
    });
  });

  it.each(CLUB_STAFF_ROLES)("%s con una deuda cobrada sin datos de cobro (se borraron por antigüedad): no se ofrece deshacerla ni se dice «de otro día»", (role) => {
    // Sin método ni fecha no hay guarda con la que pedírselo al back: ofrecerlo acabaría en un fallo
    for (const paid of [debt({ status: "PAID" }), debt({ status: "PAID", paidAt: TODAY }), debt({ status: "PAID", paidAt: YESTERDAY })])
      expect(debtActions(paid, canOf(role), { ...CLOCK, accountsOn: true })).toEqual(NONE);
  });

  it.each(["FORGIVEN", "LOST"] as const)("una deuda %s: solo se reabre con «accounts»", (status) => {
    for (const role of CLUB_STAFF_ROLES)
      expect(debtActions(debt({ status }), canOf(role), { ...CLOCK, accountsOn: true })).toEqual({
        ...NONE, reopen: ACCOUNTS.includes(role),
      });
  });

  it.each(CLUB_STAFF_ROLES)("%s sin Cuentas: no hay deudas que tocar, de ningún estado", (role) => {
    for (const d of [debt(), paidDebt(TODAY), debt({ status: "LOST" })])
      expect(debtActions(d, canOf(role), { ...CLOCK, accountsOn: false })).toEqual(NONE);
  });
});

const voucher = (patch: Partial<ClubVoucher> = {}) => ({
  status: "ACTIVE" as ClubVoucher["status"], paid: false, archived: false, paidAt: null as string | null,
  paymentMethod: null as string | null, bizumPartnerId: null as string | null,
  kind: "COURT" as ClubVoucher["kind"], remainingSessions: 7, uses: [] as ClubVoucherUse[], ...patch,
});
/** Un bono cobrado con sus datos de cobro (método y fecha). */
const paidVoucher = (paidAt: string | null) => voucher({ paid: true, paymentMethod: "CASH", paidAt });
const manualUse = (id: string, usedAt: string): ClubVoucherUse => ({
  id, type: "MANUAL", bookingId: null, privateClassId: null, usedAt, startsAt: null, courtName: null, groupName: null,
  manualDate: "2026-10-20", note: null,
});
const NO_VOUCHER = {
  collect: false, removeCollection: false, removeLocked: false, cancel: false, addClass: false, removeLastClass: false,
};

describe("voucherActions: los 6 roles, hoy y otro día (sin mirar Cuentas: un bono se cobra igual)", () => {
  it.each(CLUB_STAFF_ROLES)("%s con un bono sin cobrar: cobrarlo y cancelarlo, si escribe en la caja", (role) => {
    const actions = voucherActions(voucher(), canOf(role), CLOCK);
    expect(actions).toEqual(CASH.includes(role) ? { ...NO_VOUCHER, collect: true, cancel: true } : NO_VOUCHER);
  });

  it.each(CLUB_STAFF_ROLES)("%s con un bono cobrado hoy: quitar el cobro y cancelar", (role) => {
    const actions = voucherActions(paidVoucher(TODAY), canOf(role), CLOCK);
    expect(actions).toEqual(CASH.includes(role) ? { ...NO_VOUCHER, removeCollection: true, cancel: true } : NO_VOUCHER);
  });

  it.each(CLUB_STAFF_ROLES)("%s con un bono cobrado ayer: solo con «accounts» se quita el cobro; recepción lo ve dicho", (role) => {
    const actions = voucherActions(paidVoucher(YESTERDAY), canOf(role), CLOCK);
    expect(actions).toEqual(
      !CASH.includes(role)
        ? NO_VOUCHER
        : { ...NO_VOUCHER, cancel: true, removeCollection: ACCOUNTS.includes(role), removeLocked: role === "RECEPTION" },
    );
  });

  it("un bono cobrado sin fecha cuenta como de otro día", () => {
    const paid = paidVoucher(null);
    expect(voucherActions(paid, canOf("RECEPTION"), CLOCK)).toMatchObject({ removeCollection: false, removeLocked: true });
    expect(voucherActions(paid, canOf("OWNER"), CLOCK)).toMatchObject({ removeCollection: true, removeLocked: false });
  });

  it.each(CASH)("%s con un bono cobrado sin método (datos de cobro borrados): ni se quita el cobro ni se dice «de otro día»; se cancela", (role) => {
    for (const paidAt of [null, TODAY, YESTERDAY])
      expect(voucherActions(voucher({ paid: true, paymentMethod: null, paidAt }), canOf(role), CLOCK)).toEqual({
        ...NO_VOUCHER, cancel: true,
      });
  });

  it.each(CASH)("%s con un bono archivado: ni se cobra ni se le quita el cobro, pero se cancela", (role) => {
    for (const paid of [false, true])
      expect(voucherActions(voucher({ archived: true, paid, paidAt: null }), canOf(role), CLOCK)).toEqual({
        ...NO_VOUCHER, cancel: true,
      });
  });

  it.each(CASH)("%s con un bono cancelado: nada", (role) => {
    expect(voucherActions(voucher({ status: "CANCELLED", paid: true, paidAt: TODAY }), canOf(role), CLOCK)).toEqual(NO_VOUCHER);
  });

  it("los bonos caducados o agotados siguen admitiendo cobro y cancelación (solo el cancelado no)", () => {
    for (const status of ["EXHAUSTED", "EXPIRED"] as const)
      expect(voucherActions(voucher({ status }), canOf("RECEPTION"), CLOCK)).toMatchObject({ collect: true, cancel: true });
  });

  it("«+1 clase»: solo un bono de la escuela, activo y con clases por gastar", () => {
    const school = voucher({ kind: "SCHOOL_CLASS" });
    expect(voucherActions(school, canOf("RECEPTION"), CLOCK).addClass).toBe(true);
    expect(voucherActions({ ...school, remainingSessions: 0 }, canOf("RECEPTION"), CLOCK).addClass).toBe(false);
    expect(voucherActions({ ...school, status: "EXPIRED" }, canOf("RECEPTION"), CLOCK).addClass).toBe(false);
    expect(voucherActions(voucher({ kind: "PRIVATE_CLASS" }), canOf("RECEPTION"), CLOCK).addClass).toBe(false);
    expect(voucherActions(voucher({ kind: "COURT" }), canOf("RECEPTION"), CLOCK).addClass).toBe(false);
  });

  it("«Quitar la última»: solo si hay una clase apuntada a mano", () => {
    const withManual = voucher({ kind: "SCHOOL_CLASS", uses: [manualUse("u1", "2026-10-20T10:00:00.000Z")] });
    expect(voucherActions(withManual, canOf("RECEPTION"), CLOCK).removeLastClass).toBe(true);
    expect(voucherActions(voucher({ kind: "SCHOOL_CLASS" }), canOf("RECEPTION"), CLOCK).removeLastClass).toBe(false);
  });
});

describe("lastManualUse", () => {
  it("el más reciente de los apuntados a mano, y nada si no hay", () => {
    const uses = [
      manualUse("u1", "2026-10-20T10:00:00.000Z"),
      manualUse("u2", "2026-10-22T10:00:00.000Z"),
      { ...manualUse("u3", "2026-10-25T10:00:00.000Z"), type: "BOOKING" as const },
    ];
    expect(lastManualUse({ uses })?.id).toBe("u2");
    expect(lastManualUse({ uses: [uses[2]] })).toBeNull();
    expect(lastManualUse({ uses: [] })).toBeNull();
  });
});

describe("debtPaymentExpected: el cobro de una deuda que se ve", () => {
  const PAID_AT = "2026-10-28T09:30:00.000Z";

  it("método y fecha; sin receptor si no es Bizum", () => {
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, bizumPartnerId: null })).toEqual({
      method: "CASH", paidAt: PAID_AT,
    });
  });

  it("Bizum a un socio: lleva el socio; al móvil del club, null (también se compara)", () => {
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1" })).toEqual({
      method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1",
    });
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "BIZUM", paidAt: PAID_AT, bizumPartnerId: null })).toEqual({
      method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: null,
    });
  });

  it("un Bizum del que no se sabe el receptor (el back no lo mandó) no lo compara", () => {
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "BIZUM", paidAt: PAID_AT })).toEqual({ method: "BIZUM", paidAt: PAID_AT });
  });

  it("un cobro sin fecha va con paidAt null: el back la pide siempre", () => {
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "CARD", paidAt: null, bizumPartnerId: null })).toEqual({
      method: "CARD", paidAt: null,
    });
  });

  it("sin cobro que comparar no hay guarda: una deuda abierta, o cobrada sin método (datos borrados)", () => {
    expect(debtPaymentExpected({ status: "OPEN", paymentMethod: null, paidAt: null, bizumPartnerId: null })).toBeUndefined();
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: null, paidAt: null, bizumPartnerId: null })).toBeUndefined();
    expect(debtPaymentExpected({ status: "PAID", paymentMethod: "VOUCHER", paidAt: PAID_AT, bizumPartnerId: null })).toBeUndefined();
  });
});

describe("voucherPaymentExpected: el cobro de un bono que se ve", () => {
  const PAID_AT = "2026-10-28T09:30:00.000Z";

  it("método y fecha, y el receptor del Bizum", () => {
    expect(voucherPaymentExpected({ paymentMethod: "CARD", paidAt: PAID_AT, bizumPartnerId: null })).toEqual({
      method: "CARD", paidAt: PAID_AT,
    });
    expect(voucherPaymentExpected({ paymentMethod: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1" })).toEqual({
      method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1",
    });
    expect(voucherPaymentExpected({ paymentMethod: "BIZUM", paidAt: null, bizumPartnerId: null })).toEqual({
      method: "BIZUM", paidAt: null, bizumPartnerId: null,
    });
  });

  it("sin método (sin cobrar o archivado) no hay cobro que comparar", () => {
    expect(voucherPaymentExpected({ paymentMethod: null, paidAt: null, bizumPartnerId: null })).toBeUndefined();
  });

  it("cobrarlo es «solo si sigue sin cobrar», sin más datos", () => {
    expect(UNPAID_VOUCHER_EXPECTED).toEqual({ method: "PENDING" });
  });
});

describe("counterPaymentOf y assertChargedTotal: de la ventana de cobro al back", () => {
  it.each(["CASH", "CARD", "TRANSFER", "OTHER"] as const)("%s va sin receptor", (method) => {
    expect(counterPaymentOf({ method })).toEqual({ method });
  });

  it("Bizum sin Cuentas (no se preguntó el receptor): sin bizumPartnerId", () => {
    expect(counterPaymentOf({ method: "BIZUM" })).toEqual({ method: "BIZUM" });
  });

  it("Bizum a un socio y al móvil del club (null)", () => {
    expect(counterPaymentOf({ method: "BIZUM", receiverId: "s1" })).toEqual({ method: "BIZUM", bizumPartnerId: "s1" });
    expect(counterPaymentOf({ method: "BIZUM", receiverId: null })).toEqual({ method: "BIZUM", bizumPartnerId: null });
  });

  it("un receptor que llega con otro método no se manda", () => {
    expect(counterPaymentOf({ method: "CASH", receiverId: "s1" })).toEqual({ method: "CASH" });
  });

  it.each(["DEBT", "VOUCHER"] as const)("«%s» no es un método del mostrador: se dice y no se cobra", (method) => {
    expect(() => counterPaymentOf({ method })).toThrow("Este cobro no admite ese método");
  });

  it("el importe de la ventana tiene que ser el que se cobra", () => {
    expect(() => assertChargedTotal({ totalCents: 1800 }, 1800)).not.toThrow();
    expect(() => assertChargedTotal({ totalCents: 1500 }, 1800)).toThrow("no es el de lo que se cobra");
    expect(() => assertChargedTotal({ totalCents: 0 }, 1800)).toThrow();
  });
});

describe("AREA_OF: quién cobra cada origen de «Sin cobrar» (como el back)", () => {
  const sources = Object.keys(AREA_OF) as DebtItem["source"][];

  it("cada origen se cobra con su área: la reserva con «bookings», la escuela con «school», lo demás con la caja", () => {
    expect(AREA_OF).toEqual({
      BOOKING: "bookings", BOOKING_PART: "cash", REGISTRATION: "cash", VOUCHER: "cash", SALE: "cash",
      SCHOOL_FEE: "school", PRIVATE_CLASS: "school", CLUB_DEBT: "cash",
    });
  });

  it("cubre todos los orígenes que puede traer el back", () => {
    expect([...sources].sort()).toEqual(
      ["BOOKING", "BOOKING_PART", "CLUB_DEBT", "PRIVATE_CLASS", "REGISTRATION", "SALE", "SCHOOL_FEE", "VOUCHER"],
    );
  });

  // Propietario, gestor y recepción escriben en las tres áreas; el resto no escribe en ninguna
  it.each([
    ["OWNER", sources],
    ["MANAGER", sources],
    ["RECEPTION", sources],
    ["TOURNAMENTS", []],
    ["RESULTS", []],
    ["COACH", []],
  ] as [ClubStaffRole, DebtItem["source"][]][])("%s cobra: %j", (role, expected) => {
    const collectable = sources.filter((source) => canAccess([role], AREA_OF[source], "write"));
    expect(collectable).toEqual(expected);
  });
});
