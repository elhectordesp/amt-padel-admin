/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Las rondas de la ficha de una rueda: una tarjeta por ronda con su hora, cada
 * pista en orden con «pareja contra pareja», las dos casillas del marcador y su
 * botón de guardar (validado con las reglas de la rueda y con el error del back
 * si llega), borrar el resultado, las que descansan, la cola del pozo, «Editar
 * ronda» y, a mano, «Ronda siguiente». Todo se repinta con la vista que
 * devuelve el back, sin recargar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: { rueda: { setResult: vi.fn(), clearResult: vi.fn(), setRound: vi.fn() } },
  ruedaViewQK: (id: string) => ["registrations", id, "rueda"],
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { RuedaRounds } from "../../../components/admin/rueda/rueda-rounds";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const setResult = vi.mocked(adminService.rueda.setResult);
const clearResult = vi.mocked(adminService.rueda.clearResult);
const setRound = vi.mocked(adminService.rueda.setRound);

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
  score1: score?.[0] ?? null, score2: score?.[1] ?? null,
  winner: score ? (score[0] > score[1] ? 1 : score[0] < score[1] ? 2 : null) : null,
  status: score ? "FINISHED" : "SCHEDULED",
});

// Ronda 1 jugada entera; ronda 2 sin jugar, y «re» espera en la cola
const ROUND_1 = { round: 1, startsAt: "2026-12-04T17:00:00.000Z", matches: [match("m1", "c1", "ra", "rb", [6, 3]), match("m2", "c2", "rc", "rd", [6, 4])], resting: ["re"] };
const ROUND_2 = { round: 2, startsAt: "2026-12-04T17:20:00.000Z", matches: [match("m3", "c1", "ra", "rc"), match("m4", "c2", "rb", "rd")], resting: ["re"] };

const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "RUEDA", roundMinutes: 20, maxRounds: 4,
  courts: [
    { courtId: "c1", name: "Central", position: 1, active: true },
    { courtId: "c2", name: "Lateral", position: 2, active: true },
  ],
  pairs: PAIRS, rounds: [ROUND_1, ROUND_2], queue: ["re"], standings: [],
  start: { canStart: false, blockers: [] },
  ...over,
});

const TOURNAMENT: any = {
  id: "t1", name: "Pozo", kind: "RUEDA", status: "ONGOING", timezone: "Europe/Madrid",
  club: { id: "club-1", name: "Helike" }, categories: [],
};

const fetchView = vi.fn();
const onShowRegistrations = vi.fn();

/** Pinta las rondas con la vista que hay en la caché: lo que devuelve el back repinta la ficha. */
function Harness({ initial, ...props }: { initial: any; [key: string]: any }) {
  const { data } = useQuery({
    queryKey: ruedaViewQK("t1"),
    queryFn: () => { fetchView(); return Promise.resolve(initial); },
    initialData: initial,
    staleTime: Infinity,
  });
  return <RuedaRounds tournament={TOURNAMENT} view={data} canEdit canResults onShowRegistrations={onShowRegistrations} {...props} />;
}

let qc: QueryClient;
function renderRounds(v: any = view(), props: Record<string, unknown> = {}, tournament: any = TOURNAMENT) {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Harness initial={v} tournament={tournament} {...props} />
    </QueryClientProvider>,
  );
}

const round = (n: number) => within(screen.getByRole("region", { name: `Ronda ${n}` }));
const score = (r: ReturnType<typeof round>, team: string) => r.getByLabelText(`Marcador de ${team}`);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe("RuedaRounds — la tarjeta de ronda", () => {
  beforeEach(() => vi.clearAllMocks());

  it("una tarjeta por ronda con su hora; cada pista en orden con pareja contra pareja y las que esperan", () => {
    renderRounds();
    const r2 = round(2);
    expect(r2.getByRole("heading", { name: /Ronda 2/ })).toHaveTextContent("18:20 – 18:40");
    expect(round(1).getByRole("heading", { name: /Ronda 1/ })).toHaveTextContent("18:00 – 18:20");
    // Las pistas, la de arriba primero, y en cada una las dos parejas con «contra»
    const names = r2.getAllByText(/^(Central|Lateral)$/).map((el) => el.textContent);
    expect(names).toEqual(["Central", "Lateral"]);
    expect(r2.getAllByText("contra")).toHaveLength(2);
    expect(r2.getByText("Ana López / Bea Ruiz")).toBeInTheDocument();
    expect(r2.getByText("Elena Mora / Fran Pérez")).toBeInTheDocument();
    // En el pozo, quien no juega espera en la cola
    expect(r2.getByText("En la cola:")).toBeInTheDocument();
    expect(r2.getByText(/Inés Cano \/ Jorge Rey/)).toBeInTheDocument();
    expect(r2.getByText("0 de 2 resultados")).toBeInTheDocument();
  });

  it("en el móvil, cada dato del título de la ronda va entero (no se parte en columnas) y «Editar ronda» baja a su línea si no cabe", () => {
    renderRounds();
    const r2 = round(2);
    // «Ronda / 2», «18:20 – / 18:40», «En / juego» y «0 de 2 / resultados» se partían: ninguno puede
    for (const text of ["Ronda 2", "18:20 – 18:40", "En juego", "0 de 2 resultados"]) {
      expect(r2.getByText(text)).toHaveClass("whitespace-nowrap");
    }
    // El título puede pasar a otra línea y el botón de editar se alinea a la derecha, esté en la suya o no
    const title = r2.getByRole("heading", { name: /Ronda 2/ });
    expect(title.parentElement).toHaveClass("flex-wrap");
    expect(title.querySelector("button")).toHaveClass("flex-wrap");
    expect(r2.getByRole("button", { name: "Editar ronda" })).toHaveClass("ml-auto");
  });

  it("la que toca jugar sale marcada y la completa, recogida (con un clic se abre)", () => {
    renderRounds();
    expect(round(2).getByText("En juego")).toBeInTheDocument();
    expect(round(1).queryByText("En juego")).toBeNull();
    // Recogida: sin casillas hasta abrirla
    expect(round(1).queryByLabelText("Marcador de Ana López / Bea Ruiz")).toBeNull();
    expect(round(1).getByText("2 de 2 resultados")).toBeInTheDocument();
    fireEvent.click(round(1).getByRole("button", { name: /Ronda 1/ }));
    expect(round(1).getByLabelText("Marcador de Ana López / Bea Ruiz")).toHaveValue("6");
    expect(round(1).getByLabelText("Marcador de Carlos Gil / Diana Soto")).toHaveValue("3");
    fireEvent.click(round(1).getByRole("button", { name: /Ronda 1/ }));
    expect(round(1).queryByLabelText("Marcador de Ana López / Bea Ruiz")).toBeNull();
  });

  it("la cola del pozo, en orden, con quién entra primero; en la americana no hay cola y se descansa", () => {
    renderRounds(view({ queue: ["re", "ra"] }));
    expect(screen.getByRole("heading", { name: "Cola del pozo" })).toBeInTheDocument();
    expect(screen.getByText(/La primera entra en la próxima ronda/)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").filter((li) => /^\d\./.test(li.textContent ?? ""));
    expect(items.map((li) => li.textContent)).toEqual(["1. Inés Cano / Jorge Rey", "2. Ana López / Bea Ruiz"]);
  });

  it.each([
    ["terminada (fase)", { phase: "FINISHED" }, {}],
    ["terminada (estado)", {}, { status: "FINISHED" }],
    ["cancelada", {}, { status: "CANCELLED" }],
  ])("una rueda %s no enseña la cola: nadie va a entrar en una próxima ronda", (_name, viewOver, tournamentOver) => {
    renderRounds(view({ queue: ["re", "ra"], ...viewOver }), {}, { ...TOURNAMENT, ...tournamentOver });
    expect(screen.queryByRole("heading", { name: "Cola del pozo" })).toBeNull();
    expect(screen.queryByText(/La primera entra en la próxima ronda/)).toBeNull();
    // Las rondas ya jugadas siguen ahí
    expect(round(1).getByText("2 de 2 resultados")).toBeInTheDocument();
  });

  it("la americana: «Descansan» y sin cola", () => {
    renderRounds(view({ config: { ...view().config, format: "AMERICANA" }, queue: [] }));
    expect(screen.queryByRole("heading", { name: "Cola del pozo" })).toBeNull();
    expect(round(2).getByText("Descansan:")).toBeInTheDocument();
  });
});

describe("RuedaRounds — guardar el marcador", () => {
  beforeEach(() => vi.clearAllMocks());

  it("guarda un marcador válido, sin recargar: la tarjeta se repinta con la vista que devuelve el back", async () => {
    const next = view({
      rounds: [ROUND_1, { ...ROUND_2, matches: [match("m3", "c1", "ra", "rc", [6, 2]), ROUND_2.matches[1]] }],
    });
    setResult.mockResolvedValue(next);
    renderRounds();
    const r2 = round(2);
    const save = r2.getAllByRole("button", { name: "Guardar" })[0];
    expect(save).toBeDisabled(); // sin marcador no hay nada que guardar
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    type(score(r2, "Elena Mora / Fran Pérez"), "2");
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() => expect(setResult).toHaveBeenCalledWith("m3", 6, 2));
    // El resultado ya está apuntado: «Jugado», con su botón de borrar, y sin pedir la vista otra vez
    expect(await round(2).findByRole("button", { name: "Borrar resultado" })).toBeInTheDocument();
    expect(round(2).getByText("Jugado")).toBeInTheDocument();
    expect(round(2).getByText("1 de 2 resultados")).toBeInTheDocument();
    expect(fetchView).not.toHaveBeenCalled();
    expect(qc.getQueryData(ruedaViewQK("t1"))).toEqual(next);
  });

  it("también se guarda con Intro (envía el formulario)", async () => {
    setResult.mockResolvedValue(view());
    renderRounds();
    const r2 = round(2);
    const first = score(r2, "Ana López / Bea Ruiz");
    type(first, "0");
    type(score(r2, "Elena Mora / Fran Pérez"), "6");
    fireEvent.submit(first.closest("form")!);
    await waitFor(() => expect(setResult).toHaveBeenCalledWith("m3", 0, 6));
  });

  it("un marcador que no vale con las reglas de la rueda no se envía y dice cómo tiene que ser", () => {
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "5");
    type(score(r2, "Elena Mora / Fran Pérez"), "4");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    expect(setResult).not.toHaveBeenCalled();
    expect(r2.getByRole("alert")).toHaveTextContent("Marcador no válido (5-4): se espera una pareja con 6 juegos y la otra con menos de 6");
    // Al corregir, el aviso se quita
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    expect(r2.queryByRole("alert")).toBeNull();
  });

  it("con una casilla vacía, lo dice y no se envía", () => {
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    expect(setResult).not.toHaveBeenCalled();
    expect(r2.getByRole("alert")).toHaveTextContent("Apunta el marcador de las dos parejas");
  });

  it("lo que dice el back (RUEDA_SCORE_INVALID trae el marcador esperado) se enseña tal cual y se puede reintentar", async () => {
    setResult.mockRejectedValue(new ApiError("Marcador no válido (6-5): se espera una pareja con 6 juegos y la otra con menos de 6", 400, "RUEDA_SCORE_INVALID"));
    renderRounds(view({ config: { ...view().config, scoringTarget: 7 } }));
    const r2 = round(2);
    // En el panel vale (con 7 de objetivo) y el back lo discute: gana el back
    type(score(r2, "Ana López / Bea Ruiz"), "7");
    type(score(r2, "Elena Mora / Fran Pérez"), "5");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    expect(await r2.findByRole("alert")).toHaveTextContent("Marcador no válido (6-5): se espera una pareja con 6 juegos y la otra con menos de 6");
    // No se pierde lo tecleado y el 400 no repide la vista
    expect(score(r2, "Ana López / Bea Ruiz")).toHaveValue("7");
    expect(r2.getAllByRole("button", { name: "Guardar" })[0]).toBeEnabled();
    expect(fetchView).not.toHaveBeenCalled();
  });

  it("un 409 (RUEDA_NEXT_ROUND_PLAYED, RUEDA_FINISHED…) enseña su mensaje y vuelve a pedir la rueda: ya no es la que se ve", async () => {
    setResult.mockRejectedValue(new ApiError("La ronda siguiente ya tiene resultados: bórralos antes de corregir esta", 409, "RUEDA_NEXT_ROUND_PLAYED"));
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    type(score(r2, "Elena Mora / Fran Pérez"), "1");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    expect(await r2.findByRole("alert")).toHaveTextContent("La ronda siguiente ya tiene resultados");
    await waitFor(() => expect(fetchView).toHaveBeenCalledTimes(1));
  });

  it("si al guardar el back monta la ronda siguiente, se avisa", async () => {
    setResult.mockResolvedValueOnce(view({ rounds: [ROUND_1, ROUND_2, { ...ROUND_2, round: 3, startsAt: "2026-12-04T17:40:00.000Z" }] }));
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    type(score(r2, "Elena Mora / Fran Pérez"), "1");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ronda 3 montada"));
    expect(await screen.findByRole("region", { name: "Ronda 3" })).toBeInTheDocument();
  });

  it("si al guardar el back termina la rueda (se completó la última ronda), se avisa", async () => {
    setResult.mockResolvedValueOnce(view({ phase: "FINISHED" }));
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Carlos Gil / Diana Soto"), "6");
    type(score(r2, "Gema Vidal / Hugo Sanz"), "1");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[1]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rueda terminada: se ha completado la última ronda"));
  });

  it("mientras se guarda un resultado, ningún otro se puede guardar (dos respuestas a la vez repintarían con la vista vieja)", async () => {
    let resolve: (v: any) => void = () => {};
    setResult.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderRounds();
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    type(score(r2, "Elena Mora / Fran Pérez"), "1");
    type(score(r2, "Carlos Gil / Diana Soto"), "6");
    type(score(r2, "Gema Vidal / Hugo Sanz"), "2");
    const [first, second] = r2.getAllByRole("button", { name: "Guardar" });
    fireEvent.click(first);
    await waitFor(() => expect(second).toBeDisabled());
    resolve(view());
    await waitFor(() => expect(second).toBeEnabled());
  });

  it("el marcador dice sus unidades: puntos o juegos", () => {
    renderRounds(view({ config: { ...view().config, scoring: "POINTS_TO", scoringTarget: 21 } }));
    expect(round(2).getAllByText("Marcador en puntos.")).toHaveLength(2);
  });
});

describe("RuedaRounds — borrar el resultado", () => {
  beforeEach(() => vi.clearAllMocks());

  const withPlayed = (over: Record<string, unknown> = {}) => view({
    rounds: [
      ROUND_1,
      { ...ROUND_2, matches: [match("m3", "c1", "ra", "rc", [6, 2]), ROUND_2.matches[1]] },
    ],
    ...over,
  });

  it("pide confirmar y deja el partido por jugar", async () => {
    clearResult.mockResolvedValue(view());
    renderRounds(withPlayed({ config: { ...view().config, roundsMode: "MANUAL" } }));
    fireEvent.click(round(2).getByRole("button", { name: "Borrar resultado" }));
    expect(clearResult).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("El partido vuelve a quedar por jugar.");
    expect(dialog).not.toHaveTextContent("vuelve a montar");
    fireEvent.click(within(dialog).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(clearResult).toHaveBeenCalledWith("m3"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(round(2).queryByRole("button", { name: "Borrar resultado" })).toBeNull();
  });

  it("en el pozo automático avisa de que la ronda siguiente se vuelve a montar (si existe)", () => {
    renderRounds(withPlayed({ rounds: [
      { ...ROUND_1, matches: [match("m1", "c1", "ra", "rb", [6, 3]), match("m2", "c2", "rc", "rd")] },
      ROUND_2,
    ] }));
    fireEvent.click(round(1).getByRole("button", { name: "Borrar resultado" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("se borra y se vuelve a montar");
    // Y corregirlo lo recuerda bajo el marcador (con la confirmación abierta, la página queda inerte: hidden)
    const ronda1 = within(screen.getByRole("region", { name: "Ronda 1", hidden: true }));
    expect(ronda1.getByText("Corregirlo vuelve a montar la ronda siguiente.")).toBeInTheDocument();
  });

  it("si el back lo rechaza (RUEDA_NEXT_ROUND_PLAYED) enseña su mensaje", async () => {
    clearResult.mockRejectedValue(new ApiError("La ronda siguiente ya tiene resultados", 409, "RUEDA_NEXT_ROUND_PLAYED"));
    renderRounds(withPlayed());
    fireEvent.click(round(2).getByRole("button", { name: "Borrar resultado" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Borrar" }));
    // Mientras la confirmación sigue abierta la página está inerte: se espera a que se cierre
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await round(2).findByRole("alert")).toHaveTextContent("La ronda siguiente ya tiene resultados");
  });
});

describe("RuedaRounds — editar ronda y ronda siguiente", () => {
  beforeEach(() => vi.clearAllMocks());

  it("«Editar ronda» sale solo donde lo permite B2.6: en el pozo, la última y sin resultados", () => {
    renderRounds();
    expect(round(2).getByRole("button", { name: "Editar ronda" })).toBeInTheDocument();
    expect(round(1).queryByRole("button", { name: "Editar ronda" })).toBeNull();
  });

  it("cambia las parejas de las pistas (las que ya juegan se cambian de sitio) y guarda la ronda entera", async () => {
    setRound.mockResolvedValue(view());
    renderRounds();
    fireEvent.click(round(2).getByRole("button", { name: "Editar ronda" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("heading", { name: "Editar la ronda 2" })).toBeInTheDocument();
    // Se abre con la ronda montada
    expect(dialog.getByLabelText("Central, primera pareja")).toHaveValue("ra");
    expect(dialog.getByLabelText("Lateral, segunda pareja")).toHaveValue("rd");

    // Poner a «rd» en la primera de la pista de arriba: «ra» pasa a donde estaba «rd»
    fireEvent.change(dialog.getByLabelText("Central, primera pareja"), { target: { value: "rd" } });
    expect(dialog.getByLabelText("Central, primera pareja")).toHaveValue("rd");
    expect(dialog.getByLabelText("Lateral, segunda pareja")).toHaveValue("ra");

    fireEvent.click(dialog.getByRole("button", { name: "Guardar la ronda" }));
    await waitFor(() => expect(setRound).toHaveBeenCalledWith("t1", 2, [
      { courtId: "c1", registrationIds: ["rd", "rc"] },
      { courtId: "c2", registrationIds: ["rb", "ra"] },
    ]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Ronda 2 guardada");
  });

  it("quitar a una pareja de una pista la deja descansando; con una sola pareja en la pista no se guarda", () => {
    renderRounds();
    fireEvent.click(round(2).getByRole("button", { name: "Editar ronda" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Lateral, segunda pareja"), { target: { value: "" } });
    expect(dialog.getByText("La pista «Lateral» tiene una sola pareja: pon la otra o quítala")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Guardar la ronda" })).toBeDisabled();
    // «rd» pasa a esperar en la cola, junto a «re»
    expect(dialog.getByText("Esperan en la cola").nextElementSibling).toHaveTextContent("Gema Vidal / Hugo Sanz, Inés Cano / Jorge Rey");
    // Vaciar la pista entera sí se puede
    fireEvent.change(dialog.getByLabelText("Lateral, primera pareja"), { target: { value: "" } });
    expect(dialog.getByRole("button", { name: "Guardar la ronda" })).toBeEnabled();
  });

  it("una pareja que se retiró (anulada) sigue saliendo, marcada, para poder quitarla de la ronda", async () => {
    setRound.mockResolvedValue(view());
    const withdrawn = view({
      config: { ...view().config, format: "AMERICANA" },
      pairs: PAIRS.map((p) => (p.registrationId === "rd" ? { ...p, status: "CANCELLED" } : p)),
    });
    renderRounds(withdrawn);
    fireEvent.click(round(2).getByRole("button", { name: "Editar ronda" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("option", { name: "Gema Vidal / Hugo Sanz (ya no juega)" })).toBeInTheDocument();
    expect(dialog.getByText("Gema Vidal / Hugo Sanz ya no juega: quítala de la ronda")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Guardar la ronda" })).toBeDisabled();
    // Se quita a ella y a su rival de esa pista: la pista queda vacía
    fireEvent.change(dialog.getByLabelText("Lateral, segunda pareja"), { target: { value: "" } });
    fireEvent.change(dialog.getByLabelText("Lateral, primera pareja"), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar la ronda" }));
    await waitFor(() => expect(setRound).toHaveBeenCalledWith("t1", 2, [{ courtId: "c1", registrationIds: ["ra", "rc"] }]));
  });

  it("si el back la rechaza (RUEDA_ROUND_HAS_RESULTS…), el mensaje sale en el diálogo y no se cierra", async () => {
    setRound.mockRejectedValue(new ApiError("La ronda 2 ya tiene resultados: bórralos antes de cambiarla", 409, "RUEDA_ROUND_HAS_RESULTS"));
    renderRounds();
    fireEvent.click(round(2).getByRole("button", { name: "Editar ronda" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Guardar la ronda" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("La ronda 2 ya tiene resultados");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(fetchView).toHaveBeenCalledTimes(1));
  });

  describe("a mano", () => {
    const manual = (over: Record<string, unknown> = {}) => view({
      config: { ...view().config, roundsMode: "MANUAL" }, queue: [], ...over,
    });

    it("«Ronda siguiente» abre la ronda que sigue a la última, vacía: no se guarda sin ningún partido", () => {
      renderRounds(manual());
      fireEvent.click(screen.getByRole("button", { name: "Ronda siguiente" }));
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByRole("heading", { name: "Ronda 3" })).toBeInTheDocument();
      expect(dialog.getByText("Pon al menos un partido")).toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Guardar la ronda" })).toBeDisabled();
      // Con nadie puesto, esperan todas
      expect(dialog.getByText("Esperan en la cola").nextElementSibling).toHaveTextContent("Ana López / Bea Ruiz, Carlos Gil / Diana Soto, Elena Mora / Fran Pérez, Gema Vidal / Hugo Sanz, Inés Cano / Jorge Rey");
    });

    it("se guarda con las dos parejas de cada pista", async () => {
      setRound.mockResolvedValue(manual());
      renderRounds(manual());
      fireEvent.click(screen.getByRole("button", { name: "Ronda siguiente" }));
      const dialog = within(screen.getByRole("dialog"));
      fireEvent.change(dialog.getByLabelText("Central, primera pareja"), { target: { value: "ra" } });
      fireEvent.change(dialog.getByLabelText("Central, segunda pareja"), { target: { value: "re" } });
      fireEvent.click(dialog.getByRole("button", { name: "Guardar la ronda" }));
      await waitFor(() => expect(setRound).toHaveBeenCalledWith("t1", 3, [{ courtId: "c1", registrationIds: ["ra", "re"] }]));
    });

    it("sin hueco en el horario no hay «Ronda siguiente»", () => {
      renderRounds(manual({ maxRounds: 2 }));
      expect(screen.queryByRole("button", { name: "Ronda siguiente" })).toBeNull();
      expect(screen.getByText("Ya están todas las rondas que caben en el horario.")).toBeInTheDocument();
    });

    it("con las rondas automáticas no se ofrece", () => {
      renderRounds();
      expect(screen.queryByRole("button", { name: "Ronda siguiente" })).toBeNull();
    });
  });
});

describe("RuedaRounds — qué rondas salen abiertas", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  // La americana automática monta todas sus rondas al empezar: la 1 jugada y las otras tres por jugar, cada 20 minutos
  const roundAt = (n: number, startsAt: string, played = false) => ({
    round: n, startsAt, resting: ["rc"],
    matches: [match(`am${n}`, "c1", "ra", "rb", played ? [6, 3] : null)],
  });
  const R1 = roundAt(1, "2026-12-04T17:00:00.000Z", true);
  const R2 = roundAt(2, "2026-12-04T17:20:00.000Z");
  const R3 = roundAt(3, "2026-12-04T17:40:00.000Z");
  const R4 = roundAt(4, "2026-12-04T18:00:00.000Z");
  const americana = (rounds: any[]) => view({ config: { ...view().config, format: "AMERICANA" }, queue: [], maxRounds: 4, rounds });
  const now = (iso: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  };
  const expanded = (n: number) => round(n).getByRole("button", { name: new RegExp(`^Ronda ${n}`) }).getAttribute("aria-expanded");

  it("abiertas las incompletas cuya hora ya ha llegado; la completa y las futuras, recogidas", () => {
    now("2026-12-04T17:45:00.000Z"); // la 2 y la 3 ya tocan; la 4, no
    renderRounds(americana([R1, R2, R3, R4]));
    expect([1, 2, 3, 4].map(expanded)).toEqual(["false", "true", "true", "false"]);
  });

  it("si aún no ha llegado la hora de ninguna, solo la primera que falta", () => {
    now("2026-12-04T16:00:00.000Z");
    renderRounds(americana([R1, R2, R3, R4]));
    expect([1, 2, 3, 4].map(expanded)).toEqual(["false", "true", "false", "false"]);
  });

  it("una ronda que se completa al apuntar su último resultado sigue abierta", async () => {
    now("2026-12-04T16:00:00.000Z");
    setResult.mockResolvedValue(americana([R1, roundAt(2, R2.startsAt, true), R3, R4]));
    renderRounds(americana([R1, R2, R3, R4]));
    const r2 = round(2);
    type(score(r2, "Ana López / Bea Ruiz"), "6");
    type(score(r2, "Carlos Gil / Diana Soto"), "2");
    fireEvent.click(r2.getAllByRole("button", { name: "Guardar" })[0]);
    await waitFor(() => expect(setResult).toHaveBeenCalledWith("am2", 6, 2));
    expect(await round(2).findByText("Jugado")).toBeInTheDocument();
    // La 2 sigue abierta y la que ahora falta (la 3) no se abre sola
    expect([1, 2, 3, 4].map(expanded)).toEqual(["false", "true", "false", "false"]);
  });
});

describe("RuedaRounds — permisos y fases", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sin permiso de resultados se ve el marcador, pero no se escribe", () => {
    renderRounds(view(), { canResults: false });
    const r2 = round(2);
    expect(r2.queryByRole("button", { name: "Guardar" })).toBeNull();
    expect(r2.queryByRole("textbox")).toBeNull();
    expect(r2.getByText("Elena Mora / Fran Pérez")).toBeInTheDocument();
  });

  it("sin permiso de torneos no se editan rondas", () => {
    renderRounds(view(), { canEdit: false });
    expect(screen.queryByRole("button", { name: "Editar ronda" })).toBeNull();
  });

  it("terminada, los resultados no cambian (se reabre para corregirlos): ni casillas ni editar", () => {
    renderRounds(view({ phase: "FINISHED", rounds: [ROUND_1, { ...ROUND_2, matches: ROUND_2.matches.map((m: any) => ({ ...m, status: "CANCELLED" })) }] }));
    expect(screen.getByText(/La rueda está terminada: los resultados no cambian/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar ronda" })).toBeNull();
    expect(round(2).getAllByText("Cancelado")).toHaveLength(2);
  });

  it("una rueda cancelada no admite resultados ni rondas", () => {
    renderRounds(view(), {}, { ...TOURNAMENT, status: "CANCELLED" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar ronda" })).toBeNull();
  });

  it("antes de empezar: aún no hay rondas y se dice lo que impide empezar, con quién y un enlace a ellas", () => {
    const blockers = [
      { code: "RUEDA_SOLOS_PENDING", message: "2 jugadores sin pareja: junta a los sueltos en parejas antes de empezar", registrationIds: ["rs1", "rs2"] },
      { code: "RUEDA_NOT_ENOUGH_PAIRS", message: "Hacen falta al menos 2 parejas confirmadas para empezar (hay 1)" },
    ];
    const pairs = [...PAIRS, pair("rs1", "Kiko Ruiz", "", { solo: true, players: [{ id: "k", name: "Kiko Ruiz" }] }), pair("rs2", "Lola Gil", "", { solo: true, players: [{ id: "l", name: "Lola Gil" }] })];
    renderRounds(view({ phase: "REGISTRATION", rounds: [], queue: [], pairs, start: { canStart: false, blockers } }), {}, { ...TOURNAMENT, status: "OPEN" });
    expect(screen.getByRole("heading", { name: "Aún no hay rondas" })).toBeInTheDocument();
    expect(screen.getByText("2 jugadores sin pareja: junta a los sueltos en parejas antes de empezar")).toBeInTheDocument();
    expect(screen.getByText("Kiko Ruiz, Lola Gil")).toBeInTheDocument();
    expect(screen.getByText(/Hacen falta al menos 2 parejas confirmadas/)).toBeInTheDocument();
    // Solo el bloqueo de inscripciones tiene enlace, y lleva a las suyas
    const links = screen.getAllByRole("button", { name: "Ver en Inscritos" });
    expect(links).toHaveLength(1);
    fireEvent.click(links[0]);
    expect(onShowRegistrations).toHaveBeenCalledWith(["rs1", "rs2"]);
  });

  it("antes de empezar y sin bloqueos, dice que todo está listo", () => {
    renderRounds(view({ phase: "REGISTRATION", rounds: [], queue: [], start: { canStart: true, blockers: [] } }), {}, { ...TOURNAMENT, status: "OPEN" });
    expect(screen.getByText("Todo listo: pulsa «Empezar», arriba.")).toBeInTheDocument();
  });

  it("un borrador no se puede empezar: pide publicarlo", () => {
    renderRounds(view({ phase: "REGISTRATION", rounds: [], queue: [], start: { canStart: true, blockers: [] } }), {}, { ...TOURNAMENT, status: "DRAFT" });
    expect(screen.getByText(/Publícala para abrir las inscripciones/)).toBeInTheDocument();
    expect(screen.queryByText(/pulsa «Empezar»/)).toBeNull();
  });
});
