/**
 * Lo que la ficha en A suma en R3 E3b: la pestaña Horarios de un torneo (y la
 * Disponibilidad de una liga, que no cambia), el paso «Ir a horarios» de la
 * lista de preparación que lleva a ella, «Duplicar» en el «⋯» de la cabecera por
 * rol y un solo chip de estado del torneo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  search: "",
  tournament: {} as Record<string, unknown>,
  matches: [] as unknown[],
  duplicate: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/torneos/t-1",
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([state.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});

// La lista de preparación con el paso de los horarios por hacer
const PREPARATION = {
  status: "DRAW",
  registrationDeadline: null,
  percent: 66,
  steps: [
    { key: "CATEGORIES", done: true },
    { key: "REGISTRATION_CLOSED", done: true },
    { key: "DRAW", done: true },
    { key: "SCHEDULE", done: false },
    { key: "PUBLISH", done: false },
  ],
  nextStep: "SCHEDULE",
  categories: [],
};

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: async () => state.tournament,
      preparation: async () => PREPARATION,
      groups: async () => [],
      levelBands: async () => [],
      auditLog: async () => [],
      availabilityHeatmap: async () => ({ days: [], totalPairs: 0, pairsWithRestrictions: 0, criticalCells: 0 }),
      duplicate: (...args: never[]) => state.duplicate(...(args as [])),
    },
    registrations: { list: async () => [] },
    matches: { list: async () => state.matches },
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
import { DEFAULT_SCORING_FORMAT } from "@/lib/scoring-format";
import { renderA } from "../inscripciones-a/render-a";

function tournamentOf(kind: "TOURNAMENT" | "LEAGUE", status = "DRAW") {
  return {
    id: "t-1",
    name: kind === "LEAGUE" ? "Liga de invierno" : "Open Castellón",
    kind,
    club: { id: "club-1", name: "Club Castellón", city: "Castellón" },
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-22T00:00:00.000Z",
    timezone: "Europe/Madrid",
    status,
    tier: null,
    categories: [
      {
        id: "c-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 4, confirmedCount: 4, waitlistCount: 0,
        currentPhase: "GROUPS", scoringFormat: DEFAULT_SCORING_FORMAT, schedulePublishedAt: null,
      },
    ],
    schedule: [],
    courts: [],
  };
}

async function show(kind: "TOURNAMENT" | "LEAGUE" = "TOURNAMENT", status = "DRAW") {
  state.tournament = tournamentOf(kind, status);
  const view = renderA(<TournamentFicha id="t-1" />);
  await screen.findByRole("heading", { name: state.tournament.name as string }, WAIT);
  return view;
}

/** «⋯ Más acciones»: la cabecera lo pinta una vez para el PC y otra para el móvil (la primera es la del PC). */
const moreActions = () => screen.getAllByRole("button", { name: "Más acciones" })[0];

beforeEach(() => {
  state.role = "OWNER";
  state.search = "";
  state.matches = [];
  state.duplicate.mockReset().mockResolvedValue({ id: "t-2", kind: "TOURNAMENT", name: "Open Castellón (Copia)" });
  state.push.mockClear();
  state.replace.mockClear();
  window.history.replaceState(null, "", "/");
});

describe("Duplicar en la cabecera", () => {
  it.each([
    { role: "OWNER", duplicate: true },
    { role: "MANAGER", duplicate: true },
    { role: "TOURNAMENTS", duplicate: true },
    { role: "RESULTS", duplicate: false },
    { role: "RECEPTION", duplicate: false },
    { role: "COACH", duplicate: false },
  ])("$role: duplicar $duplicate", async ({ role, duplicate }) => {
    state.role = role;
    const { user } = await show();
    await user.click(moreActions());
    expect(!!screen.queryByRole("menuitem", { name: "Duplicar torneo" })).toBe(duplicate);
    // Lo de siempre sigue
    expect(screen.getByRole("menuitem", { name: "Compartir visor público" })).toBeInTheDocument();
  });

  it("«Duplicar torneo» abre el diálogo de E4 y, al terminar, abre la copia", async () => {
    const { user } = await show();
    await user.click(moreActions());
    await user.click(screen.getByRole("menuitem", { name: "Duplicar torneo" }));
    const dialog = await screen.findByRole("dialog", { name: "Duplicar el torneo" });
    expect(within(dialog).getByLabelText("Nombre del nuevo torneo")).toHaveValue("Open Castellón (Copia)");
    await user.click(within(dialog).getByRole("button", { name: "Duplicar" }));

    await waitFor(() => expect(state.duplicate).toHaveBeenCalledWith("t-1", expect.objectContaining({ name: "Open Castellón (Copia)" })));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/torneos/t-2"));
    expect(screen.queryByRole("dialog", { name: "Duplicar el torneo" })).not.toBeInTheDocument();
  });

  it("una liga se llama «Duplicar liga» y su copia abre en /ligas", async () => {
    state.duplicate.mockResolvedValue({ id: "t-3", kind: "LEAGUE", name: "Liga de invierno (Copia)" });
    const { user } = await show("LEAGUE", "OPEN");
    await user.click(moreActions());
    await user.click(screen.getByRole("menuitem", { name: "Duplicar liga" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Duplicar la liga" })).getByRole("button", { name: "Duplicar" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/ligas/t-3"));
  });

  it("cancelar el diálogo no duplica nada", async () => {
    const { user } = await show();
    await user.click(moreActions());
    await user.click(screen.getByRole("menuitem", { name: "Duplicar torneo" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Duplicar el torneo" })).getByRole("button", { name: "Cancelar" }));
    expect(state.duplicate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Duplicar el torneo" })).not.toBeInTheDocument());
  });
});

describe("Horarios", () => {
  it("el paso «Ir a horarios» de la lista de preparación lleva a la pestaña Horarios de un torneo", async () => {
    const { user } = await show();
    await user.click(await screen.findByRole("button", { name: "Ir a horarios" }, WAIT));

    expect(screen.getByRole("tab", { name: "Horarios" })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("?tab=horarios");
    expect(await screen.findByRole("group", { name: "Vista de los horarios" }, WAIT)).toBeInTheDocument();
    // La lista de preparación ya no está: es el panel de Horarios
    expect(screen.queryByRole("button", { name: "Ir a horarios" })).not.toBeInTheDocument();
  });

  it("?tab=horarios en un torneo abre la lista de partidos, no solo la disponibilidad", async () => {
    state.search = "tab=horarios";
    state.matches = [
      {
        id: "m-1", tournament: "t-1", categoryId: "c-1", phase: "GROUPS", date: "2026-12-20T18:00:00.000Z", court: "Pista 1",
        team1: ["Ana López", "Bea Ruiz"], team2: ["Eva Mora", "Fe Gil"], isResult: false, status: "SCHEDULED",
      },
    ];
    await show();
    expect(await screen.findByRole("button", { name: "Más acciones del partido Ana López / Bea Ruiz vs Eva Mora / Fe Gil" }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar horarios" })).toBeInTheDocument();
  });

  it("en una liga, Disponibilidad sigue siendo solo el mapa de disponibilidad", async () => {
    state.search = "tab=horarios";
    await show("LEAGUE", "OPEN");
    expect(await screen.findByText("Disponibilidad de las parejas", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Disponibilidad" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("group", { name: "Vista de los horarios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asignar horarios" })).not.toBeInTheDocument();
  });

  it("quien solo mira ve la lista sin acciones de horario ni de resultados", async () => {
    state.role = "RECEPTION";
    state.search = "tab=horarios";
    state.matches = [
      {
        id: "m-1", tournament: "t-1", categoryId: "c-1", phase: "GROUPS", date: "2026-12-20T18:00:00.000Z", court: "Pista 1",
        team1: ["Ana López", "Bea Ruiz"], team2: ["Eva Mora", "Fe Gil"], isResult: false, status: "SCHEDULED",
      },
    ];
    await show();
    await screen.findByText("Pista 1", undefined, WAIT);
    expect(screen.queryByRole("button", { name: "Asignar horarios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publicar todo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Más acciones del partido/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Meter resultado/ })).not.toBeInTheDocument();
  });
});

describe("Un solo chip de estado del torneo", () => {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

  it("la cabecera usa el de E4 y no define otro", () => {
    const header = read("components/admin/torneo-a/tournament-header.tsx");
    expect(header).toMatch(/import \{ tournamentStatusChip \} from "\.\/tournament-status-chip"/);
    expect(header).not.toMatch(/function tournamentStatusChip/);
    expect(header).not.toMatch(/STATUS_TONE/);
    expect(read("components/admin/torneo-a/tournament-status-chip.ts")).toMatch(/export function tournamentStatusChip/);
  });

  it("la cabecera de un torneo en curso enseña «En curso» en su tono", async () => {
    await show("TOURNAMENT", "ONGOING");
    expect(screen.getByText("En curso")).toBeInTheDocument();
  });
});

describe("Sin window.confirm en lo de Horarios", () => {
  it("el hook de las acciones de los partidos no llama a confirm()", () => {
    const code = readFileSync(path.join(process.cwd(), "lib/use-schedule-match-actions.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/window\.confirm|(^|[^.\w])confirm\(/);
  });
});
