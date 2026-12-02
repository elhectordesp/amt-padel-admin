/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Las reglas de las rondas de una rueda que el panel aplica antes de llamar al
 * back: el marcador (B3.3), cuándo se edita una ronda (B2.6), la ronda en
 * borrador (proponer, retocar y validar) y lo que el back hace solo.
 */
import { describe, it, expect } from "vitest";
import {
  activeCourtIds,
  canEditRound,
  courtsUsedAtStart,
  currentRound,
  draftFromRound,
  draftMatches,
  draftProblem,
  emptyDraft,
  finishRuedaMessage,
  matchesWithoutResult,
  nextManualRound,
  parseScoreInput,
  placeInDraft,
  playingPairIds,
  proposeFirstRound,
  rebuildsNextRound,
  restingFromDraft,
  roundsOpenOnLoad,
  ruedaAutomaticEvent,
  ruedaPairNamer,
  unusedCourtsNotice,
  validateRuedaScore,
} from "../../../lib/utils/rueda-rounds";

const match = (id: string, courtId: string, t1: string, t2: string, score: [number, number] | null = null): any => ({
  id, courtId, courtPosition: Number(courtId.slice(1)), team1: t1, team2: t2,
  score1: score?.[0] ?? null, score2: score?.[1] ?? null,
  winner: score ? (score[0] === score[1] ? null : score[0] > score[1] ? 1 : 2) : null,
  status: score ? "FINISHED" : "SCHEDULED",
});
const round = (n: number, matches: any[], resting: string[] = []): any => ({ round: n, startsAt: "2026-12-04T17:00:00.000Z", matches, resting });

const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "POZO", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "SCORE", roundsMode: "AUTO" },
  phase: "RUEDA", roundMinutes: 20, maxRounds: 4,
  courts: [
    { courtId: "c1", name: "Central", position: 1, active: true },
    { courtId: "c2", name: "Lateral", position: 2, active: true },
    { courtId: "c3", name: "Vieja", position: 3, active: false },
  ],
  pairs: [], rounds: [], queue: [], standings: [], start: { canStart: true, blockers: [] },
  ...over,
});

describe("el marcador (B3.3)", () => {
  const timed = { scoring: "TIMED_GAMES", scoringTarget: null, allowDraw: false } as const;
  const gamesTo6 = { scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false } as const;
  const pointsTo21 = { scoring: "POINTS_TO", scoringTarget: 21, allowDraw: false } as const;

  it("lo que se teclea: vacío, un entero o algo que no lo es", () => {
    expect(parseScoreInput("")).toBeNull();
    expect(parseScoreInput("  ")).toBeNull();
    expect(parseScoreInput(" 7 ")).toBe(7);
    expect(parseScoreInput("0")).toBe(0);
    for (const bad of ["-1", "1.5", "1,5", "a", "1e1"]) expect(parseScoreInput(bad)).toBeNaN();
  });

  it("juegos por tiempo: enteros de 0 a 99, y sin empate si no se admite", () => {
    expect(validateRuedaScore(timed, "5", "4")).toEqual({ ok: true, score1: 5, score2: 4, winner: 1 });
    expect(validateRuedaScore(timed, "0", "99")).toEqual({ ok: true, score1: 0, score2: 99, winner: 2 });
    for (const [a, b] of [["100", "1"], ["3", "3"], ["-1", "2"], ["2.5", "1"]]) {
      expect(validateRuedaScore(timed, a, b).ok).toBe(false);
    }
    const draw = validateRuedaScore(timed, "3", "3");
    expect(draw).toEqual({
      ok: false,
      message: "Marcador no válido (3-3): se espera juegos enteros de 0 a 99, sin empate (el punto de oro cuenta como un juego más)",
    });
  });

  it("juegos por tiempo con empate admitido: el empate vale y no hay ganador", () => {
    expect(validateRuedaScore({ ...timed, allowDraw: true }, "4", "4")).toEqual({ ok: true, score1: 4, score2: 4, winner: null });
    const bad = validateRuedaScore({ ...timed, allowDraw: true }, "100", "4");
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.message).toContain("con empate admitido");
  });

  it("a N juegos o a N puntos: una pareja con N y la otra con menos", () => {
    expect(validateRuedaScore(gamesTo6, "6", "4")).toEqual({ ok: true, score1: 6, score2: 4, winner: 1 });
    expect(validateRuedaScore(gamesTo6, "0", "6")).toEqual({ ok: true, score1: 0, score2: 6, winner: 2 });
    expect(validateRuedaScore(pointsTo21, "21", "20")).toEqual({ ok: true, score1: 21, score2: 20, winner: 1 });
    for (const [a, b] of [["5", "4"], ["6", "6"], ["7", "5"], ["6", "7"]]) {
      expect(validateRuedaScore(gamesTo6, a, b).ok).toBe(false);
    }
  });

  it("el mensaje dice el marcador recibido y el esperado, con la unidad de la rueda", () => {
    expect(validateRuedaScore(gamesTo6, "5", "4")).toEqual({
      ok: false,
      message: "Marcador no válido (5-4): se espera una pareja con 6 juegos y la otra con menos de 6",
    });
    expect(validateRuedaScore(pointsTo21, "20", "19")).toEqual({
      ok: false,
      message: "Marcador no válido (20-19): se espera una pareja con 21 puntos y la otra con menos de 21",
    });
  });

  it("sin las dos casillas rellenas no se puede guardar, y sin objetivo con puntos o juegos a N, tampoco", () => {
    expect(validateRuedaScore(gamesTo6, "6", "")).toEqual({ ok: false, message: "Apunta el marcador de las dos parejas" });
    expect(validateRuedaScore(gamesTo6, "", "")).toEqual({ ok: false, message: "Apunta el marcador de las dos parejas" });
    const broken = validateRuedaScore({ scoring: "GAMES_TO", scoringTarget: null, allowDraw: false }, "6", "4");
    expect(broken).toEqual({ ok: false, message: "La rueda no tiene objetivo de marcador: revisa sus ajustes" });
  });
});

describe("cuándo se edita una ronda (B2.6)", () => {
  const r1 = round(1, [match("m1", "c1", "a", "b", [6, 3])]);
  const r2 = round(2, [match("m2", "c1", "a", "c")]);
  const r3 = round(3, [match("m3", "c1", "b", "c")]);

  it("el pozo automático, solo la última ronda y sin resultados", () => {
    const v = view({ rounds: [r1, r2] });
    expect(canEditRound(v, r2)).toBe(true);
    expect(canEditRound(v, r1)).toBe(false); // ya tiene resultados
    const unplayed = view({ rounds: [round(1, [match("m1", "c1", "a", "b")]), round(2, [match("m2", "c1", "a", "c")])] });
    expect(canEditRound(unplayed, unplayed.rounds[0])).toBe(false); // sin resultados, pero no es la última: las siguientes dependen de ella
    expect(canEditRound(unplayed, unplayed.rounds[1])).toBe(true);
  });

  it("la americana automática, cualquier ronda sin resultados (para quitar a una pareja que se retira)", () => {
    const v = view({ config: { ...view().config, format: "AMERICANA" }, rounds: [r1, r2, r3] });
    expect(canEditRound(v, r1)).toBe(false);
    expect(canEditRound(v, r2)).toBe(true);
    expect(canEditRound(v, r3)).toBe(true);
  });

  it("a mano, cualquier ronda sin resultados", () => {
    const v = view({ config: { ...view().config, roundsMode: "MANUAL" }, rounds: [r1, r2, r3] });
    expect(canEditRound(v, r2)).toBe(true);
    expect(canEditRound(v, r3)).toBe(true);
    expect(canEditRound(v, r1)).toBe(false);
  });

  it("solo con la rueda en juego: ni antes de empezar ni terminada", () => {
    expect(canEditRound(view({ phase: "FINISHED", rounds: [r2] }), r2)).toBe(false);
    expect(canEditRound(view({ phase: "REGISTRATION", rounds: [r2] }), r2)).toBe(false);
  });

  it("«Ronda siguiente»: solo a mano, en juego y si cabe en el horario", () => {
    const manual = { ...view().config, roundsMode: "MANUAL" };
    expect(nextManualRound(view({ config: manual, rounds: [r1, r2], maxRounds: 4 }))).toBe(3);
    expect(nextManualRound(view({ config: manual, rounds: [r1, r2], maxRounds: 2 }))).toBeNull();
    expect(nextManualRound(view({ rounds: [r1], maxRounds: 4 }))).toBeNull(); // automáticas
    expect(nextManualRound(view({ config: manual, phase: "FINISHED", rounds: [r1] }))).toBeNull();
  });

  it("la ronda que toca es la primera sin completar, y solo en juego", () => {
    expect(currentRound(view({ rounds: [r1, r2, r3] }))).toBe(2);
    expect(currentRound(view({ rounds: [r1] }))).toBeNull(); // todas completas
    expect(currentRound(view({ phase: "FINISHED", rounds: [r2] }))).toBeNull();
  });

  describe("las rondas que salen abiertas", () => {
    const at = (n: number, startsAt: string, played: boolean) =>
      ({ ...round(n, [match(`m${n}`, "c1", "a", "b", played ? [6, 3] : null)]), startsAt });
    const R1 = at(1, "2026-12-04T17:00:00.000Z", true);
    const R2 = at(2, "2026-12-04T17:20:00.000Z", false);
    const R3 = at(3, "2026-12-04T17:40:00.000Z", false);
    const R4 = at(4, "2026-12-04T18:00:00.000Z", false);
    const at1745 = Date.parse("2026-12-04T17:45:00.000Z");

    it("las incompletas cuya hora ya ha llegado; las futuras y las completas, recogidas", () => {
      // 17:45: la 2 y la 3 ya tocan; la 4, no; la 1 está completa
      expect([...roundsOpenOnLoad([R1, R2, R3, R4], at1745)]).toEqual([2, 3]);
    });

    it("si no ha llegado la hora de ninguna, solo la primera incompleta", () => {
      expect([...roundsOpenOnLoad([R1, R2, R3, R4], Date.parse("2026-12-04T16:00:00.000Z"))]).toEqual([2]);
      // La hora de comienzo cuenta: a las 17:20 en punto, la 2 ya ha llegado
      expect([...roundsOpenOnLoad([R1, R2, R3, R4], Date.parse(R2.startsAt))]).toEqual([2]);
    });

    it("sin ninguna incompleta, ninguna abierta", () => {
      expect(roundsOpenOnLoad([R1, at(2, "2026-12-04T17:20:00.000Z", true)], at1745).size).toBe(0);
      expect(roundsOpenOnLoad([], at1745).size).toBe(0);
    });

    it("una ronda sin partidos cuenta como incompleta", () => {
      const empty = { ...round(2, []), startsAt: R2.startsAt };
      expect([...roundsOpenOnLoad([R1, empty], at1745)]).toEqual([2]);
    });
  });

  it("corregir un resultado vuelve a montar la ronda siguiente solo en el pozo automático con ronda siguiente", () => {
    const v = view({ rounds: [r1, r2] });
    expect(rebuildsNextRound(v, 1)).toBe(true);
    expect(rebuildsNextRound(v, 2)).toBe(false);
    expect(rebuildsNextRound(view({ config: { ...view().config, format: "AMERICANA" }, rounds: [r1, r2] }), 1)).toBe(false);
    expect(rebuildsNextRound(view({ config: { ...view().config, roundsMode: "MANUAL" }, rounds: [r1, r2] }), 1)).toBe(false);
  });

  it("los partidos sin resultado, que es lo que terminar cancela", () => {
    expect(matchesWithoutResult(view({ rounds: [r1, r2, r3] }))).toBe(2);
    expect(matchesWithoutResult(view({ rounds: [r1] }))).toBe(0);
  });

  describe("el diálogo de terminar", () => {
    it("concuerda: un partido «se cancela y deja de ocupar su pista»; varios, «se cancelan y dejan de ocupar sus pistas»", () => {
      expect(finishRuedaMessage(1)).toMatch(/^Hay 1 partido sin resultado: al terminar se cancela y deja de ocupar su pista\./);
      expect(finishRuedaMessage(3)).toMatch(/^Hay 3 partidos sin resultado: al terminar se cancelan y dejan de ocupar sus pistas\./);
    });

    it("sin partidos pendientes no cancela nada", () => {
      expect(finishRuedaMessage(0)).toMatch(/^Todos los partidos tienen resultado\./);
      expect(finishRuedaMessage(0)).not.toMatch(/cancel/);
    });

    it("siempre avisa de que las pistas que queden sin jugar se liberan y de qué pasa si alguien las reserva", () => {
      for (const n of [0, 1, 4]) {
        expect(finishRuedaMessage(n)).toContain(
          "al terminar se liberan las pistas que queden sin jugar y se pueden reservar: si alguien las reserva, habrá que liberarlas antes de reabrir.",
        );
      }
    });
  });

  it("lo que el back hizo solo al guardar: terminar la rueda o montar la ronda siguiente", () => {
    const base = view({ rounds: [r1] });
    expect(ruedaAutomaticEvent(base, view({ rounds: [r1, r2] }))).toBe("Ronda 2 montada");
    expect(ruedaAutomaticEvent(base, view({ phase: "FINISHED", rounds: [r1] }))).toBe("Rueda terminada: se ha completado la última ronda");
    expect(ruedaAutomaticEvent(base, view({ rounds: [r1] }))).toBeNull();
  });
});

describe("las pistas y las parejas de la vista", () => {
  it("las pistas que se usan son las activas, en su orden", () => {
    expect(activeCourtIds(view())).toEqual(["c1", "c2"]);
  });

  it("juegan las confirmadas con compañero; los sueltos y los pendientes, no", () => {
    const v = view({
      pairs: [
        { registrationId: "a", status: "CONFIRMED", solo: false, players: [{ id: "1", name: "Ana" }, { id: "2", name: "Bea" }] },
        { registrationId: "b", status: "PENDING", solo: false, players: [] },
        { registrationId: "c", status: "CONFIRMED", solo: true, players: [{ id: "3", name: "Carla" }] },
      ],
    });
    expect(playingPairIds(v)).toEqual(["a"]);
    const nameOf = ruedaPairNamer(v);
    expect(nameOf("a")).toBe("Ana / Bea");
    expect(nameOf("c")).toBe("Carla");
    expect(nameOf("zzz")).toBe("zzz");
  });

  it("al empezar se usan min(pistas, parejas / 2) pistas", () => {
    expect(courtsUsedAtStart(4, 5)).toBe(2);
    expect(courtsUsedAtStart(2, 9)).toBe(2);
    expect(courtsUsedAtStart(3, 2)).toBe(1);
  });

  describe("las pistas que no se usarán al empezar", () => {
    const court = (courtId: string, position: number, active = true) => ({ courtId, name: `Pista ${position}`, position, active });
    const pairs = (n: number): any[] => Array.from({ length: n }, (_, i) => ({
      registrationId: `r${i}`, status: "CONFIRMED", solo: false, players: [],
    }));

    it("con 3 parejas en 2 pistas, la segunda queda bloqueada sin usarse (el caso de la prueba local)", () => {
      const notice = unusedCourtsNotice({ courts: [court("c1", 1), court("c2", 2)], pairs: pairs(3) });
      expect(notice).toBe(
        "Con 3 parejas solo se usa 1 pista: Pista 2 queda bloqueada en el calendario toda la rueda sin jugarse en ella. "
        + "Si no la quieres, quítala en «Pistas» antes de empezar.",
      );
    });

    it("varias sobrantes, en plural y por orden", () => {
      const notice = unusedCourtsNotice({ courts: [court("c1", 1), court("c2", 2), court("c3", 3), court("c4", 4)], pairs: pairs(4) });
      expect(notice).toBe(
        "Con 4 parejas solo se usan 2 pistas: Pista 3, Pista 4 quedan bloqueadas en el calendario toda la rueda sin jugarse en ellas. "
        + "Si no las quieres, quítalas en «Pistas» antes de empezar.",
      );
    });

    it("sin aviso si se usan todas; las dadas de baja no cuentan; solo cuentan las parejas confirmadas y completas", () => {
      expect(unusedCourtsNotice({ courts: [court("c1", 1), court("c2", 2)], pairs: pairs(4) })).toBeNull();
      expect(unusedCourtsNotice({ courts: [court("c1", 1), court("c2", 2), court("c3", 3, false)], pairs: pairs(4) })).toBeNull();
      const mixed = [...pairs(2), { registrationId: "p", status: "PENDING", solo: false, players: [] }, { registrationId: "s", status: "CONFIRMED", solo: true, players: [] }] as any[];
      expect(unusedCourtsNotice({ courts: [court("c1", 1), court("c2", 2)], pairs: mixed })).toMatch(/^Con 2 parejas solo se usa 1 pista: Pista 2 queda/);
    });
  });
});

describe("la ronda en borrador", () => {
  const courts = ["c1", "c2", "c3"];

  it("la propuesta del pozo: parejas barajadas de dos en dos en las primeras pistas, las demás a la cola", () => {
    const pairs = ["a", "b", "c", "d", "e"];
    const draft = proposeFirstRound(courts, pairs, () => 0);
    // 5 parejas -> 2 partidos; la tercera pista queda vacía
    expect(draft).toHaveLength(3);
    expect(draft[2]).toEqual({ courtId: "c3", team1: "", team2: "" });
    const placed = draft.flatMap((c) => [c.team1, c.team2]).filter(Boolean);
    expect(placed).toHaveLength(4);
    expect(new Set(placed).size).toBe(4);
    expect(restingFromDraft(draft, pairs)).toHaveLength(1);
    expect(draftMatches(draft)).toHaveLength(2);
  });

  it("la propuesta cambia con el azar y no deja repetida ni perdida a ninguna", () => {
    const pairs = ["a", "b", "c", "d"];
    const first = proposeFirstRound(["c1", "c2"], pairs, () => 0);
    const second = proposeFirstRound(["c1", "c2"], pairs, () => 0.99);
    expect(first).not.toEqual(second);
    for (const draft of [first, second]) {
      expect(draft.flatMap((c) => [c.team1, c.team2]).sort()).toEqual(pairs);
    }
  });

  it("mover a una pareja a otra pista las cambia de sitio con la que estaba", () => {
    const draft = [
      { courtId: "c1", team1: "a", team2: "b" },
      { courtId: "c2", team1: "c", team2: "d" },
    ];
    expect(placeInDraft(draft, { court: 1, side: 0 }, "a")).toEqual([
      { courtId: "c1", team1: "c", team2: "b" },
      { courtId: "c2", team1: "a", team2: "d" },
    ]);
    // El original no cambia
    expect(draft[0].team1).toBe("a");
  });

  it("poner a una que descansaba manda a la que estaba al descanso; vaciar un sitio también", () => {
    const draft = [{ courtId: "c1", team1: "a", team2: "b" }];
    const placed = placeInDraft(draft, { court: 0, side: 1 }, "z");
    expect(placed).toEqual([{ courtId: "c1", team1: "a", team2: "z" }]);
    expect(restingFromDraft(placed, ["a", "b", "z"])).toEqual(["b"]);
    const emptied = placeInDraft(draft, { court: 0, side: 0 }, "");
    expect(emptied).toEqual([{ courtId: "c1", team1: "", team2: "b" }]);
    // Lo mismo en el mismo sitio no hace nada
    expect(placeInDraft(draft, { court: 0, side: 0 }, "a")).toBe(draft);
  });

  it("de una ronda montada: cada pista con su partido y sin partido, vacía; una pista dada de baja no entra", () => {
    const r = round(2, [match("m1", "c1", "a", "b"), match("m2", "c3", "c", "d")]);
    expect(draftFromRound(["c1", "c2"], r)).toEqual([
      { courtId: "c1", team1: "a", team2: "b" },
      { courtId: "c2", team1: "", team2: "" },
    ]);
    expect(emptyDraft(["c1"])).toEqual([{ courtId: "c1", team1: "", team2: "" }]);
  });

  describe("lo que impide guardarla", () => {
    const ctx = (valid: string[]) => ({
      valid: new Set(valid),
      courtName: (id: string) => ({ c1: "Central", c2: "Lateral" })[id] ?? id,
      pairName: (id: string) => id.toUpperCase(),
    });

    it("sin ningún partido", () => {
      expect(draftProblem(emptyDraft(["c1"]), ctx([]))).toBe("Pon al menos un partido");
    });

    it("una pista con una sola pareja", () => {
      const draft = [{ courtId: "c1", team1: "a", team2: "" }];
      expect(draftProblem(draft, ctx(["a"]))).toBe("La pista «Central» tiene una sola pareja: pon la otra o quítala");
    });

    it("una pareja que ya no juega (se anuló): hay que quitarla", () => {
      const draft = [{ courtId: "c1", team1: "a", team2: "b" }];
      expect(draftProblem(draft, ctx(["a"]))).toBe("B ya no juega: quítala de la ronda");
    });

    it("una ronda completa y de parejas que juegan, no tiene problema (una pista puede quedar vacía)", () => {
      const draft = [{ courtId: "c1", team1: "a", team2: "b" }, { courtId: "c2", team1: "", team2: "" }];
      expect(draftProblem(draft, ctx(["a", "b"]))).toBeNull();
      expect(draftMatches(draft)).toEqual([{ courtId: "c1", registrationIds: ["a", "b"] }]);
    });
  });
});
