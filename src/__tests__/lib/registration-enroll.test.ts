/**
 * Lo que «Inscribir pareja» decide sin pantalla (R3 E2): la categoría con la que
 * se abre, si está llena y el aviso de la lista de espera, el cuerpo del alta (sin
 * `paid`), lo que dice el aviso al terminar, los importes del cobro al inscribir
 * y quién puede inscribir según el rol (tabla del contrato §E2).
 */
import { describe, it, expect } from "vitest";
import { canAccess, type ClubStaffRole } from "@/lib/club-permissions";
import {
  buildEnrollPayload, canManageRegistrations, categoryIsFull, defaultEnrollCategoryId, defaultShareText,
  enrollGenderHint, enrolledNotice, enrollPaymentValues, selectedPlayerNotice, splitFullName, waitlistWarning,
} from "@/lib/utils/registration-enroll";
import type { Player } from "@/types";

const CATEGORIES = [{ id: "c1" }, { id: "c2" }];

describe("la categoría con la que se abre la hoja", () => {
  it("la del filtro activo si es del torneo", () => {
    expect(defaultEnrollCategoryId(CATEGORIES, "c2")).toBe("c2");
  });
  it("la única, si solo hay una, tenga o no filtro", () => {
    expect(defaultEnrollCategoryId([{ id: "solo" }], null)).toBe("solo");
    expect(defaultEnrollCategoryId([{ id: "solo" }], "otra")).toBe("solo");
  });
  it("nunca la primera «por defecto»: con varias y sin filtro, ninguna", () => {
    expect(defaultEnrollCategoryId(CATEGORIES)).toBe("");
    expect(defaultEnrollCategoryId(CATEGORIES, null)).toBe("");
  });
  it("un filtro que no es de este torneo no cuenta", () => {
    expect(defaultEnrollCategoryId(CATEGORIES, "ajena")).toBe("");
  });
});

describe("categoría llena y aviso de la lista de espera", () => {
  const spots = (occupiedCount: number, waitlistCount: number) => ({ totalSpots: 8, occupiedCount, waitlistCount });

  it.each([
    [7, 0, false],
    [8, 0, true],
    [7, 1, true],
    [9, 2, true],
  ])("%i ocupadas + %i en espera de 8 plazas → llena: %s", (occupied, waiting, full) => {
    expect(categoryIsFull(spots(occupied, waiting))).toBe(full);
  });

  it("llena: dice que irá a la lista de espera y que cobrar no confirma", () => {
    expect(waitlistWarning(spots(8, 0), { isRueda: false, single: false, force: false })).toBe(
      "La categoría está llena: la pareja irá a la lista de espera. Si cobras ahora, se cobra pero no se confirma.",
    );
  });
  it("en una rueda habla de la rueda y, si es un suelto, del suelto", () => {
    expect(waitlistWarning(spots(8, 0), { isRueda: true, single: true, force: false })).toBe(
      "La rueda está llena: el suelto irá a la lista de espera. Si cobras ahora, se cobra pero no se confirma.",
    );
  });
  it("con plaza, forzando o sin categoría, no hay aviso", () => {
    expect(waitlistWarning(spots(3, 0), { isRueda: false, single: false, force: false })).toBeNull();
    expect(waitlistWarning(spots(8, 0), { isRueda: false, single: false, force: true })).toBeNull();
    expect(waitlistWarning(undefined, { isRueda: false, single: false, force: false })).toBeNull();
  });
});

describe("el cuerpo del alta", () => {
  const base = { categoryId: "c1", player1Id: "u1", player2Id: "u2", confirmed: false, forceEnroll: false, skipPlayerNotices: false };

  it("una pareja por confirmar lleva solo lo imprescindible, y nunca `paid`", () => {
    expect(buildEnrollPayload(base)).toEqual({ categoryId: "c1", player1Id: "u1", player2Id: "u2", status: "PENDING" });
  });
  it("sin compañero manda `noPartner` y no `player2Id`", () => {
    expect(buildEnrollPayload({ ...base, player2Id: null })).toEqual({
      categoryId: "c1", player1Id: "u1", noPartner: true, status: "PENDING",
    });
  });
  it("confirmada, forzando y sin avisar: solo las banderas puestas", () => {
    expect(buildEnrollPayload({ ...base, confirmed: true, forceEnroll: true, skipPlayerNotices: true })).toEqual({
      categoryId: "c1", player1Id: "u1", player2Id: "u2", status: "CONFIRMED", forceEnroll: true, skipPlayerNotices: true,
    });
  });
});

describe("el aviso de inscribir sin cobrar", () => {
  it.each([
    [{ isRueda: false, single: false, movedToWaitlist: false, pendingUntilPaid: false }, "success", "Pareja inscrita correctamente."],
    [{ isRueda: false, single: false, movedToWaitlist: true, pendingUntilPaid: false }, "warning", "La categoría está llena o tiene cola: la pareja va a la lista de espera."],
    [{ isRueda: true, single: false, movedToWaitlist: false, pendingUntilPaid: false }, "success", "Pareja inscrita en la rueda."],
    [{ isRueda: true, single: true, movedToWaitlist: false, pendingUntilPaid: false }, "success", "Suelto inscrito en la rueda: se juntará con otro antes de empezar."],
    [{ isRueda: true, single: true, movedToWaitlist: true, pendingUntilPaid: false }, "warning", "La rueda está llena o tiene cola: el suelto va a la lista de espera."],
    [{ isRueda: false, single: false, movedToWaitlist: false, pendingUntilPaid: true }, "success", "Pareja inscrita correctamente. Queda por confirmar hasta que se cobre."],
  ] as const)("%j → %s", (input, tone, message) => {
    expect(enrolledNotice(input)).toEqual({ tone, message });
  });
});

describe("el cobro al inscribir", () => {
  it("el importe por defecto es la mitad del precio, con coma; sin precio, vacío", () => {
    expect(defaultShareText({ price: 30 })).toBe("15,00");
    expect(defaultShareText({ price: 25 })).toBe("12,50");
    expect(defaultShareText({ price: 25 })).not.toBe("12,00");
    expect(defaultShareText(undefined)).toBe("");
    expect(defaultShareText({ price: undefined })).toBe("");
  });

  it("los dos jugadores con su importe: lo que se aparta del reparto va como editado", () => {
    expect(enrollPaymentValues({ method: "CASH", amounts: { titular: "15,00", partner: "10,00" }, shareCents: 1500 })).toEqual({
      method: "CASH",
      lines: [
        { payerId: "titular", amountCents: 1500, edited: false },
        { payerId: "partner", amountCents: 1000, edited: true },
      ],
      totalCents: 2500,
    });
  });
  it("sin compañero solo lleva la línea del titular; Bizum con Cuentas lleva el receptor (también `null`: el móvil del club)", () => {
    expect(enrollPaymentValues({ method: "BIZUM", receiverId: null, amounts: { titular: "15", partner: null }, shareCents: 1500 })).toEqual({
      method: "BIZUM", receiverId: null,
      lines: [{ payerId: "titular", amountCents: 1500, edited: false }],
      totalCents: 1500,
    });
  });
  it("un importe que no se entiende no se cobra: devuelve null en vez de cobrar 0", () => {
    expect(enrollPaymentValues({ method: "CASH", amounts: { titular: "", partner: "15" }, shareCents: 1500 })).toBeNull();
    expect(enrollPaymentValues({ method: "CASH", amounts: { titular: "15", partner: "abc" }, shareCents: 1500 })).toBeNull();
  });
});

describe("splitFullName", () => {
  it("la primera palabra y el resto", () => {
    expect(splitFullName("  Ana  López   Gil ")).toEqual({ firstName: "Ana", lastName: "López Gil" });
  });
  it("sin apellido, null (el back pide los dos)", () => {
    expect(splitFullName("Ana")).toBeNull();
    expect(splitFullName("   ")).toBeNull();
  });
});

describe("el género de la categoría", () => {
  it("avisa a quién ofrece, sin la frase de «si falta alguien»", () => {
    expect(enrollGenderHint("F", null)).toBe("Femenina: solo salen jugadoras con el género puesto en su ficha.");
    expect(enrollGenderHint("MX", null)).toBe("Mixta, un jugador y una jugadora: solo salen jugadores y jugadoras con el género puesto en su ficha.");
    expect(enrollGenderHint("F", null)).not.toContain("Si falta alguien");
  });
  it("sin regla (General), nada", () => {
    expect(enrollGenderHint("G", null)).toBeNull();
    expect(enrollGenderHint(undefined, null)).toBeNull();
    expect(enrollGenderHint("G", null, { canEditPlayer: true })).toBeNull();
  });
  it("a quien puede abrir la ficha del jugador (AMT) le dice además dónde ponerle el género a quien falte", () => {
    expect(enrollGenderHint("F", null, { canEditPlayer: true })).toBe(
      "Femenina: solo salen jugadoras con el género puesto en su ficha. Si falta alguien, ponle el género en su ficha.",
    );
    expect(enrollGenderHint("F", null, { canEditPlayer: false })).toBe("Femenina: solo salen jugadoras con el género puesto en su ficha.");
  });
  it("la mixta con una jugadora ya elegida ofrece solo jugadores", () => {
    expect(enrollGenderHint("MX", "F")).toContain("solo salen jugadores");
  });

  const player = (over: Partial<Player>) => ({ name: "Pedro", gender: "M", hasGender: true, ...over }) as Pick<Player, "name" | "gender" | "hasGender">;

  it("quien no puede jugarla por su género sale con el motivo", () => {
    expect(selectedPlayerNotice(player({ gender: "M" }), "F", null, "enroll")?.rejection).toBe("mismatch");
  });
  it("quien no tiene el género en su ficha sale como «unknown» (se le pone ahí mismo)", () => {
    expect(selectedPlayerNotice(player({ hasGender: false }), "F", null, "partner")?.rejection).toBe("unknown");
  });
  it("quien puede jugarla, o sin categoría aún, no lleva aviso", () => {
    expect(selectedPlayerNotice(player({ gender: "F" }), "F", null, "enroll")).toBeNull();
    expect(selectedPlayerNotice(player({}), undefined, null, "enroll")).toBeNull();
    expect(selectedPlayerNotice(null, "F", null, "enroll")).toBeNull();
  });
});

describe("quién inscribe (contrato §E2: roles)", () => {
  const can = (role: ClubStaffRole) => (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
    canAccess([role], area, level);

  it.each([
    ["OWNER", true],
    ["MANAGER", true],
    ["TOURNAMENTS", true],
    ["RECEPTION", false],
    ["RESULTS", false],
    ["COACH", false],
  ] as const)("%s → inscribe, cambia pareja o categoría, cancela y confirma: %s", (role, allowed) => {
    expect(canManageRegistrations(can(role))).toBe(allowed);
  });
});
