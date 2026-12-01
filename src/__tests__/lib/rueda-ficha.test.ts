/**
 * Por qué las inscripciones de una rueda ya no cambian: el aviso dice lo que
 * toca según esté cancelada, terminada o empezada, y no sale mientras cambian.
 */
import { describe, it, expect } from "vitest";
import { ruedaDayText, ruedaFrozenNotice } from "../../../lib/utils/rueda-ficha";

describe("ruedaFrozenNotice", () => {
  it("mientras las inscripciones están abiertas no hay aviso", () => {
    expect(ruedaFrozenNotice("OPEN", "REGISTRATION")).toBeNull();
    expect(ruedaFrozenNotice("DRAFT", "REGISTRATION")).toBeNull();
  });

  it("empezada, lo dice", () => {
    expect(ruedaFrozenNotice("ONGOING", "RUEDA")).toBe(
      "La rueda ya ha empezado: las inscripciones no cambian. Los cobros se pueden hacer siempre.",
    );
    expect(ruedaFrozenNotice("SCHEDULED", "RUEDA")).toMatch(/^La rueda ya ha empezado/);
  });

  it("terminada, dice que ha terminado y no que ha empezado", () => {
    expect(ruedaFrozenNotice("FINISHED", "FINISHED")).toBe(
      "La rueda ha terminado: las inscripciones no cambian. Los cobros se pueden hacer siempre.",
    );
    // Sin empezar nunca (estado terminado, fase de inscripciones) también
    expect(ruedaFrozenNotice("FINISHED", "REGISTRATION")).toMatch(/^La rueda ha terminado/);
  });

  it("cancelada, dice que está cancelada, también si ya había empezado o no", () => {
    const text = "La rueda está cancelada: las inscripciones no cambian. Los cobros se pueden hacer siempre.";
    expect(ruedaFrozenNotice("CANCELLED", "REGISTRATION")).toBe(text);
    expect(ruedaFrozenNotice("CANCELLED", "RUEDA")).toBe(text);
    expect(ruedaFrozenNotice("CANCELLED", "FINISHED")).toBe(text);
  });
});

describe("ruedaDayText", () => {
  it("el día en la zona de la rueda, uno solo (no un rango «4 dic – 4 dic»)", () => {
    expect(ruedaDayText("2026-12-04T17:00:00.000Z", "Europe/Madrid")).toBe("4 dic 2026");
  });

  it("el día es el de la zona de la rueda, no el de UTC", () => {
    // 00:30 en Madrid del día 5 (invierno) = 23:30Z del 4: en Madrid es el 5, en Canarias (una hora menos) el 4
    expect(ruedaDayText("2026-12-04T23:30:00.000Z", "Europe/Madrid")).toBe("5 dic 2026");
    expect(ruedaDayText("2026-12-04T23:30:00.000Z", "Atlantic/Canary")).toBe("4 dic 2026");
  });
});
