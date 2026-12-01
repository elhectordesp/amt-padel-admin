import { describe, it, expect } from "vitest";
import {
  EMPTY_RUEDA_FORM,
  moveCourt,
  orderCourts,
  ruedaCreatePayload,
  ruedaFormDates,
  ruedaFormIssues,
  ruedaFormRounds,
  type RuedaForm,
} from "@/lib/utils/rueda-form";

const MADRID = "Europe/Madrid";

/** Un formulario que pasa todas las reglas: se cambia lo que cada prueba quiere romper. */
const valid = (patch: Partial<RuedaForm> = {}): RuedaForm => ({
  ...EMPTY_RUEDA_FORM,
  name: "Pozo de los viernes",
  clubId: "club-1",
  day: "2099-12-04",
  courtIds: ["k1", "k2"],
  playerPrice: "7,5",
  ...patch,
});

describe("ruedaFormIssues", () => {
  it("un formulario completo no tiene fallos", () => {
    expect(ruedaFormIssues(valid(), MADRID)).toEqual({});
  });

  it("el formulario vacío pide lo que falta: nombre, club, día, pistas y precio", () => {
    const issues = ruedaFormIssues(EMPTY_RUEDA_FORM, MADRID);
    expect(Object.keys(issues).sort()).toEqual(["clubId", "courtIds", "day", "name", "playerPrice"]);
  });

  it("el fin tiene que ser posterior al inicio (una rueda se juega en un solo día)", () => {
    expect(ruedaFormIssues(valid({ startTime: "20:00", endTime: "18:00" }), MADRID).endTime).toMatch(/posterior al inicio/);
    expect(ruedaFormIssues(valid({ startTime: "18:00", endTime: "18:00" }), MADRID).endTime).toMatch(/posterior al inicio/);
    expect(ruedaFormIssues(valid({ endTime: "" }), MADRID).endTime).toBe("Pon la hora de fin");
  });

  it("los minutos por ronda, de 15 a 180 y enteros", () => {
    for (const roundMinutes of ["14", "181", "", "abc", "20.5", "-20"]) {
      expect(ruedaFormIssues(valid({ roundMinutes }), MADRID).roundMinutes).toBe("Entre 15 y 180 minutos por ronda");
    }
    expect(ruedaFormIssues(valid({ roundMinutes: "15" }), MADRID).roundMinutes).toBeUndefined();
    expect(ruedaFormIssues(valid({ roundMinutes: "120" }), MADRID).roundMinutes).toBeUndefined();
  });

  it("tiene que caber al menos una ronda, como pide el back", () => {
    // 18:00-20:00 son 120 minutos: con rondas de 150 no cabe ninguna
    expect(ruedaFormIssues(valid({ roundMinutes: "150" }), MADRID).roundMinutes).toMatch(/No cabe ninguna ronda/);
    expect(ruedaFormIssues(valid({ roundMinutes: "120" }), MADRID).roundMinutes).toBeUndefined();
  });

  it("al menos una pista", () => {
    expect(ruedaFormIssues(valid({ courtIds: [] }), MADRID).courtIds).toBe("Elige al menos una pista");
  });

  it("el objetivo del marcador, de 1 a 99, solo con puntos o juegos a N", () => {
    for (const scoring of ["POINTS_TO", "GAMES_TO"] as const) {
      expect(ruedaFormIssues(valid({ scoring, scoringTarget: "" }), MADRID).scoringTarget).toMatch(/de 1 a 99/);
      expect(ruedaFormIssues(valid({ scoring, scoringTarget: "0" }), MADRID).scoringTarget).toMatch(/de 1 a 99/);
      expect(ruedaFormIssues(valid({ scoring, scoringTarget: "100" }), MADRID).scoringTarget).toMatch(/de 1 a 99/);
      expect(ruedaFormIssues(valid({ scoring, scoringTarget: "21" }), MADRID).scoringTarget).toBeUndefined();
    }
    // Con juegos por tiempo no hay objetivo: lo que hubiera escrito no cuenta
    expect(ruedaFormIssues(valid({ scoring: "TIMED_GAMES", scoringTarget: "abc" }), MADRID).scoringTarget).toBeUndefined();
  });

  it("las plazas son jugadores: de 4 (dos parejas) a 128", () => {
    for (const totalSpots of ["3", "129", "", "x", "16.5"]) {
      expect(ruedaFormIssues(valid({ totalSpots }), MADRID).totalSpots).toBe("Entre 4 y 128 jugadores");
    }
    expect(ruedaFormIssues(valid({ totalSpots: "4" }), MADRID).totalSpots).toBeUndefined();
    expect(ruedaFormIssues(valid({ totalSpots: "128" }), MADRID).totalSpots).toBeUndefined();
  });

  it("el precio por jugador, de 0,50 € en 0,50 € (0 es gratis)", () => {
    expect(ruedaFormIssues(valid({ playerPrice: "" }), MADRID).playerPrice).toMatch(/0 si es gratis/);
    expect(ruedaFormIssues(valid({ playerPrice: "7,25" }), MADRID).playerPrice).toMatch(/0,50 €/);
    expect(ruedaFormIssues(valid({ playerPrice: "abc" }), MADRID).playerPrice).toMatch(/0,50 €/);
    expect(ruedaFormIssues(valid({ playerPrice: "0" }), MADRID).playerPrice).toBeUndefined();
    expect(ruedaFormIssues(valid({ playerPrice: "7.50" }), MADRID).playerPrice).toBeUndefined();
  });

  it("el nombre, de 3 letras como mínimo, sin contar los espacios de los bordes", () => {
    expect(ruedaFormIssues(valid({ name: "  ab  " }), MADRID).name).toBeDefined();
    expect(ruedaFormIssues(valid({ name: "  abc  " }), MADRID).name).toBeUndefined();
  });

  it("la descripción y las normas, con el límite del back", () => {
    const long = "a".repeat(5001);
    expect(ruedaFormIssues(valid({ description: long }), MADRID).description).toMatch(/^Máximo 5.?000 caracteres$/);
    expect(ruedaFormIssues(valid({ rules: "a".repeat(10001) }), MADRID).rules).toMatch(/^Máximo 10.?000 caracteres$/);
    expect(ruedaFormIssues(valid({ description: "a".repeat(5000) }), MADRID).description).toBeUndefined();
  });
});

describe("rondas que caben", () => {
  it("18:00 a 20:00 con rondas de 20 minutos: 6", () => {
    expect(ruedaFormRounds(valid(), MADRID)).toBe(6);
    expect(ruedaFormRounds(valid({ roundMinutes: "25" }), MADRID)).toBe(4);
    expect(ruedaFormRounds(valid({ roundMinutes: "150" }), MADRID)).toBe(0);
  });

  it("sin día, hora o minutos válidos, o con el fin antes del inicio, todavía no se sabe", () => {
    expect(ruedaFormRounds(valid({ day: "" }), MADRID)).toBeNull();
    expect(ruedaFormRounds(valid({ endTime: "" }), MADRID)).toBeNull();
    expect(ruedaFormRounds(valid({ roundMinutes: "" }), MADRID)).toBeNull();
    expect(ruedaFormRounds(valid({ roundMinutes: "10" }), MADRID)).toBeNull();
    expect(ruedaFormRounds(valid({ startTime: "20:00", endTime: "18:00" }), MADRID)).toBeNull();
  });

  it("se cuenta con el tiempo real, como el back: el día en que se atrasa el reloj dura una hora más", () => {
    // El 25 de octubre de 2026 a las 03:00 los relojes de Madrid vuelven a las 02:00:
    // de 01:00 a 04:00 pasan 4 horas, no 3
    const form = valid({ day: "2026-10-25", startTime: "01:00", endTime: "04:00", roundMinutes: "60" });
    expect(ruedaFormRounds(form, MADRID)).toBe(4);
    const dates = ruedaFormDates(form, MADRID)!;
    expect(dates.start.toISOString()).toBe("2026-10-24T23:00:00.000Z");
    expect(dates.end.toISOString()).toBe("2026-10-25T03:00:00.000Z");
  });
});

describe("ruedaCreatePayload", () => {
  it("el cuerpo del alta: tipo, fechas con hora en la zona del club, una categoría y las reglas", () => {
    expect(ruedaCreatePayload(valid(), MADRID)).toEqual({
      name: "Pozo de los viernes",
      clubId: "club-1",
      kind: "RUEDA",
      // 18:00 y 20:00 en Madrid en invierno (UTC+1)
      startDate: "2099-12-04T17:00:00.000Z",
      endDate: "2099-12-04T19:00:00.000Z",
      timezone: MADRID,
      tier: "BRONZE",
      matchDuration: 20,
      description: undefined,
      rules: undefined,
      categories: [{ gender: "G", level: "4a", totalSpots: 16, price: 15 }],
      rueda: {
        format: "AMERICANA",
        scoring: "TIMED_GAMES",
        allowDraw: false,
        ranking: "SCORE",
        roundsMode: "AUTO",
        courtIds: ["k1", "k2"],
      },
    });
  });

  it("el precio por jugador se guarda por pareja (× 2), en euros enteros", () => {
    const price = (playerPrice: string) => ruedaCreatePayload(valid({ playerPrice }), MADRID).categories[0].price;
    expect(price("7,5")).toBe(15);
    expect(price("7")).toBe(14);
    expect(price("0,50")).toBe(1);
    expect(price("0")).toBe(0);
    expect(price("12.50")).toBe(25);
  });

  it("las fechas en otra zona (Canarias, UTC+0 en invierno) llevan su hora de pared", () => {
    const payload = ruedaCreatePayload(valid(), "Atlantic/Canary");
    expect(payload.startDate).toBe("2099-12-04T18:00:00.000Z");
    expect(payload.endDate).toBe("2099-12-04T20:00:00.000Z");
    expect(payload.timezone).toBe("Atlantic/Canary");
  });

  it("el objetivo del marcador solo se manda con puntos o juegos a N", () => {
    expect(ruedaCreatePayload(valid({ scoring: "POINTS_TO", scoringTarget: "21" }), MADRID).rueda).toMatchObject({ scoring: "POINTS_TO", scoringTarget: 21 });
    expect(ruedaCreatePayload(valid({ scoring: "GAMES_TO", scoringTarget: "6" }), MADRID).rueda).toMatchObject({ scoring: "GAMES_TO", scoringTarget: 6 });
    // Con juegos por tiempo, lo que quedara escrito no se manda (el back rechaza un objetivo)
    const timed = ruedaCreatePayload(valid({ scoring: "TIMED_GAMES", scoringTarget: "21" }), MADRID).rueda!;
    expect(timed).not.toHaveProperty("scoringTarget");
  });

  it("el empate solo se manda en la americana", () => {
    expect(ruedaCreatePayload(valid({ format: "AMERICANA", allowDraw: true }), MADRID).rueda?.allowDraw).toBe(true);
    expect(ruedaCreatePayload(valid({ format: "POZO", allowDraw: true }), MADRID).rueda?.allowDraw).toBe(false);
  });

  it("las pistas, en el orden elegido; el texto, sin los espacios de los bordes y sin mandar si está vacío", () => {
    const payload = ruedaCreatePayload(
      valid({ courtIds: ["k3", "k1", "k2"], description: "  Rueda abierta  ", rules: "   " }),
      MADRID,
    );
    expect(payload.rueda?.courtIds).toEqual(["k3", "k1", "k2"]);
    expect(payload.description).toBe("Rueda abierta");
    expect(payload.rules).toBeUndefined();
  });

  it("el pozo con la pista final y las rondas a mano", () => {
    const payload = ruedaCreatePayload(valid({ format: "POZO", ranking: "FINAL_COURT", roundsMode: "MANUAL" }), MADRID);
    expect(payload.rueda).toMatchObject({ format: "POZO", ranking: "FINAL_COURT", roundsMode: "MANUAL" });
  });

  it("con fallos, no hay cuerpo (nunca se manda lo que no se puede leer)", () => {
    expect(() => ruedaCreatePayload(valid({ day: "" }), MADRID)).toThrow();
    expect(() => ruedaCreatePayload(valid({ playerPrice: "7,25" }), MADRID)).toThrow();
  });
});

describe("pistas", () => {
  const courts = [{ id: "k1" }, { id: "k2" }, { id: "k3" }];

  it("por defecto, las del club en su orden", () => {
    expect(orderCourts(courts, undefined).map((c) => c.id)).toEqual(["k1", "k2", "k3"]);
  });

  it("con un orden elegido, ese; las pistas nuevas van detrás y las que ya no están, fuera", () => {
    expect(orderCourts(courts, ["k3", "k1", "k2"]).map((c) => c.id)).toEqual(["k3", "k1", "k2"]);
    expect(orderCourts(courts, ["k3", "k9"]).map((c) => c.id)).toEqual(["k3", "k1", "k2"]);
  });

  it("subir y bajar una pista; en los extremos no se mueve", () => {
    expect(moveCourt(["k1", "k2", "k3"], "k2", -1)).toEqual(["k2", "k1", "k3"]);
    expect(moveCourt(["k1", "k2", "k3"], "k2", 1)).toEqual(["k1", "k3", "k2"]);
    expect(moveCourt(["k1", "k2", "k3"], "k1", -1)).toEqual(["k1", "k2", "k3"]);
    expect(moveCourt(["k1", "k2", "k3"], "k3", 1)).toEqual(["k1", "k2", "k3"]);
    expect(moveCourt(["k1", "k2"], "zz", 1)).toEqual(["k1", "k2"]);
  });
});
