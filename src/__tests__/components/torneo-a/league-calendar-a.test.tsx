/**
 * El calendario de una liga en A (`LeagueCalendarA`, R3 E3): los partidos por fecha (los
 * sin fecha, aparte), programar un partido (fecha, hora y pista del club) y el tablero por
 * pista. Lo que comprobaba `league-calendar.test.tsx` sobre la pantalla vieja, que se
 * borró en R5 E4 con ella, y lo que cambia al preguntar el «Confirma para…» del back con
 * un diálogo del panel y no con `window.confirm`: el diálogo de programar no se cierra
 * hasta que el gestor responde.
 *
 * El tablero se sustituye por un stub que solo entrega `onMatchClick` y `onMove`: lo que
 * aquí se prueba es el cableado del calendario con la rejilla, no el arrastre (que tiene
 * sus tests en `schedule-grid*.test.tsx`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import type { MatchResult, Tournament } from "@/types";
import type { ScheduleTarget } from "@/components/admin/schedule-grid";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const svc = vi.hoisted(() => ({
  scheduleLeagueMatch: vi.fn(),
  courts: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    matches: { scheduleLeagueMatch: (...a: unknown[]) => svc.scheduleLeagueMatch(...a) },
    tournamentCourts: { list: () => svc.courts() },
  },
}));

// 20:00 del 25-11-2026 en la zona de la liga, en la pista 2: lo que «arrastraría» el gestor
const DROP: ScheduleTarget = { date: "2026-11-25T20:00", court: "Pista 2" };
vi.mock("@/components/admin/schedule-grid", () => ({
  ScheduleGrid: ({
    matches,
    onMatchClick,
    onMove,
  }: {
    matches: MatchResult[];
    onMatchClick: (m: MatchResult) => void;
    onMove?: (m: MatchResult, target: ScheduleTarget) => void;
  }) => (
    <div data-testid="tablero">
      {matches.map((m) => (
        <div key={m.id}>
          <button type="button" onClick={() => onMatchClick(m)}>{`Abrir ${m.team1[0]}`}</button>
          {onMove && (
            <button type="button" onClick={() => onMove(m, DROP)}>{`Mover ${m.team1[0]}`}</button>
          )}
        </div>
      ))}
    </div>
  ),
}));

import { LeagueCalendarA } from "@/components/admin/torneo-a/league-calendar-a";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";

const TOURNAMENT = {
  id: "l1",
  name: "Liga de invierno",
  kind: "LEAGUE",
  timezone: "Europe/Madrid",
  matchDuration: 60,
  elimMatchDuration: null,
  categories: [
    { id: "c1", gender: "M", level: "3a" },
    { id: "c2", gender: "F", level: "4a" },
  ],
  schedule: [{ id: "d1", label: "Martes", date: null, weekday: 2, slots: ["19:00", "19:30", "20:00"], maxUnavailableHours: 0 }],
} as unknown as Tournament;

function match(over: Partial<MatchResult> & { id: string }): MatchResult {
  return {
    tournament: "l1",
    categoryId: "c1",
    phase: "GROUPS",
    date: null,
    court: null,
    team1: ["Ana"],
    team2: ["Beto"],
    isResult: false,
    status: "SCHEDULED",
    group: "Grupo A",
    round: 1,
    players: [],
    ...over,
  };
}

// 20-11-2026 en Madrid es CET (UTC+1): 18:00Z son las 19:00
const MATCHES: MatchResult[] = [
  match({ id: "m1", date: "2026-11-20T18:00:00.000Z", court: "Pista 1", team1: ["Ana"], team2: ["Beto"] }),
  match({ id: "m2", date: "2026-11-20T19:00:00.000Z", court: "Pista 2", round: 2, team1: ["Carla"], team2: ["Dani"] }),
  match({ id: "m3", date: "2026-11-24T18:00:00.000Z", court: null, round: 3, team1: ["Eva"], team2: ["Fran"] }),
  match({ id: "sin1", round: 4, team1: ["Gus"], team2: ["Hugo"] }),
  match({ id: "sin2", categoryId: "c2", round: 1, team1: ["Iris"], team2: ["Jon"], group: "Grupo B" }),
];

const COURTS = [
  { id: "tc1", tournamentId: "l1", courtId: "k1", court: { id: "k1", name: "Pista 1" } },
  { id: "tc2", tournamentId: "l1", courtId: "k2", court: { id: "k2", name: "Pista 2" } },
];

const WARNING = "El sábado no es un día de juego de la liga (se juega: viernes). Confirma para programarlo igualmente.";

function renderCalendar(over: Partial<Parameters<typeof LeagueCalendarA>[0]> = {}) {
  return renderA(
    <LeagueCalendarA
      tournamentId="l1"
      tournament={TOURNAMENT}
      matches={MATCHES}
      canWrite
      onCorrectResult={vi.fn()}
      {...over}
    />,
  );
}

/** El diálogo de programar, también cuando una pregunta encima lo deja inerte para los lectores de pantalla. */
const scheduleDialog = () => screen.getByRole("dialog", { name: "Programar partido", hidden: true });

/** Abre «Programar» del primer partido sin fecha y deja puestas la fecha y la pista. */
async function openAndFill(view: ReturnType<typeof renderCalendar>, when: string, court: string) {
  const sinFecha = screen.getByRole("region", { name: "Sin fecha" });
  await view.user.click(within(sinFecha).getAllByRole("button", { name: /Programar/ })[0]);
  const dialog = await screen.findByRole("dialog", { name: "Programar partido" });
  fireEvent.change(within(dialog).getByLabelText("Fecha y hora"), { target: { value: when } });
  await within(dialog).findByRole("option", { name: court });
  fireEvent.change(within(dialog).getByLabelText(/^Pista/), { target: { value: court } });
  return dialog;
}

beforeEach(() => {
  vi.clearAllMocks();
  svc.courts.mockResolvedValue(COURTS);
  svc.scheduleLeagueMatch.mockResolvedValue({ match: {} });
});

describe("LeagueCalendarA: lista por fecha", () => {
  it("un bloque por día con sus partidos por hora y pista, y los sin fecha aparte", () => {
    renderCalendar();

    const dia20 = screen.getByRole("region", { name: "2026-11-20" });
    expect(within(dia20).getByText("19:00")).toBeInTheDocument();
    expect(within(dia20).getByText("Pista 1")).toBeInTheDocument();
    expect(within(dia20).getByText("20:00")).toBeInTheDocument();
    expect(within(dia20).getByText("2 partidos")).toBeInTheDocument();

    // Un partido con fecha pero sin pista lo dice
    const dia24 = screen.getByRole("region", { name: "2026-11-24" });
    expect(within(dia24).getByText("Sin pista")).toBeInTheDocument();

    const sinFecha = screen.getByRole("region", { name: "Sin fecha" });
    expect(within(sinFecha).getByText(/Sin fecha · 2 partidos/)).toBeInTheDocument();
    expect(within(sinFecha).getByText(/Gus/)).toBeInTheDocument();
    // Los sin fecha no se mezclan con los de un día
    expect(within(dia20).queryByText(/Gus/)).not.toBeInTheDocument();
  });

  it("filtra por categoría", () => {
    renderCalendar();
    fireEvent.change(screen.getByRole("combobox", { name: "Categoría" }), { target: { value: "c2" } });
    const sinFecha = screen.getByRole("region", { name: "Sin fecha" });
    expect(within(sinFecha).getByText(/Iris/)).toBeInTheDocument();
    expect(within(sinFecha).queryByText(/Gus/)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "2026-11-20" })).not.toBeInTheDocument();
  });

  it("sin ninguna fecha puesta, lo explica", () => {
    renderCalendar({ matches: [MATCHES[3]] });
    expect(screen.getByText(/Ningún partido tiene fecha todavía/)).toBeInTheDocument();
  });

  it("sin permiso de escritura se ve el calendario pero no salen los botones de programar", () => {
    renderCalendar({ canWrite: false });
    expect(screen.getByRole("region", { name: "2026-11-20" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Programar/ })).not.toBeInTheDocument();
  });

  it("un partido jugado no se reprograma desde la lista", () => {
    renderCalendar({
      matches: [match({ id: "j", date: "2026-11-20T18:00:00.000Z", court: "Pista 1", isResult: true, status: "FINISHED", sets1: [6, 6], sets2: [3, 4] })],
    });
    expect(screen.getByText("Jugado")).toBeInTheDocument();
    expect(screen.getByText("6-3 / 6-4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
  });

  it("la cabecera del día lleva en mayúscula solo la primera letra: «Viernes, 20 de noviembre»", () => {
    renderCalendar();
    const dia20 = screen.getByRole("region", { name: "2026-11-20" });
    // Con `capitalize` de CSS saldría «Viernes, 20 De Noviembre»: el texto en sí ya tiene que venir bien
    expect(within(dia20).getByRole("heading", { level: 3 })).toHaveTextContent(/^Viernes, 20 de noviembre/);
  });

  it("las parejas van en su propia línea a todo el ancho en el móvil y se recortan en la fila desde sm", () => {
    renderCalendar();
    const sinFecha = screen.getByRole("region", { name: "Sin fecha" });
    // jsdom no calcula el diseño: se guarda lo que lo produce (en el móvil, `basis-full` + `order-last`; en `sm`, la fila)
    const parejas = within(sinFecha).getByText(/Gus/);
    expect(parejas).toHaveTextContent("Gus");
    expect(parejas).toHaveTextContent("Hugo");
    expect(parejas).toHaveClass("order-last", "basis-full", "min-w-0");
    expect(parejas).toHaveClass("sm:order-none", "sm:flex-1", "sm:basis-0", "sm:truncate");
  });
});

describe("LeagueCalendarA: programar un partido", () => {
  it("pone la fecha y la pista: la hora que se escribe es la de la liga", async () => {
    const view = renderCalendar();
    const sinFecha = screen.getByRole("region", { name: "Sin fecha" });
    await view.user.click(within(sinFecha).getAllByRole("button", { name: /Programar/ })[0]);

    const dialog = await screen.findByRole("dialog", { name: "Programar partido" });
    // La pista espera a la fecha
    expect(within(dialog).getByLabelText(/^Pista/)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Fecha y hora"), { target: { value: "2026-11-24T19:00" } });
    // Las pistas del club llegan de su consulta
    await within(dialog).findByRole("option", { name: "Pista 2" });
    fireEvent.change(within(dialog).getByLabelText(/^Pista/), { target: { value: "Pista 2" } });
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1));
    // 19:00 en Madrid (CET) son las 18:00 UTC
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledWith("sin1", { date: "2026-11-24T18:00:00.000Z", court: "Pista 2" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Partido programado");
  });

  it("la hora escrita es la de la zona de la liga, no la del navegador (Madrid)", async () => {
    // En noviembre, Canarias va una hora por detrás de Madrid: 19:00 allí son las 19:00Z
    const view = renderCalendar({ tournament: { ...TOURNAMENT, timezone: "Atlantic/Canary" } as Tournament });
    const dialog = await openAndFill(view, "2026-11-24T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.scheduleLeagueMatch).toHaveBeenCalledWith("sin1", { date: "2026-11-24T19:00:00.000Z", court: "Pista 2" }),
    );
  });

  it("cambiar un partido ya programado parte de su hora y su pista, y se puede quitar", async () => {
    const view = renderCalendar();
    const dia20 = screen.getByRole("region", { name: "2026-11-20" });
    await view.user.click(within(dia20).getAllByRole("button", { name: /Editar/ })[0]);

    const dialog = await screen.findByRole("dialog", { name: "Programar partido" });
    expect(within(dialog).getByLabelText("Fecha y hora")).toHaveValue("2026-11-20T19:00");
    expect(within(dialog).getByLabelText(/^Pista/)).toHaveValue("Pista 1");

    await view.user.click(within(dialog).getByRole("button", { name: "Quitar fecha y pista" }));
    await waitFor(() => expect(svc.scheduleLeagueMatch).toHaveBeenCalledWith("m1", { date: null, court: null }));
    expect(toast.success).toHaveBeenCalledWith("Partido sin fecha");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("sin la fecha no hay pista: al borrarla se vacía y se bloquea", async () => {
    const view = renderCalendar();
    const dia20 = screen.getByRole("region", { name: "2026-11-20" });
    await view.user.click(within(dia20).getAllByRole("button", { name: /Editar/ })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Programar partido" });
    fireEvent.change(within(dialog).getByLabelText("Fecha y hora"), { target: { value: "" } });
    expect(within(dialog).getByLabelText(/^Pista/)).toBeDisabled();
    expect(within(dialog).getByLabelText(/^Pista/)).toHaveValue("");
  });

  it("si la pista está ocupada, el aviso del back se queda en el diálogo, sin preguntar, y no se cierra", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(
      new Error("No se puede programar ahí: «Pista 1» está bloqueada (Cambio de césped)"),
    );
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-24T19:00", "Pista 1");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("«Pista 1» está bloqueada (Cambio de césped)");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Programar partido" })).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1);

    // Puede corregirlo y volver a guardar: el aviso se va al reintentar
    svc.scheduleLeagueMatch.mockResolvedValue({ match: {} });
    fireEvent.change(within(dialog).getByLabelText(/^Pista/), { target: { value: "Pista 2" } });
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("LeagueCalendarA: «Confirma para…» al programar desde el diálogo", () => {
  it("el diálogo sigue abierto mientras se pregunta: la pregunta sale con el aviso del back y nada se ha repetido aún", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error(WARNING));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    const ask = await screen.findByRole("alertdialog", { name: "¿Programarlo de todas formas?" });
    expect(ask).toHaveTextContent("Confirma para programarlo igualmente");
    expect(within(ask).getByRole("button", { name: "Programar igualmente" })).toBeEnabled();
    // El de programar no se ha cerrado ni se ha vuelto a pedir nada
    expect(scheduleDialog()).toBeInTheDocument();
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("la pregunta queda por encima del diálogo de programar (los dos son z-50) y se puede pulsar", async () => {
    svc.scheduleLeagueMatch.mockRejectedValueOnce(new Error(WARNING)).mockResolvedValue({ match: {} });
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    const ask = await screen.findByRole("alertdialog", { name: "¿Programarlo de todas formas?" });

    // El diálogo de programar es un overlay a mano (`fixed z-50`), hermano del resto de la página
    const overlay = scheduleDialog().parentElement!;
    expect(overlay).toHaveClass("fixed", "inset-0", "z-50");
    // La pregunta es un AlertDialog en un portal: fondo y ventana, también `fixed z-50`
    const viewport = ask.closest<HTMLElement>("[class*='z-50']")!;
    expect(viewport).toHaveClass("fixed", "inset-0", "z-50");
    expect(overlay.contains(viewport)).toBe(false);
    // Mismo tema (`data-ui="a"`) y, con el mismo z-index, gana el que va después en el DOM: la pregunta
    expect(viewport.closest('[data-ui="a"]')).toBe(overlay.closest('[data-ui="a"]'));
    expect(overlay.compareDocumentPosition(viewport) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Y se puede pulsar con el diálogo de programar abierto
    await view.user.click(within(ask).getByRole("button", { name: "Programar igualmente" }));
    await waitFor(() => expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(2));
  });

  it("si se acepta, se repite con force; si sale bien, avisa y el diálogo se cierra", async () => {
    svc.scheduleLeagueMatch.mockRejectedValueOnce(new Error(WARNING)).mockResolvedValue({ match: {} });
    const confirm = vi.spyOn(window, "confirm");
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    const ask = await screen.findByRole("alertdialog");
    expect(toast.success).not.toHaveBeenCalled();
    await view.user.click(within(ask).getByRole("button", { name: "Programar igualmente" }));

    await waitFor(() => expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(2));
    expect(svc.scheduleLeagueMatch).toHaveBeenNthCalledWith(1, "sin1", { date: "2026-11-21T18:00:00.000Z", court: "Pista 2" });
    expect(svc.scheduleLeagueMatch).toHaveBeenNthCalledWith(2, "sin1", { date: "2026-11-21T18:00:00.000Z", court: "Pista 2", force: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Partido programado");
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("si se acepta pero el reintento forzado falla, su mensaje sale en el diálogo (no en un aviso aparte) y sigue abierto", async () => {
    svc.scheduleLeagueMatch
      .mockRejectedValueOnce(new Error(WARNING))
      .mockRejectedValueOnce(new Error("No se puede programar ahí: Ana ya tiene otro partido"));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Programar igualmente" }));

    expect(await within(scheduleDialog()).findByRole("alert")).toHaveTextContent("Ana ya tiene otro partido");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Programar partido" })).toBeInTheDocument();
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si se rechaza («Volver»), no se repite y el aviso del back queda en el diálogo, que sigue abierto", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error(WARNING));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await within(screen.getByRole("dialog", { name: "Programar partido" })).findByRole("alert")).toHaveTextContent(
      "no es un día de juego de la liga",
    );
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("si se cierra con Escape pasa lo mismo que con «Volver»", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error(WARNING));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await screen.findByRole("alertdialog");
    await view.user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await within(screen.getByRole("dialog", { name: "Programar partido" })).findByRole("alert")).toHaveTextContent(
      "no es un día de juego de la liga",
    );
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1);
  });

  it("tras rechazar, el diálogo se puede volver a guardar y vuelve a preguntar", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error(WARNING));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    await within(screen.getByRole("dialog", { name: "Programar partido" })).findByRole("alert");

    await view.user.click(within(screen.getByRole("dialog", { name: "Programar partido" })).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alertdialog", { name: "¿Programarlo de todas formas?" })).toBeInTheDocument();
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(2);
  });

  it("un error que no se puede confirmar (jugador con otro partido) no pregunta y sale en el diálogo", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error("No se puede programar ahí: Ana ya tiene otro partido"));
    const view = renderCalendar();
    const dialog = await openAndFill(view, "2026-11-21T19:00", "Pista 2");
    await view.user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Ana ya tiene otro partido");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("LeagueCalendarA: tablero por pista", () => {
  const goToBoard = async (view: ReturnType<typeof renderCalendar>) => {
    await view.user.click(screen.getByRole("button", { name: "Tablero por pista" }));
    await screen.findByTestId("tablero");
  };

  it("pulsar un partido del tablero abre su programación (si hay permiso)", async () => {
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Abrir Ana" }));
    expect(await screen.findByRole("dialog", { name: "Programar partido" })).toBeInTheDocument();
  });

  it("sin permiso, pulsar un partido no abre nada y no se puede arrastrar", async () => {
    const view = renderCalendar({ canWrite: false });
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Abrir Ana" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mover Ana" })).not.toBeInTheDocument();
  });

  it("arrastrar un partido lo mueve, en la hora de la liga, y lo dice", async () => {
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Mover Ana" }));

    // 20:00 en Madrid (CET) son las 19:00 UTC
    await waitFor(() =>
      expect(svc.scheduleLeagueMatch).toHaveBeenCalledWith("m1", { date: "2026-11-25T19:00:00.000Z", court: "Pista 2" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido movido"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("si el back pide confirmar y se acepta, se repite con force y dice «Partido movido»", async () => {
    svc.scheduleLeagueMatch.mockRejectedValueOnce(new Error(WARNING)).mockResolvedValue({ match: {} });
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Mover Ana" }));
    const ask = await screen.findByRole("alertdialog", { name: "¿Programarlo de todas formas?" });
    expect(toast.success).not.toHaveBeenCalled();
    await view.user.click(within(ask).getByRole("button", { name: "Programar igualmente" }));

    await waitFor(() =>
      expect(svc.scheduleLeagueMatch).toHaveBeenNthCalledWith(2, "m1", {
        date: "2026-11-25T19:00:00.000Z",
        court: "Pista 2",
        force: true,
      }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Partido movido"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("si el back pide confirmar y se rechaza, no pasa nada: ni se repite ni sale ningún aviso", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error(WARNING));
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Mover Ana" }));
    await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    // Un par de vueltas al bucle de eventos: lo que fuera a avisar ya habría avisado
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(svc.scheduleLeagueMatch).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("un error que no se puede confirmar (pista ocupada) sale como aviso de error, sin preguntar", async () => {
    svc.scheduleLeagueMatch.mockRejectedValue(new Error("No se puede programar ahí: «Pista 2» está bloqueada"));
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Mover Ana" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se puede programar ahí: «Pista 2» está bloqueada"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si se acepta y el reintento forzado falla, sale su mensaje como aviso de error", async () => {
    svc.scheduleLeagueMatch
      .mockRejectedValueOnce(new Error(WARNING))
      .mockRejectedValueOnce(new Error("No se puede programar ahí: Ana ya tiene otro partido"));
    const view = renderCalendar();
    await goToBoard(view);
    await view.user.click(screen.getByRole("button", { name: "Mover Ana" }));
    await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Programar igualmente" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se puede programar ahí: Ana ya tiene otro partido"));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
