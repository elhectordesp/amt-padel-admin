/**
 * Los parecidos de quien se da de alta (R2b E1p): el mismo teléfono por cifras,
 * el mismo nombre sin tildes ni mayúsculas, y la unión de los dos. El back no
 * comprueba duplicados de clientes sin cuenta, así que esto es la única barrera.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const svc = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: svc };
});

import {
  findCustomersWithSameName,
  findDuplicateCustomers,
  findPossibleDuplicates,
} from "@/lib/customer-duplicates";
import type { ClubCustomer } from "@/lib/services/club-customers";

const customer = (over: Partial<ClubCustomer>) => ({ id: "c", name: null, phone: null, email: null, ...over }) as ClubCustomer;
const page = (...items: ClubCustomer[]) => ({ items, total: items.length, page: 1, pageSize: 20 });

/** El servidor: sin `archived` solo da los activos, con `archived: "true"`, solo los de baja. */
const serverWith = (active: ClubCustomer[], archived: ClubCustomer[]) =>
  svc.list.mockImplementation(async (_club: string, params: { archived?: string }) =>
    params.archived === "true" ? page(...archived) : page(...active),
  );

const ANA = customer({ id: "c1", name: "Ana López", phone: "600 12 34 56" });
const ANA_OTRO_TEL = customer({ id: "c2", name: "  ANA   Lopez ", phone: "699000111" });
const LUIS_MISMO_TEL = customer({ id: "c3", name: "Luis Pérez", phone: "+34 600123456" });

describe("findDuplicateCustomers", () => {
  beforeEach(() => vi.resetAllMocks());

  it("busca por el teléfono y se queda con quien lo tiene igual por cifras", async () => {
    svc.list.mockResolvedValue(page(ANA, ANA_OTRO_TEL));
    const found = await findDuplicateCustomers("club1", "600123456", "");
    expect(svc.list).toHaveBeenCalledWith("club1", { q: "600123456", pageSize: 20 });
    expect(found.map((c) => c.id)).toEqual(["c1"]);
  });

  it("también encuentra a quien está de baja (búsqueda con archived: \"true\"), sin repetir a nadie", async () => {
    const baja = customer({ id: "c6", name: "Ana López", phone: "600123456", archivedAt: "2026-05-01T00:00:00.000Z" });
    serverWith([ANA_OTRO_TEL], [baja, customer({ id: "c8", phone: "699999999" })]);
    const found = await findDuplicateCustomers("club1", "600123456", "");
    expect(svc.list).toHaveBeenCalledWith("club1", { q: "600123456", pageSize: 20, archived: "true" });
    expect(found.map((c) => c.id)).toEqual(["c6"]);
    // El mismo cliente en las dos búsquedas sale una vez
    serverWith([ANA], [ANA]);
    expect((await findDuplicateCustomers("club1", "600123456", "")).map((c) => c.id)).toEqual(["c1"]);
  });

  it("el prefijo +34 no es el mismo teléfono por cifras", async () => {
    svc.list.mockResolvedValue(page(LUIS_MISMO_TEL));
    expect(await findDuplicateCustomers("club1", "600123456", "")).toEqual([]);
  });

  it("el email se compara sin mayúsculas y se busca aparte del teléfono (activos y de baja)", async () => {
    svc.list.mockImplementation(async (_club: string, params: { q: string }) =>
      params.q === "600123456" ? page(customer({ id: "c4", phone: "600123456" })) : page(customer({ id: "c5", email: "Ana@X.es" })),
    );
    const found = await findDuplicateCustomers("club1", "600123456", "ana@x.es");
    expect(svc.list).toHaveBeenCalledTimes(4);
    expect(found.map((c) => c.id)).toEqual(["c4", "c5"]);
  });

  it("sin teléfono ni email no pregunta", async () => {
    expect(await findDuplicateCustomers("club1", " ", " ")).toEqual([]);
    expect(svc.list).not.toHaveBeenCalled();
  });
});

describe("findCustomersWithSameName", () => {
  beforeEach(() => vi.resetAllMocks());

  it("compara sin tildes, mayúsculas ni espacios de sobra", async () => {
    svc.list.mockResolvedValue(page(ANA, ANA_OTRO_TEL, customer({ id: "c9", name: "Ana López Gil" })));
    const found = await findCustomersWithSameName("club1", "ana LÓPEZ");
    expect(svc.list).toHaveBeenCalledWith("club1", { q: "ana lopez", pageSize: 20 });
    expect(found.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("también encuentra a quien está de baja, marcado con su archivedAt", async () => {
    const baja = customer({ id: "c6", name: "ANA López", archivedAt: "2026-05-01T00:00:00.000Z" });
    serverWith([ANA], [baja, customer({ id: "c9", name: "Ana López Gil", archivedAt: "2026-05-01T00:00:00.000Z" })]);
    const found = await findCustomersWithSameName("club1", "Ana López");
    expect(svc.list).toHaveBeenCalledWith("club1", { q: "ana lopez", pageSize: 20, archived: "true" });
    expect(found.map((c) => c.id)).toEqual(["c1", "c6"]);
    expect(found[1].archivedAt).toBe("2026-05-01T00:00:00.000Z");
  });

  it("si falla la búsqueda de los de baja, falla: no se da por bueno un alta sin comprobar", async () => {
    svc.list.mockImplementation(async (_club: string, params: { archived?: string }) => {
      if (params.archived === "true") throw new Error("sin red");
      return page(ANA);
    });
    await expect(findCustomersWithSameName("club1", "Ana López")).rejects.toThrow("sin red");
  });

  it("sin nombre no pregunta", async () => {
    expect(await findCustomersWithSameName("club1", "   ")).toEqual([]);
    expect(svc.list).not.toHaveBeenCalled();
  });
});

describe("findPossibleDuplicates", () => {
  beforeEach(() => vi.resetAllMocks());

  it("une los del mismo nombre y los del mismo teléfono sin repetir a nadie", async () => {
    svc.list.mockImplementation(async (_club: string, params: { q: string }) =>
      params.q === "ana lopez" ? page(ANA, ANA_OTRO_TEL) : page(ANA, LUIS_MISMO_TEL, customer({ id: "c7", name: "Rosa", phone: "600123456" })),
    );
    const found = await findPossibleDuplicates("club1", { name: "Ana López", phone: "600123456" });
    expect(found.map((c) => c.id)).toEqual(["c1", "c2", "c7"]);
  });

  it("sin teléfono solo mira el nombre", async () => {
    svc.list.mockResolvedValue(page(ANA));
    const found = await findPossibleDuplicates("club1", { name: "Ana López" });
    expect(svc.list).toHaveBeenCalledTimes(2); // activos y de baja, del nombre
    expect(found.map((c) => c.id)).toEqual(["c1"]);
  });

  it("con el teléfono vacío o sin cifras tampoco lo busca", async () => {
    svc.list.mockResolvedValue(page());
    await findPossibleDuplicates("club1", { name: "Ana López", phone: " - " });
    expect(svc.list).toHaveBeenCalledTimes(2);
    expect(svc.list.mock.calls.every(([, params]) => params.q === "ana lopez")).toBe(true);
  });

  it("sin nombre solo mira el teléfono", async () => {
    svc.list.mockResolvedValue(page(ANA));
    const found = await findPossibleDuplicates("club1", { name: " ", phone: "600123456" });
    expect(svc.list).toHaveBeenCalledTimes(2);
    expect(svc.list.mock.calls.every(([, params]) => params.q === "600123456")).toBe(true);
    expect(found.map((c) => c.id)).toEqual(["c1"]);
  });

  it("si una de las dos búsquedas falla, falla: no se da por bueno un alta sin comprobar", async () => {
    svc.list.mockRejectedValue(new Error("sin red"));
    await expect(findPossibleDuplicates("club1", { name: "Ana López", phone: "600123456" })).rejects.toThrow("sin red");
  });
});
