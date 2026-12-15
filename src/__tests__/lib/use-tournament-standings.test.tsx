/**
 * Las clasificaciones de la ficha (R3 E0): los grupos de todas las categorías,
 * y la opción `skipDraft` de O3 para no pedirlos en un borrador (el endpoint
 * público da 404 mientras no se publica).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const groups = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { tournaments: { groups } },
}));

import { useTournamentStandings } from "@/lib/use-tournament-standings";
import type { Tournament } from "@/types";

const tournament = (status: string): Tournament =>
  ({ id: "t1", status, categories: [{ id: "c1" }, { id: "c2" }] }) as unknown as Tournament;

function setup(t: Tournament | undefined, options?: { skipDraft?: boolean }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useTournamentStandings("t1", t, options), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useTournamentStandings", () => {
  it("pide los grupos de todas las categorías y los da por id de categoría", async () => {
    groups.mockImplementation((_id: string, catId: string) => Promise.resolve([{ id: `g-${catId}` }]));
    const { result } = setup(tournament("ONGOING"));

    await waitFor(() => expect(result.current.allStandings).toEqual({ c1: [{ id: "g-c1" }], c2: [{ id: "g-c2" }] }));
    expect(groups).toHaveBeenCalledWith("t1", "c1");
    expect(groups).toHaveBeenCalledWith("t1", "c2");
  });

  it("una categoría cuyos grupos no se pueden pedir sale vacía y no tumba las demás", async () => {
    groups.mockImplementation((_id: string, catId: string) =>
      catId === "c1" ? Promise.reject(new Error("404")) : Promise.resolve([{ id: "g2" }]));
    const { result } = setup(tournament("ONGOING"));

    await waitFor(() => expect(result.current.allStandings).toEqual({ c1: [], c2: [{ id: "g2" }] }));
  });

  it("sin el torneo cargado no pide nada", () => {
    const { result } = setup(undefined);
    expect(result.current.allStandings).toEqual({});
    expect(groups).not.toHaveBeenCalled();
  });

  it("por defecto también los pide en un borrador, como siempre ha hecho la ficha", async () => {
    groups.mockResolvedValue([]);
    setup(tournament("DRAFT"));

    await waitFor(() => expect(groups).toHaveBeenCalledTimes(2));
  });

  it("con skipDraft no los pide en un borrador (O3) y sí en cualquier otro estado", async () => {
    groups.mockResolvedValue([]);
    const draft = setup(tournament("DRAFT"), { skipDraft: true });
    // Da tiempo a que una petición indebida saliera
    await new Promise((r) => setTimeout(r, 50));
    expect(groups).not.toHaveBeenCalled();
    expect(draft.result.current.allStandings).toEqual({});

    setup(tournament("OPEN"), { skipDraft: true });
    await waitFor(() => expect(groups).toHaveBeenCalledTimes(2));
  });
});
