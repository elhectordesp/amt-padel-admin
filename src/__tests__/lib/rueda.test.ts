import { describe, it, expect } from "vitest";
import {
  RUEDA_RANKING_OPTIONS,
  formatPlayerPrice,
  normalizeRuedaRules,
  pairPriceFromPlayerText,
  playerPriceCents,
  playerPriceText,
  ruedaAllowsDraw,
  ruedaCloneDates,
  ruedaMaxRounds,
  ruedaRankingOptions,
  ruedaScoringNeedsTarget,
} from "@/lib/utils/rueda";

describe("reglas que ofrece cada formato", () => {
  it("el empate solo en la americana", () => {
    expect(ruedaAllowsDraw("AMERICANA")).toBe(true);
    expect(ruedaAllowsDraw("POZO")).toBe(false);
  });

  it("la clasificación por pista final solo en el pozo", () => {
    expect(ruedaRankingOptions("AMERICANA").map((o) => o.value)).toEqual(["SCORE", "WINS_THEN_SCORE"]);
    expect(ruedaRankingOptions("POZO").map((o) => o.value)).toEqual(["SCORE", "WINS_THEN_SCORE", "FINAL_COURT"]);
  });

  it("«Por victorias» dice lo que hace el back: victorias, luego empates y, a igualdad, juegos o puntos", () => {
    expect(RUEDA_RANKING_OPTIONS.find((o) => o.value === "WINS_THEN_SCORE")?.help).toBe(
      "Primero las victorias, después los empates y, a igualdad, los juegos o puntos.",
    );
  });

  it("el objetivo del marcador solo con puntos o juegos a N", () => {
    expect(ruedaScoringNeedsTarget("TIMED_GAMES")).toBe(false);
    expect(ruedaScoringNeedsTarget("POINTS_TO")).toBe(true);
    expect(ruedaScoringNeedsTarget("GAMES_TO")).toBe(true);
  });

  it("al pasar a pozo se va el empate; al pasar a americana se va la pista final", () => {
    expect(normalizeRuedaRules({ format: "POZO", allowDraw: true, ranking: "SCORE" })).toEqual({ format: "POZO", allowDraw: false, ranking: "SCORE" });
    expect(normalizeRuedaRules({ format: "AMERICANA", allowDraw: false, ranking: "FINAL_COURT" })).toEqual({ format: "AMERICANA", allowDraw: false, ranking: "SCORE" });
  });

  it("lo que el formato admite se conserva", () => {
    expect(normalizeRuedaRules({ format: "AMERICANA", allowDraw: true, ranking: "WINS_THEN_SCORE" })).toEqual({ format: "AMERICANA", allowDraw: true, ranking: "WINS_THEN_SCORE" });
    expect(normalizeRuedaRules({ format: "POZO", allowDraw: false, ranking: "FINAL_COURT" })).toEqual({ format: "POZO", allowDraw: false, ranking: "FINAL_COURT" });
  });

  it("conserva los demás campos", () => {
    const rules = { format: "POZO" as const, allowDraw: true, ranking: "SCORE" as const, name: "x" };
    expect(normalizeRuedaRules(rules).name).toBe("x");
  });
});

describe("rondas que caben", () => {
  const at = (hhmm: string) => new Date(`2026-12-04T${hhmm}:00.000Z`);

  it("la fórmula del back: el hueco entre el inicio y el fin, entre los minutos por ronda, redondeado hacia abajo", () => {
    expect(ruedaMaxRounds(at("17:00"), at("19:00"), 20)).toBe(6);
    expect(ruedaMaxRounds(at("17:00"), at("19:00"), 25)).toBe(4);
    expect(ruedaMaxRounds(at("17:00"), at("19:00"), 120)).toBe(1);
    expect(ruedaMaxRounds(at("17:00"), at("17:10"), 15)).toBe(0);
  });
});

describe("precio por jugador", () => {
  it("el back guarda euros enteros por pareja: el jugador paga la mitad", () => {
    expect(playerPriceCents(15)).toBe(750);
    expect(playerPriceCents(0)).toBe(0);
    expect(formatPlayerPrice(15)).toBe("7,50 €");
    expect(formatPlayerPrice(14)).toBe("7,00 €");
    expect(formatPlayerPrice(1)).toBe("0,50 €");
    expect(playerPriceText(15)).toBe("7.5");
    expect(playerPriceText(14)).toBe("7");
  });

  it("lo escrito por jugador se guarda por pareja (×2), de 0,50 € en 0,50 €", () => {
    expect(pairPriceFromPlayerText("7")).toBe(14);
    expect(pairPriceFromPlayerText("7,5")).toBe(15);
    expect(pairPriceFromPlayerText("7.50")).toBe(15);
    expect(pairPriceFromPlayerText("0,50")).toBe(1);
    expect(pairPriceFromPlayerText("0")).toBe(0);
    expect(pairPriceFromPlayerText(" 12 ")).toBe(24);
  });

  it("lo que no es múltiplo de 0,50 €, vacío o no numérico, no es un precio", () => {
    // 7,25 € por jugador serían 14,50 € por pareja y el back no guarda céntimos
    expect(pairPriceFromPlayerText("7,25")).toBeNull();
    expect(pairPriceFromPlayerText("7.99")).toBeNull();
    expect(pairPriceFromPlayerText("")).toBeNull();
    expect(pairPriceFromPlayerText("abc")).toBeNull();
    expect(pairPriceFromPlayerText("-3")).toBeNull();
    expect(pairPriceFromPlayerText("7,505")).toBeNull();
  });

  it("la vuelta: guardar y volver a leer deja el mismo precio por jugador", () => {
    for (const pair of [0, 1, 2, 9, 14, 15, 20, 37]) {
      expect(pairPriceFromPlayerText(playerPriceText(pair))).toBe(pair);
    }
    for (const text of ["0", "0.5", "1", "7.5", "12", "18.5"]) {
      expect(playerPriceText(pairPriceFromPlayerText(text)!)).toBe(text);
    }
  });
});

describe("ruedaCloneDates", () => {
  const original = {
    // 18:00 y 20:30 en Madrid (invierno, UTC+1), el 5 de diciembre
    startDate: "2026-12-05T17:00:00.000Z",
    endDate: "2026-12-05T19:30:00.000Z",
    timezone: "Europe/Madrid",
  };

  it("conserva la hora de inicio y de fin de la original y cambia el día", () => {
    expect(ruedaCloneDates(original, "2026-12-12")).toEqual({
      startDate: "2026-12-12T17:00:00.000Z",
      endDate: "2026-12-12T19:30:00.000Z",
    });
  });

  it("la hora es la de pared de la zona de la rueda: pasar a verano mueve el instante, no la hora", () => {
    // 18:00 de Madrid en verano (UTC+2) son las 16:00 UTC
    expect(ruedaCloneDates(original, "2027-06-12")).toEqual({
      startDate: "2027-06-12T16:00:00.000Z",
      endDate: "2027-06-12T18:30:00.000Z",
    });
  });

  it("en otra zona (Canarias) la hora de pared es la de Canarias", () => {
    const canarias = { ...original, timezone: "Atlantic/Canary", startDate: "2026-12-05T18:00:00.000Z", endDate: "2026-12-05T20:00:00.000Z" };
    expect(ruedaCloneDates(canarias, "2026-12-12")).toEqual({
      startDate: "2026-12-12T18:00:00.000Z",
      endDate: "2026-12-12T20:00:00.000Z",
    });
  });

  it("un día vacío o inválido no da fechas", () => {
    expect(ruedaCloneDates(original, "")).toBeNull();
    expect(ruedaCloneDates(original, "2026-13-45")).toBeNull();
  });
});
