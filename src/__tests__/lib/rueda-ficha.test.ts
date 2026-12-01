/**
 * Por qué las inscripciones de una rueda ya no cambian: el aviso dice lo que
 * toca según esté cancelada, terminada o empezada, y no sale mientras cambian.
 */
import { describe, it, expect } from "vitest";
import { ruedaFrozenNotice } from "../../../lib/utils/rueda-ficha";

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
