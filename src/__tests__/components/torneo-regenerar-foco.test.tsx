/**
 * Ficha del torneo, pestaña Cuadro (revisión de C6): «Regenerar cuadro
 * completo» y «Regenerar eliminatorias» borran partidos y no se deshacen, así
 * que su confirmación abre con el foco en «Cancelar» y un Intro de más no regenera.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const WAIT = { timeout: 5000 };

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "t-1" }),
  usePathname: () => "/torneos/t-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/admin/header", () => ({ Header: () => null }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

// En eliminatoria (QF) y con partidos de grupos: salen las dos acciones
const TOURNAMENT = {
  id: "t-1",
  name: "Open de otoño",
  club: { id: "club-1", name: "Club Madrid", city: "Madrid" },
  startDate: "2026-11-20T00:00:00.000Z",
  endDate: "2026-11-22T00:00:00.000Z",
  timezone: "Europe/Madrid",
  status: "SCHEDULED",
  tier: "BRONZE",
  categories: [
    { id: "c-1", gender: "M", level: "4a", totalSpots: 8, occupiedCount: 2, waitlistCount: 0, currentPhase: "QF" },
  ],
  schedule: [],
  courts: ["Pista 1", "Pista 2"],
};
const GROUP_MATCH = {
  id: "m-1",
  tournament: "t-1",
  categoryId: "c-1",
  phase: "GROUPS",
  group: "A",
  date: "2026-11-20T17:00:00.000Z",
  court: "Pista 1",
  team1: ["Ana", "Bea"],
  team2: ["Eva", "Fe"],
  isResult: true,
  status: "FINISHED",
};
const regenerateBracket = vi.fn(async () => ({}));
const regenerateElimination = vi.fn(async () => ({}));
const handlers: Record<string, Record<string, (...args: unknown[]) => unknown>> = {
  tournaments: {
    adminDetail: async () => TOURNAMENT,
    regenerateBracket: () => regenerateBracket(),
    regenerateElimination: () => regenerateElimination(),
  },
  matches: { list: async () => [GROUP_MATCH] },
};
vi.mock("@/lib/services/admin", () => ({
  adminService: new Proxy({}, {
    get: (_t, ns: string) =>
      new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
  }),
  invalidateRegistrations: vi.fn(),
  registrationsQK: { list: (id: string) => ["registrations", id] },
}));

import TorneoDetailPage from "../../../app/(admin)/torneos/[id]/page";

function renderCuadro() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TorneoDetailPage />
    </QueryClientProvider>,
  );
}

describe("Ficha del torneo — regenerar abre con el foco en «Cancelar»", { timeout: 30_000 }, () => {
  it("«Regenerar cuadro completo» y «Regenerar eliminatorias»", async () => {
    renderCuadro();
    fireEvent.click(await screen.findByRole("button", { name: "Cuadro" }, WAIT));

    fireEvent.click(await screen.findByRole("button", { name: "Regenerar todo" }, WAIT));
    const full = await screen.findByRole("alertdialog", { name: "Regenerar cuadro completo" }, WAIT);
    expect(within(full).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(full).getByRole("button", { name: "Regenerar cuadro" })).not.toHaveFocus();
    fireEvent.click(within(full).getByRole("button", { name: "Cancelar" }));

    fireEvent.click(await screen.findByRole("button", { name: "Regenerar eliminatorias" }, WAIT));
    const elim = await screen.findByRole("alertdialog", { name: "Regenerar eliminatorias" }, WAIT);
    expect(within(elim).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(elim).getByRole("button", { name: "Regenerar eliminatorias" })).not.toHaveFocus();

    expect(regenerateBracket).not.toHaveBeenCalled();
    expect(regenerateElimination).not.toHaveBeenCalled();
  });
});
