/**
 * Las pistas de un torneo en A (R3 E3b): el tablero del día con la hora de la
 * zona del torneo, cambiar la pista de un partido (con sus choques) solo con
 * permiso de torneos y sincronizar las pistas con el club.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const state = vi.hoisted(() => ({
  courts: [] as unknown[],
  matches: [] as unknown[],
  patchMatch: vi.fn(),
  sync: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    matches: { list: async () => state.matches },
    tournamentCourts: { list: async () => state.courts, sync: (...args: never[]) => state.sync(...(args as [])) },
    schedule: { patchMatch: (...args: never[]) => state.patchMatch(...(args as [])) },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { CourtBoardA } from "@/components/admin/torneo-a/court-board-a";
import { TournamentCourtsA } from "@/components/admin/torneo-a/tournament-courts-a";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";
import type { MatchResult } from "@/types";

const CATEGORIES = [{ id: "c-1", gender: "M", level: "4a" }];
const ZONE = "Atlantic/Canary";

const court = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `tc-${n}`,
  tournamentId: "t-1",
  courtId: `k-${n}`,
  court: { id: `k-${n}`, name: `Pista ${n}`, isIndoor: false, isCentral: false, ...extra },
});

function match(overrides: Partial<MatchResult>): MatchResult {
  return {
    id: "m",
    tournament: "t-1",
    categoryId: "c-1",
    phase: "QF",
    date: "2026-12-20T18:00:00.000Z",
    court: "Pista 1",
    team1: ["Ana López", "Bea Ruiz"],
    team2: ["Eva Mora", "Fe Gil"],
    isResult: false,
    status: "SCHEDULED",
    ...overrides,
  };
}

beforeEach(() => {
  state.courts = [court(1, { isCentral: true }), court(2, { isIndoor: true })];
  state.matches = [
    match({ id: "m-1" }),
    match({ id: "m-2", court: "Pista 2", date: "2026-12-20T19:00:00.000Z", team1: ["Gus Rey"], team2: ["Iván Paz"], status: "FINISHED", isResult: true }),
    match({ id: "m-3", court: null, date: "2026-12-20T19:00:00.000Z", team1: ["Kai Roca"], team2: ["Max Vil"] }),
    match({ id: "m-4", date: "2026-12-21T10:00:00.000Z", team1: ["Pau Gil"], team2: ["Rut Sol"] }),
  ];
  state.patchMatch.mockReset().mockResolvedValue({ match: {}, conflicts: [] });
  state.sync.mockReset().mockResolvedValue([]);
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

function board(canWrite = true) {
  return renderA(<CourtBoardA tournamentId="t-1" categories={CATEGORIES} timeZone={ZONE} canWrite={canWrite} />);
}

describe("Tablero del día", () => {
  it("las horas de la zona del torneo en filas, las pistas en columnas y un partido en cada hueco", async () => {
    board();
    const table = await screen.findByRole("table", { name: "Partidos del día por hora y pista" }, WAIT);
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Hora", "Pista 1", "Pista 2"]);
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["18:00", "19:00"]);
    expect(within(table).getByText("Ana López / Bea Ruiz")).toBeInTheDocument();
    // El color no basta: el jugado lo dice con texto
    expect(within(table).getByText("Jugado")).toBeInTheDocument();
  });

  it("con varios días, se elige el día; el primero es el de arriba", async () => {
    const { user } = board();
    const days = await screen.findByRole("group", { name: "Día del tablero" }, WAIT);
    expect(within(days).getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByText("Pau Gil / Rut Sol")).not.toBeInTheDocument();
    await user.click(within(days).getAllByRole("button")[1]);
    expect(await screen.findByText("Pau Gil")).toBeInTheDocument();
  });

  it("los partidos sin pista salen aparte", async () => {
    board();
    const section = await screen.findByRole("region", { name: "Sin pista asignada" }, WAIT);
    expect(within(section).getByText("Kai Roca vs Max Vil")).toBeInTheDocument();
    expect(screen.getByText("Sin pista asignada (1)")).toBeInTheDocument();
  });

  it("sin partidos con hora, lo dice", async () => {
    state.matches = [match({ id: "m-9", date: null })];
    board();
    expect(await screen.findByText("No hay partidos programados", undefined, WAIT)).toBeInTheDocument();
  });

  it("sin permiso de torneos solo se ve: los partidos no son botones", async () => {
    board(false);
    await screen.findByRole("table", { name: "Partidos del día por hora y pista" }, WAIT);
    expect(screen.queryByRole("button", { name: /Cambiar la pista de/ })).not.toBeInTheDocument();
    expect(screen.getByText("Ana López / Bea Ruiz")).toBeInTheDocument();
  });
});

describe("Cambiar la pista de un partido", () => {
  async function pickMatch(name = /Cambiar la pista de Ana López/) {
    const view = board();
    const button = await screen.findByRole("button", { name }, WAIT);
    await view.user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    return view;
  }

  it("elige la pista, guarda y avisa", async () => {
    const { user } = await pickMatch();
    await user.selectOptions(screen.getByRole("combobox", { name: "Pista del partido" }), "Pista 2");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.patchMatch).toHaveBeenCalledWith("m-1", { court: "Pista 2", force: undefined }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pista actualizada"));
    // Cerrado el cambio
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Pista del partido" })).not.toBeInTheDocument());
  });

  it("pulsar otra vez el partido cierra el cambio sin guardar", async () => {
    const { user } = await pickMatch();
    await user.click(screen.getByRole("button", { name: /Cambiar la pista de Ana López/ }));
    expect(screen.queryByRole("combobox", { name: "Pista del partido" })).not.toBeInTheDocument();
    expect(state.patchMatch).not.toHaveBeenCalled();
  });

  it("si choca, enseña qué y no dice que se ha guardado; «Cambiar igualmente» lo guarda", async () => {
    state.patchMatch
      .mockResolvedValueOnce({ match: {}, conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "La Pista 2 está ocupada a las 18:00" }] })
      .mockResolvedValueOnce({ match: {}, conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "La Pista 2 está ocupada a las 18:00" }] });
    const { user } = await pickMatch();
    await user.selectOptions(screen.getByRole("combobox", { name: "Pista del partido" }), "Pista 2");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("La Pista 2 está ocupada a las 18:00")).toBeInTheDocument();
    expect(screen.getByText("Pista ocupada")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cambiar igualmente" }));
    await waitFor(() => expect(state.patchMatch).toHaveBeenLastCalledWith("m-1", { court: "Pista 2", force: true }));
    // El back devuelve los avisos aunque haya guardado: con «igualmente» se da por hecho
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pista actualizada"));
    await waitFor(() => expect(screen.queryByText("La Pista 2 está ocupada a las 18:00")).not.toBeInTheDocument());
  });

  it("un aviso que no es de pista tampoco se da por guardado: el back no guarda con ningún choque sin forzar", async () => {
    state.patchMatch.mockResolvedValue({
      match: {},
      conflicts: [{ type: "BYE_SCHEDULED", matchId: "m-1", description: "Es un pase directo: no necesita pista" }],
    });
    const { user } = await pickMatch();
    await user.selectOptions(screen.getByRole("combobox", { name: "Pista del partido" }), "Pista 2");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Es un pase directo: no necesita pista")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Cancelar» deja el aviso y el cambio sin hacer", async () => {
    state.patchMatch.mockResolvedValue({ match: {}, conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "Ocupada" }] });
    const { user } = await pickMatch();
    await user.selectOptions(screen.getByRole("combobox", { name: "Pista del partido" }), "Pista 2");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("Ocupada");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Ocupada")).not.toBeInTheDocument();
    expect(state.patchMatch).toHaveBeenCalledTimes(1);
  });

  it("un error del back sale como aviso", async () => {
    state.patchMatch.mockRejectedValue(new Error("boom"));
    const { user } = await pickMatch();
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Error al cambiar la pista"));
  });
});

describe("Pistas del torneo", () => {
  function courts(canWrite: boolean) {
    return renderA(<TournamentCourtsA tournamentId="t-1" categories={CATEGORIES} timeZone={ZONE} canWrite={canWrite} />);
  }

  it("el tablero y la lista de pistas, con la central y la cubierta dichas con texto", async () => {
    courts(true);
    expect(await screen.findByRole("heading", { name: "Tablero del día" }, WAIT)).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Central")).toBeInTheDocument();
    expect(within(list).getByText("Cubierta")).toBeInTheDocument();
    expect(screen.getByText(/2 pistas · Los bloqueos se gestionan desde el panel del club/)).toBeInTheDocument();
  });

  it("«Sincronizar con el club» solo para quien cambia torneos", async () => {
    const { user, unmount } = courts(true);
    await user.click(await screen.findByRole("button", { name: "Sincronizar con el club" }, WAIT));
    await waitFor(() => expect(state.sync).toHaveBeenCalledWith("t-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pistas sincronizadas con el club"));
    unmount();

    courts(false);
    await screen.findByRole("heading", { name: "Pistas del torneo" }, WAIT);
    expect(screen.queryByRole("button", { name: "Sincronizar con el club" })).not.toBeInTheDocument();
  });

  it("sin pistas lo dice y ofrece sincronizarlas (solo a quien puede)", async () => {
    state.courts = [];
    const { user, unmount } = courts(true);
    expect(await screen.findByText("Este torneo no tiene pistas", undefined, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sincronizar con el club" }));
    await waitFor(() => expect(state.sync).toHaveBeenCalled());
    unmount();

    courts(false);
    expect(await screen.findByText("Este torneo no tiene pistas", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sincronizar con el club" })).not.toBeInTheDocument();
  });
});
