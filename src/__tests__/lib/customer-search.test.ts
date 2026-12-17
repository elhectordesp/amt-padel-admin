/**
 * El adaptador de clientes del selector de persona (R2b E1p): búsqueda con
 * tope de 6, la opción de cada cliente (baja, sin app, menor, socio), el alta
 * rápida y el aviso de duplicados con los datos de la opción.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const svc = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: svc };
});

import {
  CUSTOMER_SEARCH_LIMIT,
  createCustomerQuick,
  customerOption,
  customerQuickCreate,
  findCustomerDuplicates,
  searchClubCustomers,
} from "@/lib/customer-search";
import type { ClubCustomer } from "@/lib/services/club-customers";

const customer = (over: Partial<ClubCustomer> = {}) =>
  ({
    id: "c1",
    clubId: "club1",
    userId: null,
    hasAccount: false,
    name: "Ana López",
    phone: "600123456",
    email: null,
    isMember: false,
    archivedAt: null,
    ...over,
  }) as ClubCustomer;

describe("customerOption", () => {
  it("lleva lo que el selector necesita y la ficha entera", () => {
    const c = customer({ hasAccount: true, isMember: true, isMinor: true, email: "ana@x.es" });
    expect(customerOption(c)).toEqual({
      kind: "customer",
      id: "c1",
      name: "Ana López",
      phone: "600123456",
      email: "ana@x.es",
      inactive: false,
      hasApp: true,
      minor: true,
      guardianConsentMissing: false,
      member: true,
      customer: c,
    });
  });

  it("un menor de 14 sin el consentimiento del tutor lleva guardianConsentMissing: el selector dice «Menor de 14»", () => {
    const option = customerOption(customer({ isMinor: true, guardianConsentMissing: true }));
    expect(option.minor).toBe(true);
    expect(option.guardianConsentMissing).toBe(true);
  });

  it("un archivado es «de baja» y un cliente sin app, hasApp false", () => {
    const option = customerOption(customer({ archivedAt: "2026-10-01T00:00:00Z" }));
    expect(option.inactive).toBe(true);
    expect(option.hasApp).toBe(false);
  });

  it("sin nombre, «Sin nombre»", () => {
    expect(customerOption(customer({ name: null })).name).toBe("Sin nombre");
  });
});

describe("searchClubCustomers", () => {
  beforeEach(() => vi.resetAllMocks());

  it("pide como mucho 6 y devuelve las opciones", async () => {
    svc.list.mockResolvedValue({ items: [customer(), customer({ id: "c2", name: "Ana Gil" })], total: 2, page: 1, pageSize: 6 });
    const found = await searchClubCustomers("club1", "ana");
    expect(CUSTOMER_SEARCH_LIMIT).toBe(6);
    expect(svc.list).toHaveBeenCalledWith("club1", { q: "ana", pageSize: 6 });
    expect(found.map((o) => [o.id, o.kind, o.name])).toEqual([
      ["c1", "customer", "Ana López"],
      ["c2", "customer", "Ana Gil"],
    ]);
  });

  it("si la búsqueda falla, el error llega a quien busca", async () => {
    svc.list.mockRejectedValue(new Error("sin red"));
    await expect(searchClubCustomers("club1", "ana")).rejects.toThrow("sin red");
  });
});

describe("createCustomerQuick", () => {
  beforeEach(() => vi.resetAllMocks());

  it("da de alta con el nombre y el teléfono, sin los vacíos", async () => {
    svc.create.mockResolvedValue(customer({ id: "nuevo", name: "Dani Ortiz", phone: "699111222" }));
    const option = await createCustomerQuick("club1", { name: " Dani Ortiz ", phone: " 699111222 " });
    expect(svc.create).toHaveBeenCalledWith("club1", { name: "Dani Ortiz", phone: "699111222" });
    expect(option).toMatchObject({ id: "nuevo", kind: "customer", name: "Dani Ortiz" });
  });

  it("sin teléfono no lo manda, y la fecha de nacimiento sí si viene", async () => {
    svc.create.mockResolvedValue(customer({ id: "nuevo" }));
    await createCustomerQuick("club1", { name: "Dani", phone: "  ", birthDate: "2014-03-02" });
    expect(svc.create).toHaveBeenCalledWith("club1", { name: "Dani", birthDate: "2014-03-02" });
  });
});

describe("findCustomerDuplicates y customerQuickCreate", () => {
  beforeEach(() => vi.resetAllMocks());

  it("devuelve como opciones a los parecidos por nombre y por teléfono", async () => {
    svc.list.mockResolvedValue({ items: [customer()], total: 1, page: 1, pageSize: 20 });
    const found = await findCustomerDuplicates("club1", { name: "Ana López", phone: "600123456" });
    expect(found.map((o) => o.id)).toEqual(["c1"]);
    expect(found[0]).toMatchObject({ kind: "customer", hasApp: false });
  });

  it("el parecido que está de baja sale como opción «inactive» (el selector lo marca «De baja») y no se puede elegir", async () => {
    const baja = customer({ id: "c6", archivedAt: "2026-05-01T00:00:00.000Z" });
    svc.list.mockImplementation(async (_club: string, params: { archived?: string }) => ({
      items: params.archived === "true" ? [baja] : [],
      total: params.archived === "true" ? 1 : 0,
      page: 1,
      pageSize: 20,
    }));
    const found = await findCustomerDuplicates("club1", { name: "Ana López" });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ id: "c6", inactive: true, disabledReason: "Está de baja: reactívalo desde su ficha" });
  });

  it("un parecido activo se puede elegir", async () => {
    svc.list.mockResolvedValue({ items: [customer()], total: 1, page: 1, pageSize: 20 });
    const [found] = await findCustomerDuplicates("club1", { name: "Ana López" });
    expect(found.disabledReason).toBeUndefined();
  });

  it("el quickCreate del club pide el teléfono por defecto y enlaza el alta y el aviso", async () => {
    svc.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    svc.create.mockResolvedValue(customer({ id: "nuevo" }));
    const quick = customerQuickCreate("club1");
    expect(quick.fields).toEqual(["phone"]);
    expect(await quick.findDuplicates!({ name: "Dani" })).toEqual([]);
    await quick.onCreate({ name: "Dani" });
    expect(svc.create).toHaveBeenCalledWith("club1", { name: "Dani" });
    expect(customerQuickCreate("club1", ["phone", "gender"]).fields).toEqual(["phone", "gender"]);
  });
});
