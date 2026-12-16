/**
 * Lo que comparten los formularios de torneos y ligas: el asistente de «Nuevo
 * torneo» / «Nueva liga» y «Editar». Aquí viven los esquemas `zod`, las
 * constantes y el cuerpo de la petición de crear, para que la pantalla de hoy
 * y la del tema A digan lo mismo (R3 E4: movido sin cambiar de
 * `torneos/nuevo/page.tsx` y `torneos/[id]/editar/page.tsx`).
 */
import { z } from "zod";
import { CATEGORY_GENDERS } from "@/lib/category-gender";
import { isScoringFormat } from "@/lib/scoring-format";
import { leagueDaysPayload, type LeagueDayForm } from "@/lib/utils/league-days";
import { registrationDeadlineIssue } from "@/lib/utils/registration-deadline";
import { overlappingBlocks } from "@/lib/utils/schedule-windows";
import { zonedDateTimeToIso } from "@/lib/utils/time-zone";
import {
  HIDE_FROM_APP_MAX_DAYS,
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  plainText,
  textTooLong,
  tooLongMessage,
} from "@/lib/utils/tournament-options";
import type { CategoryLevel, CreateTournamentPayload, ScoringFormat } from "@/types";

// ── Asistente de crear ──────────────────────────────────────────────────────

export const infoSchema = z.object({
  name:      z.string().min(3, "Nombre requerido"),
  // El club se elige en un desplegable que empieza sin valor: sin el mensaje
  // propio, zod daba el suyo en inglés («Invalid input: expected string…»)
  clubId:    z.string({ error: "Club requerido" }).min(1, "Club requerido"),
  startDate: z.string().min(1, "Fecha de inicio requerida"),
  endDate:   z.string().min(1, "Fecha de fin requerida"),
  // Fin de la fase de grupos: solo se pide en una liga (infoSchemaFor)
  groupsEndDate: z.string().optional(),
  prize:       z.string().optional(),
  imageUrl:    z.string().nullable().optional(),
  // Texto plano; se manda sin los espacios de los bordes
  description: z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_DESCRIPTION_MAX), tooLongMessage(TOURNAMENT_DESCRIPTION_MAX)),
  rules:       z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_RULES_MAX), tooLongMessage(TOURNAMENT_RULES_MAX)),
}).refine(
  (d) => !d.startDate || !d.endDate || d.endDate >= d.startDate,
  { message: "La fecha de fin debe ser igual o posterior al inicio", path: ["endDate"] },
);

// En una liga, el fin de la fase de grupos es obligatorio, posterior al inicio y
// no posterior al fin (la regla del back)
export const infoSchemaFor = (league: boolean) => infoSchema
  .refine((d) => !league || !!d.groupsEndDate, { message: "Indica el fin de la fase de grupos", path: ["groupsEndDate"] })
  .refine(
    (d) => !league || !d.groupsEndDate || !d.startDate || !d.endDate || (d.groupsEndDate > d.startDate && d.groupsEndDate <= d.endDate),
    { message: "Debe ser posterior al inicio y no posterior al fin de la liga", path: ["groupsEndDate"] },
  );

export const catSchema = z.object({
  categories: z.array(z.object({
    gender:            z.enum(CATEGORY_GENDERS),
    level:             z.string().min(1),
    // Enteros: el back los guarda así y rechaza los decimales al crear
    totalSpots:        z.number({ error: "Pon el número de plazas" }).int("Las plazas son un número entero").min(4, "Mínimo 4 plazas").max(128, "Máximo 128 plazas"),
    price:             z.number({ error: "Pon el precio (0 si es gratis)" }).int("El precio va en euros, sin céntimos").min(0, "El precio no puede ser negativo"),
    prizeChampion:     z.string().optional(),
    prizeRunnerUp:     z.string().optional(),
    prizeConsolation:  z.string().optional(),
    hasConsolation:    z.boolean().optional(),
  })).min(1, "Añade al menos una categoría"),
});

export const HIDE_DAYS_MESSAGE = `Entre 0 y ${HIDE_FROM_APP_MAX_DAYS} días`;

export const configSchema = z.object({
  tier:                z.enum(["BRONZE", "SILVER", "GOLD", "PLATINUM"]),
  format:              z.string().min(1),
  // Cómo se juega cada partido: se manda en todas las categorías
  scoringFormat:       z.custom<ScoringFormat>(isScoringFormat, "Elige el formato de partido"),
  scoringSystem:       z.string().min(1),
  matchDuration:       z.number().int().min(10).max(180),
  registrationDeadline:z.string().min(1, "La fecha de cierre de inscripciones es obligatoria"),
  // Zona de las horas del torneo; por defecto, la de su club
  timezone:            z.string().min(1),
  hasShirts:           z.boolean(),
  useSeeding:          z.boolean(),
  requirePaymentToConfirm: z.boolean(),
  participantsVisibility: z.enum(["PUBLIC", "REGISTERED_ONLY", "HIDDEN_UNTIL_START"]),
  showClubInsteadOfCourt: z.boolean(),
  // null: no se quita nunca del listado de la app
  hideFromAppAfterDays: z.number({ error: HIDE_DAYS_MESSAGE }).int(HIDE_DAYS_MESSAGE).min(0, HIDE_DAYS_MESSAGE).max(HIDE_FROM_APP_MAX_DAYS, HIDE_DAYS_MESSAGE).nullable(),
});

export const DAY_TYPE_OPTIONS = [
  { value: "AMBOS",         label: "Grupos + Eliminatorias", labelShort: "Ambos" },
  { value: "GRUPOS",        label: "Solo grupos",            labelShort: "Grupos" },
  { value: "ELIMINATORIAS", label: "Solo eliminatorias",     labelShort: "Elim." },
] as const;

const TIME_RE = /^\d{2}:\d{2}$/;

export const scheduleSchema = z.object({
  maxUnavailableTotalHours: z.number().int().min(0).default(0),
  days: z.array(z.object({
    date:                z.string().min(1, "La fecha de la jornada es obligatoria"),
    type:                z.enum(["GRUPOS", "ELIMINATORIAS", "AMBOS"]).default("AMBOS"),
    isFinal:             z.boolean().default(false),
    maxUnavailableSlots: z.number().int().min(0).default(0),
    blocks: z.array(z.object({
      start: z.string().regex(TIME_RE, "Formato HH:MM"),
      end:   z.string().regex(TIME_RE, "Formato HH:MM"),
    }))
      .min(1, "Añade al menos un bloque horario")
      .superRefine((blocks, ctx) => {
        // 1) end > start per block
        blocks.forEach((b, i) => {
          if (b.start && b.end && b.start >= b.end) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [i, "end"],
              message: "La hora fin debe ser posterior a la hora inicio",
            });
          }
        });
        // 2) no overlap between blocks of the same day: la misma regla que
        // «Editar jornadas». Comparar cada tramo solo con el anterior dejaba
        // pasar 09-14, 10-11 y 12-13 (el de 12-13 pisa el de 09-14)
        for (const i of overlappingBlocks(blocks)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [i, "start"],
            message: "Este bloque se solapa con otro de la misma jornada",
          });
        }
      }),
  })).min(1, "Añade al menos una jornada"),
});

export type InfoData     = z.infer<typeof infoSchema>;
export type CatData      = z.infer<typeof catSchema>;
export type ConfigData   = z.infer<typeof configSchema>;
export type ScheduleData = z.infer<typeof scheduleSchema>;

export const LEVELS: { value: CategoryLevel; label: string }[] = [
  { value: "1a", label: "1ª" }, { value: "2a", label: "2ª" },
  { value: "3a", label: "3ª" }, { value: "4a", label: "4ª" },
  { value: "5a", label: "5ª" }, { value: "6a", label: "6ª" },
  { value: "iniciacion", label: "Iniciación" },
];

/** El formato de toda liga: fase de grupos (la liga) y fase final. */
export const LEAGUE_FORMAT = "grupos+eliminatoria";

export const FORMAT_LABEL: Record<string, string> = {
  "eliminatoria":        "Eliminatoria + Consolación",
  "grupos+eliminatoria": "Grupos + Eliminatoria",
  "round-robin":         "Round Robin",
  "cuadro":              "Cuadro",
};

export const SCORING_LABEL: Record<string, string> = {
  "AMT+ELO+SPA": "Puntos AMT + ELO + SPA",
  "AMT":         "Solo Puntos AMT",
  "ELO":         "Solo ELO",
};

export const WIZARD_STEPS = [
  { num: 1, label: "Información"  },
  { num: 2, label: "Categorías"   },
  { num: 3, label: "Configuración"},
  { num: 4, label: "Horarios"     },
  { num: 5, label: "Confirmación" },
];

/** Lo que reúne el asistente al llegar a la confirmación. */
export interface TournamentCreateInput {
  league:       boolean;
  info:         InfoData;
  categories:   CatData;
  config:       ConfigData;
  /** Las jornadas de un torneo (una por fecha); en una liga, solo su tope total. */
  schedule:     ScheduleData | null;
  /** Los días de juego de una liga (semana). */
  leagueDays:   readonly LeagueDayForm[];
}

/**
 * El cuerpo de «crear torneo» o «crear liga» (lo que el asistente manda al
 * terminar). Los textos sin contenido no se mandan; el cierre de inscripciones
 * va como instante, escrito en la zona del torneo.
 */
export function buildTournamentCreatePayload({
  league, info, categories, config, schedule, leagueDays,
}: TournamentCreateInput): CreateTournamentPayload {
  return {
    ...info,
    // Una liga lleva su tipo y el fin de los grupos; un torneo, ninguno de los dos
    kind:          league ? "LEAGUE" : undefined,
    groupsEndDate: league ? info.groupsEndDate : undefined,
    // Sanitiza imageUrl: backend valida con @IsUrl() y "" lo rechaza.
    // Si no hay banner, omitimos el campo del payload.
    imageUrl: info.imageUrl?.trim() ? info.imageUrl : undefined,
    // Sin texto, no se mandan (el torneo nace sin ellos)
    description: plainText(info.description) || undefined,
    rules:       plainText(info.rules) || undefined,
    tier:        config.tier,
    format:      league ? LEAGUE_FORMAT : config.format,
    scoringSystem: config.scoringSystem,
    matchDuration: config.matchDuration,
    // Como instante: lo escrito es hora de la zona del torneo (sin zona, un
    // back anterior lo leía en la hora del servidor, UTC en producción)
    registrationDeadline: zonedDateTimeToIso(config.registrationDeadline, config.timezone),
    timezone:    config.timezone,
    hasShirts:   config.hasShirts,
    useSeeding:  config.useSeeding,
    requirePaymentToConfirm: config.requirePaymentToConfirm,
    participantsVisibility:  config.participantsVisibility,
    showClubInsteadOfCourt:  config.showClubInsteadOfCourt,
    hideFromAppAfterDays:    config.hideFromAppAfterDays,
    categories: categories.categories.map((c) => ({
      gender:          c.gender,
      level:           c.level  as CategoryLevel,
      totalSpots:      c.totalSpots,
      price:           c.price,
      // El del paso 3, para todas las categorías (cada una se puede cambiar después en la ficha)
      scoringFormat:   config.scoringFormat,
      prizeChampion:   c.prizeChampion   || undefined,
      prizeRunnerUp:   c.prizeRunnerUp   || undefined,
      prizeConsolation:c.hasConsolation ? (c.prizeConsolation || undefined) : undefined,
      hasConsolation:  c.hasConsolation  ?? false,
    })),
    maxUnavailableTotalHours: schedule?.maxUnavailableTotalHours ?? 0,
    // Una liga, un día por día de la semana (sin fecha); un torneo, uno por fecha
    schedule: league
      ? leagueDaysPayload(leagueDays)
      : schedule?.days.map((d) => ({
          date:                d.date,
          type:                d.type,
          isFinal:             d.isFinal,
          maxUnavailableSlots: d.maxUnavailableSlots,
          blocks:              d.blocks,
        })),
  };
}

// ── Editar ──────────────────────────────────────────────────────────────────

/** Lo que tenía el torneo al abrir el formulario (para saber qué se ha tocado). */
export interface TournamentEditOriginal {
  registrationDeadline: string;
  startDate:            string;
  timezone:             string;
}

export const makeTournamentEditSchema = (original: { current: TournamentEditOriginal | null }) => z.object({
  name:                 z.string().min(3, "Nombre requerido"),
  clubId:               z.string().min(1, "Club requerido"),
  imageUrl:             z.string().nullable().optional(),
  startDate:            z.string().min(1, "Fecha de inicio requerida"),
  endDate:              z.string().min(1, "Fecha de fin requerida"),
  // Solo en una liga (el formulario de un torneo no lo trae): fin de la fase de grupos
  groupsEndDate:        z.string().optional(),
  prize:                z.string().optional(),
  tier:                 z.enum(["BRONZE", "SILVER", "GOLD", "PLATINUM"]),
  format:               z.string().optional(),
  scoringSystem:        z.string().optional(),
  matchDuration:             z.number().optional(),
  elimMatchDuration:         z.number().min(15).max(180).nullable().optional(),
  maxMatchesPerPlayerPerDay: z.number().min(1).max(10).nullable().optional(),
  maxUnavailableTotalHours:  z.number().min(0).optional(),
  hasShirts:                 z.boolean().optional(),
  useSeeding:                z.boolean().optional(),
  requirePaymentToConfirm:   z.boolean().optional(),
  registrationDeadline:      z.string().optional(),
  timezone:                  z.string().min(1),
  status:               z.enum(["DRAFT", "OPEN", "DRAW", "SCHEDULED", "ONGOING", "FINISHED", "CANCELLED"]),
  // Texto plano; se manda sin los espacios de los bordes, y vacío lo quita
  description:               z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_DESCRIPTION_MAX), tooLongMessage(TOURNAMENT_DESCRIPTION_MAX)),
  rules:                     z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_RULES_MAX), tooLongMessage(TOURNAMENT_RULES_MAX)),
  participantsVisibility:    z.enum(["PUBLIC", "REGISTERED_ONLY", "HIDDEN_UNTIL_START"]),
  showClubInsteadOfCourt:    z.boolean(),
  // null: no se quita nunca del listado de la app
  hideFromAppAfterDays:      z.number({ error: HIDE_DAYS_MESSAGE }).int(HIDE_DAYS_MESSAGE).min(0, HIDE_DAYS_MESSAGE).max(HIDE_FROM_APP_MAX_DAYS, HIDE_DAYS_MESSAGE).nullable(),
}).superRefine((data, ctx) => {
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "La fecha de fin no puede ser anterior a la de inicio" });
  }
  // Liga: obligatorio, posterior al inicio y no posterior al fin (como el back)
  if (data.groupsEndDate !== undefined) {
    if (!data.groupsEndDate) {
      ctx.addIssue({ code: "custom", path: ["groupsEndDate"], message: "Indica el fin de la fase de grupos" });
    } else if (data.startDate && data.endDate && (data.groupsEndDate <= data.startDate || data.groupsEndDate > data.endDate)) {
      ctx.addIssue({ code: "custom", path: ["groupsEndDate"], message: "Debe ser posterior al inicio y no posterior al fin de la liga" });
    }
  }
  // La regla del asistente y del back, en la zona del torneo y sin exigir que
  // sea futuro (un torneo pasado se tiene que poder guardar). Solo si cambia
  // el cierre o el inicio, como el back: un cierre guardado con la regla de
  // antes (que dejaba las 00:00-02:00 del día de inicio) no impide guardar lo
  // demás. Cambiar la zona no cuenta: el cierre conserva su hora del reloj
  const o = original.current;
  const touched =
    !o ||
    data.registrationDeadline !== o.registrationDeadline ||
    data.startDate !== o.startDate;
  const issue = data.registrationDeadline && touched
    ? registrationDeadlineIssue(data.registrationDeadline, data.startDate, { timeZone: data.timezone })
    : null;
  if (issue) ctx.addIssue({ code: "custom", path: ["registrationDeadline"], message: issue });
});

export type TournamentEditFormData = z.infer<ReturnType<typeof makeTournamentEditSchema>>;
