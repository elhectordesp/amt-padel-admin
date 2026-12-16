/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Las acciones de fase de la cabecera de una rueda en A (R3 E5, trasladado de
 * `rueda-phase-actions.test.tsx` con sus mismos casos): «Empezar» (con lo que lo
 * impide, la americana automática que solo se confirma, la ronda 1 al azar del
 * pozo que se retoca y la que se pone a mano), «Terminar» y «Reabrir», las dos
 * con confirmación.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: { rueda: { start: vi.fn(), finish: vi.fn(), reopen: vi.fn() } },
  ruedaViewQK: (id: string) => ["registrations", id, "rueda"],
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { useRuedaPhaseActions } from "@/components/admin/rueda-a/rueda-phase-actions";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";

const start = vi.mocked(adminService.rueda.start);
const finish = vi.mocked(adminService.rueda.finish);
const reopen = vi.mocked(adminService.rueda.reopen);

const pair = (id: string, a: string, b: string, over: Record<string, unknown> = {}): any => ({
  registrationId: id, status: "CONFIRMED", solo: false, players: [{ id: `${id}-1`, name: a }, { id: `${id}-2`, name: b }], ...over,
});
const PAIRS = [
  pair("ra", "Ana López", "Bea Ruiz"),
  pair("rb", "Carlos Gil", "Diana Soto"),
  pair("rc", "Elena Mora", "Fran Pérez"),
  pair("rd", "Gema Vidal", "Hugo Sanz"),
  pair("re", "Inés Cano", "Jorge Rey"),
];
const match = (id: string, courtId: string, t1: string, t2: string, score: [number, number] | null = null): any => ({
  id, courtId, courtPosition: courtId === "c1" ? 1 : 2, team1: t1, team2: t2,
  score1: score?.[0] ?? null, score2: score?.[1] ?? null, winner: null, status: score ? "FINISHED" : "SCHEDULED",
});

const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "REGISTRATION", roundMinutes: 20, maxRounds: 4,
  courts: [
    { courtId: "c1", name: "Central", position: 1, active: true },
    { courtId: "c2", name: "Lateral", position: 2, active: true },
    { courtId: "c3", name: "Vieja", position: 3, active: false },
  ],
  pairs: PAIRS, rounds: [], queue: [], standings: [], start: { canStart: true, blockers: [] },
  ...over,
});
const withRoundsInPlay = (over: Record<string, unknown> = {}) => view({
  phase: "RUEDA",
  rounds: [
    { round: 1, startsAt: "2026-12-04T17:00:00.000Z", matches: [match("m1", "c1", "ra", "rb", [6, 3]), match("m2", "c2", "rc", "rd")], resting: ["re"] },
    { round: 2, startsAt: "2026-12-04T17:20:00.000Z", matches: [match("m3", "c1", "ra", "rc")], resting: [] },
  ],
  ...over,
});

const TOURNAMENT = (over: Record<string, unknown> = {}): any => ({ id: "t1", name: "Pozo", kind: "RUEDA", status: "OPEN", ...over });
const onShowRegistrations = vi.fn();

/** La cabecera pinta la acción de fase (`PageHeader`); aquí, un botón con su nombre y los diálogos que pide. */
function Actions({ tournament, view: v, canEdit }: { tournament: any; view: any; canEdit: boolean }) {
  const { action, dialogs } = useRuedaPhaseActions({ tournament, view: v, canEdit, onShowRegistrations });
  return (
    <>
      {action && <button onClick={action.onSelect}>{action.label}</button>}
      {dialogs}
    </>
  );
}

let qc: QueryClient;
function renderActions(v: any = view(), tournament: any = TOURNAMENT(), canEdit = true) {
  ({ qc } = renderA(<Actions tournament={tournament} view={v} canEdit={canEdit} />));
}
const dialog = () => within(screen.getByRole("dialog"));
// Las confirmaciones (ConfirmModal) son alertdialog; el bloqueo y el retoque de la ronda 1, dialog
const confirmDialog = () => within(screen.getByRole("alertdialog"));

describe("RuedaPhaseActions — qué acción sale", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["OPEN", "DRAW"])("antes de empezar, con las inscripciones %s, «Empezar»", (status) => {
    renderActions(view(), TOURNAMENT({ status }));
    expect(screen.getByRole("button", { name: "Empezar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reabrir" })).toBeNull();
  });

  it.each(["DRAFT", "CANCELLED"])("una rueda en %s no se empieza", (status) => {
    renderActions(view(), TOURNAMENT({ status }));
    expect(screen.queryByRole("button", { name: "Empezar" })).toBeNull();
  });

  it("en juego, «Terminar»; terminada, «Reabrir»", () => {
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    expect(screen.getByRole("button", { name: "Terminar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Empezar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reabrir" })).toBeNull();
  });

  it("terminada, solo «Reabrir»", () => {
    renderActions(withRoundsInPlay({ phase: "FINISHED" }), TOURNAMENT({ status: "FINISHED" }));
    expect(screen.getByRole("button", { name: "Reabrir" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminar" })).toBeNull();
  });

  it("una rueda cancelada no cambia de fase", () => {
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "CANCELLED" }));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sin permiso de torneos no sale ninguna", () => {
    renderActions(view(), TOURNAMENT(), false);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("RuedaPhaseActions — Empezar", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  describe("con algo que lo impide", () => {
    const blockers = [
      { code: "RUEDA_SOLOS_PENDING", message: "1 jugador sin pareja: junta a los sueltos en parejas antes de empezar", registrationIds: ["rs1"] },
      { code: "RUEDA_PENDING_REGISTRATIONS", message: "1 inscripción pendiente de confirmar: confírmala o anúlala antes de empezar", registrationIds: ["rp1"] },
      { code: "RUEDA_NO_COURTS", message: "La rueda no tiene pistas activas: elige al menos una" },
    ];
    const blocked = () => view({
      pairs: [
        ...PAIRS,
        pair("rs1", "Kiko Ruiz", "", { solo: true, players: [{ id: "k", name: "Kiko Ruiz" }] }),
        pair("rp1", "Lola Gil", "Marta Gil", { status: "PENDING" }),
      ],
      start: { canStart: false, blockers },
    });

    it("enseña cada bloqueo con su mensaje y quiénes son, y no deja empezar", () => {
      renderActions(blocked());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      expect(d.getByRole("heading", { name: "Todavía no se puede empezar" })).toBeInTheDocument();
      for (const b of blockers) expect(d.getByText(b.message)).toBeInTheDocument();
      expect(d.getByText("Kiko Ruiz")).toBeInTheDocument();
      expect(d.getByText("Lola Gil / Marta Gil")).toBeInTheDocument();
      expect(d.queryByRole("button", { name: /Empezar/ })).toBeNull();
      expect(start).not.toHaveBeenCalled();
    });

    it("cada bloqueo de inscripciones lleva a las suyas y cierra el diálogo; el de pistas no tiene enlace", () => {
      renderActions(blocked());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const links = dialog().getAllByRole("button", { name: "Ver en Inscritos" });
      expect(links).toHaveLength(2);
      fireEvent.click(links[1]);
      expect(onShowRegistrations).toHaveBeenCalledWith(["rp1"]);
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("«Cerrar» lo cierra", () => {
      renderActions(blocked());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      fireEvent.click(dialog().getAllByRole("button", { name: "Cerrar" })[1]);
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  describe("la americana automática", () => {
    const americana = () => view({ config: { ...view().config, format: "AMERICANA" } });

    it("solo se confirma: monta todas las rondas, sin mandar ronda 1", async () => {
      const started = withRoundsInPlay();
      start.mockResolvedValue(started);
      renderActions(americana());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = confirmDialog();
      expect(d.getByRole("heading", { name: "Empezar la rueda" })).toBeInTheDocument();
      expect(d.getByText(/Se montan solas las 4 rondas que caben, con 5 parejas en 2 pistas/)).toBeInTheDocument();
      expect(d.queryByRole("combobox")).toBeNull();
      fireEvent.click(d.getByRole("button", { name: "Empezar" }));

      await waitFor(() => expect(start).toHaveBeenCalledWith("t1", undefined));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(toast.success).toHaveBeenCalledWith("La rueda ha empezado");
      // La vista que devuelve repinta la ficha
      expect(qc.getQueryData(ruedaViewQK("t1"))).toEqual(started);
    });

    // Revisión de C6: al empezar, las inscripciones ya no cambian, así que un Intro de más no debe empezarla
    it("al abrir la confirmación, el foco está en «Volver» (la salida segura)", () => {
      renderActions(americana());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = within(screen.getByRole("alertdialog", { name: "Empezar la rueda" }));
      expect(d.getByRole("button", { name: "Volver" })).toHaveFocus();
      expect(d.getByRole("button", { name: "Empezar" })).not.toHaveFocus();
      expect(start).not.toHaveBeenCalled();
    });

    it("lo que diga el back (un 409 de bloqueo) sale en el diálogo, que sigue abierto", async () => {
      start.mockRejectedValue(new ApiError("2 jugadores sin pareja: junta a los sueltos en parejas antes de empezar", 409, "RUEDA_SOLOS_PENDING"));
      renderActions(americana());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      fireEvent.click(confirmDialog().getByRole("button", { name: "Empezar" }));
      expect(await confirmDialog().findByRole("alert")).toHaveTextContent("2 jugadores sin pareja");
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });
  });

  describe("el pozo automático: ronda 1 al azar, que se retoca", () => {
    it("propone la ronda 1 en las primeras pistas y las demás parejas a la cola", () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      renderActions();
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      expect(d.getByRole("heading", { name: "Empezar la rueda: ronda 1" })).toBeInTheDocument();
      // 5 parejas en 2 pistas (la tercera está dada de baja): 2 partidos, y la que sobra espera
      expect(d.getByLabelText("Central, primera pareja")).toHaveValue("rb");
      expect(d.getByLabelText("Central, segunda pareja")).toHaveValue("rc");
      expect(d.getByLabelText("Lateral, primera pareja")).toHaveValue("rd");
      expect(d.getByLabelText("Lateral, segunda pareja")).toHaveValue("re");
      expect(d.queryByLabelText(/Vieja/)).toBeNull();
      expect(d.getByText("Esperan en la cola").nextElementSibling).toHaveTextContent("Ana López / Bea Ruiz");
    });

    it("se retoca moviendo parejas entre pistas y se empieza con lo que se ve", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      start.mockResolvedValue(withRoundsInPlay());
      renderActions();
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      // «ra» esperaba: entra en la pista de arriba y «rb» pasa a esperar
      fireEvent.change(d.getByLabelText("Central, primera pareja"), { target: { value: "ra" } });
      expect(d.getByText("Esperan en la cola").nextElementSibling).toHaveTextContent("Carlos Gil / Diana Soto");
      // «rd» sube a la pista de arriba y «rc» baja a donde estaba
      fireEvent.change(d.getByLabelText("Central, segunda pareja"), { target: { value: "rd" } });
      expect(d.getByLabelText("Lateral, primera pareja")).toHaveValue("rc");

      fireEvent.click(d.getByRole("button", { name: "Empezar con esta ronda" }));
      await waitFor(() => expect(start).toHaveBeenCalledWith("t1", [
        { courtId: "c1", registrationIds: ["ra", "rd"] },
        { courtId: "c2", registrationIds: ["rc", "re"] },
      ]));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("«Barajar de nuevo» propone otra", () => {
      const random = vi.spyOn(Math, "random").mockReturnValue(0);
      renderActions();
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      expect(d.getByLabelText("Central, primera pareja")).toHaveValue("rb");
      random.mockReturnValue(0.99);
      fireEvent.click(d.getByRole("button", { name: "Barajar de nuevo" }));
      expect(d.getByLabelText("Central, primera pareja")).toHaveValue("ra");
      expect(d.getByLabelText("Lateral, segunda pareja")).toHaveValue("rd");
    });

    it("el back puede rechazarla (RUEDA_ROUND_INVALID): el mensaje sale y se puede corregir", async () => {
      start.mockRejectedValue(new ApiError("La pista «Central» está dada de baja", 400, "RUEDA_ROUND_INVALID"));
      renderActions();
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      fireEvent.click(dialog().getByRole("button", { name: "Empezar con esta ronda" }));
      expect(await dialog().findByRole("alert")).toHaveTextContent("La pista «Central» está dada de baja");
      expect(dialog().getByRole("button", { name: "Empezar con esta ronda" })).toBeEnabled();
    });
  });

  describe("con las rondas a mano", () => {
    const manual = () => view({ config: { ...view().config, roundsMode: "MANUAL" } });

    it("pide la ronda 1, vacía: sin partidos no se empieza, y no hay propuesta al azar", () => {
      renderActions(manual());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      expect(d.getByLabelText("Central, primera pareja")).toHaveValue("");
      expect(d.getByText("Pon al menos un partido")).toBeInTheDocument();
      expect(d.getByRole("button", { name: "Empezar con esta ronda" })).toBeDisabled();
      expect(d.queryByRole("button", { name: "Barajar de nuevo" })).toBeNull();
    });

    it("empieza con la ronda que se pone: las parejas de cada pista", async () => {
      start.mockResolvedValue(withRoundsInPlay());
      renderActions(manual());
      fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
      const d = dialog();
      fireEvent.change(d.getByLabelText("Central, primera pareja"), { target: { value: "ra" } });
      fireEvent.change(d.getByLabelText("Central, segunda pareja"), { target: { value: "rb" } });
      // Una pista a medias no vale
      fireEvent.change(d.getByLabelText("Lateral, primera pareja"), { target: { value: "rc" } });
      expect(d.getByText("La pista «Lateral» tiene una sola pareja: pon la otra o quítala")).toBeInTheDocument();
      expect(d.getByRole("button", { name: "Empezar con esta ronda" })).toBeDisabled();
      fireEvent.change(d.getByLabelText("Lateral, segunda pareja"), { target: { value: "rd" } });
      fireEvent.click(d.getByRole("button", { name: "Empezar con esta ronda" }));
      await waitFor(() => expect(start).toHaveBeenCalledWith("t1", [
        { courtId: "c1", registrationIds: ["ra", "rb"] },
        { courtId: "c2", registrationIds: ["rc", "rd"] },
      ]));
    });
  });
});

describe("RuedaPhaseActions — Empezar con pistas que no se usarán", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  // 3 parejas: caben 1 partido, así que la Lateral (la segunda de las 2 activas) no se usa
  const THREE = PAIRS.slice(0, 3);
  const NOTICE = "Con 3 parejas solo se usa 1 pista: Lateral queda bloqueada en el calendario toda la rueda sin jugarse en ella. Si no la quieres, quítala en «Pistas» antes de empezar.";

  it("la americana automática avisa de qué pista queda bloqueada sin usarse y de que se quita en «Pistas»", () => {
    renderActions(view({ config: { ...view().config, format: "AMERICANA" }, pairs: THREE }));
    fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
    expect(confirmDialog().getByText(NOTICE)).toBeInTheDocument();
    expect(confirmDialog().getByRole("button", { name: "Empezar" })).toBeEnabled();
  });

  it("el pozo automático, también", () => {
    renderActions(view({ pairs: THREE }));
    fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
    expect(dialog().getByText(NOTICE)).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Empezar con esta ronda" })).toBeInTheDocument();
  });

  it("con las rondas a mano, también", () => {
    renderActions(view({ config: { ...view().config, roundsMode: "MANUAL" }, pairs: THREE }));
    fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
    expect(dialog().getByText(NOTICE)).toBeInTheDocument();
  });

  it("si se usan todas las pistas, no avisa de nada", () => {
    renderActions(view());
    fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
    expect(dialog().queryByText(/bloqueada/)).toBeNull();
  });

  it("las dadas de baja no cuentan: no salen como bloqueadas aunque no se usen", () => {
    renderActions(view({ pairs: THREE }));
    fireEvent.click(screen.getByRole("button", { name: "Empezar" }));
    expect(dialog().queryByText(/Vieja/)).toBeNull();
  });
});

describe("RuedaPhaseActions — Terminar y Reabrir", () => {
  beforeEach(() => vi.clearAllMocks());

  it("terminar avisa de los partidos sin resultado, que se cancelan, y pide confirmar", async () => {
    const finished = withRoundsInPlay({ phase: "FINISHED" });
    finish.mockResolvedValue(finished);
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(finish).not.toHaveBeenCalled();
    const d = confirmDialog();
    expect(d.getByRole("heading", { name: "Terminar la rueda" })).toBeInTheDocument();
    expect(d.getByText(/Hay 2 partidos sin resultado: al terminar se cancelan y dejan de ocupar sus pistas/)).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Terminar" }));

    await waitFor(() => expect(finish).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Rueda terminada");
    expect(qc.getQueryData(ruedaViewQK("t1"))).toEqual(finished);
  });

  // Revisión de C6: cancela los partidos sin resultado y suelta sus pistas, así que un Intro de más no debe terminarla
  it("al abrir «Terminar la rueda», el foco está en «Volver» (la salida segura)", () => {
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    const d = within(screen.getByRole("alertdialog", { name: "Terminar la rueda" }));
    expect(d.getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(d.getByRole("button", { name: "Terminar" })).not.toHaveFocus();
    expect(finish).not.toHaveBeenCalled();
  });

  it("con un solo partido sin jugar, lo dice en singular («se cancela»), y «Volver» no termina nada", () => {
    const one = withRoundsInPlay();
    one.rounds[0].matches[1] = match("m2", "c2", "rc", "rd", [6, 1]);
    renderActions(one, TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(confirmDialog().getByText(/Hay 1 partido sin resultado: al terminar se cancela y deja de ocupar su pista\./)).toBeInTheDocument();
    fireEvent.click(confirmDialog().getByRole("button", { name: "Volver" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(finish).not.toHaveBeenCalled();
  });

  it("con todos los partidos jugados, no se cancela nada", () => {
    const played = withRoundsInPlay();
    played.rounds = [{ ...played.rounds[0], matches: [match("m1", "c1", "ra", "rb", [6, 3]), match("m2", "c2", "rc", "rd", [6, 1])] }];
    renderActions(played, TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(confirmDialog().getByText(/Todos los partidos tienen resultado/)).toBeInTheDocument();
  });

  it("avisa de que terminar libera las pistas que quedan sin jugar y que, si alguien las reserva, habrá que liberarlas antes de reabrir", () => {
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(confirmDialog().getByText(/al terminar se liberan las pistas que queden sin jugar y se pueden reservar: si alguien las reserva, habrá que liberarlas antes de reabrir/)).toBeInTheDocument();
    expect(confirmDialog().getByText(/Podrás reabrir la rueda para corregirla/)).toBeInTheDocument();
  });

  it("si el back lo rechaza, el mensaje sale como aviso y el diálogo se cierra", async () => {
    finish.mockRejectedValue(new ApiError("La rueda está terminada: reábrela para corregirla", 409, "RUEDA_FINISHED"));
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    fireEvent.click(confirmDialog().getByRole("button", { name: "Terminar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda está terminada: reábrela para corregirla"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("reabrir pide confirmar y deja la rueda en juego", async () => {
    const reopened = withRoundsInPlay();
    reopen.mockResolvedValue(reopened);
    renderActions(withRoundsInPlay({ phase: "FINISHED" }), TOURNAMENT({ status: "FINISHED" }));
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    expect(reopen).not.toHaveBeenCalled();
    const d = confirmDialog();
    expect(d.getByRole("heading", { name: "Reabrir la rueda" })).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Reabrir" }));

    await waitFor(() => expect(reopen).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Rueda reabierta");
    expect(qc.getQueryData(ruedaViewQK("t1"))).toEqual(reopened);
  });

  describe("reabrir con las pistas ocupadas (409 COURT_BLOCK_HAS_CONFLICTS)", () => {
    const MESSAGE = "En el horario de la rueda hay pistas ya ocupadas (1 reserva). Reabrir no anula nada: libera esas pistas para poder reabrir la rueda";
    // Terminada, la rueda soltó sus pistas y alguien reservó la Lateral: 17:30 UTC son las 18:30 en Madrid
    const DETAILS = {
      bookings: [{ id: "b1", shortCode: "AB12", courtId: "c2", startsAt: "2026-12-04T17:30:00.000Z", endsAt: "2026-12-04T19:00:00.000Z" }],
      blocks: [], matches: [],
    };
    const reopenRejected = async () => {
      reopen.mockRejectedValue(new ApiError(MESSAGE, 409, "COURT_BLOCK_HAS_CONFLICTS", DETAILS));
      renderActions(withRoundsInPlay({ phase: "FINISHED" }), TOURNAMENT({ status: "FINISHED" }));
      fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
      fireEvent.click(confirmDialog().getByRole("button", { name: "Reabrir" }));
    };

    it("enseña la reserva que estorba (código, pista, hora y enlace al día) en un diálogo, no en un aviso", async () => {
      await reopenRejected();

      const d = within(await screen.findByRole("dialog", { name: "Las pistas ya están ocupadas" }));
      expect(d.getByText(MESSAGE)).toBeInTheDocument();
      const [item] = d.getAllByRole("listitem");
      expect(item).toHaveTextContent("Reserva AB12");
      expect(item).toHaveTextContent(/Lateral · .*4 dic.* · 18:30–20:00/);
      expect(within(item).getByRole("link")).toHaveAttribute("href", "/mi-club/reservas/calendario?fecha=2026-12-04");
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("se queda abierto hasta cerrarlo, y la rueda sigue terminada", async () => {
      await reopenRejected();
      const shown = await screen.findByRole("dialog", { name: "Las pistas ya están ocupadas" });
      fireEvent.click(within(shown).getAllByRole("button", { name: "Cerrar" })[1]);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(reopen).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Reabrir" })).toBeInTheDocument();
    });

    it("un 409 que no es de pistas sigue siendo un aviso, sin diálogo", async () => {
      reopen.mockRejectedValue(new ApiError("La rueda no está terminada", 409, "RUEDA_NOT_FINISHED"));
      renderActions(withRoundsInPlay({ phase: "FINISHED" }), TOURNAMENT({ status: "FINISHED" }));
      fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
      fireEvent.click(confirmDialog().getByRole("button", { name: "Reabrir" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La rueda no está terminada"));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("al cambiar de fase, el torneo (su estado) y el listado se vuelven a pedir", async () => {
    finish.mockResolvedValue(withRoundsInPlay({ phase: "FINISHED" }));
    renderActions(withRoundsInPlay(), TOURNAMENT({ status: "ONGOING" }));
    qc.setQueryData(ruedaViewQK("t1"), withRoundsInPlay());
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    fireEvent.click(confirmDialog().getByRole("button", { name: "Terminar" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tournament", "t1"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tournaments"] });
  });
});
