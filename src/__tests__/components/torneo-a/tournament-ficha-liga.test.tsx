/**
 * La ficha de una liga en A (R5 E4): lo que comprobaba `liga-ficha-page.test.tsx`
 * sobre la pantalla vieja, ahora sobre `TournamentFicha`. Jornadas (los partidos por
 * grupo y jornada, con el resultado por el flujo de siempre), Clasificación (la del
 * back) con el cuadro final, Calendario con los partidos sin fecha, la lista de
 * Grupos de un borrador, «Crear un partido a mano» (una liga pide la jornada, no la
 * hora ni la pista), Disponibilidad sin la rejilla de fechas, lo que cada rol puede
 * tocar y la ficha de cada tipo en su raíz (una liga abierta por `/torneos/:id`
 * pasa a `/ligas/:id`, y una rueda, a la suya).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ pathname: "/ligas/l-1", replace: vi.fn(), push: vi.fn() }));
const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  kind: "LEAGUE" as "LEAGUE" | "TOURNAMENT" | "RUEDA",
  status: "ONGOING",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: vi.fn(async () => []) }));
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

const tournament = () => ({
  id: "l-1",
  name: "Liga de invierno",
  kind: state.kind,
  groupsEndDate: "2027-02-01T00:00:00.000Z",
  club: { id: "club-1", name: "Club Madrid", city: "Madrid" },
  startDate: "2026-12-07T00:00:00.000Z",
  endDate: "2027-03-01T00:00:00.000Z",
  timezone: "Europe/Madrid",
  status: state.status,
  tier: "BRONZE",
  categories: [
    { id: "c-1", gender: "M", level: "3a", price: 30, totalSpots: 8, occupiedCount: 3, confirmedCount: 3, waitlistCount: 0, currentPhase: "GROUPS" },
  ],
  schedule: [{ id: "d1", label: "Lunes", date: null, weekday: 1, slots: ["18:00"], maxUnavailableHours: 1 }],
  courts: [],
});

// Como los deja adminService.matches.list: con los nombres de cada equipo y el grupo por su nombre
const matchRow = (id: string, round: number, t1: [string, string], t2: [string, string]) => ({
  id,
  categoryId: "c-1",
  phase: "GROUPS",
  status: "SCHEDULED",
  date: null,
  court: null,
  round,
  group: "Grupo A",
  team1: [t1[1]],
  team2: [t2[1]],
  sets1: [],
  sets2: [],
  isResult: false,
  players: [
    { userId: t1[0], team: 1 },
    { userId: t2[0], team: 2 },
  ],
});

const standingsRow = (pos: number, userId: string, name: string) => ({
  pos, userId, partnerId: null, name, played: 0, wins: 0, points: 0,
  setsWon: 0, setsLost: 0, setDiff: 0, gamesWon: 0, gamesLost: 0, gameDiff: 0,
});

vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    tournaments: {
      adminDetail: async () => tournament(),
      preparation: async () => ({ status: "OPEN", registrationDeadline: null, percent: 0, steps: [], nextStep: null, categories: [] }),
      groups: async () => [
        { id: "g1", label: "Grupo A", qualifyCount: 2, rows: [standingsRow(1, "u1", "Ana"), standingsRow(2, "u2", "Beto"), standingsRow(3, "u3", "Carla")] },
      ],
      levelBands: async () => [],
      auditLog: async () => [],
      availabilityHeatmap: async () => ({ days: [], totalPairs: 0, pairsWithRestrictions: 0, criticalCells: 0 }),
    },
    registrations: { list: async () => [] },
    matches: {
      list: async () => [
        matchRow("m1", 1, ["u1", "Ana"], ["u2", "Beto"]),
        matchRow("m2", 2, ["u1", "Ana"], ["u3", "Carla"]),
        matchRow("m3", 3, ["u2", "Beto"], ["u3", "Carla"]),
      ],
    },
    tournamentCourts: {
      list: async () => [{ id: "tc1", tournamentId: "l-1", courtId: "k1", court: { id: "k1", name: "Pista 1" } }],
    },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { TournamentFicha } from "@/components/admin/torneo-a/tournament-ficha";
import { renderA } from "../inscripciones-a/render-a";

async function show() {
  const view = renderA(<TournamentFicha id="l-1" />);
  await screen.findByRole("tablist", {}, WAIT);
  return view;
}
const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });

beforeEach(() => {
  state.role = "OWNER";
  state.kind = "LEAGUE";
  state.status = "ONGOING";
  nav.pathname = "/ligas/l-1";
  nav.replace.mockReset();
  nav.push.mockReset();
});

describe("Ficha de una liga en A: Jornadas, Clasificación y Calendario", () => {
  it("Jornadas: los partidos por grupo y jornada, y meter el resultado abre el diálogo de siempre", async () => {
    const { user } = await show();
    await user.click(tab("Jornadas"));

    const grupo = await screen.findByRole("region", { name: "Grupo A" }, WAIT);
    const jornadas = within(grupo).getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
    expect(jornadas).toEqual(["Jornada 1", "Jornada 2", "Jornada 3"]);
    // La semana de la jornada 2 es la del inicio más 7 días
    expect(within(grupo).getByText(/Semana del 14 dic/)).toBeInTheDocument();

    await user.click(within(grupo).getAllByTitle("Introducir resultado")[0]);
    expect(await screen.findByText("Introducir resultado", { selector: "h2, h3, [role=heading]" }, WAIT)).toBeInTheDocument();
  });

  it("Clasificación: la tabla de cada grupo", async () => {
    const { user } = await show();
    await user.click(tab("Clasificación"));
    const table = await screen.findByRole("table", { name: "Clasificación Grupo A" }, WAIT);
    expect(within(table).getByText("Ana")).toBeInTheDocument();
    expect(within(table).getByText("Carla")).toBeInTheDocument();
  });

  it("Clasificación: el cuadro final, apagado y con el motivo a la vista mientras queden partidos de grupos", async () => {
    const { user } = await show();
    await user.click(tab("Clasificación"));
    const panel = await screen.findByRole("region", { name: "Cuadro final" }, WAIT);
    expect(within(panel).getByRole("button", { name: "Generar cuadro final" })).toBeDisabled();
    expect(within(panel).getByText("Quedan 3 partidos de grupos sin resultado.")).toBeInTheDocument();
  });

  it("Calendario: los partidos sin fecha aparte, para programarlos uno a uno", async () => {
    const { user } = await show();
    await user.click(tab("Calendario"));
    const sinFecha = await screen.findByRole("region", { name: "Sin fecha" }, WAIT);
    expect(within(sinFecha).getByText(/Sin fecha · 3 partidos/)).toBeInTheDocument();
    await user.click(within(sinFecha).getAllByRole("button", { name: /Programar/ })[0]);
    expect(await screen.findByRole("dialog", {}, WAIT)).toBeInTheDocument();
  });

  it("Disponibilidad: sin la rejilla de fechas ni sus vistas (Lista, Tablero por pista)", async () => {
    const { user } = await show();
    await user.click(tab("Disponibilidad"));
    expect(screen.queryByRole("button", { name: "Lista / Calendario" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tablero por pista" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Horarios/ })).not.toBeInTheDocument();
  });
});

describe("Ficha de una liga en A: Grupos", () => {
  it("una liga en borrador ofrece «Sortear grupos» con el motivo de por qué aún no", async () => {
    state.status = "DRAFT";
    const { user } = await show();
    await user.click(tab("Grupos"));
    expect(await screen.findByRole("button", { name: "Sortear grupos" }, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/La liga es un borrador\. Publícala y cierra las inscripciones en «Preparación de la liga»/)).toBeInTheDocument();
  });

  it("crear un partido a mano en una liga pide la jornada, no la hora ni la pista", async () => {
    const { user } = await show();
    await user.click(tab("Grupos"));
    await user.click(await screen.findByRole("button", { name: "Más acciones del cuadro" }, WAIT));
    await user.click(await screen.findByRole("menuitem", { name: "Crear un partido a mano" }, WAIT));
    expect(await screen.findByLabelText("Jornada", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByLabelText("Hora (opcional)")).not.toBeInTheDocument();
  });
});

describe("la ficha de cada tipo cuelga de su raíz", () => {
  it("una rueda abierta por /torneos/:id (un enlace del calendario) o por /ligas/:id pasa a /ruedas/:id", async () => {
    state.kind = "RUEDA";
    nav.pathname = "/torneos/l-1";
    renderA(<TournamentFicha id="l-1" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/ruedas/l-1"), WAIT);
  });

  it("una rueda va a su ficha sin lo que sigue a su id: no existe /ruedas/:id/editar (se edita en Ajustes)", async () => {
    state.kind = "RUEDA";
    nav.pathname = "/ligas/l-1/editar";
    renderA(<TournamentFicha id="l-1" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/ruedas/l-1"), WAIT);
    expect(nav.replace).not.toHaveBeenCalledWith("/ruedas/l-1/editar");
  });

  it("una liga y un torneo siguen conservando lo que sigue a su id (su «editar» existe en los dos)", async () => {
    state.kind = "TOURNAMENT";
    nav.pathname = "/ligas/l-1/editar";
    renderA(<TournamentFicha id="l-1" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/torneos/l-1/editar"), WAIT);
  });

  it("una liga abierta por /torneos/:id y un torneo abierto por /ligas/:id siguen pasando a la suya", async () => {
    nav.pathname = "/torneos/l-1";
    const first = renderA(<TournamentFicha id="l-1" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/ligas/l-1"), WAIT);
    first.unmount();

    nav.replace.mockReset();
    state.kind = "TOURNAMENT";
    nav.pathname = "/ligas/l-1";
    renderA(<TournamentFicha id="l-1" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/torneos/l-1"), WAIT);
  });

  it("en su propia raíz, no se mueve", async () => {
    await show();
    await screen.findByRole("tab", { name: /^Jornadas/ }, WAIT);
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("Ficha de una liga en A: lo que cada rol toca", () => {
  it("Torneos solo en lectura (Resultados): se ve todo, pero no salen duplicar, eliminar, editar ni programar", async () => {
    state.role = "RESULTS";
    state.status = "DRAW";
    const { user } = await show();
    expect(screen.queryByRole("link", { name: "Editar liga" })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(screen.queryByRole("menuitem", { name: "Duplicar liga" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Eliminar liga" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(tab("Calendario"));
    const sinFecha = await screen.findByRole("region", { name: "Sin fecha" }, WAIT);
    expect(within(sinFecha).queryByRole("button", { name: /Programar/ })).not.toBeInTheDocument();

    await user.click(tab("Clasificación"));
    const panel = await screen.findByRole("region", { name: "Cuadro final" }, WAIT);
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();

    // En «Grupos», sin el sorteo ni las acciones del cuadro
    await user.click(tab("Grupos"));
    expect(screen.queryByRole("button", { name: "Sortear grupos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones del cuadro" })).not.toBeInTheDocument();
  });

  it("Resultados en solo lectura (Recepción): las jornadas no ofrecen meter ni corregir, pero programar sigue siendo de Torneos", async () => {
    state.role = "RECEPTION";
    const { user } = await show();
    await user.click(tab("Jornadas"));
    const grupo = await screen.findByRole("region", { name: "Grupo A" }, WAIT);
    expect(within(grupo).queryByTitle("Introducir resultado")).not.toBeInTheDocument();
  });

  it("con permiso de escritura salen todos esos botones", async () => {
    state.status = "DRAW";
    const { user } = await show();
    expect(screen.getByRole("link", { name: "Editar liga" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(screen.getByRole("menuitem", { name: "Duplicar liga" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Eliminar liga" })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(tab("Grupos"));
    expect(await screen.findByRole("button", { name: "Sortear grupos" }, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Más acciones del cuadro" }));
    for (const name of ["Crear un partido a mano", "Regenerar todo el cuadro"])
      expect(await screen.findByRole("menuitem", { name }, WAIT)).toBeInTheDocument();
  });

  it("un torneo con el rol en solo lectura recorta sus botones igual que una liga", async () => {
    state.kind = "TOURNAMENT";
    state.role = "RESULTS";
    nav.pathname = "/torneos/l-1";
    const { user } = await show();
    expect(screen.getByRole("tab", { name: /^Horarios/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar torneo" })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(screen.queryByRole("menuitem", { name: "Duplicar torneo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Eliminar torneo" })).not.toBeInTheDocument();
  });
});
