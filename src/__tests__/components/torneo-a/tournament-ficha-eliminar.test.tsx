/**
 * Eliminar un torneo o una liga desde su ficha en A (R5 E3): eliminar es lógico y
 * solo AMT (rol `admin`) lo restaura (decisión D12), así que la pregunta y el
 * aviso de después cambian según quién entra:
 *
 * - AMT lee que podrá restaurarlo desde Torneos → Eliminados y, al borrar, tiene
 *   10 s para «Deshacer» (restaura el torneo);
 * - el equipo de un club lee que solo AMT puede restaurarlo y no tiene «Deshacer».
 *
 * La lista de «Eliminados» y la rueda tienen sus tests en `tournament-list` y
 * `rueda-header-eliminar`; el hook, en `use-tournament-lifecycle`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const state = vi.hoisted(() => ({
  role: "admin" as "admin" | "club",
  tournament: {} as Record<string, unknown>,
  remove: vi.fn(async () => ({})),
  restore: vi.fn(async () => ({ genderConflicts: [] })),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => "/torneos/t-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
vi.mock("@/lib/use-role", async (orig) => ({
  ...(await orig<typeof import("@/lib/use-role")>()),
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "club-1" : null }),
}));
// Quien borra puede cambiar el torneo (propietario, o AMT); lo que se prueba es lo que dice el aviso
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: async () => state.tournament,
      preparation: async () => ({ status: "OPEN", registrationDeadline: null, percent: 0, steps: [], nextStep: null, categories: [] }),
      delete: (...args: never[]) => state.remove(...(args as [])),
      restore: (...args: never[]) => state.restore(...(args as [])),
      levelBands: async () => [],
      auditLog: async () => [],
    },
    registrations: { list: async () => [] },
    matches: { list: async () => [] },
    tournamentCourts: { list: async () => [] },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { TournamentFicha } from "@/components/admin/torneo-a/tournament-ficha";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { DEFAULT_SCORING_FORMAT } from "@/lib/scoring-format";
import { renderA } from "../inscripciones-a/render-a";

function tournamentOf(kind: "TOURNAMENT" | "LEAGUE") {
  return {
    id: "t-1",
    name: kind === "LEAGUE" ? "Liga de invierno" : "Open Castellón",
    kind,
    club: { id: "club-1", name: "Club Castellón", city: "Castellón" },
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-22T00:00:00.000Z",
    timezone: "Europe/Madrid",
    status: "OPEN",
    tier: null,
    categories: [
      {
        id: "c-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 0, confirmedCount: 0, waitlistCount: 0,
        currentPhase: "REGISTRATION", scoringFormat: DEFAULT_SCORING_FORMAT,
      },
    ],
    schedule: [],
    courts: [],
  };
}

async function openDelete(kind: "TOURNAMENT" | "LEAGUE") {
  state.tournament = tournamentOf(kind);
  const view = renderA(<TournamentFicha id="t-1" />);
  await screen.findByRole("heading", { name: state.tournament.name as string }, WAIT);
  await view.user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
  await view.user.click(screen.getByRole("menuitem", { name: kind === "LEAGUE" ? "Eliminar liga" : "Eliminar torneo" }));
  const dialog = within(await screen.findByRole("alertdialog", { name: kind === "LEAGUE" ? "Eliminar liga" : "Eliminar torneo" }, WAIT));
  return { ...view, dialog };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "admin";
  state.remove.mockResolvedValue({});
  state.restore.mockResolvedValue({ genderConflicts: [] });
});

describe.each([
  { kind: "TOURNAMENT" as const, name: "Open Castellón", done: "Torneo eliminado", back: "/torneos" },
  { kind: "LEAGUE" as const, name: "Liga de invierno", done: "Liga eliminada", back: "/ligas" },
])("eliminar $kind", ({ kind, name, done, back }) => {
  it("AMT: la pregunta dice dónde restaurarlo y, al eliminar, queda el «Deshacer» de 10 s", async () => {
    state.role = "admin";
    const { user, dialog } = await openDelete(kind);
    expect(dialog.getByText(new RegExp(`¿Eliminar «${name}»\\?.*Podrás restaurarl[oa] desde Torneos → Eliminados`))).toBeInTheDocument();
    expect(dialog.queryByText(/Solo AMT puede restaurarl/)).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t-1", undefined), WAIT);
    await waitFor(() => expect(state.push).toHaveBeenCalledWith(back), WAIT);
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as [string, { action: { label: string; onClick: () => void }; duration: number }];
    expect(message).toBe(done);
    expect(options).toMatchObject({ action: { label: "Deshacer" }, duration: 10_000 });

    options.action.onClick();
    await waitFor(() => expect(state.restore).toHaveBeenCalledWith("t-1"), WAIT);
  });

  it("un club: la pregunta dice que solo AMT lo restaura y, al eliminar, no hay «Deshacer»", async () => {
    state.role = "club";
    const { user, dialog } = await openDelete(kind);
    expect(dialog.getByText(new RegExp(`¿Eliminar «${name}»\\?.*Solo AMT puede restaurarl[oa]: pídeselo si lo necesitas`))).toBeInTheDocument();
    expect(dialog.queryByText(/Podrás restaurarl/)).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("t-1", undefined), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(done, undefined), WAIT);
    expect(state.restore).not.toHaveBeenCalled();
  });
});

describe("eliminar con cobros", () => {
  it("un torneo con cobros no se borra: el mensaje del back en un aviso que no se va solo, sin «¿Eliminar igualmente?»", async () => {
    const message = "Este torneo tiene 2 cobros (30,00 €). Si no se va a jugar, cancélalo: los cobros siguen en la caja. Si devolviste el dinero, quita antes esos cobros.";
    state.remove.mockRejectedValueOnce(new ApiError(message, 409, "TOURNAMENT_HAS_PAYMENTS"));
    const confirmSpy = vi.spyOn(window, "confirm");
    const { user, dialog } = await openDelete("TOURNAMENT");

    await user.click(dialog.getByRole("button", { name: "Eliminar" }));

    const notice = within(await screen.findByRole("alertdialog", { name: "No se puede eliminar" }, WAIT));
    expect(notice.getByText(message)).toBeInTheDocument();
    // No se ofrece forzarlo ni se avisa con un toast de unos segundos
    expect(notice.queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog", { name: "¿Eliminar torneo igualmente?" })).not.toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(state.remove).toHaveBeenCalledTimes(1);

    await user.click(notice.getByRole("button", { name: "Entendido" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "No se puede eliminar" })).not.toBeInTheDocument(), WAIT);
    confirmSpy.mockRestore();
  });
});
