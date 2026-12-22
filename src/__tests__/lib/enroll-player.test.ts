/**
 * Dar de alta a quien se inscribe sin salir de la hoja (R3 E2): el alta rápida
 * del selector (nombre y apellidos, género obligatorio) y el cliente sin app
 * como jugador unido a su ficha (`fromCustomerId`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const players = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { players },
}));

import {
  FULL_NAME_REQUIRED, createPlayerFromCustomer, createPlayerFromDraft, customerNameParts, customerPlayerError,
} from "@/lib/enroll-player";
import type { ClubCustomer } from "@/lib/services/club-customers";

beforeEach(() => {
  vi.clearAllMocks();
  players.create.mockResolvedValue({ id: "p9", email: null });
});

describe("el alta rápida del selector", () => {
  it("crea el jugador con nombre y apellidos, género y teléfono, y lo devuelve como opción", async () => {
    const { option } = await createPlayerFromDraft({ name: "Dani Ortiz Gil", gender: "M", phone: "699111222" });
    expect(players.create).toHaveBeenCalledWith({ firstName: "Dani", lastName: "Ortiz Gil", gender: "M", phone: "699111222" });
    expect(option).toMatchObject({ kind: "player", id: "p9", name: "Dani Ortiz Gil", phone: "699111222" });
    expect(option.player.gender).toBe("M");
  });
  it("sin teléfono no lo manda", async () => {
    await createPlayerFromDraft({ name: "Dani Ortiz", gender: "F" });
    expect(players.create.mock.calls[0][0]).not.toHaveProperty("phone");
  });
  it("sin apellido o sin género no llama al back: el género es obligatorio", async () => {
    await expect(createPlayerFromDraft({ name: "Dani", gender: "M" })).rejects.toThrow(FULL_NAME_REQUIRED);
    await expect(createPlayerFromDraft({ name: "Dani Ortiz" })).rejects.toThrow("Elige el género");
    expect(players.create).not.toHaveBeenCalled();
  });
});

describe("un cliente sin app como jugador", () => {
  const customer = { id: "c1", name: "Marta Ruiz Pons", phone: "600123456", email: "m@x.es" } as unknown as ClubCustomer;

  it("parte el nombre del cliente en nombre y apellidos; el apellido puede faltar", () => {
    expect(customerNameParts(customer.name)).toEqual({ firstName: "Marta", lastName: "Ruiz Pons" });
    expect(customerNameParts("Marta")).toEqual({ firstName: "Marta", lastName: "" });
    expect(customerNameParts(null)).toEqual({ firstName: "", lastName: "" });
  });
  it("dice qué falta: apellido o género", () => {
    expect(customerPlayerError({ firstName: "Marta", lastName: "", gender: "F" })).toBe(FULL_NAME_REQUIRED);
    expect(customerPlayerError({ firstName: "Marta", lastName: "Ruiz", gender: "" })).toBe("Elige el género");
    expect(customerPlayerError({ firstName: "Marta", lastName: "Ruiz", gender: "F" })).toBeNull();
  });
  it("lo da de alta unido a su ficha (`fromCustomerId`), sin copiar su teléfono ni su email al alta", async () => {
    const { option } = await createPlayerFromCustomer(customer, { firstName: "Marta", lastName: "Ruiz Pons", gender: "F" });
    expect(players.create).toHaveBeenCalledWith({ firstName: "Marta", lastName: "Ruiz Pons", gender: "F", fromCustomerId: "c1" });
    expect(option).toMatchObject({ kind: "player", id: "p9", name: "Marta Ruiz Pons", phone: "600123456" });
  });
  it("sin lo que falta, no llama al back", async () => {
    await expect(createPlayerFromCustomer(customer, { firstName: "Marta", lastName: "", gender: "F" })).rejects.toThrow(FULL_NAME_REQUIRED);
    expect(players.create).not.toHaveBeenCalled();
  });
});
