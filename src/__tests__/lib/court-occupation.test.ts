/**
 * Lo que ocupa una pista en el calendario: una rueda tiene su nombre y color
 * (no es «Otro»), sale en la leyenda tras las ligas pero no en el formulario
 * de bloqueos (no se crea a mano), y su enlace lleva a su ficha de rueda.
 */
import { describe, it, expect } from "vitest";
import {
  OCCUPATION_KINDS,
  OCCUPATION_LEGEND,
  occupationHref,
  occupationKindInfo,
} from "@/lib/utils/court-occupation";

describe("court-occupation", () => {
  it("una rueda es «Rueda», con su color", () => {
    const info = occupationKindInfo("RUEDA");
    expect(info.label).toBe("Rueda");
    expect(info.className).not.toBe(occupationKindInfo("OTHER").className);
  });

  it("sale en la leyenda tras las ligas, pero no entre los tipos de bloqueo del formulario", () => {
    const legend = OCCUPATION_LEGEND.map((k) => k.value);
    expect(legend.indexOf("RUEDA")).toBe(legend.indexOf("LEAGUE") + 1);
    expect(OCCUPATION_KINDS.map((k) => k.value)).not.toContain("RUEDA");
    expect(legend.filter((v) => v !== "RUEDA")).toEqual(OCCUPATION_KINDS.map((k) => k.value));
  });

  it("un bloqueo sin tipo sigue siendo «Otro»", () => {
    expect(occupationKindInfo(undefined).label).toBe("Otro");
  });

  it("el enlace: una rueda a su ficha de rueda, un partido a la de torneos, un bloqueo a ninguna", () => {
    expect(occupationHref({ kind: "RUEDA", source: "MATCH", tournamentId: "r1" })).toBe("/ruedas/r1");
    expect(occupationHref({ kind: "TOURNAMENT", source: "MATCH", tournamentId: "t1" })).toBe("/torneos/t1");
    expect(occupationHref({ kind: "MAINTENANCE", source: "BLOCK" })).toBeNull();
    expect(occupationHref({ kind: "TOURNAMENT", source: "MATCH" })).toBeNull();
  });
});
