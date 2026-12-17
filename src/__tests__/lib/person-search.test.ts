/**
 * La búsqueda de personas para inscribir (R3 E1): jugadores de la categoría y
 * clientes del club sin app en una lista, con el motivo de quien no se puede
 * elegir; y quién está ya inscrito donde se inscribe.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const searchPlayers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/eligible-players", () => ({ searchPlayersForCategory: searchPlayers }));
const listCustomers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/club-customers", () => ({ clubCustomersService: { list: listCustomers } }));

import type { ClubCustomer } from "@/lib/services/club-customers";
import {
  alreadyEnrolledText, enrolledPlayerIds, MINOR_CONSENT_TEXT, searchPeopleForEnrollment, type PersonSearchParams,
} from "@/lib/person-search";
import type { Player } from "@/types";

const player = (id: string, name: string): Player => ({ id, name, email: `${id}@x.es`, phone: "600", gender: "F" } as Player);
const customer = (id: string, patch: Partial<ClubCustomer> = {}): ClubCustomer => ({
  id, clubId: "c1", userId: null, hasAccount: false, name: `Cliente ${id}`, phone: "611", email: null, isMember: false, memberNumber: null,
  memberSince: null, notes: null, tags: [], source: "MANUAL", archivedAt: null, createdAt: "2026-12-01T10:00:00.000Z", ...patch,
} as ClubCustomer);

const NOBODY = { ids: new Set<string>(), isRueda: false };
const base = (patch: Partial<PersonSearchParams> = {}): PersonSearchParams => ({
  q: "an", genders: ["F"], clubId: "c1", canCustomers: true, enrolled: NOBODY, ...patch,
});

describe("enrolledPlayerIds", () => {
  const regs = [
    { categoryId: "cat-1", status: "CONFIRMED" as const, userId: "a", partnerId: "b" },
    { categoryId: "cat-1", status: "CANCELLED" as const, userId: "c", partnerId: "d" },
    { categoryId: "cat-2", status: "PENDING" as const, userId: "e", partnerId: null },
    { categoryId: "cat-1", status: "WAITLIST" as const, userId: "f", partnerId: null },
  ];

  it("titular y compañero de las inscripciones vivas de esa categoría, también en espera", () => {
    expect([...enrolledPlayerIds(regs, "cat-1")].sort()).toEqual(["a", "b", "f"]);
  });

  it("una cancelada libera a sus dos jugadores", () => {
    expect(enrolledPlayerIds(regs, "cat-1").has("c")).toBe(false);
    expect(enrolledPlayerIds(regs, "cat-1").has("d")).toBe(false);
  });

  it("sin categoría o sin inscripciones, nadie", () => {
    expect(enrolledPlayerIds(regs, null).size).toBe(0);
    expect(enrolledPlayerIds(undefined, "cat-1").size).toBe(0);
  });
});

describe("searchPeopleForEnrollment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchPlayers.mockResolvedValue([]);
    listCustomers.mockResolvedValue({ items: [] });
  });

  it("junta jugadores y clientes sin app, los jugadores primero", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López")]);
    listCustomers.mockResolvedValue({ items: [customer("k1")] });

    const result = await searchPeopleForEnrollment(base());

    expect(result.map((o) => [o.kind, o.id, o.name])).toEqual([["player", "p1", "Ana López"], ["customer", "k1", "Cliente k1"]]);
    expect(searchPlayers).toHaveBeenCalledWith("an", ["F"]);
    expect(listCustomers).toHaveBeenCalledWith("c1", { q: "an", hasAccount: "false", pageSize: 5 });
  });

  it("quien ya está inscrito sale desactivado con su motivo, no desaparece", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López"), player("p2", "Bea Ruiz")]);

    const result = await searchPeopleForEnrollment(base({ enrolled: { ids: new Set(["p1"]), isRueda: false } }));

    expect(result.map((o) => o.disabledReason)).toEqual(["Ya inscrito en esta categoría", undefined]);
  });

  it("en una rueda el motivo habla de la rueda", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López")]);

    const result = await searchPeopleForEnrollment(base({ enrolled: { ids: new Set(["p1"]), isRueda: true } }));

    expect(result[0].disabledReason).toBe(alreadyEnrolledText(true));
    expect(alreadyEnrolledText(true)).toBe("Ya inscrito en esta rueda");
  });

  it("un menor de 14 sin consentimiento sale desactivado; uno con consentimiento, no", async () => {
    listCustomers.mockResolvedValue({ items: [
      customer("k1", { isMinor: true, guardianConsentRequired: true, guardianConsentMissing: true }),
      customer("k2", { isMinor: true, guardianConsentRequired: true, guardianConsentMissing: false }),
      customer("k3"),
    ] });

    const result = await searchPeopleForEnrollment(base());

    expect(result.map((o) => o.disabledReason)).toEqual([MINOR_CONSENT_TEXT, undefined, undefined]);
    expect(result.map((o) => o.kind === "customer" && o.minor)).toEqual([true, true, false]);
    // El chip de la fila dice «Menor de 14» solo al que no tiene el consentimiento
    expect(result.map((o) => o.kind === "customer" && o.guardianConsentMissing)).toEqual([true, false, false]);
    expect(MINOR_CONSENT_TEXT).toBe("Menor: apunta el consentimiento del tutor");
  });

  it("el jugador ya elegido de la pareja no sale", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López"), player("p2", "Bea Ruiz")]);

    const result = await searchPeopleForEnrollment(base({ excludeIds: new Set(["p1"]) }));

    expect(result.map((o) => o.id)).toEqual(["p2"]);
  });

  it("sin permiso sobre los clientes o sin club, no se buscan clientes", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López")]);

    await searchPeopleForEnrollment(base({ canCustomers: false }));
    await searchPeopleForEnrollment(base({ clubId: null }));

    expect(listCustomers).not.toHaveBeenCalled();
  });

  it("si falla la de clientes, salen los jugadores y se avisa de cuál faltó", async () => {
    searchPlayers.mockResolvedValue([player("p1", "Ana López")]);
    listCustomers.mockRejectedValue(new Error("boom"));
    const onPartialFailure = vi.fn();

    const result = await searchPeopleForEnrollment(base({ onPartialFailure }));

    expect(result.map((o) => o.id)).toEqual(["p1"]);
    expect(onPartialFailure).toHaveBeenCalledExactlyOnceWith("No se pudieron buscar los clientes del club");
  });

  it("si falla la de jugadores, salen los clientes y se avisa de cuál faltó", async () => {
    searchPlayers.mockRejectedValue(new Error("boom"));
    listCustomers.mockResolvedValue({ items: [customer("k1")] });
    const onPartialFailure = vi.fn();

    const result = await searchPeopleForEnrollment(base({ onPartialFailure }));

    expect(result.map((o) => o.id)).toEqual(["k1"]);
    expect(onPartialFailure).toHaveBeenCalledExactlyOnceWith("No se pudieron buscar los jugadores");
  });

  it("si fallan las dos, el error llega a quien busca: no es «sin resultados»", async () => {
    searchPlayers.mockRejectedValue(new Error("sin red"));
    listCustomers.mockRejectedValue(new Error("sin red"));

    await expect(searchPeopleForEnrollment(base())).rejects.toThrow("sin red");
  });

  it("si solo se buscaban jugadores y falla, el error llega", async () => {
    searchPlayers.mockRejectedValue(new Error("sin red"));

    await expect(searchPeopleForEnrollment(base({ canCustomers: false }))).rejects.toThrow("sin red");
  });
});
