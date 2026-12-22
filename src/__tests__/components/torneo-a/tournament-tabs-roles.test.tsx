/**
 * Lo que cada pestaña de la ficha en A deja hacer según el rol del equipo del
 * club (R3 E3): cambiar el torneo es «tournaments»; meter y corregir
 * resultados, «results». Y lo que enseñan Cuadro, Más y Resumen.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const state = vi.hoisted(() => ({
  role: "OWNER" as string,
  search: "",
  tournament: {} as Record<string, unknown>,
  matches: [] as unknown[],
  audit: [] as unknown[],
  status: null as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/ligas/t-1",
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
vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, () => unknown>> = {
    tournaments: {
      adminDetail: async () => state.tournament,
      preparation: async () => ({ status: "OPEN", registrationDeadline: null, percent: 0, steps: [], nextStep: null, categories: [] }),
      levelBands: async () => [],
      auditLog: async () => state.audit,
      status: async () => state.status,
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

vi.mock("@/lib/services/tournament-messages", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/tournament-messages")>()),
  tournamentMessagesService: {
    list: async () => ({
      dailyLimit: 5, sentToday: 1, remainingToday: 4,
      messages: [{
        id: "m1", title: "Lluvia", body: "Se retrasan los partidos una hora.", categories: [{ id: "c-1", gender: "F", level: "3a" }],
        includeWaitlist: false, recipientCount: 8, sentBy: { id: "a1", name: "Marta" }, createdAt: "2026-12-14T09:05:00.000Z",
      }],
    }),
    recipients: async () => ({ recipients: 8 }),
    send: async () => ({}),
  },
}));

import { TournamentFicha } from "@/components/admin/torneo-a/tournament-ficha";
import { DEFAULT_SCORING_FORMAT } from "@/lib/scoring-format";
import { renderA } from "../inscripciones-a/render-a";

const MATCH = {
  id: "m-1", categoryId: "c-1", phase: "GROUPS", group: "A", round: 1, status: "SCHEDULED", date: null, court: null,
  team1: ["Ana López"], team2: ["Carla Gil"], sets1: [], sets2: [], isResult: false,
  players: [{ userId: "u-ana", team: 1 }, { userId: "u-carla", team: 2 }],
};

function tournamentOf(kind: "TOURNAMENT" | "LEAGUE", status: string) {
  return {
    id: "t-1", name: "Liga de invierno", kind, status,
    club: { id: "club-1", name: "Club Castellón" },
    startDate: "2026-12-20T00:00:00.000Z", endDate: "2027-02-20T00:00:00.000Z", timezone: "Europe/Madrid",
    categories: [
      { id: "c-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 4, confirmedCount: 4, waitlistCount: 0, currentPhase: "REGISTRATION", scoringFormat: DEFAULT_SCORING_FORMAT },
    ],
    schedule: [], courts: [],
  };
}

async function open(tab: string, kind: "TOURNAMENT" | "LEAGUE" = "LEAGUE", status = "OPEN") {
  state.tournament = tournamentOf(kind, status);
  state.search = `tab=${tab}`;
  const view = renderA(<TournamentFicha id="t-1" />);
  await screen.findByRole("heading", { name: "Liga de invierno" }, WAIT);
  return view;
}

beforeEach(() => {
  state.role = "OWNER";
  state.matches = [MATCH];
  state.audit = [];
  state.status = null;
});

describe("Jornadas: resultados según el rol", () => {
  it.each([
    { role: "OWNER", canEnter: true },
    { role: "MANAGER", canEnter: true },
    { role: "TOURNAMENTS", canEnter: true },
    { role: "RESULTS", canEnter: true },
    { role: "RECEPTION", canEnter: false },
    { role: "COACH", canEnter: false },
  ])("$role: meter resultado $canEnter", async ({ role, canEnter }) => {
    state.role = role;
    await open("jornadas");
    expect(await screen.findByText("Ana López", { exact: false }, WAIT)).toBeInTheDocument();
    expect(!!screen.queryByRole("button", { name: /Meter resultado/ })).toBe(canEnter);
  });

  it("meter un resultado abre el diálogo del partido", async () => {
    const { user } = await open("jornadas");
    await user.click(await screen.findByRole("button", { name: /Meter resultado/ }, WAIT));
    expect(await screen.findByText(/Guardar resultado|Registrar resultado/, { exact: false }, WAIT)).toBeInTheDocument();
  });
});

describe("Cuadro y Grupos según el rol", () => {
  it.each([
    { role: "OWNER", canDraw: true },
    { role: "TOURNAMENTS", canDraw: true },
    { role: "RESULTS", canDraw: false },
    { role: "RECEPTION", canDraw: false },
  ])("$role: sortear grupos $canDraw", async ({ role, canDraw }) => {
    state.role = role;
    await open("cuadro");
    expect(await screen.findByText("Sortear los grupos", {}, WAIT)).toBeInTheDocument();
    expect(!!screen.queryByRole("button", { name: "Sortear grupos" })).toBe(canDraw);
  });

  it("con las inscripciones abiertas explica por qué no se sortea y lleva a la preparación", async () => {
    const { user } = await open("cuadro");
    expect(await screen.findByText(/Las inscripciones siguen abiertas/, {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ir a la preparación" }));
    expect(screen.getByRole("tab", { name: /^Resumen/ })).toHaveAttribute("aria-selected", "true");
  });
});

describe("Resumen según el rol", () => {
  it.each([
    { role: "OWNER", canAdd: true },
    { role: "MANAGER", canAdd: true },
    { role: "TOURNAMENTS", canAdd: true },
    { role: "RESULTS", canAdd: false },
    { role: "RECEPTION", canAdd: false },
  ])("$role: añadir categoría $canAdd", async ({ role, canAdd }) => {
    state.role = role;
    await open("resumen", "TOURNAMENT");
    expect(await screen.findByRole("table", { name: "Categorías" }, WAIT)).toBeInTheDocument();
    expect(!!screen.queryByRole("button", { name: "Añadir categoría" })).toBe(canAdd);
  });

  it("enseña las cifras del torneo: parejas, plazas, categorías y ocupación", async () => {
    await open("resumen", "TOURNAMENT");
    await screen.findByRole("table", { name: "Categorías" }, WAIT);
    expect(screen.getByText("Parejas inscritas").closest("[data-slot='stat']")).toHaveTextContent("4");
    expect(screen.getByText("Plazas (parejas)").closest("[data-slot='stat']")).toHaveTextContent("8");
    expect(screen.getByText("Ocupación").closest("[data-slot='stat']")).toHaveTextContent("50 %");
  });
});

describe("Más: estado, mensajes e historial", () => {
  it("Estado enseña el progreso y los conflictos de cada categoría", async () => {
    state.status = {
      summary: { totalMatches: 10, finishedMatches: 4, unscheduled: 2, totalConflicts: 1, completedCategories: 0, totalCategories: 1 },
      categories: [{
        categoryId: "c-1", gender: "F", level: "3a", currentPhase: "GROUPS", totalMatches: 10, finishedMatches: 4, pendingWithTime: 4,
        unscheduled: 2, isComplete: false, winner: null,
        conflicts: [{ playerName: "Ana López", phase1: "GROUPS", time1: "2026-12-20T10:00:00.000Z", court1: "Pista 1", phase2: "GROUPS", time2: "2026-12-20T10:30:00.000Z", court2: "Pista 2" }],
      }],
    };
    const { user } = await open("mas");
    expect(await screen.findByText("4 de 10 partidos jugados", {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Partidos jugados" })).toHaveAttribute("aria-valuenow", "40");
    await user.click(screen.getByRole("button", { name: /Ver 1 conflicto/ }));
    expect(screen.getByRole("list", { name: /Conflictos de horario de/ })).toHaveTextContent("Ana López");
  });

  it.each([
    { role: "OWNER", canSend: true },
    { role: "MANAGER", canSend: true },
    { role: "TOURNAMENTS", canSend: true },
    { role: "RESULTS", canSend: false },
    { role: "RECEPTION", canSend: false },
  ])("Mensajes: $role manda mensajes $canSend, y todos ven lo ya enviado", async ({ role, canSend }) => {
    state.role = role;
    const { user } = await open("mas", "TOURNAMENT");
    await user.click(screen.getByRole("button", { name: "Mensajes" }));
    expect(await screen.findByText("Lluvia", {}, WAIT)).toBeInTheDocument();
    expect(!!screen.queryByLabelText("Título")).toBe(canSend);
    expect(!!screen.queryByRole("button", { name: /^Enviar$/ })).toBe(canSend);
  });

  it("Historial enseña quién cambió qué, con la acción en español", async () => {
    state.audit = [
      { id: "a1", adminName: "Marta", action: "TORNEO_EDITADO", resource: "TOURNAMENT", createdAt: "2026-12-14T10:00:00.000Z", oldValue: { name: "A" }, newValue: { name: "B" } },
      { id: "a2", adminName: "Luis", action: "ACCION_NUEVA", resource: "TOURNAMENT", createdAt: "2026-12-14T11:00:00.000Z" },
    ];
    const { user } = await open("mas");
    await user.click(screen.getByRole("button", { name: "Historial" }));
    const table = await screen.findByRole("table", {}, WAIT);
    expect(within(table).getByText("Torneo editado")).toBeInTheDocument();
    expect(within(table).getByText("Marta")).toBeInTheDocument();
    expect(within(table).getByText("Antes: name: A · Ahora: name: B")).toBeInTheDocument();
    // Una acción que no conocemos sale con su código, no en blanco
    expect(within(table).getByText("ACCION_NUEVA (TOURNAMENT)")).toBeInTheDocument();
  });

  it("Historial: los pagos de una inscripción cancelada que se reutiliza salen con su etiqueta, no con el código", async () => {
    state.audit = [{
      id: "a3", adminName: "Ana Jugadora", action: "INSCRIPCION_REUTILIZADA_CON_PAGOS", resource: "registration",
      resourceId: "reg-1", createdAt: "2026-11-03T10:00:00.000Z",
      details: { tournamentId: "t-1", categoryId: "c-1", payments: [{ player: "titular", playerId: "u-1", method: "Efectivo", paidAt: null }] },
    }];
    const { user } = await open("mas");
    await user.click(screen.getByRole("button", { name: "Historial" }));
    expect(await screen.findByText("Pagos de una cancelada", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/INSCRIPCION_REUTILIZADA_CON_PAGOS/)).not.toBeInTheDocument();
  });
});

describe("Cuadro: regenerar abre con el foco en «Volver»", () => {
  it("«Regenerar todo el cuadro» y «Regenerar eliminatorias» no se deshacen: Intro no las confirma", async () => {
    const { user } = await open("cuadro", "TOURNAMENT", "ONGOING");
    await user.click(await screen.findByRole("button", { name: "Más acciones del cuadro" }, WAIT));
    await user.click(await screen.findByRole("menuitem", { name: "Regenerar todo el cuadro" }, WAIT));
    const full = within(await screen.findByRole("alertdialog", { name: "Regenerar el cuadro completo" }, WAIT));
    expect(full.getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(full.getByRole("button", { name: "Regenerar cuadro" })).not.toHaveFocus();
    await user.click(full.getByRole("button", { name: "Volver" }));

    await user.click(await screen.findByRole("button", { name: "Más acciones del cuadro" }, WAIT));
    await user.click(await screen.findByRole("menuitem", { name: "Regenerar eliminatorias" }, WAIT));
    const elim = within(await screen.findByRole("alertdialog", { name: "Regenerar las eliminatorias" }, WAIT));
    expect(elim.getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(elim.getByRole("button", { name: "Regenerar eliminatorias" })).not.toHaveFocus();
  });
});
