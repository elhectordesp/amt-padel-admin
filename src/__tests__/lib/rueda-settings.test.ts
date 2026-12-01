/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Los ajustes de una rueda: lo que se puede cambiar antes y después de empezar
 * (B1 del contrato), el precio por jugador que se guarda por pareja (× 2) y
 * lo que se manda al guardar.
 */
import { describe, it, expect } from "vitest";
import {
  editableRuedaFields,
  ruedaSettingsChanges,
  ruedaSettingsForm,
  ruedaSettingsIssues,
  type RuedaSettingsForm,
} from "../../../lib/utils/rueda-settings";

const TZ = "Europe/Madrid";

// 18:00 a 20:00 en Madrid (invierno), rondas de 20 minutos
const tournament = (over: Record<string, unknown> = {}): any => ({
  id: "t1",
  name: "Pozo de los viernes",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: TZ,
  status: "OPEN",
  kind: "RUEDA",
  club: { id: "club-1", name: "Helike" },
  description: "Americana de los viernes",
  rules: null,
  prize: null,
  ruedaConfig: {
    format: "AMERICANA", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: true,
    ranking: "SCORE", roundsMode: "AUTO", courtIds: ["c1", "c2"],
  },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, price: 15 }],
  ...over,
});
const view = { roundMinutes: 20 };

const form = (over: Partial<RuedaSettingsForm> = {}): RuedaSettingsForm => ({ ...ruedaSettingsForm(tournament(), view, TZ)!, ...over });

describe("ruedaSettingsForm: de lo guardado al formulario", () => {
  it("el día y las horas, en la zona del torneo; las reglas y las plazas, tal cual", () => {
    expect(ruedaSettingsForm(tournament(), view, TZ)).toMatchObject({
      name: "Pozo de los viernes", clubId: "club-1", day: "2026-12-04", startTime: "18:00", endTime: "20:00",
      roundMinutes: "20", format: "AMERICANA", scoring: "GAMES_TO", scoringTarget: "6", allowDraw: true,
      ranking: "SCORE", roundsMode: "AUTO", totalSpots: "16", description: "Americana de los viernes", rules: "", prize: "",
    });
  });

  it("el precio es por jugador: el de la categoría (por pareja) entre dos", () => {
    expect(form().playerPrice).toBe("7.5");
    expect(ruedaSettingsForm(tournament({ categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, price: 14 }] }), view, TZ)!.playerPrice).toBe("7");
  });

  it("con juegos por tiempo no hay objetivo", () => {
    const t = tournament({ ruedaConfig: { ...tournament().ruedaConfig, scoring: "TIMED_GAMES", scoringTarget: null } });
    expect(ruedaSettingsForm(t, view, TZ)!.scoringTarget).toBe("");
  });

  it("sin reglas o sin categoría, no hay formulario", () => {
    expect(ruedaSettingsForm(tournament({ ruedaConfig: null }), view, TZ)).toBeNull();
    expect(ruedaSettingsForm(tournament({ categories: [] }), view, TZ)).toBeNull();
  });
});

describe("editableRuedaFields: qué se puede cambiar según la fase", () => {
  it("antes de empezar, todo menos el club, el género, el nivel y las pistas (que tienen su pestaña)", () => {
    const fields = editableRuedaFields("REGISTRATION", "AUTO");
    for (const f of ["name", "day", "startTime", "endTime", "roundMinutes", "format", "scoring", "scoringTarget", "allowDraw", "ranking", "roundsMode", "totalSpots", "playerPrice", "description", "rules", "prize"] as const) {
      expect(fields.has(f), f).toBe(true);
    }
    for (const f of ["clubId", "gender", "level", "courtIds"] as const) expect(fields.has(f), f).toBe(false);
  });

  it("empezada, solo el nombre, la descripción, las normas, los premios, el fin y pasar las rondas a mano", () => {
    expect([...editableRuedaFields("RUEDA", "AUTO")].sort())
      .toEqual(["description", "endTime", "name", "prize", "roundsMode", "rules"]);
  });

  it("con las rondas ya a mano no se ofrece cambiarlas: no se vuelve a automáticas", () => {
    expect(editableRuedaFields("RUEDA", "MANUAL").has("roundsMode")).toBe(false);
    expect(editableRuedaFields("FINISHED", "AUTO").has("format")).toBe(false);
  });
});

describe("ruedaSettingsChanges: lo que se manda al guardar", () => {
  it("sin tocar nada, nada", () => {
    expect(ruedaSettingsChanges(form(), form(), TZ, "REGISTRATION")).toEqual({ tournament: {}, category: {} });
  });

  it("solo lo que cambia: el nombre y las normas (vacías se quitan)", () => {
    const changes = ruedaSettingsChanges(form(), form({ name: "  Pozo del sábado ", description: "  " }), TZ, "REGISTRATION");
    expect(changes.tournament).toEqual({ name: "Pozo del sábado", description: null });
  });

  it("el precio por jugador se guarda por pareja, el doble, en euros enteros", () => {
    expect(ruedaSettingsChanges(form(), form({ playerPrice: "9" }), TZ, "REGISTRATION").category).toEqual({ price: 18 });
    expect(ruedaSettingsChanges(form(), form({ playerPrice: "7,50", totalSpots: "20" }), TZ, "REGISTRATION").category).toEqual({ totalSpots: 20 });
    expect(ruedaSettingsChanges(form(), form({ playerPrice: "0" }), TZ, "REGISTRATION").category).toEqual({ price: 0 });
  });

  it("el día, el inicio y el fin se mandan como instantes de la zona del torneo; la duración, en minutos", () => {
    const changes = ruedaSettingsChanges(form(), form({ day: "2026-12-11", startTime: "17:30", endTime: "20:30", roundMinutes: "30" }), TZ, "REGISTRATION");
    expect(changes.tournament).toEqual({
      startDate: "2026-12-11T16:30:00.000Z",
      endDate: "2026-12-11T19:30:00.000Z",
      matchDuration: 30,
    });
  });

  it("pasar a pozo quita el empate, y a juegos por tiempo quita el objetivo", () => {
    const changes = ruedaSettingsChanges(form(), form({ format: "POZO", scoring: "TIMED_GAMES", scoringTarget: "6", allowDraw: true }), TZ, "REGISTRATION");
    expect(changes.tournament.rueda).toEqual({ format: "POZO", scoring: "TIMED_GAMES", scoringTarget: null, allowDraw: false });
  });

  it("cambiar de formato y volver al de antes no manda nada", () => {
    expect(ruedaSettingsChanges(form(), form({ format: "AMERICANA", scoringTarget: "6" }), TZ, "REGISTRATION").tournament).toEqual({});
  });

  describe("con la rueda empezada", () => {
    it("lo que no se puede cambiar no se manda, aunque el formulario lo tenga distinto", () => {
      const changes = ruedaSettingsChanges(
        form(),
        form({ format: "POZO", scoring: "TIMED_GAMES", allowDraw: false, ranking: "WINS_THEN_SCORE", day: "2026-12-11", startTime: "17:00", roundMinutes: "30", totalSpots: "30", playerPrice: "12" }),
        TZ,
        "RUEDA",
      );
      expect(changes).toEqual({ tournament: {}, category: {} });
    });

    it("el nombre, la descripción, las normas, los premios y el fin sí", () => {
      const changes = ruedaSettingsChanges(
        form(),
        form({ name: "Pozo (final)", rules: "Se juega a 6", prize: "Una pala", endTime: "20:30" }),
        TZ,
        "RUEDA",
      );
      expect(changes.tournament).toEqual({
        name: "Pozo (final)", rules: "Se juega a 6", prize: "Una pala", endDate: "2026-12-04T19:30:00.000Z",
      });
    });

    it("las rondas pasan de automáticas a manuales, y solo eso de las reglas", () => {
      const changes = ruedaSettingsChanges(form(), form({ roundsMode: "MANUAL", format: "POZO" }), TZ, "RUEDA");
      expect(changes.tournament).toEqual({ rueda: { roundsMode: "MANUAL" } });
    });
  });
});

describe("ruedaSettingsIssues: qué falla", () => {
  it("las reglas del alta, solo de lo que se puede cambiar", () => {
    const issues = ruedaSettingsIssues(form({ name: "ab", playerPrice: "7,25", totalSpots: "2" }), TZ, "REGISTRATION", "AUTO", null);
    expect(Object.keys(issues).sort()).toEqual(["name", "playerPrice", "totalSpots"]);
    // Empezada, las plazas y el precio no se tocan: aunque estén mal, no se avisa
    expect(Object.keys(ruedaSettingsIssues(form({ name: "ab", playerPrice: "7,25", totalSpots: "2" }), TZ, "RUEDA", "AUTO", null))).toEqual(["name"]);
  });

  it("puntos o juegos a N piden el objetivo", () => {
    expect(ruedaSettingsIssues(form({ scoringTarget: "" }), TZ, "REGISTRATION", "AUTO", null).scoringTarget).toBeTruthy();
    expect(ruedaSettingsIssues(form({ scoring: "TIMED_GAMES", scoringTarget: "" }), TZ, "REGISTRATION", "AUTO", null).scoringTarget).toBeUndefined();
  });

  it("empezada, el fin no puede quedar antes de acabar la última ronda", () => {
    // La última ronda empieza a las 19:40 y dura 20 minutos: acaba a las 20:00
    const lastRoundEnd = new Date("2026-12-04T19:00:00.000Z");
    expect(ruedaSettingsIssues(form({ endTime: "19:30" }), TZ, "RUEDA", "AUTO", lastRoundEnd).endTime).toMatch(/última ronda \(20:00\)/);
    expect(ruedaSettingsIssues(form({ endTime: "20:00" }), TZ, "RUEDA", "AUTO", lastRoundEnd).endTime).toBeUndefined();
    expect(ruedaSettingsIssues(form({ endTime: "21:00" }), TZ, "RUEDA", "AUTO", lastRoundEnd).endTime).toBeUndefined();
  });

  it("los premios, como mucho 500 caracteres", () => {
    expect(ruedaSettingsIssues(form({ prize: "x".repeat(501) }), TZ, "REGISTRATION", "AUTO", null).prize).toBeTruthy();
  });
});
