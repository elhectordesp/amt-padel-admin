/**
 * Los métodos con los que se cobra una inscripción (`useRegistrationMethods`): con
 * Cuentas, el Bizum pregunta a qué móvil llegó y no se ofrece hasta tener los
 * socios, ni mientras cargan, ni si no se sabe aún si el club tiene Cuentas, ni a
 * quien no puede pedirlos (Torneos: el back da 403, y no se piden); sin Cuentas se
 * ofrece siempre, y un torneo sin club (el circuito) no tiene Cuentas.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ClubStaffRole } from "@/lib/club-permissions";
import type { ClubPartner } from "@/lib/services/accounts";

vi.mock("@/lib/use-role", () => ({ useRole: () => ({ role: "club", clubId: "c1" }) }));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { useRegistrationMethods } from "@/components/admin/inscripciones-a/use-registration-methods";

const PARTNERS: ClubPartner[] = [
  { id: "s1", name: "Marta", active: true },
  { id: "s2", name: "Antiguo", active: false },
] as ClubPartner[];
const ALL = ["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"];
const NO_BIZUM = ["CASH", "CARD", "TRANSFER", "OTHER"];

function setup({
  role = "OWNER", accountsEnabled = true, clubId = "c1", clubPending = false,
}: { role?: ClubStaffRole | null; accountsEnabled?: boolean; clubId?: string | null; clubPending?: boolean } = {}) {
  if (clubPending) admin.clubs.findOne.mockReturnValue(new Promise(() => {}));
  else admin.clubs.findOne.mockResolvedValue({ id: "c1", accountsEnabled, treasuryEnabled: false });
  me.data = role
    ? { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }] }
    : undefined;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useRegistrationMethods(clubId), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  accounts.partners.list.mockResolvedValue(PARTNERS);
});

describe("useRegistrationMethods", () => {
  it("sin Cuentas: los cinco métodos y ningún socio, sin pedirlos", async () => {
    const { result } = setup({ accountsEnabled: false });
    await waitFor(() => expect(result.current.methods).toEqual(ALL));
    expect(result.current.receivers).toBeUndefined();
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("con Cuentas, el Bizum no sale hasta tener los socios; con ellos sale, con los activos", async () => {
    let finish!: (partners: ClubPartner[]) => void;
    accounts.partners.list.mockImplementation(() => new Promise<ClubPartner[]>((resolve) => (finish = resolve)));
    const { result } = setup();
    await waitFor(() => expect(accounts.partners.list).toHaveBeenCalledWith("c1"));
    expect(result.current.methods).toEqual(NO_BIZUM);
    expect(result.current.receivers).toBeUndefined();

    finish(PARTNERS);
    await waitFor(() => expect(result.current.methods).toEqual(ALL));
    expect(result.current.receivers).toEqual([PARTNERS[0]]);
  });

  it("sin saber aún si el club tiene Cuentas: sin Bizum", async () => {
    const { result } = setup({ clubPending: true });
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    expect(result.current.methods).toEqual(NO_BIZUM);
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("recepción pide los socios, como quien cobra", async () => {
    const { result } = setup({ role: "RECEPTION" });
    await waitFor(() => expect(result.current.methods).toEqual(ALL));
    expect(accounts.partners.list).toHaveBeenCalledWith("c1");
  });

  it("Torneos, con Cuentas: sin Bizum y sin pedir los socios (el back le da 403)", async () => {
    const { result } = setup({ role: "TOURNAMENTS" });
    // Ya se sabe que el club tiene Cuentas y aun así no hay Bizum ni petición
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    await waitFor(() => expect(result.current.methods).toEqual(NO_BIZUM));
    expect(accounts.partners.list).not.toHaveBeenCalled();
    expect(result.current.receivers).toBeUndefined();
  });

  it("Torneos, sin Cuentas: los cinco métodos, no hay a quién preguntar", async () => {
    const { result } = setup({ role: "TOURNAMENTS", accountsEnabled: false });
    await waitFor(() => expect(result.current.methods).toEqual(ALL));
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("sin llegar aún la cuenta (/auth/me): no se piden los socios y, con Cuentas, no hay Bizum", async () => {
    const { result } = setup({ role: null });
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    await waitFor(() => expect(result.current.methods).toEqual(NO_BIZUM));
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });

  it("un torneo sin club: los cinco métodos y no se pregunta nada del club", async () => {
    const { result } = setup({ clubId: null });
    expect(result.current.methods).toEqual(ALL);
    expect(result.current.receivers).toBeUndefined();
    expect(admin.clubs.findOne).not.toHaveBeenCalled();
    expect(accounts.partners.list).not.toHaveBeenCalled();
  });
});
