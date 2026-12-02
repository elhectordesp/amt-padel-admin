/**
 * Textos del panel sin códigos internos (P3-11): estados de inscripción,
 * fases de categoría y entradas del historial.
 */
import { describe, it, expect } from "vitest";
import {
  auditActionText,
  auditResourceLabel,
  phaseLabel,
  playerGender,
  playerGenderLabel,
  registrationStatusLabel,
  trendLabel,
  tournamentStatusLabel,
} from "@/lib/constants";

describe("etiquetas de códigos del back", () => {
  it("estado de una inscripción", () => {
    expect(registrationStatusLabel("WAITLIST")).toBe("En espera");
    expect(registrationStatusLabel("CONFIRMED")).toBe("Confirmado");
    expect(registrationStatusLabel("RARO")).toBe("RARO");
  });

  it("estado de un torneo o de una rueda: la rueda, en femenino y con sus palabras", () => {
    // Torneos y ligas, los de siempre (también sin tipo)
    expect(tournamentStatusLabel("OPEN")).toBe("Abierto");
    expect(tournamentStatusLabel("DRAW", "TOURNAMENT")).toBe("Sorteo");
    expect(tournamentStatusLabel("SCHEDULED", "LEAGUE")).toBe("Programado");
    expect(tournamentStatusLabel("ONGOING", "TOURNAMENT")).toBe("En curso");
    expect(tournamentStatusLabel("FINISHED", "LEAGUE")).toBe("Finalizado");
    // La rueda: Empezada al darle a empezar (SCHEDULED) y En juego con la ronda en marcha (ONGOING)
    expect(tournamentStatusLabel("DRAFT", "RUEDA")).toBe("Borrador");
    expect(tournamentStatusLabel("OPEN", "RUEDA")).toBe("Abierta");
    expect(tournamentStatusLabel("SCHEDULED", "RUEDA")).toBe("Empezada");
    expect(tournamentStatusLabel("ONGOING", "RUEDA")).toBe("En juego");
    expect(tournamentStatusLabel("FINISHED", "RUEDA")).toBe("Terminada");
    expect(tournamentStatusLabel("CANCELLED", "RUEDA")).toBe("Cancelada");
    // Sin etiqueta propia (una rueda no se sortea), la de torneos
    expect(tournamentStatusLabel("DRAW", "RUEDA")).toBe("Sorteo");
  });

  it("fase de un partido o de una categoría: una sola tabla", () => {
    // Las de una categoría (salía «REGISTRATION» en el Cuadro)
    expect(phaseLabel("REGISTRATION")).toBe("Inscripciones");
    expect(phaseLabel("FINISHED")).toBe("Finalizada");
    expect(phaseLabel("CONSOLATION")).toBe("Consolación");
    // Las de un partido, también en minúsculas
    expect(phaseLabel("SF")).toBe("Semifinal");
    expect(phaseLabel("qf")).toBe("Cuartos");
    expect(phaseLabel("RARA")).toBe("RARA");
    expect(phaseLabel(null)).toBe("—");
  });

  it("tendencia de un jugador", () => {
    expect(trendLabel("up")).toBe("Subiendo");
    expect(trendLabel("down")).toBe("Bajando");
    expect(trendLabel("stable")).toBe("Estable");
    expect(trendLabel(undefined)).toBe("Estable");
  });

  it("género de un jugador: sin él en su ficha, «Sin género» (el back manda 'M' con hasGender false)", () => {
    expect(playerGender({ gender: "F", hasGender: true })).toBe("F");
    expect(playerGender({ gender: "M", hasGender: false })).toBeNull();
    // De un endpoint que no manda hasGender: su gender
    expect(playerGender({ gender: "M" })).toBe("M");
    expect(playerGenderLabel({ gender: "F", hasGender: true })).toBe("Fem.");
    expect(playerGenderLabel({ gender: "M", hasGender: true })).toBe("Masc.");
    expect(playerGenderLabel({ gender: "M", hasGender: false })).toBe("Sin género");
    // En largo (CSV, confirmaciones), igual: sin él, «Sin género», nunca «Masculino»
    expect(playerGenderLabel({ gender: "F", hasGender: true }, "full")).toBe("Femenino");
    expect(playerGenderLabel({ gender: "M" }, "full")).toBe("Masculino");
    expect(playerGenderLabel({ gender: "M", hasGender: false }, "full")).toBe("Sin género");
  });

  it("recurso del historial", () => {
    expect(auditResourceLabel("sponsor")).toBe("Patrocinador");
    expect(auditResourceLabel("registration")).toBe("Inscripción");
    expect(auditResourceLabel("otro")).toBe("otro");
  });

  it("acción del historial como frase sobre alguien", () => {
    expect(auditActionText({ action: "JUGADOR_EDITADO_POR_ADMIN", actionLabel: "editó al jugador" }, "Ana López"))
      .toBe("Editó al jugador Ana López");
    // Sin etiqueta propia (el back devuelve el código): legible, sin inventar frase
    expect(auditActionText({ action: "ACCION_NUEVA", actionLabel: "ACCION_NUEVA" }, "Ana")).toBe("ACCION NUEVA");
    expect(auditActionText({ action: "ACCION_NUEVA" }, "Ana")).toBe("ACCION NUEVA");
  });
});
