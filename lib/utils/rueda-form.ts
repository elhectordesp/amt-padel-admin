/**
 * El formulario de «Nueva rueda» (`/ruedas/nueva`): sus valores, lo que falla
 * en ellos (las reglas del back, con sus mismos mensajes cuando los da) y el
 * cuerpo que se manda a `POST /admin/tournaments`.
 */

import {
  SCORING_TARGET_MAX,
  SCORING_TARGET_MIN,
  pairPriceFromPlayerText,
  ruedaAllowsDraw,
  ruedaMaxRounds,
  ruedaScoringNeedsTarget,
} from "@/lib/utils/rueda";
import {
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  plainText,
  textTooLong,
  tooLongMessage,
} from "@/lib/utils/tournament-options";
import { zonedDateTimeToIso, zonedToDate } from "@/lib/utils/time-zone";
import type {
  CategoryGender,
  CategoryLevel,
  CreateTournamentPayload,
  RuedaFormat,
  RuedaRanking,
  RuedaRoundsMode,
  RuedaScoring,
} from "@/types";

/** Los minutos por ronda que admite el back (la duración de un partido). */
export const ROUND_MINUTES_MIN = 15;
export const ROUND_MINUTES_MAX = 180;

/** Jugadores de la rueda: dos parejas es lo mínimo para jugar una ronda. */
export const RUEDA_SPOTS_MIN = 4;
export const RUEDA_SPOTS_MAX = 128;

/** Lo que se escribe en cada campo: los números, como texto, hasta que se validan. */
export interface RuedaForm {
  name:          string;
  clubId:        string;
  /** «YYYY-MM-DD», en la zona del club. */
  day:           string;
  /** «HH:mm», en la zona del club. */
  startTime:     string;
  endTime:       string;
  roundMinutes:  string;
  /** Las pistas elegidas, en su orden (1 = la de arriba). */
  courtIds:      string[];
  format:        RuedaFormat;
  scoring:       RuedaScoring;
  scoringTarget: string;
  allowDraw:     boolean;
  ranking:       RuedaRanking;
  roundsMode:    RuedaRoundsMode;
  gender:        CategoryGender;
  level:         CategoryLevel;
  /** Plazas, en jugadores. */
  totalSpots:    string;
  /** En euros por jugador («7,5»). */
  playerPrice:   string;
  description:   string;
  rules:         string;
}

export const EMPTY_RUEDA_FORM: RuedaForm = {
  name:          "",
  clubId:        "",
  day:           "",
  startTime:     "18:00",
  endTime:       "20:00",
  roundMinutes:  "20",
  courtIds:      [],
  format:        "AMERICANA",
  scoring:       "TIMED_GAMES",
  scoringTarget: "",
  allowDraw:     false,
  ranking:       "SCORE",
  roundsMode:    "AUTO",
  gender:        "G",
  level:         "4a",
  totalSpots:    "16",
  playerPrice:   "",
  description:   "",
  rules:         "",
};

const TIME_RE = /^\d{2}:\d{2}$/;

/** Un entero escrito como texto; NaN si no lo es. */
const intOf = (text: string): number => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN);

/** El inicio y el fin de la rueda como instantes (hora de pared de la zona del club); null si falta o no vale algo. */
export function ruedaFormDates(
  form: Pick<RuedaForm, "day" | "startTime" | "endTime">,
  timeZone: string,
): { start: Date; end: Date } | null {
  if (!form.day || !TIME_RE.test(form.startTime) || !TIME_RE.test(form.endTime)) return null;
  const start = zonedToDate(`${form.day}T${form.startTime}`, timeZone);
  const end = zonedToDate(`${form.day}T${form.endTime}`, timeZone);
  return start && end ? { start, end } : null;
}

/**
 * Las rondas que caben con el horario y los minutos por ronda escritos, o null
 * si aún no se pueden calcular (falta el día, una hora o los minutos, o el fin
 * no es posterior al inicio).
 */
export function ruedaFormRounds(
  form: Pick<RuedaForm, "day" | "startTime" | "endTime" | "roundMinutes">,
  timeZone: string,
): number | null {
  const dates = ruedaFormDates(form, timeZone);
  const minutes = intOf(form.roundMinutes);
  if (!dates || dates.end <= dates.start) return null;
  if (!Number.isInteger(minutes) || minutes < ROUND_MINUTES_MIN || minutes > ROUND_MINUTES_MAX) return null;
  return ruedaMaxRounds(dates.start, dates.end, minutes);
}

/** Qué falla en el formulario, por campo (vacío si nada): las reglas del back. */
export function ruedaFormIssues(form: RuedaForm, timeZone: string): Partial<Record<keyof RuedaForm, string>> {
  const issues: Partial<Record<keyof RuedaForm, string>> = {};

  if (plainText(form.name).length < 3) issues.name = "Pon un nombre de al menos 3 letras";
  if (!form.clubId) issues.clubId = "Elige el club";

  if (!form.day) issues.day = "Elige el día";
  if (!TIME_RE.test(form.startTime)) issues.startTime = "Pon la hora de inicio";
  if (!TIME_RE.test(form.endTime)) issues.endTime = "Pon la hora de fin";
  const dates = ruedaFormDates(form, timeZone);
  if (dates && dates.end <= dates.start) {
    issues.endTime = "El fin tiene que ser posterior al inicio: una rueda se juega en un solo día";
  }

  const minutes = intOf(form.roundMinutes);
  if (!Number.isInteger(minutes) || minutes < ROUND_MINUTES_MIN || minutes > ROUND_MINUTES_MAX) {
    issues.roundMinutes = `Entre ${ROUND_MINUTES_MIN} y ${ROUND_MINUTES_MAX} minutos por ronda`;
  } else if (dates && dates.end > dates.start && ruedaMaxRounds(dates.start, dates.end, minutes) < 1) {
    issues.roundMinutes = "No cabe ninguna ronda: acorta la ronda o alarga el horario";
  }

  if (form.courtIds.length === 0) issues.courtIds = "Elige al menos una pista";

  if (ruedaScoringNeedsTarget(form.scoring)) {
    const target = intOf(form.scoringTarget);
    if (!Number.isInteger(target) || target < SCORING_TARGET_MIN || target > SCORING_TARGET_MAX) {
      issues.scoringTarget = `Pon el objetivo del marcador, de ${SCORING_TARGET_MIN} a ${SCORING_TARGET_MAX}`;
    }
  }

  const spots = intOf(form.totalSpots);
  if (!Number.isInteger(spots) || spots < RUEDA_SPOTS_MIN || spots > RUEDA_SPOTS_MAX) {
    issues.totalSpots = `Entre ${RUEDA_SPOTS_MIN} y ${RUEDA_SPOTS_MAX} jugadores`;
  }

  if (!form.playerPrice.trim()) {
    issues.playerPrice = "Pon el precio por jugador (0 si es gratis)";
  } else if (pairPriceFromPlayerText(form.playerPrice) === null) {
    issues.playerPrice = "El precio va de 0,50 € en 0,50 € (por ejemplo, 5 o 7,50)";
  }

  if (textTooLong(form.description, TOURNAMENT_DESCRIPTION_MAX)) {
    issues.description = tooLongMessage(TOURNAMENT_DESCRIPTION_MAX);
  }
  if (textTooLong(form.rules, TOURNAMENT_RULES_MAX)) {
    issues.rules = tooLongMessage(TOURNAMENT_RULES_MAX);
  }
  return issues;
}

/**
 * El cuerpo del alta. Solo vale con el formulario sin fallos (`ruedaFormIssues`):
 * lo que no se puede leer, no se manda. El precio por jugador se guarda por
 * pareja (× 2, en euros enteros) y las reglas que el formato no admite (el empate
 * en el pozo) salen quitadas.
 */
export function ruedaCreatePayload(form: RuedaForm, timeZone: string): CreateTournamentPayload {
  const dates = ruedaFormDates(form, timeZone);
  const pairPrice = pairPriceFromPlayerText(form.playerPrice);
  if (!dates || pairPrice === null) {
    throw new Error("El formulario de la rueda tiene fallos: no se puede crear");
  }
  const needsTarget = ruedaScoringNeedsTarget(form.scoring);
  return {
    name:          plainText(form.name),
    clubId:        form.clubId,
    kind:          "RUEDA",
    startDate:     zonedDateTimeToIso(`${form.day}T${form.startTime}`, timeZone)!,
    endDate:       zonedDateTimeToIso(`${form.day}T${form.endTime}`, timeZone)!,
    // Las fechas son horas de la zona del club: se manda la misma con la que se calcularon
    timezone:      timeZone,
    // Una rueda no puntúa en el circuito: el nivel del alta (obligatorio) es el más bajo
    tier:          "BRONZE",
    matchDuration: intOf(form.roundMinutes),
    description:   plainText(form.description) || undefined,
    rules:         plainText(form.rules) || undefined,
    categories: [{
      gender:     form.gender,
      level:      form.level,
      totalSpots: intOf(form.totalSpots),
      price:      pairPrice,
    }],
    rueda: {
      format:        form.format,
      scoring:       form.scoring,
      ...(needsTarget ? { scoringTarget: intOf(form.scoringTarget) } : {}),
      allowDraw:     ruedaAllowsDraw(form.format) && form.allowDraw,
      ranking:       form.ranking,
      roundsMode:    form.roundsMode,
      courtIds:      form.courtIds,
    },
  };
}

// ── Pistas ───────────────────────────────────────────────────────────────────

/**
 * Las pistas del club en el orden elegido: primero las de `order` que siguen
 * ahí y, detrás, las que no estaban (nuevas) en el orden del club. Sin `order`,
 * el del club.
 */
export function orderCourts<T extends { id: string }>(courts: readonly T[], order: readonly string[] | undefined): T[] {
  if (!order) return [...courts];
  const byId = new Map(courts.map((c) => [c.id, c]));
  const known = order.filter((id) => byId.has(id));
  const rest = courts.filter((c) => !known.includes(c.id));
  return [...known.map((id) => byId.get(id)!), ...rest];
}

/** El orden con la pista un puesto más arriba (-1) o más abajo (1); igual si no puede moverse. */
export function moveCourt(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
