import { describe, it, expect } from "vitest";
import {
  formatPlayerPrice,
  pairPriceFromPlayerText,
  playerPriceCents,
  playerPriceText,
  ruedaCloneDates,
} from "@/lib/utils/rueda";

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
