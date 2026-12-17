/**
 * Resultados en A (R5 E3): los casos de `resultados-ligas` y de «Resultados
 * según el rol» (de `inscripciones-resultados-roles`) llevados a la pantalla
 * nueva, más lo propio de A (filtro por estado, sin «Pendiente» a secas, el
 * motivo de cada partido sin botón).
 *
 * Por quién entra: AMT (rol `admin`, sin roles de equipo) mete y corrige
 * resultados en el torneo de cualquier club; en un club solo lo hace quien
 * escribe «results» (propietario, gestor, torneos y resultados). Recepción
 * y entrenador ven los partidos y el marcador, sin botones.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/lib/use-me";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

vi.mock("next/navigation", () => ({
  usePathname: () => "/resultados",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
const csv = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/csv", async (orig) => ({ ...(await orig<typeof import("@/lib/utils/csv")>()), downloadCsv: csv }));

const useRoleMock = vi.fn();
vi.mock("@/lib/use-role", async () => {
  const actual = await vi.importActual<typeof import("@/lib/use-role")>("@/lib/use-role");
  return { ...actual, useRole: (...args: unknown[]) => useRoleMock(...args) };
});

const admin = vi.hoisted(() => ({
  tournaments: { listAll: vi.fn() },
  matches: { list: vi.fn(), setResult: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

import { toast } from "@/lib/toast";
import ResultadosRoutePage from "../../../../app/(a)/resultados/page";

const base = {
  club: { id: "c1", name: "Club Madrid", city: "Madrid" },
  startDate: "2026-12-07T00:00:00.000Z",
  endDate: "2027-03-01T00:00:00.000Z",
  categories: [],
};
const TOURNAMENT = { ...base, id: "t1", name: "Open de otoño", kind: "TOURNAMENT", status: "ONGOING" };
const LEAGUE = { ...base, id: "l1", name: "Liga de invierno", kind: "LEAGUE", status: "ONGOING" };
const FINISHED = { ...base, id: "t0", name: "Copa de verano", kind: "TOURNAMENT", status: "FINISHED" };

const match = (id: string, over: Record<string, unknown> = {}) => ({
  id, phase: "GROUPS", round: 1, date: null, court: null, team1: ["Ana", "Bea"], team2: ["Beto", "Carlos"],
  isResult: false, status: "SCHEDULED", sets1: [], sets2: [], ...over,
});
const PENDING = match("m1");
const PLAYED = match("m2", { team1: ["Carla", "Dora"], team2: ["Elena", "Fran"], court: "Pista 2", isResult: true, status: "FINISHED", sets1: [6, 6], sets2: [3, 2] });

/** El equipo de un club con ese rol (lo que manda /auth/me). */
const staff = (role: string) => ({
  id: "staff",
  name: "Equipo",
  activeClubId: "club-1",
  clubs: [{ clubId: "club-1", clubName: "Club Centro", roles: [role] }],
});

function renderPage({ role = "admin", staffRole }: { role?: "admin" | "club"; staffRole?: string } = {}) {
  useRoleMock.mockReturnValue({ role, clubId: role === "club" ? "club-1" : null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (staffRole) qc.setQueryData(ME_QUERY_KEY, staff(staffRole));
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <ResultadosRoutePage />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc, ...view };
}

const picker = () => screen.findByRole("combobox", { name: "Torneo o liga" }, WAIT);
async function pickTournament(user: ReturnType<typeof userEvent.setup>, id: string) {
  await user.selectOptions(await picker(), id);
}
/** Los partidos de la tabla, por la pareja de arriba. */
const rowNames = () =>
  within(screen.getByRole("table", { name: "Partidos" }))
    .getAllByRole("rowheader")
    .map((cell) => cell.querySelector("span")?.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  admin.tournaments.listAll.mockResolvedValue([TOURNAMENT, LEAGUE, FINISHED]);
  admin.matches.list.mockResolvedValue([PENDING, PLAYED]);
  admin.matches.setResult.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("el torneo o la liga", () => {
  it("el selector lista solo los activos, torneos y ligas cada grupo con su etiqueta", async () => {
    renderPage();
    const select = await picker();
    expect(within(select).getByRole("option", { name: "Open de otoño" })).toBeInTheDocument();
    expect(within(select).getByRole("group", { name: "Ligas" })).toContainElement(
      within(select).getByRole("option", { name: "Liga de invierno" }),
    );
    expect(within(select).getByRole("group", { name: "Torneos" })).toContainElement(
      within(select).getByRole("option", { name: "Open de otoño" }),
    );
    // Uno ya terminado no admite resultados nuevos: no se ofrece
    expect(within(select).queryByRole("option", { name: "Copa de verano" })).not.toBeInTheDocument();
    expect(admin.matches.list).not.toHaveBeenCalled();
    expect(screen.getByText("Elige un torneo o una liga", { selector: "p, h2, h3, div" })).toBeInTheDocument();
  });

  it("con un solo torneo activo se abre sin elegir", async () => {
    admin.tournaments.listAll.mockResolvedValue([TOURNAMENT, FINISHED]);
    renderPage();
    expect(await screen.findByRole("table", { name: "Partidos" }, WAIT)).toBeInTheDocument();
    expect(admin.matches.list).toHaveBeenCalledWith("t1");
  });

  it("sin ninguno activo lo dice y no pide partidos", async () => {
    admin.tournaments.listAll.mockResolvedValue([FINISHED]);
    renderPage();
    expect(await screen.findByText("No hay torneos ni ligas en curso o abiertos", {}, WAIT)).toBeInTheDocument();
    expect(admin.matches.list).not.toHaveBeenCalled();
  });

  it("si no llegan los torneos, lo dice con «Reintentar»", async () => {
    admin.tournaments.listAll.mockRejectedValueOnce(new Error("Network Error"));
    const { user } = renderPage();
    expect(await screen.findByText("No se pudieron cargar los torneos y las ligas.", {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await picker()).toBeInTheDocument();
  });

  it("elegir una liga carga sus partidos; los de grupos dicen su jornada", async () => {
    admin.matches.list.mockResolvedValue([match("m1", { round: 3 })]);
    const { user } = renderPage();
    await pickTournament(user, "l1");
    expect(await screen.findByText("Grupos · Jornada 3", {}, WAIT)).toBeInTheDocument();
    expect(admin.matches.list).toHaveBeenCalledWith("l1");
  });

  it("si la liga se cierra mientras está abierta aquí, sus partidos siguen diciendo la jornada y sigue en el selector", async () => {
    admin.matches.list.mockResolvedValue([match("m1", { round: 3 })]);
    const { user, qc } = renderPage();
    await pickTournament(user, "l1");
    await screen.findByText("Grupos · Jornada 3", {}, WAIT);

    admin.tournaments.listAll.mockResolvedValue([TOURNAMENT, { ...LEAGUE, status: "FINISHED" }]);
    await qc.invalidateQueries({ queryKey: ["tournaments"] });
    await waitFor(() => expect(admin.tournaments.listAll).toHaveBeenCalledTimes(2), WAIT);
    expect(screen.getByText("Grupos · Jornada 3")).toBeInTheDocument();
    const select = await picker();
    await waitFor(() => expect(select).toHaveValue("l1"), WAIT);
    expect(within(select).getByRole("option", { name: "Liga de invierno" })).toBeInTheDocument();
  });

  it("en un torneo, la fase sin jornada", async () => {
    admin.matches.list.mockResolvedValue([match("m1", { round: 1 })]);
    const { user } = renderPage();
    await pickTournament(user, "t1");
    expect(await screen.findByText("Grupos", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/Jornada/)).not.toBeInTheDocument();
  });

  it("si no llegan los partidos, lo dice con «Reintentar»", async () => {
    admin.matches.list.mockRejectedValueOnce(new Error("boom"));
    const { user } = renderPage();
    await pickTournament(user, "t1");
    expect(await screen.findByText("No se pudieron cargar los partidos.", {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("table", { name: "Partidos" }, WAIT)).toBeInTheDocument();
  });

  it("un torneo sin partidos lo dice", async () => {
    admin.matches.list.mockResolvedValue([]);
    const { user } = renderPage();
    await pickTournament(user, "t1");
    expect(await screen.findByText("No hay partidos registrados", {}, WAIT)).toBeInTheDocument();
  });
});

describe("la lista", () => {
  async function open() {
    const view = renderPage();
    await pickTournament(view.user, "t1");
    await screen.findByRole("table", { name: "Partidos" }, WAIT);
    return view;
  }

  it("primero los que faltan por jugar, con su estado y el marcador de los jugados", async () => {
    await open();
    expect(rowNames()).toEqual(["Ana / Bea", "Carla / Dora"]);
    const table = within(screen.getByRole("table", { name: "Partidos" }));
    expect(table.getByText("Sin resultado")).toBeInTheDocument();
    expect(table.getByText("Con resultado")).toBeInTheDocument();
    expect(table.getByText("6-3, 6-2")).toBeInTheDocument();
    // Nunca «Pendiente» a secas (spec §5.3)
    expect(screen.queryByText(/Pendiente|Completado/)).not.toBeInTheDocument();
  });

  it("el filtro de estado lleva su número y deja solo los de ese estado", async () => {
    const { user } = await open();
    const group = screen.getByRole("group", { name: "Filtrar partidos por estado" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Todos 2", "Sin resultado 1", "Con resultado 1"]);
    await user.click(within(group).getByRole("button", { name: "Con resultado 1" }));
    expect(rowNames()).toEqual(["Carla / Dora"]);
    await user.click(within(group).getByRole("button", { name: "Sin resultado 1" }));
    expect(rowNames()).toEqual(["Ana / Bea"]);
  });

  it("se busca por jugador o pista, sin tildes, y «Quitar filtros» lo devuelve todo", async () => {
    admin.matches.list.mockResolvedValue([PENDING, { ...PLAYED, team1: ["Ángela", "Dora"] }]);
    const { user } = renderPage();
    await pickTournament(user, "t1");
    await screen.findByRole("table", { name: "Partidos" }, WAIT);

    const search = screen.getByRole("searchbox", { name: "Buscar jugador o pista" });
    await user.type(search, "angela");
    expect(rowNames()).toEqual(["Ángela / Dora"]);
    await user.clear(search);
    await user.type(search, "pista 2");
    expect(rowNames()).toEqual(["Ángela / Dora"]);
    await user.clear(search);
    await user.type(search, "zzz");
    expect(await screen.findByText("No se encontraron partidos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(rowNames()).toHaveLength(2);
  });

  it("un partido sin pista pasa por el buscador sin romperlo (court null)", async () => {
    const { user } = await open();
    await user.type(screen.getByRole("searchbox", { name: "Buscar jugador o pista" }), "beto");
    expect(rowNames()).toEqual(["Ana / Bea"]);
  });

  it("sin los dos jugadores no hay botón: «Faltan parejas» o «Pase directo»", async () => {
    admin.matches.list.mockResolvedValue([
      match("m1", { team2: [] }),
      match("m2", { team1: ["Gus"], team2: [], isResult: true, isWalkover: true, sets1: [], sets2: [] }),
    ]);
    const { user } = renderPage();
    await pickTournament(user, "t1");
    await screen.findByRole("table", { name: "Partidos" }, WAIT);
    expect(screen.getByText("Faltan parejas")).toBeInTheDocument();
    expect(screen.getByText("Pase directo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Meter resultado|Corregir resultado/ })).not.toBeInTheDocument();
  });

  it("un walkover lleva su marca W.O. con los sets", async () => {
    admin.matches.list.mockResolvedValue([{ ...PLAYED, isWalkover: true, sets1: [6, 6], sets2: [0, 0] }]);
    const { user } = renderPage();
    await pickTournament(user, "t1");
    expect(await screen.findByText("W.O. 6-0, 6-0", {}, WAIT)).toBeInTheDocument();
  });

  it("«Exportar CSV» baja lo que se ve, con el estado en las palabras de la pantalla", async () => {
    const { user } = await open();
    await user.click(screen.getAllByRole("button", { name: /Exportar CSV/ })[0]);
    expect(csv).toHaveBeenCalledTimes(1);
    expect(csv.mock.calls[0][0]).toBe("resultados-t1");
    expect(csv.mock.calls[0][1]).toEqual([
      { Fase: "Grupos", Pista: "", "Pareja 1": "Ana / Bea", "Pareja 2": "Beto / Carlos", Estado: "Sin resultado", Resultado: "" },
      { Fase: "Grupos", Pista: "Pista 2", "Pareja 1": "Carla / Dora", "Pareja 2": "Elena / Fran", Estado: "Con resultado", Resultado: "6-3, 6-2" },
    ]);
  });
});

describe("quién mete resultados", () => {
  async function open(opts: Parameters<typeof renderPage>[0]) {
    const view = renderPage(opts);
    await pickTournament(view.user, "t1");
    await screen.findByRole("table", { name: "Partidos" }, WAIT);
    return view;
  }

  it("AMT: mete y corrige, con el nombre de la pareja en cada botón", async () => {
    await open({ role: "admin" });
    expect(screen.getByRole("button", { name: "Meter resultado de Ana / Bea contra Beto / Carlos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Corregir resultado de Carla / Dora contra Elena / Fran" })).toBeInTheDocument();
  });

  it.each(["OWNER", "MANAGER", "TOURNAMENTS", "RESULTS"])("el equipo de un club con el rol %s: mete y corrige", async (staffRole) => {
    await open({ role: "club", staffRole });
    expect(screen.getAllByRole("button", { name: /^Meter resultado de/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Corregir resultado de/ })).toHaveLength(1);
  });

  it.each(["RECEPTION", "COACH"])(
    "el equipo de un club con el rol %s ve los partidos y el marcador, sin meter ni corregir",
    async (staffRole) => {
      await open({ role: "club", staffRole });
      const table = within(screen.getByRole("table", { name: "Partidos" }));
      expect(table.getByText("Sin resultado")).toBeInTheDocument();
      expect(table.getByText("6-3, 6-2")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Meter resultado|Corregir resultado/ })).not.toBeInTheDocument();
    },
  );
});

describe("guardar un resultado", () => {
  /** Abre «Meter resultado» del primer partido y escribe 6-3 6-4. */
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await pickTournament(user, "t1");
    await user.click(await screen.findByRole("button", { name: /^Meter resultado de Ana/ }, WAIT));
    await user.type(await screen.findByLabelText("Set 1 pareja 1"), "6");
    await user.type(screen.getByLabelText("Set 1 pareja 2"), "3");
    await user.type(screen.getByLabelText("Set 2 pareja 1"), "6");
    await user.type(screen.getByLabelText("Set 2 pareja 2"), "4");
  }

  it("guarda con los sets, avisa, cierra la ventana y recarga los partidos y el torneo", async () => {
    const { user, qc } = renderPage();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Guardar resultado" }));

    await waitFor(() => expect(admin.matches.setResult).toHaveBeenCalledTimes(1));
    expect(admin.matches.setResult).toHaveBeenCalledWith("m1", [6, 6], [3, 4], undefined, undefined, false);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Resultado guardado"));
    expect(screen.queryByLabelText("Set 1 pareja 1")).not.toBeInTheDocument();
    const keys = invalidate.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    expect(keys).toEqual(expect.arrayContaining(['["matches","t1"]', '["standings","t1"]', '["bracket","t1"]', '["tournaments"]']));
  });

  it("corregir uno ya jugado avisa de que el SPA se recalcula esta noche", async () => {
    admin.matches.setResult.mockResolvedValue({ spaRecalcScheduled: true });
    const { user } = renderPage();
    await pickTournament(user, "t1");
    await user.click(await screen.findByRole("button", { name: /^Corregir resultado de Carla/ }, WAIT));
    expect(await screen.findByRole("heading", { name: "Corregir resultado" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar corrección" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Resultado corregido. El SPA se actualizará esta noche."));
  });

  it("el «Confirma para…» del back se pregunta en un diálogo del panel y se repite forzado", async () => {
    admin.matches.setResult
      .mockRejectedValueOnce(new Error("El torneo no está «Programado». Confirma para registrar el resultado de todas formas."))
      .mockResolvedValueOnce({});
    const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = renderPage();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Guardar resultado" }));

    const dialog = await screen.findByRole("alertdialog", { name: "¿Registrar el resultado igualmente?" }, WAIT);
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Registrar igualmente" }));
    await waitFor(() => expect(admin.matches.setResult).toHaveBeenCalledTimes(2));
    expect(admin.matches.setResult.mock.calls[1][5]).toBe(true);
    nativeConfirm.mockRestore();
  });

  it("cualquier otro error del back se dice y la ventana sigue abierta", async () => {
    admin.matches.setResult.mockRejectedValueOnce(new Error("El partido ya no existe"));
    const { user } = renderPage();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Guardar resultado" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El partido ya no existe"));
    expect(screen.getByLabelText("Set 1 pareja 1")).toBeInTheDocument();
  });
});
