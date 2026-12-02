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
  occupationText,
} from "@/lib/utils/court-occupation";

describe("court-occupation", () => {
  it("una rueda es «Rueda», con su color", () => {
    const info = occupationKindInfo("RUEDA");
    expect(info.label).toBe("Rueda");
    expect(info.className).not.toBe(occupationKindInfo("OTHER").className);
  });

  it("el color de una rueda no es el de ningún otro tipo ni el ámbar de una reserva abierta", () => {
    const rueda = occupationKindInfo("RUEDA");
    for (const k of OCCUPATION_KINDS) {
      expect(rueda.className).not.toBe(k.className);
      expect(rueda.swatch).not.toBe(k.swatch);
    }
    expect(rueda.className + rueda.swatch).not.toMatch(/amber/);
  });

  it("el texto: «Tipo · motivo»; en una rueda el motivo no repite su fase", () => {
    expect(occupationText({ kind: "RUEDA", label: "Pozo QA viernes · Rueda" })).toBe("Rueda · Pozo QA viernes");
    // Terminada, el calendario pinta sus partidos jugados, con su fase
    expect(occupationText({ kind: "RUEDA", label: "Pozo QA viernes · Ronda de rueda" })).toBe("Rueda · Pozo QA viernes");
    // Sin la fase (si el back deja de mandarla), tal cual
    expect(occupationText({ kind: "RUEDA", label: "Pozo QA viernes" })).toBe("Rueda · Pozo QA viernes");
    // Un partido de torneo conserva su ronda; un bloqueo, su motivo
    expect(occupationText({ kind: "TOURNAMENT", label: "Open de Otoño · Cuartos" })).toBe("Torneo · Open de Otoño · Cuartos");
    expect(occupationText({ kind: "MAINTENANCE", label: "Cambio de césped" })).toBe("Mantenimiento · Cambio de césped");
    // El nombre de un torneo que acaba en «Rueda» no se toca
    expect(occupationText({ kind: "TOURNAMENT", label: "Gran Rueda · Final" })).toBe("Torneo · Gran Rueda · Final");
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
