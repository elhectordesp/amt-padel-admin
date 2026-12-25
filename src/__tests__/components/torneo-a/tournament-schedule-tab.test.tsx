/**
 * La pestaña Horarios de un torneo en A (R3 E3b): la lista por categoría y día,
 * lo que deja hacer cada rol, publicar y despublicar, cambiar la fecha y la pista
 * de un partido (con la hora de la zona del torneo y sus choques), borrar y
 * reabrir con un diálogo del panel y no con el `confirm()` del navegador,
 * asignar los horarios y las vistas de Rejilla, Pistas y Disponibilidad.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  matches: [] as unknown[],
  patchMatch: vi.fn(),
  publish: vi.fn(),
  publishAll: vi.fn(),
  unpublish: vi.fn(),
  autoSchedule: vi.fn(),
  deleteMatch: vi.fn(),
  unfinishMatch: vi.fn(),
  createManualMatch: vi.fn(),
  registrations: [] as unknown[],
  csv: vi.fn(),
  printSchedule: vi.fn(),
  printReport: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/utils/csv", () => ({ downloadCsv: (...args: unknown[]) => state.csv(...args) }));
vi.mock("@/lib/utils/print", () => ({
  printSchedule: (...args: unknown[]) => state.printSchedule(...args),
  printTournamentReport: (...args: unknown[]) => state.printReport(...args),
}));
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
// La rejilla real se arrastra con dnd-kit y tiene sus propios tests: aquí, botones que llaman a lo que recibe
vi.mock("@/components/admin/schedule-grid", () => ({
  ScheduleGrid: ({
    matches,
    onMove,
    onDelete,
    onCreateAt,
    onMatchClick,
    onCorrectClick,
  }: {
    matches: Array<{ id: string }>;
    onMove?: (m: unknown, t: { date: string; court: string }) => void;
    onDelete?: (m: unknown) => void;
    onCreateAt?: (t: { date: string; court: string }) => void;
    onMatchClick: (m: unknown) => void;
    onCorrectClick?: (m: unknown) => void;
  }) => (
    <div data-testid="rejilla">
      {onMove && <button onClick={() => onMove(matches[0], { date: "2026-12-20T10:00", court: "Pista 2" })}>Mover a las 10:00</button>}
      {onDelete && <button onClick={() => onDelete(matches[0])}>Borrar desde la rejilla</button>}
      {onCreateAt && <button onClick={() => onCreateAt({ date: "2026-12-20T09:30", court: "Pista 1" })}>Crear en el hueco</button>}
      <button onClick={() => onMatchClick(matches[0])}>Resultado desde la rejilla</button>
      {onCorrectClick && <button onClick={() => onCorrectClick(matches[0])}>Corregir desde la rejilla</button>}
    </div>
  ),
}));

const COURTS = [
  { id: "tc-1", tournamentId: "t-1", courtId: "k-1", court: { id: "k-1", name: "Pista 1", isIndoor: false, isCentral: true } },
  { id: "tc-2", tournamentId: "t-1", courtId: "k-2", court: { id: "k-2", name: "Pista 2", isIndoor: true, isCentral: false } },
];

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    matches: { list: async () => state.matches },
    tournamentCourts: { list: async () => COURTS },
    registrations: { list: async () => state.registrations },
    schedule: {
      patchMatch: (...args: never[]) => state.patchMatch(...(args as [])),
      publish: (...args: never[]) => state.publish(...(args as [])),
      publishAll: (...args: never[]) => state.publishAll(...(args as [])),
      unpublish: (...args: never[]) => state.unpublish(...(args as [])),
    },
    tournaments: {
      availabilityHeatmap: async () => ({ days: [], totalPairs: 4, pairsWithRestrictions: 1, criticalCells: 0 }),
      autoSchedule: (...args: never[]) => state.autoSchedule(...(args as [])),
      deleteMatch: (...args: never[]) => state.deleteMatch(...(args as [])),
      unfinishMatch: (...args: never[]) => state.unfinishMatch(...(args as [])),
      createManualMatch: (...args: never[]) => state.createManualMatch(...(args as [])),
    },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { TournamentScheduleTab } from "@/components/admin/torneo-a/tournament-schedule-tab";
import { ApiError } from "@/lib/api";
import { categoryLabel } from "@/lib/category-gender";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";
import type { MatchResult, Tournament } from "@/types";

const CAT_M = { id: "c-1", gender: "M", level: "4a", totalSpots: 8, occupiedCount: 4, confirmedCount: 4, waitlistCount: 0, currentPhase: "GROUPS", schedulePublishedAt: null };
const CAT_F = { id: "c-2", gender: "F", level: "3a", totalSpots: 8, occupiedCount: 4, confirmedCount: 4, waitlistCount: 0, currentPhase: "GROUPS", schedulePublishedAt: "2026-12-10T10:00:00.000Z" };

function tournamentOf(categories = [CAT_M, CAT_F]) {
  return {
    id: "t-1",
    name: "Open Gran Canaria",
    kind: "TOURNAMENT",
    status: "SCHEDULED",
    // Canarias: en invierno, la misma hora que UTC (Madrid va una hora por delante)
    timezone: "Atlantic/Canary",
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-21T00:00:00.000Z",
    club: { id: "club-1", name: "Club Las Palmas", city: "Las Palmas" },
    categories,
    schedule: [],
    courts: ["Pista 1", "Pista 2"],
    matchDuration: 60,
  } as unknown as Tournament;
}

function match(overrides: Partial<MatchResult>): MatchResult {
  return {
    id: "m",
    tournament: "t-1",
    categoryId: "c-1",
    phase: "QF",
    date: null,
    court: null,
    team1: ["Ana López", "Bea Ruiz"],
    team2: ["Eva Mora", "Fe Gil"],
    isResult: false,
    status: "SCHEDULED",
    players: [
      { userId: "u-1", team: 1 },
      { userId: "u-2", team: 2 },
    ],
    ...overrides,
  };
}

/** Un partido por jugar el 20-dic a las 18:00 (Canarias) en la Pista 1. */
const PENDING = match({ id: "m-1", date: "2026-12-20T18:00:00.000Z", court: "Pista 1" });
/** Uno ya jugado, del mismo día, 19:00. */
const PLAYED = match({
  id: "m-2",
  date: "2026-12-20T19:00:00.000Z",
  court: "Pista 2",
  team1: ["Gus Rey", "Hugo Sol"],
  team2: ["Iván Paz", "Jon Mar"],
  isResult: true,
  status: "FINISHED",
  sets1: [6, 6],
  sets2: [4, 3],
});
/** Uno de la otra categoría, sin fecha. */
const UNDATED = match({ id: "m-3", categoryId: "c-2", team1: ["Kai Roca", "Leo Sanz"], team2: ["Max Vil", "Noa Pla"] });

const onEnterResult = vi.fn();
const onCorrectResult = vi.fn();
const onChanged = vi.fn();

function show(options: { tournament?: Tournament; width?: number } = {}) {
  return renderA(
    <TournamentScheduleTab
      tournament={options.tournament ?? tournamentOf()}
      standings={{}}
      canEdit={["OWNER", "MANAGER", "TOURNAMENTS"].includes(state.role)}
      canResults={["OWNER", "MANAGER", "TOURNAMENTS", "RESULTS"].includes(state.role)}
      onEnterResult={onEnterResult}
      onCorrectResult={onCorrectResult}
      onChanged={onChanged}
    />,
    { width: options.width },
  );
}

/** El menú «⋯» de la fila de un partido. */
const rowMenu = (title: string) => screen.getByRole("button", { name: `Más acciones del partido ${title}` });
const PENDING_TITLE = "Ana López / Bea Ruiz vs Eva Mora / Fe Gil";
const PLAYED_TITLE = "Gus Rey / Hugo Sol vs Iván Paz / Jon Mar";

/**
 * Los partidos ya han llegado. Hasta entonces la cabecera ya está pintada, pero «Asignar horarios»,
 * «Publicar todo» y las acciones del «⋯» del horario están desactivadas: pulsarlas antes no hace nada.
 */
const loaded = (category: Parameters<typeof categoryLabel>[0] = CAT_M) => screen.findByRole("region", { name: categoryLabel(category) }, WAIT);

/** Abre un «⋯» y espera a que esté abierto: base-ui lo abre un fotograma después del clic, no en él. */
async function openMenu(user: ReturnType<typeof show>["user"], trigger: HTMLElement) {
  await user.click(trigger);
  await screen.findByRole("menu", {}, WAIT);
}

/** El «⋯» del horario, con los partidos ya cargados. */
async function openScheduleMenu(user: ReturnType<typeof show>["user"], category: Parameters<typeof categoryLabel>[0] = CAT_M) {
  await loaded(category);
  await openMenu(user, screen.getByRole("button", { name: "Más acciones del horario" }));
}

let confirmSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  state.role = "OWNER";
  state.matches = [PENDING, PLAYED, UNDATED];
  state.patchMatch.mockReset().mockResolvedValue({ match: {}, conflicts: [] });
  state.publish.mockReset().mockResolvedValue({ published: true, conflicts: [] });
  state.publishAll.mockReset().mockResolvedValue({ results: [], publishedCount: 2, total: 2 });
  state.unpublish.mockReset().mockResolvedValue({ unpublished: true });
  state.autoSchedule.mockReset().mockResolvedValue({ count: 3 });
  state.deleteMatch.mockReset().mockResolvedValue({});
  state.unfinishMatch.mockReset().mockResolvedValue({ success: true });
  state.createManualMatch.mockReset().mockResolvedValue({ success: true, matchId: "m-9" });
  state.registrations = [];
  state.csv.mockClear();
  state.printSchedule.mockClear();
  state.printReport.mockClear();
  onEnterResult.mockClear();
  onCorrectResult.mockClear();
  onChanged.mockClear();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.warning).mockClear();
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("Lista de partidos", () => {
  it("los partidos por categoría y día, con la hora de la zona del torneo y cómo va cada uno", async () => {
    show();
    const mens = await screen.findByRole("region", { name: categoryLabel(CAT_M) }, WAIT);
    expect(within(mens).getByText("Sin publicar")).toBeInTheDocument();
    expect(within(mens).getByText("2 partidos")).toBeInTheDocument();
    expect(within(mens).getByText("domingo, 20 de diciembre")).toBeInTheDocument();
    // 18:00 y 19:00 de Canarias; el partido jugado enseña su marcador
    expect(within(mens).getByText("18:00")).toBeInTheDocument();
    expect(within(mens).getByText("19:00")).toBeInTheDocument();
    expect(within(mens).getByText("6-4 / 6-3")).toBeInTheDocument();
    expect(within(mens).getByText("Por jugar")).toBeInTheDocument();
    expect(within(mens).getByText("Jugado")).toBeInTheDocument();
    expect(within(mens).getByText("1 por jugar · 1 jugado")).toBeInTheDocument();

    const womens = screen.getByRole("region", { name: categoryLabel(CAT_F) });
    expect(within(womens).getByText(/^Publicado ·/)).toBeInTheDocument();
    expect(within(womens).getByText("Sin fecha asignada")).toBeInTheDocument();
    expect(within(womens).getByText("Sin pista")).toBeInTheDocument();
  });

  it("sin partidos lo dice y manda al cuadro", async () => {
    state.matches = [];
    show();
    expect(await screen.findByText("Aún no hay partidos", undefined, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar horarios" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicar todo" })).toBeDisabled();
  });

  it.each([
    { role: "OWNER", edit: true, results: true },
    { role: "MANAGER", edit: true, results: true },
    { role: "TOURNAMENTS", edit: true, results: true },
    { role: "RESULTS", edit: false, results: true },
    { role: "RECEPTION", edit: false, results: false },
  ])("$role: cambiar el calendario $edit, meter resultados $results", async ({ role, edit, results }) => {
    state.role = role;
    const { user } = show();
    await screen.findByRole("region", { name: categoryLabel(CAT_M) }, WAIT);

    expect(!!screen.queryByRole("button", { name: "Asignar horarios" })).toBe(edit);
    expect(!!screen.queryByRole("button", { name: "Publicar todo" })).toBe(edit);
    expect(!!screen.queryByRole("button", { name: /^Publicar el horario de/ })).toBe(edit);
    expect(!!screen.queryByRole("button", { name: /^Despublicar el horario de/ })).toBe(edit);
    expect(screen.queryAllByRole("button", { name: /^Meter resultado/ }).length > 0).toBe(results);

    // El menú de una fila ofrece solo lo que ese rol puede hacer
    if (!edit && !results) {
      expect(screen.queryByRole("button", { name: /^Más acciones del partido/ })).not.toBeInTheDocument();
      return;
    }
    await openMenu(user, rowMenu(PLAYED_TITLE));
    expect(!!screen.queryByRole("menuitem", { name: "Corregir resultado" })).toBe(results);
    expect(!!screen.queryByRole("menuitem", { name: "Reabrir partido" })).toBe(results);
    expect(!!screen.queryByRole("menuitem", { name: "Editar fecha y pista" })).toBe(edit);
    expect(!!screen.queryByRole("menuitem", { name: "Cambiar parejas" })).toBe(edit);
    expect(!!screen.queryByRole("menuitem", { name: "Borrar partido" })).toBe(edit);
  });

  it("«Meter resultado» y «Corregir resultado» los abre la ficha con ese partido", async () => {
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: `Meter resultado: ${PENDING_TITLE}` }, WAIT));
    expect(onEnterResult).toHaveBeenCalledWith(expect.objectContaining({ id: "m-1" }));

    await openMenu(user, rowMenu(PLAYED_TITLE));
    await user.click(screen.getByRole("menuitem", { name: "Corregir resultado" }));
    expect(onCorrectResult).toHaveBeenCalledWith(expect.objectContaining({ id: "m-2" }));
  });

  it("un partido con una pareja «por definir» no admite resultado", async () => {
    state.matches = [match({ id: "m-1", date: "2026-12-20T18:00:00.000Z", court: "Pista 1", team2: [] })];
    show();
    await screen.findByRole("region", { name: categoryLabel(CAT_M) }, WAIT);
    expect(screen.queryByRole("button", { name: /^Meter resultado/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Por definir/)).toBeInTheDocument();
  });
});

describe("Publicar el horario", () => {
  it("publica una categoría y su despublicación pide confirmar con un diálogo del panel", async () => {
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: `Publicar el horario de ${categoryLabel(CAT_M)}` }, WAIT));
    await waitFor(() => expect(state.publish).toHaveBeenCalledWith("t-1", "c-1", undefined));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Horario publicado. Jugadores notificados."));

    // La otra ya está publicada: se puede republicar o despublicar
    expect(screen.getByRole("button", { name: `Republicar el horario de ${categoryLabel(CAT_F)}` })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Despublicar el horario de ${categoryLabel(CAT_F)}` }));
    const dialog = await screen.findByRole("alertdialog", { name: "Despublicar horario" });
    expect(state.unpublish).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Despublicar y avisar" }));
    await waitFor(() => expect(state.unpublish).toHaveBeenCalledWith("t-1", "c-2"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("con avisos enseña los conflictos y deja publicar igualmente", async () => {
    state.publish
      .mockResolvedValueOnce({
        published: false,
        conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "La Pista 1 está ocupada a las 18:00" }],
      })
      .mockResolvedValueOnce({ published: true, conflicts: [] });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: `Publicar el horario de ${categoryLabel(CAT_M)}` }, WAIT));

    const dialog = await screen.findByRole("dialog", { name: "Conflictos de horario" });
    expect(within(dialog).getByText("Pista ocupada")).toBeInTheDocument();
    expect(within(dialog).getByText("La Pista 1 está ocupada a las 18:00")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Publicar igualmente" }));
    await waitFor(() => expect(state.publish).toHaveBeenLastCalledWith("t-1", "c-1", true));
  });

  it("un partido sin horario bloquea: no se ofrece publicar igualmente", async () => {
    state.publish.mockResolvedValue({
      published: false,
      conflicts: [{ type: "MISSING_ASSIGNMENT", matchId: "m-3", description: "Falta la hora del partido" }],
    });
    const { user } = show();
    await user.click(await screen.findByRole("button", { name: `Publicar el horario de ${categoryLabel(CAT_M)}` }, WAIT));
    const dialog = await screen.findByRole("dialog", { name: "Conflictos de horario" });
    expect(within(dialog).getByText("Sin horario")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Publicar igualmente" })).not.toBeInTheDocument();
  });

  it("«Publicar todo» publica todas las categorías", async () => {
    const { user } = show();
    await loaded();
    await user.click(await screen.findByRole("button", { name: "Publicar todo" }, WAIT));
    await waitFor(() => expect(state.publishAll).toHaveBeenCalledWith("t-1", false));
  });
});

describe("Editar la fecha y la pista de un partido", () => {
  async function openEditor() {
    const view = show();
    await openMenu(view.user, await screen.findByRole("button", { name: `Más acciones del partido ${PENDING_TITLE}` }, WAIT));
    await view.user.click(screen.getByRole("menuitem", { name: "Editar fecha y pista" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar fecha y pista" });
    return { ...view, dialog };
  }

  it("parte de la hora de la zona del torneo y manda la hora escrita en esa zona, no la del navegador", async () => {
    const { dialog } = await openEditor();
    const when = within(dialog).getByLabelText("Fecha y hora") as HTMLInputElement;
    expect(when.value).toBe("2026-12-20T18:00");
    expect(within(dialog).getByLabelText("Pista")).toHaveValue("Pista 1");

    fireEvent.change(when, { target: { value: "2026-12-20T20:30" } });
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "Pista 2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    // 20:30 de Canarias son las 20:30 UTC (los tests corren en Madrid: serían las 19:30)
    await waitFor(() =>
      expect(state.patchMatch).toHaveBeenCalledWith("m-1", { date: "2026-12-20T20:30:00.000Z", court: "Pista 2", referee: null }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar fecha y pista" })).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Partido actualizado");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("manda el árbitro escrito", async () => {
    const { dialog } = await openEditor();
    fireEvent.change(within(dialog).getByLabelText(/Árbitro/), { target: { value: "  Marta  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(state.patchMatch).toHaveBeenCalledWith("m-1", expect.objectContaining({ referee: "Marta" })));
  });

  it("con choques no guarda: los enseña dentro del diálogo y deja guardar igualmente", async () => {
    state.patchMatch
      .mockResolvedValueOnce({
        match: {},
        conflicts: [{ type: "PLAYER_DOUBLE_BOOKED", matchId: "m-1", description: "Ana López ya juega a las 20:30" }],
      })
      .mockResolvedValueOnce({ match: {}, conflicts: [{ type: "PLAYER_DOUBLE_BOOKED", matchId: "m-1", description: "Ana López ya juega a las 20:30" }] });
    const { dialog } = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Fecha y hora"), { target: { value: "2026-12-20T20:30" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(await within(dialog).findByText("Ana López ya juega a las 20:30")).toBeInTheDocument();
    expect(within(dialog).getByText("Jugador doblado")).toBeInTheDocument();
    // No se ha guardado: ni aviso de guardado ni diálogo cerrado
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar igualmente" }));
    await waitFor(() =>
      expect(state.patchMatch).toHaveBeenLastCalledWith("m-1", expect.objectContaining({ date: "2026-12-20T20:30:00.000Z", force: true })),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar fecha y pista" })).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Partido actualizado");
  });

  it("cambiar la hora o la pista quita los choques enseñados", async () => {
    state.patchMatch.mockResolvedValue({ match: {}, conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "Pista ocupada por otro partido" }] });
    const { dialog } = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "Pista 2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await within(dialog).findByText("Pista ocupada por otro partido");
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "Pista 1" } });
    expect(within(dialog).queryByText("Pista ocupada por otro partido")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("un error del back sale como aviso y el diálogo sigue abierto", async () => {
    state.patchMatch.mockRejectedValue(new Error("No tienes permiso"));
    const { dialog } = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Pista"), { target: { value: "Pista 2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No tienes permiso"));
    expect(screen.getByRole("dialog", { name: "Editar fecha y pista" })).toBeInTheDocument();
  });
});

describe("Borrar y reabrir un partido (sin el confirm() del navegador)", () => {
  it("borrar pide confirmar en un diálogo del panel y borra ese partido", async () => {
    const { user } = show();
    await openMenu(user, await screen.findByRole("button", { name: `Más acciones del partido ${PENDING_TITLE}` }, WAIT));
    await user.click(screen.getByRole("menuitem", { name: "Borrar partido" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Borrar partido" });
    expect(within(dialog).getByText("Se borra el partido del calendario del torneo.")).toBeInTheDocument();
    expect(state.deleteMatch).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Borrar partido" }));

    await waitFor(() => expect(state.deleteMatch).toHaveBeenCalled());
    expect(state.deleteMatch.mock.calls[0].slice(0, 2)).toEqual(["m-1", false]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido borrado"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("un partido jugado avisa de que se borra también su resultado y lo borra forzado", async () => {
    const { user } = show();
    await openMenu(user, await screen.findByRole("button", { name: `Más acciones del partido ${PLAYED_TITLE}` }, WAIT));
    await user.click(screen.getByRole("menuitem", { name: "Borrar partido" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Borrar partido" });
    expect(within(dialog).getByText(/ya tiene resultado/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Borrar partido" }));
    await waitFor(() => expect(state.deleteMatch).toHaveBeenCalled());
    expect(state.deleteMatch.mock.calls[0].slice(0, 2)).toEqual(["m-2", true]);
  });

  it("con el cuadro publicado el 409 ofrece ocultarlo o forzar, y «Cambiar sin avisar» repite el borrado una vez", async () => {
    state.deleteMatch
      .mockRejectedValueOnce(new ApiError("El cuadro está publicado", 409, "GROUPS_LOCKED"))
      .mockResolvedValueOnce({});
    const { user } = show();
    await openMenu(user, await screen.findByRole("button", { name: `Más acciones del partido ${PENDING_TITLE}` }, WAIT));
    await user.click(screen.getByRole("menuitem", { name: "Borrar partido" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Borrar partido" })).getByRole("button", { name: "Borrar partido" }));

    const locked = await screen.findByRole("dialog", { name: "Grupos bloqueados" });
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(within(locked).getByRole("button", { name: "Cambiar sin avisar" }));
    await waitFor(() => expect(state.deleteMatch).toHaveBeenCalledTimes(2));
    expect(state.deleteMatch.mock.calls[1][2]).toEqual({ forceLocked: true });
  });

  it("reabrir pide confirmar y, si el back pide «Confirma para…», lo pregunta en otro diálogo y repite forzado", async () => {
    state.unfinishMatch
      .mockRejectedValueOnce(new Error("La ronda siguiente ya se ha jugado. Confirma para reabrir el partido."))
      .mockResolvedValueOnce({ success: true });
    const { user } = show();
    await openMenu(user, await screen.findByRole("button", { name: `Más acciones del partido ${PLAYED_TITLE}` }, WAIT));
    await user.click(screen.getByRole("menuitem", { name: "Reabrir partido" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Reabrir partido" })).getByRole("button", { name: "Reabrir partido" }));
    await waitFor(() => expect(state.unfinishMatch).toHaveBeenCalledWith("m-2", undefined));

    const force = await screen.findByRole("alertdialog", { name: "¿Reabrir el partido igualmente?" });
    expect(within(force).getByText(/La ronda siguiente ya se ha jugado/)).toBeInTheDocument();
    await user.click(within(force).getByRole("button", { name: "Reabrir igualmente" }));
    await waitFor(() => expect(state.unfinishMatch).toHaveBeenLastCalledWith("m-2", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido reabierto (resultado deshecho)"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

describe("Asignar los horarios", () => {
  it("«Asignar horarios» los pone y avisa de los partidos que no han cabido", async () => {
    state.autoSchedule.mockResolvedValue({
      count: 5,
      unscheduledPlayers: [{ pair: "Ana López / Bea Ruiz", phase: "Cuartos", category: "Masc. 4ª" }],
    });
    const { user } = show();
    await loaded();
    await user.click(await screen.findByRole("button", { name: "Asignar horarios" }, WAIT));
    await waitFor(() => expect(state.autoSchedule).toHaveBeenCalledWith("t-1", false));

    const banner = await screen.findByText("1 partido(s) sin hueco disponible");
    expect(banner).toBeInTheDocument();
    expect(screen.getByText("Cuartos · Masc. 4ª")).toBeInTheDocument();
    expect(toast.warning).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByText("1 partido(s) sin hueco disponible")).not.toBeInTheDocument();
  });

  it("«Reprogramar todo» está en «Más acciones», pide confirmar y repite con force", async () => {
    const { user } = show();
    await openScheduleMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Reprogramar todo" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Reprogramar todo el calendario" });
    expect(state.autoSchedule).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Reprogramar todo" }));
    await waitFor(() => expect(state.autoSchedule).toHaveBeenCalledWith("t-1", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Se han asignado horarios a 3 partidos"));
  });
});

describe("Exportar e imprimir", () => {
  it("el CSV lleva los partidos con fecha en la hora de la zona del torneo", async () => {
    const { user } = show();
    await openScheduleMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Exportar CSV" }));
    expect(state.csv).toHaveBeenCalledTimes(1);
    const [name, rows] = state.csv.mock.calls[0] as [string, Array<Record<string, string>>];
    expect(name).toBe("horario_open_gran_canaria");
    expect(rows.map((r) => r.Hora)).toEqual(["18:00", "19:00"]);
  });

  it("imprimir y el informe llaman a lo de siempre", async () => {
    const { user } = show();
    await openScheduleMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Imprimir horario" }));
    expect(state.printSchedule).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument(), WAIT);
    await openScheduleMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Informe PDF del torneo" }));
    expect(state.printReport).toHaveBeenCalledTimes(1);
  });

  it("sin partidos con fecha, ni CSV ni imprimir", async () => {
    state.matches = [UNDATED];
    const { user } = show();
    await openScheduleMenu(user, CAT_F);
    expect(screen.getByRole("menuitem", { name: "Exportar CSV" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Imprimir horario" })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("Rejilla", () => {
  async function openGrid() {
    const view = show();
    await view.user.click(await screen.findByRole("button", { name: "Rejilla" }, WAIT));
    await screen.findByTestId("rejilla");
    return view;
  }

  it("mover un partido manda la hora de la zona del torneo y la pista de destino", async () => {
    const { user } = await openGrid();
    await user.click(screen.getByRole("button", { name: "Mover a las 10:00" }));
    await waitFor(() => expect(state.patchMatch).toHaveBeenCalledWith("m-1", { date: "2026-12-20T10:00:00.000Z", court: "Pista 2" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido movido"));
  });

  it("si choca, pregunta en un diálogo del panel con cada choque y mueve igualmente", async () => {
    state.patchMatch
      .mockResolvedValueOnce({ match: {}, conflicts: [{ type: "COURT_OVERLAP", matchId: "m-1", description: "La Pista 2 está ocupada" }] })
      .mockResolvedValueOnce({ match: {}, conflicts: [] });
    const { user } = await openGrid();
    await user.click(screen.getByRole("button", { name: "Mover a las 10:00" }));

    const dialog = await screen.findByRole("alertdialog", { name: "¿Mover el partido igualmente?" });
    expect(within(dialog).getByText("La Pista 2 está ocupada")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Mover igualmente" }));
    await waitFor(() => expect(state.patchMatch).toHaveBeenLastCalledWith("m-1", expect.objectContaining({ force: true })));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido movido"));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("borrar desde la rejilla pide confirmar en el panel", async () => {
    const { user } = await openGrid();
    await user.click(screen.getByRole("button", { name: "Borrar desde la rejilla" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Borrar partido" })).getByRole("button", { name: "Borrar partido" }));
    await waitFor(() => expect(state.deleteMatch).toHaveBeenCalled());
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("un hueco con varias categorías pregunta para cuál y abre «Crear partido a mano» con la hora y la pista del hueco", async () => {
    const { user } = await openGrid();
    await user.click(screen.getByRole("button", { name: "Crear en el hueco" }));
    const picker = await screen.findByRole("dialog", { name: "¿Para qué categoría?" });
    await user.click(within(picker).getByRole("button", { name: categoryLabel(CAT_F) }));
    expect(await screen.findByRole("heading", { name: "Crear partido a mano" })).toBeInTheDocument();
    // La categoría elegida y la hora del hueco
    expect(screen.getByText(categoryLabel(CAT_F))).toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-12-20T09:30")).toBeInTheDocument();
  });

  it("con una sola categoría abre directamente «Crear partido a mano»", async () => {
    const view = show({ tournament: tournamentOf([CAT_M]) });
    await view.user.click(await screen.findByRole("button", { name: "Rejilla" }, WAIT));
    await view.user.click(await screen.findByRole("button", { name: "Crear en el hueco" }));
    expect(await screen.findByRole("heading", { name: "Crear partido a mano" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "¿Para qué categoría?" })).not.toBeInTheDocument();
  });

  it("desde un hueco ofrece las parejas sin pasar por Inscripciones, crea el partido en esa pista y sigue en la rejilla", async () => {
    const registration = (id: string, userId: string, user: string, partnerId: string, partner: string) => ({
      id, tournamentId: "t-1", categoryId: "c-1", category: { gender: "M", level: "4a", price: 20 },
      userId, partnerId, user: { id: userId, name: user }, partner: { id: partnerId, name: partner }, status: "CONFIRMED",
    });
    state.registrations = [
      registration("r-1", "u-ana", "Ana López", "u-bea", "Bea Ruiz"),
      registration("r-2", "u-eva", "Eva Gil", "u-fe", "Fe Mora"),
    ];
    const view = show({ tournament: tournamentOf([CAT_M]) });
    await view.user.click(await screen.findByRole("button", { name: "Rejilla" }, WAIT));
    await view.user.click(await screen.findByRole("button", { name: "Crear en el hueco" }));

    const dialog = within((await screen.findByRole("heading", { name: "Crear partido a mano" })).closest("div.relative") as HTMLElement);
    const pair1 = dialog.getByLabelText("Pareja 1 (opcional)");
    await waitFor(() => expect(within(pair1).getByRole("option", { name: "Ana López / Bea Ruiz" })).toBeInTheDocument(), WAIT);
    await view.user.selectOptions(pair1, "u-ana");
    await view.user.selectOptions(dialog.getByLabelText("Pareja 2 (opcional)"), "u-eva");
    await view.user.click(dialog.getByRole("button", { name: /Crear partido/ }));

    await waitFor(() => expect(state.createManualMatch).toHaveBeenCalledTimes(1), WAIT);
    const [tournamentId, body] = state.createManualMatch.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(tournamentId).toBe("t-1");
    expect(body).toMatchObject({
      categoryId: "c-1",
      team1: { userId: "u-ana", partnerId: "u-bea" },
      team2: { userId: "u-eva", partnerId: "u-fe" },
      court: "Pista 1",
    });
    // Sigue en Horarios, con la rejilla
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Crear partido a mano" })).not.toBeInTheDocument(), WAIT);
    expect(screen.getByTestId("rejilla")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear en el hueco" })).toBeInTheDocument();
  });

  it("sin permiso de torneos la rejilla no mueve, no borra ni crea; con el de resultados, los abre", async () => {
    state.role = "RESULTS";
    const { user } = await openGrid();
    expect(screen.queryByRole("button", { name: "Mover a las 10:00" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Borrar desde la rejilla" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear en el hueco" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Resultado desde la rejilla" }));
    expect(onEnterResult).toHaveBeenCalledWith(expect.objectContaining({ id: "m-1" }));
    await user.click(screen.getByRole("button", { name: "Corregir desde la rejilla" }));
    expect(onCorrectResult).toHaveBeenCalled();
  });

  it("sin permiso de resultados, un clic en el partido no abre nada", async () => {
    state.role = "RECEPTION";
    const { user } = await openGrid();
    await user.click(screen.getByRole("button", { name: "Resultado desde la rejilla" }));
    expect(onEnterResult).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Corregir desde la rejilla" })).not.toBeInTheDocument();
  });
});

describe("Vistas", () => {
  it("la lista, la rejilla, las pistas y la disponibilidad", async () => {
    const { user } = show();
    const group = await screen.findByRole("group", { name: "Vista de los horarios" }, WAIT);
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Lista", "Rejilla", "Pistas", "Disponibilidad"]);

    await user.click(within(group).getByRole("button", { name: "Disponibilidad" }));
    expect(await screen.findByText("Disponibilidad de las parejas", undefined, WAIT)).toBeInTheDocument();
    // Lo del horario (asignar, publicar, más acciones) es de los partidos
    expect(screen.queryByRole("button", { name: "Asignar horarios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones del horario" })).not.toBeInTheDocument();

    await user.click(within(group).getByRole("button", { name: "Pistas" }));
    expect(await screen.findByText("Pistas del torneo", undefined, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asignar horarios" })).not.toBeInTheDocument();

    await user.click(within(group).getByRole("button", { name: "Lista" }));
    expect(await screen.findByRole("button", { name: "Asignar horarios" }, WAIT)).toBeInTheDocument();
  });

  it("a 390 px las vistas son un desplegable con el mismo nombre", async () => {
    show({ width: 390 });
    expect(await screen.findByRole("combobox", { name: "Vista de los horarios" }, WAIT)).toBeInTheDocument();
  });
});
