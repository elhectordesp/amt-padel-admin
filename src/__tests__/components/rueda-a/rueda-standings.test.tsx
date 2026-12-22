/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * La clasificación de la ficha de una rueda en A (R3 E5, trasladado de
 * `rueda-standings.test.tsx` con sus mismos casos): posición, pareja, jugados,
 * ganados, empatados (solo si se admiten), a favor, en contra, diferencia y la
 * pista final (solo en el pozo).
 */
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { RuedaStandings } from "@/components/admin/rueda-a/rueda-standings";
import { renderA } from "../inscripciones-a/render-a";

const pair = (id: string, a: string, b: string): any => ({
  registrationId: id, status: "CONFIRMED", solo: false, players: [{ id: `${id}-1`, name: a }, { id: `${id}-2`, name: b }],
});
const standing = (id: string, position: number | null, over: Record<string, unknown> = {}): any => ({
  registrationId: id, position, played: 3, wins: 2, draws: 0, losses: 1, scoreFor: 14, scoreAgainst: 10, diff: 4, finalCourt: null, ...over,
});

const view = (over: Record<string, unknown> = {}): any => ({
  config: { format: "AMERICANA", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: false, ranking: "WINS_THEN_SCORE", roundsMode: "AUTO" },
  phase: "RUEDA", roundMinutes: 20, maxRounds: 4,
  courts: [
    { courtId: "c1", name: "Central", position: 1, active: true },
    { courtId: "c2", name: "Lateral", position: 2, active: true },
  ],
  pairs: [pair("ra", "Ana López", "Bea Ruiz"), pair("rb", "Carlos Gil", "Diana Soto"), pair("rc", "Elena Mora", "Fran Pérez")],
  rounds: [], queue: [],
  standings: [
    standing("rb", 1, { wins: 3, losses: 0, played: 3, diff: 9 }),
    standing("ra", 2, { diff: 0, scoreFor: 12, scoreAgainst: 12 }),
    standing("rc", 2, { diff: -3, scoreFor: 9, scoreAgainst: 12 }),
  ],
  start: { canStart: false, blockers: [] },
  ...over,
});

const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
// La pareja es la cabecera de su fila (`rowheader`) en la tabla de A: se leen todas las celdas, en su orden
const rows = () => screen.getAllByRole("row").slice(1).map((r) => Array.from(r.querySelectorAll("th, td")).map((c) => c.textContent));

describe("RuedaStandings", () => {
  it("americana sin empates: sin columna de empatados ni de pista final", () => {
    renderA(<RuedaStandings view={view()} />);
    expect(headers()).toEqual(["Pos.", "Pareja", "Jug.", "Gan.", "A favor", "En contra", "Dif."]);
    expect(screen.getByText("Por victorias: Primero las victorias, después los empates y, a igualdad, los juegos o puntos.")).toBeInTheDocument();
  });

  it("las filas, en el orden del back, con el puesto compartido (1-2-2) y la diferencia con su signo", () => {
    renderA(<RuedaStandings view={view()} />);
    expect(rows()).toEqual([
      ["1", "Carlos Gil / Diana Soto", "3", "3", "14", "10", "+9"],
      ["2", "Ana López / Bea Ruiz", "3", "2", "12", "12", "0"],
      ["2", "Elena Mora / Fran Pérez", "3", "2", "9", "12", "-3"],
    ]);
  });

  it("con empates admitidos sale la columna de empatados", () => {
    const v = view({
      config: { ...view().config, allowDraw: true },
      standings: [standing("ra", 1, { wins: 1, draws: 2, losses: 0 })],
    });
    renderA(<RuedaStandings view={v} />);
    expect(headers()).toEqual(["Pos.", "Pareja", "Jug.", "Gan.", "Emp.", "A favor", "En contra", "Dif."]);
    expect(rows()[0]).toEqual(["1", "Ana López / Bea Ruiz", "3", "1", "2", "14", "10", "+4"]);
  });

  it("en el pozo sale la pista final, con su nombre, y un guion si descansa o espera", () => {
    const v = view({
      config: { ...view().config, format: "POZO", ranking: "FINAL_COURT" },
      standings: [
        standing("ra", 1, { finalCourt: 1 }),
        standing("rb", 2, { finalCourt: 2 }),
        standing("rc", 3, { finalCourt: null }),
      ],
    });
    renderA(<RuedaStandings view={v} />);
    expect(headers()).toEqual(["Pos.", "Pareja", "Jug.", "Gan.", "A favor", "En contra", "Dif.", "Pista final"]);
    expect(rows().map((r) => r[7])).toEqual(["Central", "Lateral", "–"]);
    expect(screen.getByText(/Por la pista final: Cuenta la pista/)).toBeInTheDocument();
  });

  it("el pozo no tiene empates (son de la americana), y su pista final sale con cualquier forma de clasificar", () => {
    const v = view({ config: { ...view().config, format: "POZO", ranking: "SCORE" }, standings: [standing("ra", 1, { finalCourt: 2 })] });
    renderA(<RuedaStandings view={v} />);
    expect(headers()).not.toContain("Emp.");
    expect(headers()).toContain("Pista final");
  });

  it("sin ningún partido terminado, la posición es un guion", () => {
    renderA(<RuedaStandings view={view({ standings: [standing("ra", null, { played: 0, wins: 0, losses: 0, scoreFor: 0, scoreAgainst: 0, diff: 0 })] })} />);
    expect(rows()[0]).toEqual(["–", "Ana López / Bea Ruiz", "0", "0", "0", "0", "0"]);
  });

  it("antes de empezar, dice cuándo aparece", () => {
    renderA(<RuedaStandings view={view({ phase: "REGISTRATION", standings: [] })} />);
    expect(screen.getByRole("heading", { name: "Aún no hay clasificación" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
