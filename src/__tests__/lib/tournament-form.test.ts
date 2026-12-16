/**
 * Lo que comparten el asistente de «Nuevo torneo» / «Nueva liga» y «Editar»
 * (`lib/tournament-form.ts`): los esquemas de cada paso y el cuerpo de la
 * petición de crear. Lo usan la pantalla de hoy y la del tema A: las dos
 * dicen lo mismo.
 */
import { describe, it, expect } from "vitest";
import type { z } from "zod";
import {
  buildTournamentCreatePayload,
  catSchema,
  configSchema,
  infoSchemaFor,
  scheduleSchema,
  type CatData,
  type ConfigData,
  type InfoData,
  type ScheduleData,
} from "@/lib/tournament-form";

/** Lo que dice el esquema de un valor: el mensaje y el sitio de cada fallo. */
function issuesOf(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

const INFO: InfoData = {
  name: "AMT Gold Madrid",
  clubId: "club-1",
  startDate: "2099-11-20",
  endDate: "2099-11-22",
};

const LEAGUE_INFO: InfoData = { ...INFO, name: "Liga de invierno", startDate: "2099-12-01", groupsEndDate: "2100-02-01", endDate: "2100-03-01" };

const CATEGORY: CatData["categories"][number] = {
  gender: "M",
  level: "4a",
  totalSpots: 16,
  price: 25,
  prizeChampion: "",
  prizeRunnerUp: "",
  prizeConsolation: "",
  hasConsolation: false,
};

const CONFIG: ConfigData = {
  tier: "SILVER",
  format: "eliminatoria",
  scoringFormat: "BEST_OF_3",
  scoringSystem: "AMT+ELO+SPA",
  matchDuration: 60,
  registrationDeadline: "2099-11-10T20:00",
  timezone: "Atlantic/Canary",
  hasShirts: true,
  useSeeding: false,
  requirePaymentToConfirm: false,
  participantsVisibility: "PUBLIC",
  showClubInsteadOfCourt: false,
  hideFromAppAfterDays: null,
};

const SCHEDULE: ScheduleData = {
  maxUnavailableTotalHours: 4,
  days: [
    { date: "2099-11-20", type: "AMBOS", isFinal: false, maxUnavailableSlots: 2, blocks: [{ start: "16:00", end: "21:00" }] },
    { date: "2099-11-21", type: "ELIMINATORIAS", isFinal: true, maxUnavailableSlots: 0, blocks: [{ start: "10:00", end: "14:00" }] },
  ],
};

describe("infoSchemaFor: el paso «Información»", () => {
  it("un torneo válido pasa; el fin puede ser el mismo día que el inicio (torneo de un día)", () => {
    expect(issuesOf(infoSchemaFor(false), INFO)).toEqual([]);
    expect(issuesOf(infoSchemaFor(false), { ...INFO, endDate: INFO.startDate })).toEqual([]);
  });

  it("el nombre pide al menos 3 letras y el club, un mensaje propio en español (no el de zod)", () => {
    const issues = issuesOf(infoSchemaFor(false), { ...INFO, name: "AB", clubId: undefined });
    expect(issues).toContainEqual({ path: "name", message: "Nombre requerido" });
    expect(issues).toContainEqual({ path: "clubId", message: "Club requerido" });
    expect(issues.some((i) => /Invalid input/.test(i.message))).toBe(false);
  });

  it("un fin anterior al inicio falla en el fin", () => {
    expect(issuesOf(infoSchemaFor(false), { ...INFO, endDate: "2099-11-19" })).toEqual([
      { path: "endDate", message: "La fecha de fin debe ser igual o posterior al inicio" },
    ]);
  });

  it("la descripción y las normas tienen un máximo", () => {
    const issues = issuesOf(infoSchemaFor(false), { ...INFO, description: "a".repeat(5001), rules: "b".repeat(10001) });
    expect(issues.map((i) => i.path).sort()).toEqual(["description", "rules"]);
    expect(issues.every((i) => /^Máximo/.test(i.message))).toBe(true);
    // Los espacios de los bordes no cuentan: no se mandan
    expect(issuesOf(infoSchemaFor(false), { ...INFO, description: `  ${"a".repeat(5000)}  ` })).toEqual([]);
  });

  it("un torneo no pide el fin de grupos", () => {
    expect(issuesOf(infoSchemaFor(false), { ...INFO, groupsEndDate: undefined })).toEqual([]);
  });

  describe("liga", () => {
    it("la liga válida pasa, con el fin de grupos igual al fin de la liga", () => {
      expect(issuesOf(infoSchemaFor(true), LEAGUE_INFO)).toEqual([]);
      expect(issuesOf(infoSchemaFor(true), { ...LEAGUE_INFO, groupsEndDate: LEAGUE_INFO.endDate })).toEqual([]);
    });

    it("el fin de grupos es obligatorio", () => {
      expect(issuesOf(infoSchemaFor(true), { ...LEAGUE_INFO, groupsEndDate: undefined })).toEqual([
        { path: "groupsEndDate", message: "Indica el fin de la fase de grupos" },
      ]);
    });

    it("tiene que ser posterior al inicio y no posterior al fin de la liga", () => {
      const expected = [
        { path: "groupsEndDate", message: "Debe ser posterior al inicio y no posterior al fin de la liga" },
      ];
      expect(issuesOf(infoSchemaFor(true), { ...LEAGUE_INFO, groupsEndDate: LEAGUE_INFO.startDate })).toEqual(expected);
      expect(issuesOf(infoSchemaFor(true), { ...LEAGUE_INFO, groupsEndDate: "2100-03-02" })).toEqual(expected);
    });
  });
});

describe("catSchema: el paso «Categorías»", () => {
  it("una categoría válida pasa", () => {
    expect(issuesOf(catSchema, { categories: [CATEGORY] })).toEqual([]);
  });

  it("al menos una categoría", () => {
    expect(issuesOf(catSchema, { categories: [] })).toEqual([{ path: "categories", message: "Añade al menos una categoría" }]);
  });

  it("las plazas, de 4 a 128 y enteras; sin número, su mensaje", () => {
    const spots = (totalSpots: number) => issuesOf(catSchema, { categories: [{ ...CATEGORY, totalSpots }] });
    expect(spots(3)).toEqual([{ path: "categories.0.totalSpots", message: "Mínimo 4 plazas" }]);
    expect(spots(129)).toEqual([{ path: "categories.0.totalSpots", message: "Máximo 128 plazas" }]);
    expect(spots(4)).toEqual([]);
    expect(spots(128)).toEqual([]);
    expect(spots(10.5)).toEqual([{ path: "categories.0.totalSpots", message: "Las plazas son un número entero" }]);
    // Un campo vacío llega como NaN
    expect(spots(NaN)).toEqual([{ path: "categories.0.totalSpots", message: "Pon el número de plazas" }]);
  });

  it("el precio, en euros enteros y sin negativos (0 es gratis)", () => {
    const price = (value: number) => issuesOf(catSchema, { categories: [{ ...CATEGORY, price: value }] });
    expect(price(0)).toEqual([]);
    expect(price(-1)).toEqual([{ path: "categories.0.price", message: "El precio no puede ser negativo" }]);
    expect(price(12.5)).toEqual([{ path: "categories.0.price", message: "El precio va en euros, sin céntimos" }]);
    expect(price(NaN)).toEqual([{ path: "categories.0.price", message: "Pon el precio (0 si es gratis)" }]);
  });

  it("acepta los cinco géneros y rechaza uno desconocido", () => {
    for (const gender of ["M", "F", "MX", "G", "J"]) {
      expect(issuesOf(catSchema, { categories: [{ ...CATEGORY, gender }] })).toEqual([]);
    }
    expect(issuesOf(catSchema, { categories: [{ ...CATEGORY, gender: "X" }] })).not.toEqual([]);
  });
});

describe("configSchema: el paso «Configuración»", () => {
  it("una configuración válida pasa", () => {
    expect(issuesOf(configSchema, CONFIG)).toEqual([]);
  });

  it("el nivel del circuito es uno de los cuatro", () => {
    for (const tier of ["BRONZE", "SILVER", "GOLD", "PLATINUM"]) expect(issuesOf(configSchema, { ...CONFIG, tier })).toEqual([]);
    expect(issuesOf(configSchema, { ...CONFIG, tier: "OPEN" })).not.toEqual([]);
  });

  it("el cierre de inscripciones es obligatorio", () => {
    expect(issuesOf(configSchema, { ...CONFIG, registrationDeadline: "" })).toEqual([
      { path: "registrationDeadline", message: "La fecha de cierre de inscripciones es obligatoria" },
    ]);
  });

  it("la duración del partido, de 10 a 180 minutos", () => {
    expect(issuesOf(configSchema, { ...CONFIG, matchDuration: 10 })).toEqual([]);
    expect(issuesOf(configSchema, { ...CONFIG, matchDuration: 180 })).toEqual([]);
    expect(issuesOf(configSchema, { ...CONFIG, matchDuration: 9 })).not.toEqual([]);
    expect(issuesOf(configSchema, { ...CONFIG, matchDuration: 181 })).not.toEqual([]);
  });

  it("el formato de partido tiene que ser uno de los que existen", () => {
    expect(issuesOf(configSchema, { ...CONFIG, scoringFormat: "ONE_SET" })).toEqual([]);
    expect(issuesOf(configSchema, { ...CONFIG, scoringFormat: "BEST_OF_9" })).toEqual([
      { path: "scoringFormat", message: "Elige el formato de partido" },
    ]);
  });

  it("quitarlo de la app: nunca (null) o de 0 a 365 días", () => {
    const hide = (hideFromAppAfterDays: number | null) => issuesOf(configSchema, { ...CONFIG, hideFromAppAfterDays });
    expect(hide(null)).toEqual([]);
    expect(hide(0)).toEqual([]);
    expect(hide(365)).toEqual([]);
    expect(hide(366)).toEqual([{ path: "hideFromAppAfterDays", message: "Entre 0 y 365 días" }]);
    expect(hide(-1)).toEqual([{ path: "hideFromAppAfterDays", message: "Entre 0 y 365 días" }]);
    expect(hide(1.5)).toEqual([{ path: "hideFromAppAfterDays", message: "Entre 0 y 365 días" }]);
    // El campo de los días vacío llega como NaN
    expect(hide(NaN)).toEqual([{ path: "hideFromAppAfterDays", message: "Entre 0 y 365 días" }]);
  });
});

describe("scheduleSchema: el paso «Horarios»", () => {
  it("las jornadas válidas pasan", () => {
    expect(issuesOf(scheduleSchema, SCHEDULE)).toEqual([]);
  });

  it("sin tipo, ni franjas, ni tope: el tipo es «Grupos + Eliminatorias» y los topes, 0", () => {
    const parsed = scheduleSchema.parse({ days: [{ date: "2099-11-20", blocks: [{ start: "16:00", end: "21:00" }] }] });
    expect(parsed.maxUnavailableTotalHours).toBe(0);
    expect(parsed.days[0]).toMatchObject({ type: "AMBOS", isFinal: false, maxUnavailableSlots: 0 });
  });

  it("al menos una jornada, y cada una con al menos un tramo", () => {
    expect(issuesOf(scheduleSchema, { days: [] })).toEqual([{ path: "days", message: "Añade al menos una jornada" }]);
    expect(issuesOf(scheduleSchema, { days: [{ ...SCHEDULE.days[0], blocks: [] }] })).toEqual([
      { path: "days.0.blocks", message: "Añade al menos un bloque horario" },
    ]);
  });

  it("las horas se escriben HH:MM y el fin es posterior al inicio", () => {
    const blocks = (b: { start: string; end: string }[]) => issuesOf(scheduleSchema, { days: [{ ...SCHEDULE.days[0], blocks: b }] });
    expect(blocks([{ start: "0900", end: "14:00" }])).toEqual([{ path: "days.0.blocks.0.start", message: "Formato HH:MM" }]);
    expect(blocks([{ start: "16:00", end: "16:00" }])).toEqual([
      { path: "days.0.blocks.0.end", message: "La hora fin debe ser posterior a la hora inicio" },
    ]);
    expect(blocks([{ start: "21:00", end: "16:00" }])).toEqual([
      { path: "days.0.blocks.0.end", message: "La hora fin debe ser posterior a la hora inicio" },
    ]);
  });

  it("un tramo que pisa a otro se marca aunque no sea el de justo antes (09-14, 10-11 y 12-13); tocarse no es pisarse", () => {
    const blocks = (b: { start: string; end: string }[]) => issuesOf(scheduleSchema, { days: [{ ...SCHEDULE.days[0], blocks: b }] });
    expect(
      blocks([
        { start: "09:00", end: "14:00" },
        { start: "10:00", end: "11:00" },
        { start: "12:00", end: "13:00" },
      ]),
    ).toEqual([
      { path: "days.0.blocks.1.start", message: "Este bloque se solapa con otro de la misma jornada" },
      { path: "days.0.blocks.2.start", message: "Este bloque se solapa con otro de la misma jornada" },
    ]);
    expect(
      blocks([
        { start: "09:00", end: "10:00" },
        { start: "10:00", end: "11:00" },
      ]),
    ).toEqual([]);
  });

  it("las franjas «no puedo» son enteras y sin negativos", () => {
    const slots = (maxUnavailableSlots: number) =>
      issuesOf(scheduleSchema, { days: [{ ...SCHEDULE.days[0], maxUnavailableSlots }] });
    expect(slots(0)).toEqual([]);
    expect(slots(3)).toEqual([]);
    expect(slots(-1)).not.toEqual([]);
    expect(slots(1.5)).not.toEqual([]);
  });
});

describe("buildTournamentCreatePayload: lo que se manda al crear", () => {
  const tournament = (over: Partial<Parameters<typeof buildTournamentCreatePayload>[0]> = {}) =>
    buildTournamentCreatePayload({
      league: false,
      info: INFO,
      categories: { categories: [CATEGORY] },
      config: CONFIG,
      schedule: SCHEDULE,
      leagueDays: [],
      ...over,
    });

  it("torneo: sin tipo ni fin de grupos, el formato elegido y el cierre como instante en la zona del torneo", () => {
    const payload = tournament();
    expect(payload).toMatchObject({
      name: "AMT Gold Madrid",
      clubId: "club-1",
      startDate: "2099-11-20",
      endDate: "2099-11-22",
      tier: "SILVER",
      format: "eliminatoria",
      scoringSystem: "AMT+ELO+SPA",
      matchDuration: 60,
      // Las 20:00 de Canarias en noviembre son las 20:00 UTC
      registrationDeadline: "2099-11-10T20:00:00.000Z",
      timezone: "Atlantic/Canary",
      hasShirts: true,
      useSeeding: false,
      requirePaymentToConfirm: false,
      participantsVisibility: "PUBLIC",
      showClubInsteadOfCourt: false,
      hideFromAppAfterDays: null,
      maxUnavailableTotalHours: 4,
    });
    expect(payload.kind).toBeUndefined();
    expect(payload.groupsEndDate).toBeUndefined();
  });

  it("torneo: una jornada por fecha, con su tipo, si es de finales, sus franjas y sus tramos", () => {
    expect(tournament().schedule).toEqual([
      { date: "2099-11-20", type: "AMBOS", isFinal: false, maxUnavailableSlots: 2, blocks: [{ start: "16:00", end: "21:00" }] },
      { date: "2099-11-21", type: "ELIMINATORIAS", isFinal: true, maxUnavailableSlots: 0, blocks: [{ start: "10:00", end: "14:00" }] },
    ]);
  });

  it("el cierre se escribe en la zona del torneo: en verano, Canarias va una hora por detrás de Madrid", () => {
    const summer = (timezone: string) =>
      tournament({ config: { ...CONFIG, registrationDeadline: "2099-07-10T20:00", timezone } }).registrationDeadline;
    expect(summer("Atlantic/Canary")).toBe("2099-07-10T19:00:00.000Z");
    expect(summer("Europe/Madrid")).toBe("2099-07-10T18:00:00.000Z");
  });

  it("los textos sin contenido y el banner vacío no se mandan; los escritos, sin los espacios de los bordes", () => {
    const empty = tournament({ info: { ...INFO, imageUrl: "  ", description: "   ", rules: "" } });
    expect(empty.imageUrl).toBeUndefined();
    expect(empty.description).toBeUndefined();
    expect(empty.rules).toBeUndefined();

    const filled = tournament({
      info: { ...INFO, imageUrl: "https://cdn.example/banner.png", description: "  Open de otoño \n", rules: " Puntualidad " },
    });
    expect(filled.imageUrl).toBe("https://cdn.example/banner.png");
    expect(filled.description).toBe("Open de otoño");
    expect(filled.rules).toBe("Puntualidad");
  });

  it("las categorías llevan el formato de partido del paso 3 y los premios que hay; la consolación solo si se marca", () => {
    const { categories } = tournament({
      config: { ...CONFIG, scoringFormat: "ONE_SET" },
      categories: {
        categories: [
          { ...CATEGORY, gender: "J", level: "iniciacion", totalSpots: 8, price: 0 },
          { ...CATEGORY, prizeChampion: "Pala", prizeRunnerUp: "150€", prizeConsolation: "Material", hasConsolation: true },
          { ...CATEGORY, prizeConsolation: "Material olvidado", hasConsolation: false },
        ],
      },
    });
    expect(categories).toEqual([
      {
        gender: "J", level: "iniciacion", totalSpots: 8, price: 0, scoringFormat: "ONE_SET",
        prizeChampion: undefined, prizeRunnerUp: undefined, prizeConsolation: undefined, hasConsolation: false,
      },
      {
        gender: "M", level: "4a", totalSpots: 16, price: 25, scoringFormat: "ONE_SET",
        prizeChampion: "Pala", prizeRunnerUp: "150€", prizeConsolation: "Material", hasConsolation: true,
      },
      {
        gender: "M", level: "4a", totalSpots: 16, price: 25, scoringFormat: "ONE_SET",
        prizeChampion: undefined, prizeRunnerUp: undefined, prizeConsolation: undefined, hasConsolation: false,
      },
    ]);
  });

  it("sin jornadas ni tope, el tope es 0", () => {
    const payload = tournament({ schedule: null });
    expect(payload.maxUnavailableTotalHours).toBe(0);
    expect(payload.schedule).toBeUndefined();
  });

  describe("liga", () => {
    const league = (over: Partial<Parameters<typeof buildTournamentCreatePayload>[0]> = {}) =>
      buildTournamentCreatePayload({
        league: true,
        info: LEAGUE_INFO,
        categories: { categories: [CATEGORY] },
        config: { ...CONFIG, format: "round-robin" },
        schedule: { maxUnavailableTotalHours: 3, days: [] },
        leagueDays: [
          { weekday: 4, maxUnavailableSlots: 1, blocks: [{ start: "18:00", end: "21:00" }] },
          { weekday: 1, maxUnavailableSlots: 0, blocks: [{ start: "16:00", end: "21:00" }] },
        ],
        ...over,
      });

    it("lleva su tipo y el fin de la fase de grupos", () => {
      expect(league()).toMatchObject({
        kind: "LEAGUE",
        groupsEndDate: "2100-02-01",
        startDate: "2099-12-01",
        endDate: "2100-03-01",
      });
    });

    it("el formato es siempre grupos + fase final, aunque el del club sea otro", () => {
      expect(league().format).toBe("grupos+eliminatoria");
    });

    it("los días de juego son los de la semana, de lunes a domingo y sin fecha", () => {
      const { schedule } = league();
      expect(schedule).toEqual([
        { weekday: 1, maxUnavailableSlots: 0, blocks: [{ start: "16:00", end: "21:00" }] },
        { weekday: 4, maxUnavailableSlots: 1, blocks: [{ start: "18:00", end: "21:00" }] },
      ]);
      expect(schedule!.every((d) => !("date" in d))).toBe(true);
    });

    it("el tope de franjas «no puedo» en total sale del paso de horarios", () => {
      expect(league().maxUnavailableTotalHours).toBe(3);
    });
  });
});
