/**
 * La lógica de la pestaña Horarios de un torneo en A (R3 E3b): los partidos por
 * categoría y día en la zona del torneo, las filas del CSV del horario y las
 * parejas que se ofrecen al crear un partido.
 */
import { describe, it, expect } from "vitest";
import {
  NO_DATE_KEY,
  categoryNames,
  confirmedPairOptions,
  phaseRank,
  scheduleByCategory,
  scheduleCsvRows,
  scheduleFileName,
} from "@/lib/utils/tournament-schedule";
import { registrationFor } from "../golden/registration-money-rows";
import type { MatchResult, TournamentCategory } from "@/types";

const cat = (id: string, gender: string, level: string) => ({ id, gender, level }) as unknown as TournamentCategory;
const CATS = [cat("c-1", "M", "4a"), cat("c-2", "F", "3a"), cat("c-3", "M", "2a")];

function match(overrides: Partial<MatchResult>): MatchResult {
  return {
    id: "m",
    tournament: "t-1",
    categoryId: "c-1",
    phase: "GROUPS",
    date: null,
    court: null,
    team1: ["Ana", "Bea"],
    team2: ["Eva", "Fe"],
    isResult: false,
    status: "SCHEDULED",
    ...overrides,
  };
}

describe("phaseRank", () => {
  it("ordena Grupos → eliminatorias → Final → Consolación y deja una fase desconocida al final", () => {
    const phases = ["CONSOLATION", "FINAL", "GROUPS", "SF", "QF", "R16", "R32", "OTRA"];
    expect([...phases].sort((a, b) => phaseRank(a) - phaseRank(b))).toEqual([
      "GROUPS", "R32", "R16", "QF", "SF", "FINAL", "CONSOLATION", "OTRA",
    ]);
    expect(phaseRank(null)).toBe(99);
  });
});

describe("scheduleByCategory", () => {
  it("agrupa por categoría en el orden del torneo y omite las que no tienen partidos", () => {
    const groups = scheduleByCategory(
      [match({ id: "a", categoryId: "c-3" }), match({ id: "b", categoryId: "c-1" })],
      CATS,
      "Europe/Madrid",
    );
    expect(groups.map((g) => g.category.id)).toEqual(["c-1", "c-3"]);
    expect(groups.map((g) => g.total)).toEqual([1, 1]);
  });

  it("los días de menor a mayor y «sin fecha» al final, aunque lleguen mezclados", () => {
    const [group] = scheduleByCategory(
      [
        match({ id: "sin" }),
        match({ id: "d21", date: "2026-11-21T10:00:00.000Z" }),
        match({ id: "d20", date: "2026-11-20T10:00:00.000Z" }),
      ],
      CATS,
      "Europe/Madrid",
    );
    expect(group.days.map((d) => d.dayKey)).toEqual(["2026-11-20", "2026-11-21", NO_DATE_KEY]);
  });

  it("el día es el de la zona del torneo: las 23:30 UTC ya son el 21 en Madrid y aún el 20 en Canarias", () => {
    const m = match({ date: "2026-11-20T23:30:00.000Z" });
    expect(scheduleByCategory([m], CATS, "Europe/Madrid")[0].days[0].dayKey).toBe("2026-11-21");
    expect(scheduleByCategory([m], CATS, "Atlantic/Canary")[0].days[0].dayKey).toBe("2026-11-20");
  });

  it("dentro de un día, por fase y luego por hora", () => {
    const [group] = scheduleByCategory(
      [
        match({ id: "final", phase: "FINAL", date: "2026-11-20T09:00:00.000Z" }),
        match({ id: "g-tarde", phase: "GROUPS", date: "2026-11-20T11:00:00.000Z" }),
        match({ id: "g-pronto", phase: "GROUPS", date: "2026-11-20T08:00:00.000Z" }),
      ],
      CATS,
      "Europe/Madrid",
    );
    expect(group.days[0].matches.map((m) => m.id)).toEqual(["g-pronto", "g-tarde", "final"]);
  });

  it("cuenta por día los que están por jugar y los jugados", () => {
    const [group] = scheduleByCategory(
      [
        match({ id: "a", date: "2026-11-20T09:00:00.000Z", isResult: true }),
        match({ id: "b", date: "2026-11-20T10:00:00.000Z" }),
        match({ id: "c", date: "2026-11-20T11:00:00.000Z" }),
      ],
      CATS,
      "Europe/Madrid",
    );
    expect(group.days[0]).toMatchObject({ played: 1, toPlay: 2 });
  });
});

describe("scheduleCsvRows", () => {
  const names = categoryNames(CATS);

  it("solo los partidos con fecha, por hora, con la fecha y la hora de la zona del torneo", () => {
    const rows = scheduleCsvRows(
      [
        match({ id: "tarde", date: "2026-11-20T19:00:00.000Z", court: "Pista 2" }),
        match({ id: "sin" }),
        match({ id: "pronto", date: "2026-11-20T08:00:00.000Z", court: "Pista 1", phase: "SF", isResult: true }),
      ],
      "Europe/Madrid",
      names,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Fecha: "20/11/2026", Hora: "09:00", Pista: "Pista 1", Fase: "Semifinal", Estado: "Finalizado" });
    expect(rows[1]).toMatchObject({ Hora: "20:00", Pista: "Pista 2", Estado: "Pendiente" });
    // La misma hora en Canarias es una menos
    expect(scheduleCsvRows([match({ date: "2026-11-20T19:00:00.000Z" })], "Atlantic/Canary", names)[0].Hora).toBe("19:00");
  });

  it("separa las parejas con « / » y pone un guion si falta la pista o la categoría", () => {
    const [row] = scheduleCsvRows([match({ date: "2026-11-20T09:00:00.000Z", categoryId: undefined })], "Europe/Madrid", names);
    expect(row).toMatchObject({ "Equipo 1": "Ana / Bea", "Equipo 2": "Eva / Fe", Pista: "—", Categoría: "—" });
  });
});

describe("scheduleFileName", () => {
  it("minúsculas y guiones bajos; sin nombre, «horario»", () => {
    expect(scheduleFileName("Open Gran Canaria")).toBe("horario_open_gran_canaria");
    expect(scheduleFileName(undefined)).toBe("horario");
  });
});

describe("confirmedPairOptions", () => {
  const reg = (id: string, status: "CONFIRMED" | "PENDING", categoryId: string) => ({
    ...registrationFor({ status, paid: "none" }),
    id,
    categoryId,
  });

  it("solo las parejas confirmadas de esa categoría, con los dos nombres", () => {
    const options = confirmedPairOptions([reg("r-1", "CONFIRMED", "c-1"), reg("r-2", "PENDING", "c-1"), reg("r-3", "CONFIRMED", "c-2")], "c-1");
    expect(options).toEqual([{ userId: "u-ana", partnerId: "u-bea", label: "Ana López / Bea Ruiz" }]);
  });

  it("sin categoría, ninguna", () => {
    expect(confirmedPairOptions([reg("r-1", "CONFIRMED", "c-1")], undefined)).toEqual([]);
  });
});
