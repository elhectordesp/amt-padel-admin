/**
 * Las personas que se pueden elegir (R2b E1): el cliente del club y el socio de
 * las cuentas convertidos a lo que pinta `PersonName` y espera el selector.
 */
import { describe, it, expect } from "vitest";
import { customerPerson, partnerPerson } from "@/lib/person";
import { personLabel } from "@/components/ui/person-name";
import type { ClubCustomer } from "@/lib/services/club-customers";

function customer(overrides: Partial<ClubCustomer> = {}): ClubCustomer {
  return {
    id: "cc1",
    clubId: "club1",
    userId: null,
    hasAccount: false,
    name: "Sergio Mora",
    phone: "612345678",
    email: null,
    isMember: false,
    memberNumber: null,
    memberSince: null,
    notes: null,
    tags: [],
    source: "MANUAL",
    archivedAt: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("customerPerson", () => {
  it("un cliente sin app: su id, su nombre, su teléfono y sin cuenta", () => {
    expect(customerPerson(customer())).toEqual({
      id: "cc1",
      kind: "customer",
      name: "Sergio Mora",
      phone: "612345678",
      email: null,
      inactive: false,
      hasApp: false,
      minor: false,
      guardianConsentMissing: false,
      member: false,
    });
  });

  it("archivado = de baja", () => {
    expect(customerPerson(customer({ archivedAt: "2026-11-30T10:00:00.000Z" })).inactive).toBe(true);
    expect(customerPerson(customer({ archivedAt: null })).inactive).toBe(false);
  });

  it("hasApp sale de hasAccount", () => {
    expect(customerPerson(customer({ hasAccount: true, userId: "u1" })).hasApp).toBe(true);
    expect(customerPerson(customer({ hasAccount: false })).hasApp).toBe(false);
  });

  it("menor sale de isMinor; con un back anterior, sin el dato, es un adulto", () => {
    expect(customerPerson(customer({ isMinor: true })).minor).toBe(true);
    expect(customerPerson(customer({ isMinor: false })).minor).toBe(false);
    expect(customerPerson(customer()).minor).toBe(false);
  });

  it("un menor de 14 sin el consentimiento del tutor: «Menor de 14» (y cuenta como menor aunque el back no mande isMinor)", () => {
    const leo = customerPerson(customer({ isMinor: true, guardianConsentMissing: true }));
    expect(leo.minor).toBe(true);
    expect(leo.guardianConsentMissing).toBe(true);
    expect(customerPerson(customer({ guardianConsentMissing: true })).minor).toBe(true);
    // Con el consentimiento apuntado, o de 14 a 17, es un «Menor» sin más
    const nico = customerPerson(customer({ isMinor: true, guardianConsentMissing: false }));
    expect(nico.minor).toBe(true);
    expect(nico.guardianConsentMissing).toBe(false);
    expect(customerPerson(customer({ isMinor: true })).guardianConsentMissing).toBe(false);
  });

  it("socio sale de isMember", () => {
    expect(customerPerson(customer({ isMember: true })).member).toBe(true);
  });

  it("sin nombre (anonimizado), «Sin nombre»; el teléfono se queda como venga", () => {
    const p = customerPerson(customer({ name: null, phone: null }));
    expect(p.name).toBe("Sin nombre");
    expect(p.phone).toBeNull();
  });

  it("no trae motivo para no poder elegirlo: eso lo pone el adaptador de cada contexto", () => {
    expect(customerPerson(customer()).disabledReason).toBeUndefined();
  });

  it("se puede dar tal cual a personLabel", () => {
    expect(personLabel(customerPerson(customer({ archivedAt: "2026-11-30T10:00:00.000Z", name: "Rodri" })))).toBe("Rodri (de baja)");
    expect(personLabel(customerPerson(customer()), ["hasApp"])).toBe("Sergio Mora (sin app)");
  });
});

describe("partnerPerson", () => {
  it("un socio activo: su id y su nombre, sin etiquetas", () => {
    expect(partnerPerson({ id: "p1", name: "Beatriz Cañas Ortega", active: true })).toEqual({
      id: "p1",
      name: "Beatriz Cañas Ortega",
      inactive: false,
    });
  });

  it("un socio que ya no está activo es «de baja»", () => {
    const p = partnerPerson({ id: "p1", name: "Beatriz Cañas Ortega", active: false });
    expect(p.inactive).toBe(true);
    expect(personLabel(p)).toBe("Beatriz Cañas Ortega (de baja)");
  });
});
