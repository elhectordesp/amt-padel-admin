/**
 * Dorados de lo que ofrece la fila de una inscripción para su dinero (R3, E1):
 * «Cobrar» y «Corregir cobro», con los permisos de verdad de cada rol
 * (`club-permissions.ts`), en torneo y en rueda. Una cancelada no se cobra,
 * pero su cobro se corrige (con cobros, el torneo o la categoría no se borra:
 * hay que quitarlos). Lo que pinta la fila de A (E2) sale de aquí.
 */
import { describe, it, expect } from "vitest";
import { canAccess, type AccessLevel, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import { registrationPaymentActions } from "@/lib/utils/registration-payment";
import {
  EXTRA_PERMISSION_ROWS, PAID_TOMORROW, PAID_YESTERDAY, PERMISSION_ROWS, REGISTRATION_CLOCK, registrationFor,
  type PermissionRow, type RegistrationContext, type RegistrationOffer,
} from "./registration-money-rows";

const canOf = (role: ClubStaffRole) => (area: ClubArea, level: AccessLevel = "read") => canAccess([role], area, level);
const ORDER: RegistrationOffer[] = ["collect", "correct"];
const PAID = { none: "sin cobros", titular: "cobró la titular", partner: "cobró la compañera", both: "cobraron las dos" };
const label = ({ context: c }: PermissionRow) => `${c.role} · ${c.status} · ${PAID[c.paid]} · ${c.kind}`;

function offersFor({ context: c }: Pick<PermissionRow, "context">): RegistrationOffer[] {
  const actions = registrationPaymentActions(registrationFor(c), canOf(c.role), REGISTRATION_CLOCK);
  return ORDER.filter((offer) => actions[offer]);
}

describe("registrationPaymentActions: lo que ofrece la fila para cobrar", () => {
  it.each(PERMISSION_ROWS.map((row) => [label(row), row] as const))("%s", (_name, row) => {
    expect(offersFor(row)).toEqual(row.offers);
  });

  it.each(EXTRA_PERMISSION_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(offersFor(row)).toEqual(row.offers);
  });

  it("la tabla cubre los 6 roles, los 4 estados, los 4 estados de cobro y torneo y rueda", () => {
    expect(PERMISSION_ROWS).toHaveLength(6 * 4 * 4 * 2);
  });

  it("Resultados y Entrenador no cobran ni corrigen: leer no basta, hace falta escribir en la caja o en los torneos", () => {
    const rows = PERMISSION_ROWS.filter((r) => r.context.role === "RESULTS" || r.context.role === "COACH");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.offers.length === 0)).toBe(true);
  });

  it("Recepción cobra y corrige, también el cobro de una cancelada", () => {
    const rows = PERMISSION_ROWS.filter((r) => r.context.role === "RECEPTION");
    expect(rows.some((r) => r.offers.includes("collect"))).toBe(true);
    expect(rows.some((r) => r.context.status === "CANCELLED" && r.offers.includes("correct"))).toBe(true);
  });

  it("una cancelada nunca se cobra, la lleve quien la lleve: solo se corrige su cobro", () => {
    const rows = PERMISSION_ROWS.filter((r) => r.context.status === "CANCELLED");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.offers.includes("collect"))).toBe(false);
    expect(rows.some((r) => r.offers.includes("correct"))).toBe(true);
  });

  it("una cancelada sin cobros no ofrece nada", () => {
    const rows = PERMISSION_ROWS.filter((r) => r.context.status === "CANCELLED" && r.context.paid === "none");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.offers.length === 0)).toBe(true);
  });
});

describe("registrationPaymentActions: corregir el cobro de otro día es de quien lleva las cuentas (como el back)", () => {
  const actions = (role: ClubStaffRole, over: Partial<RegistrationContext>, clock = REGISTRATION_CLOCK) =>
    registrationPaymentActions(registrationFor({ status: "CONFIRMED", paid: "both", ...over }), canOf(role), clock);

  // Con `accounts` en escritura (propietario y gestor): cualquier día, también sin fecha
  it.each(["OWNER", "MANAGER"] as const)("%s corrige el cobro de ayer, de mañana y sin fecha, de los dos lados", (role) => {
    for (const paidAt of [PAID_YESTERDAY, PAID_TOMORROW, null]) {
      const a = actions(role, { paidAt, partnerPaidAt: paidAt });
      expect(a.correct).toBe(true);
      expect(a.correctPlayers).toEqual(["titular", "partner"]);
      expect(a.lockedPlayers).toEqual([]);
    }
  });

  // Sin `accounts` (Torneos y Recepción): solo el de hoy
  it.each(["TOURNAMENTS", "RECEPTION"] as const)("%s corrige el cobro de hoy, de los dos lados", (role) => {
    const a = actions(role, {});
    expect(a.correct).toBe(true);
    expect(a.correctPlayers).toEqual(["titular", "partner"]);
    expect(a.lockedPlayers).toEqual([]);
  });

  it.each([
    ["de ayer", PAID_YESTERDAY],
    ["de mañana (no se sabe si la caja de ese día está abierta: el back lo rechaza)", PAID_TOMORROW],
    ["sin fecha (no se sabe de qué día es)", null],
  ])("Torneos y Recepción no corrigen un cobro %s, de ningún lado, y se dice de quién", (_name, paidAt) => {
    for (const role of ["TOURNAMENTS", "RECEPTION"] as const) {
      const a = actions(role, { paidAt, partnerPaidAt: paidAt });
      expect(a.correct).toBe(false);
      expect(a.correctPlayers).toEqual([]);
      expect(a.lockedPlayers).toEqual(["titular", "partner"]);
    }
  });

  it("se decide por lado: Ana cobró hoy y Bea otro día; solo se corrige el de Ana", () => {
    const a = actions("RECEPTION", { partnerPaidAt: PAID_YESTERDAY });
    expect(a.correct).toBe(true);
    expect(a.correctPlayers).toEqual(["titular"]);
    expect(a.lockedPlayers).toEqual(["partner"]);
    const b = actions("TOURNAMENTS", { paidAt: PAID_YESTERDAY });
    expect(b.correctPlayers).toEqual(["partner"]);
    expect(b.lockedPlayers).toEqual(["titular"]);
  });

  it("el lado sin cobrar no es de otro día: ni se corrige ni se bloquea", () => {
    const a = actions("RECEPTION", { paid: "titular" });
    expect(a.correctPlayers).toEqual(["titular"]);
    expect(a.lockedPlayers).toEqual([]);
  });

  it("el «hoy» es el de la zona del CLUB: un cobro a las 00:30 de Madrid es de hoy aunque en UTC sea de ayer", () => {
    const paidAt = "2026-12-16T23:30:00.000Z"; // 17/12 00:30 en Madrid
    const now = new Date("2026-12-17T00:10:00.000Z"); // 17/12 01:10 en Madrid; 17/12 00:10 en UTC
    expect(actions("RECEPTION", { paidAt, partnerPaidAt: paidAt }, { timeZone: "Europe/Madrid", now }).correctPlayers)
      .toEqual(["titular", "partner"]);
    expect(actions("RECEPTION", { paidAt, partnerPaidAt: paidAt }, { timeZone: "UTC", now }).correctPlayers).toEqual([]);
  });

  it("sin saber la zona del club, quien no lleva las cuentas no corrige, pero no se le dice que sea de otro día; propietario y gestor no dependen de ella", () => {
    const clock = { ...REGISTRATION_CLOCK, timeZone: null };
    expect(actions("RECEPTION", {}, clock)).toMatchObject({ correct: false, correctPlayers: [], lockedPlayers: [] });
    expect(actions("OWNER", {}, clock).correctPlayers).toEqual(["titular", "partner"]);
  });

  it("no cambia el «Cobrar»: Recepción sigue cobrando al lado que falta aunque el cobro del otro sea de otro día", () => {
    const a = actions("RECEPTION", { paid: "titular", paidAt: PAID_YESTERDAY });
    expect(a.collect).toBe(true);
    expect(a.correct).toBe(false);
  });
});
