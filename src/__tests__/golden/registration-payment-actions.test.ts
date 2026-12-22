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
  EXTRA_PERMISSION_ROWS, PERMISSION_ROWS, registrationFor,
  type PermissionRow, type RegistrationOffer,
} from "./registration-money-rows";

const canOf = (role: ClubStaffRole) => (area: ClubArea, level: AccessLevel = "read") => canAccess([role], area, level);
const ORDER: RegistrationOffer[] = ["collect", "correct"];
const PAID = { none: "sin cobros", titular: "cobró la titular", partner: "cobró la compañera", both: "cobraron las dos" };
const label = ({ context: c }: PermissionRow) => `${c.role} · ${c.status} · ${PAID[c.paid]} · ${c.kind}`;

function offersFor({ context: c }: Pick<PermissionRow, "context">): RegistrationOffer[] {
  const actions = registrationPaymentActions(registrationFor(c), canOf(c.role));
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
