/**
 * Eliminar una rueda desde su ficha en A (R5 E3): como en torneos y ligas, eliminar
 * es lógico y solo AMT (rol `admin`) lo restaura (decisión D12), así que cambia
 * lo que se lee y lo que queda después:
 *
 * - AMT lee que podrá restaurarla desde Torneos → Eliminados y, al eliminar,
 *   tiene 10 s para «Deshacer» (restaura la rueda);
 * - el equipo de un club lee que solo AMT puede restaurarla y no tiene «Deshacer».
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { RuedaView, Tournament } from "@/types";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const state = vi.hoisted(() => ({
  role: "admin" as "admin" | "club",
  remove: vi.fn(async () => ({})),
  restore: vi.fn(async () => ({ genderConflicts: [] })),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => "/ruedas/t1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
vi.mock("@/lib/use-role", async (orig) => ({
  ...(await orig<typeof import("@/lib/use-role")>()),
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "club-1" : null }),
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));

const tournament = {
  id: "t1",
  name: "Pozo de los viernes",
  kind: "RUEDA",
  status: "OPEN",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: "Europe/Madrid",
  club: { id: "club-1", name: "Helike" },
  ruedaConfig: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO", courtIds: ["c1"] },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, occupiedCount: 0, confirmedCount: 0, waitlistCount: 0, price: 15 }],
} as Tournament;
const view = {
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "REGISTRATION", roundMinutes: 20, maxRounds: 6, courts: [], pairs: [], rounds: [], queue: [], standings: [],
  start: { canStart: false, blockers: [] },
} as RuedaView;

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: async () => tournament,
      delete: (...args: never[]) => state.remove(...(args as [])),
      restore: (...args: never[]) => state.restore(...(args as [])),
    },
    rueda: { view: async () => view },
    registrations: { list: async () => [] },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { RuedaFicha } from "@/components/admin/rueda-a/rueda-ficha";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";

async function openDelete() {
  const shown = renderA(<RuedaFicha id="t1" />);
  await screen.findByRole("heading", { name: "Pozo de los viernes", level: 1 }, WAIT);
  await shown.user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
  await shown.user.click(await screen.findByRole("menuitem", { name: "Eliminar la rueda" }));
  return { ...shown, dialog: within(await screen.findByRole("alertdialog", { name: "Eliminar la rueda" }, WAIT)) };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "admin";
  state.remove.mockResolvedValue({});
  state.restore.mockResolvedValue({ genderConflicts: [] });
  window.history.replaceState(null, "", "/ruedas/t1");
});

describe("eliminar la rueda, según quién entra", () => {
  it("AMT: la pregunta dice dónde restaurarla y, al eliminar, queda el «Deshacer» de 10 s", async () => {
    state.role = "admin";
    const { user, dialog } = await openDelete();
    expect(dialog.getByText(/Podrás restaurarla desde Torneos → Eliminados/)).toBeInTheDocument();
    expect(dialog.queryByText(/Solo AMT puede restaurarla/)).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t1", undefined), WAIT);
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/ruedas"), WAIT);
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as [string, { action: { label: string; onClick: () => void }; duration: number }];
    expect(message).toBe("Rueda eliminada");
    expect(options).toMatchObject({ action: { label: "Deshacer" }, duration: 10_000 });

    options.action.onClick();
    await waitFor(() => expect(state.restore).toHaveBeenCalledWith("t1"), WAIT);
  });

  it("un club: la pregunta dice que solo AMT la restaura y, al eliminar, no hay «Deshacer»", async () => {
    state.role = "club";
    const { user, dialog } = await openDelete();
    expect(dialog.getByText(/Solo AMT puede restaurarla: pídeselo si lo necesitas/)).toBeInTheDocument();
    expect(dialog.queryByText(/Podrás restaurarla/)).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t1", undefined), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rueda eliminada", undefined), WAIT);
    expect(state.restore).not.toHaveBeenCalled();
  });
});
