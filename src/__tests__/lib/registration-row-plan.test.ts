/**
 * Qué ofrece la fila de una inscripción en A según el rol y el estado (R3 E2,
 * contrato §E2): una acción principal por fila y el resto en «⋯». Una sola
 * regla para la fila y la prueba por rol de la tabla.
 */
import { describe, it, expect } from "vitest";
import { canAccess, type ClubStaffRole } from "@/lib/club-permissions";
import { registrationRowPlan } from "@/lib/utils/registration-row-plan";
import type { RegistrationStatus } from "@/types";
import {
  PAID_YESTERDAY, REGISTRATION_CLOCK, registrationFor, type PaidState, type RegistrationContext,
} from "../golden/registration-money-rows";

const can = (role: ClubStaffRole) => (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
  canAccess([role], area, level);

function plan(
  role: ClubStaffRole, status: RegistrationStatus, paid: PaidState,
  over: { price?: number; solo?: boolean; perPlayer?: boolean; locked?: boolean; severalCategories?: boolean } & Pick<RegistrationContext, "paidAt" | "partnerPaidAt"> = {},
) {
  const { perPlayer, locked, severalCategories = true, ...ctx } = over;
  return registrationRowPlan({
    reg: registrationFor({ status, paid, ...ctx }),
    status,
    can: can(role),
    clock: REGISTRATION_CLOCK,
    perPlayer,
    locked,
    severalCategories,
  });
}
const labels = (p: ReturnType<typeof plan>) => p.menu.map((a) => a.label);

describe("la acción principal", () => {
  it("con las dos por cobrar: «Cobrar pareja»", () => {
    expect(plan("OWNER", "PENDING", "none").primary).toEqual({ id: "collect", label: "Cobrar pareja" });
  });
  it("con una por cobrar: «Cobrar a {nombre}»", () => {
    expect(plan("OWNER", "PENDING", "titular").primary).toEqual({ id: "collect", label: "Cobrar a Bea Ruiz" });
    expect(plan("OWNER", "CONFIRMED", "partner").primary).toEqual({ id: "collect", label: "Cobrar a Ana López" });
  });
  it("por confirmar y ya cobrada: «Confirmar»", () => {
    expect(plan("OWNER", "PENDING", "both").primary).toEqual({ id: "confirm", label: "Confirmar" });
  });
  it("confirmada y cobrada: nada", () => {
    expect(plan("OWNER", "CONFIRMED", "both").primary).toBeNull();
  });
  it("en espera y cobrada: nada (confirmar va en «⋯»)", () => {
    const p = plan("OWNER", "WAITLIST", "both");
    expect(p.primary).toBeNull();
    expect(labels(p)).toContain("Confirmar");
  });
  it("una cancelada con cobro no se cobra (ni principal ni «⋯»), pero su cobro se corrige", () => {
    const p = plan("OWNER", "CANCELLED", "both");
    expect(p.primary).toBeNull();
    expect(labels(p).some((l) => l.startsWith("Cobrar"))).toBe(false);
    expect(labels(p)).toEqual(expect.arrayContaining(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]));
  });
  it("una cancelada con el cobro de uno solo: no se le cobra al otro y se corrige el de quien pagó", () => {
    const p = plan("OWNER", "CANCELLED", "partner");
    expect(p.primary).toBeNull();
    expect(labels(p).some((l) => l.startsWith("Cobrar"))).toBe(false);
    expect(labels(p)).toContain("Corregir cobro de Bea Ruiz");
    expect(labels(p)).not.toContain("Corregir cobro de Ana López");
  });
  it("una cancelada con cobro: Recepción también lo corrige; Resultados, no", () => {
    expect(labels(plan("RECEPTION", "CANCELLED", "both"))).toEqual(["Disponibilidad", "Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]);
    expect(labels(plan("RESULTS", "CANCELLED", "both"))).toEqual(["Disponibilidad"]);
  });
  it("gratuita y por confirmar: «Confirmar» en vez de «Cobrar», y cobrar queda en «⋯»", () => {
    const p = plan("OWNER", "PENDING", "none", { price: 0 });
    expect(p.primary).toEqual({ id: "confirm", label: "Confirmar" });
    expect(labels(p)).toContain("Cobrar pareja");
  });
  it("por confirmar con cobro pendiente: cobrar manda, «Confirmar» va en «⋯»", () => {
    const p = plan("OWNER", "PENDING", "partner");
    expect(p.primary?.id).toBe("collect");
    expect(labels(p)).toContain("Confirmar");
  });
});

describe("el resto, en «⋯»", () => {
  it("una pareja confirmada del propietario: espera, cambiar pareja, categoría, disponibilidad, corregir cada cobro y cancelar la última", () => {
    expect(labels(plan("OWNER", "CONFIRMED", "both"))).toEqual([
      "Mover a espera",
      "Cambiar pareja",
      "Cambiar categoría",
      "Disponibilidad",
      "Corregir cobro de Ana López",
      "Corregir cobro de Bea Ruiz",
      "Cancelar inscripción",
    ]);
  });
  it("sin compañero se ofrece «Poner pareja»", () => {
    expect(labels(plan("OWNER", "CONFIRMED", "none", { solo: true }))).toContain("Poner pareja");
  });
  it("con una sola categoría no hay «Cambiar categoría»", () => {
    expect(labels(plan("OWNER", "CONFIRMED", "none", { severalCategories: false }))).not.toContain("Cambiar categoría");
  });
  it("en una rueda no se cambia el compañero ni hay disponibilidad", () => {
    const l = labels(plan("OWNER", "CONFIRMED", "none", { perPlayer: true }));
    expect(l).not.toContain("Cambiar pareja");
    expect(l).not.toContain("Poner pareja");
    expect(l).not.toContain("Disponibilidad");
  });
  it("una cancelada se puede reactivar como confirmada o en espera", () => {
    expect(labels(plan("OWNER", "CANCELLED", "none"))).toEqual(["Reactivar como confirmada", "Reactivar en espera", "Disponibilidad"]);
  });
  it("«Corregir cobro» solo de quien ha pagado", () => {
    const l = labels(plan("OWNER", "CONFIRMED", "partner"));
    expect(l).toContain("Corregir cobro de Bea Ruiz");
    expect(l).not.toContain("Corregir cobro de Ana López");
  });
  it("cancelar es la última y la única destructiva", () => {
    const p = plan("TOURNAMENTS", "PENDING", "none");
    expect(p.menu[p.menu.length - 1]).toEqual({ id: "cancel", label: "Cancelar inscripción" });
  });
});

describe("por rol (contrato §E2)", () => {
  const MANAGE = ["Confirmar", "Mover a espera", "Cambiar pareja", "Cambiar categoría", "Cancelar inscripción"];

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"] as const)("%s gestiona y cobra", (role) => {
    const p = plan(role, "PENDING", "titular");
    expect(p.primary?.id).toBe("collect");
    for (const label of MANAGE) expect(labels(p)).toContain(label);
    expect(labels(p)).toContain("Corregir cobro de Ana López");
  });

  it("RECEPTION cobra y corrige el cobro, pero no pinta ninguna acción de gestionar", () => {
    const p = plan("RECEPTION", "PENDING", "titular");
    expect(p.primary).toEqual({ id: "collect", label: "Cobrar a Bea Ruiz" });
    expect(labels(p)).toContain("Corregir cobro de Ana López");
    for (const label of MANAGE) expect(labels(p)).not.toContain(label);
  });

  it.each(["RESULTS", "COACH"] as const)("%s solo mira: ni cobrar ni gestionar", (role) => {
    const p = plan(role, "PENDING", "titular");
    expect(p.primary).toBeNull();
    expect(labels(p)).toEqual(["Disponibilidad"]);
  });
});

describe("bloqueada: una rueda que ya empezó (las inscripciones ya no cambian, los cobros sí)", () => {
  const MANAGE = ["Confirmar", "Mover a espera", "Cambiar pareja", "Poner pareja", "Cambiar categoría", "Cancelar inscripción", "Reactivar como confirmada", "Reactivar en espera"];

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"] as const)("%s ya no gestiona ninguna inscripción, ni siquiera la que está por confirmar", (role) => {
    const p = plan(role, "PENDING", "both", { perPlayer: true, locked: true });
    // «Confirmar» ya no es la principal y no queda en «⋯»
    expect(p.primary).toBeNull();
    for (const label of MANAGE) expect(labels(p)).not.toContain(label);
  });

  it("cobra y corrige el cobro como siempre", () => {
    const p = plan("OWNER", "CONFIRMED", "titular", { perPlayer: true, locked: true, solo: false });
    expect(p.primary).toEqual({ id: "collect", label: "Cobrar a Bea Ruiz" });
    expect(labels(p)).toContain("Corregir cobro de Ana López");
  });

  it("una cancelada no ofrece reactivarla", () => {
    expect(labels(plan("OWNER", "CANCELLED", "none", { perPlayer: true, locked: true }))).toEqual([]);
  });

  it("sin bloquear (por defecto) todo sigue como antes", () => {
    expect(plan("OWNER", "PENDING", "both", { perPlayer: true, locked: false }).primary).toEqual({ id: "confirm", label: "Confirmar" });
  });
});

describe("el cobro de otro día: sin las cuentas no se corrige (por jugador) y la fila lo dice", () => {
  it.each(["RECEPTION", "TOURNAMENTS"] as const)("%s: del cobro de ayer de las dos no ofrece «Corregir cobro» y dice de quién es", (role) => {
    const p = plan(role, "CONFIRMED", "both", { paidAt: PAID_YESTERDAY, partnerPaidAt: PAID_YESTERDAY });
    expect(labels(p).some((l) => l.startsWith("Corregir cobro"))).toBe(false);
    expect(p.lockedNames).toEqual(["Ana López", "Bea Ruiz"]);
  });

  it("se decide por jugador: el de hoy se corrige y el de ayer no", () => {
    const p = plan("RECEPTION", "CONFIRMED", "both", { partnerPaidAt: PAID_YESTERDAY });
    expect(labels(p)).toContain("Corregir cobro de Ana López");
    expect(labels(p)).not.toContain("Corregir cobro de Bea Ruiz");
    expect(p.lockedNames).toEqual(["Bea Ruiz"]);
  });

  it("sin fecha tampoco se corrige", () => {
    const p = plan("TOURNAMENTS", "CONFIRMED", "titular", { paidAt: null });
    expect(labels(p).some((l) => l.startsWith("Corregir cobro"))).toBe(false);
    expect(p.lockedNames).toEqual(["Ana López"]);
  });

  it.each(["OWNER", "MANAGER"] as const)("%s las corrige todas, sea del día que sea, y no hay nada bloqueado", (role) => {
    const p = plan(role, "CONFIRMED", "both", { paidAt: PAID_YESTERDAY, partnerPaidAt: null });
    expect(labels(p)).toEqual(expect.arrayContaining(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]));
    expect(p.lockedNames).toEqual([]);
  });

  it("el cobro de hoy se corrige con Recepción y no hay nada bloqueado", () => {
    const p = plan("RECEPTION", "CONFIRMED", "both");
    expect(labels(p)).toEqual(expect.arrayContaining(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]));
    expect(p.lockedNames).toEqual([]);
  });

  it("quien solo mira (Resultados) no corrige nada y tampoco ve el aviso de «otro día»", () => {
    const p = plan("RESULTS", "CONFIRMED", "both", { paidAt: PAID_YESTERDAY, partnerPaidAt: PAID_YESTERDAY });
    expect(labels(p).some((l) => l.startsWith("Corregir cobro"))).toBe(false);
    expect(p.lockedNames).toEqual([]);
  });
});
