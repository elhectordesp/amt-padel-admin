/**
 * Lo que la ficha de una rueda dice de ella en una línea: sus reglas y cuándo se
 * juega. Los textos de cada opción, en rueda.ts.
 */

import {
  RUEDA_FORMAT_OPTIONS,
  RUEDA_RANKING_OPTIONS,
  RUEDA_ROUNDS_MODE_OPTIONS,
} from "@/lib/utils/rueda";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import { capitalizeFirst, formatInTimeZone, tournamentTimeZone, zonedTime } from "@/lib/utils/time-zone";
import type { RuedaPhase, RuedaRules, TournamentKind, TournamentStatus } from "@/types";

/** Cómo se puntúa un partido: «A 6 juegos», «A 21 puntos» o «Juegos en el tiempo de la ronda». */
export function ruedaScoringText(rules: Pick<RuedaRules, "scoring" | "scoringTarget">): string {
  if (rules.scoring === "POINTS_TO") return `A ${rules.scoringTarget} puntos`;
  if (rules.scoring === "GAMES_TO") return `A ${rules.scoringTarget} juegos`;
  return "Juegos en el tiempo de la ronda";
}

/** El nombre del formato: «Americana» o «Pozo». */
export function ruedaFormatLabel(format: RuedaRules["format"]): string {
  return RUEDA_FORMAT_OPTIONS.find((o) => o.value === format)?.label ?? format;
}

/** Las reglas en una línea: «Pozo · A 6 juegos · Rondas automáticas · Clasificación por victorias». */
export function ruedaRulesSummary(rules: RuedaRules): string {
  const ranking = RUEDA_RANKING_OPTIONS.find((o) => o.value === rules.ranking)?.label ?? rules.ranking;
  const roundsMode = RUEDA_ROUNDS_MODE_OPTIONS.find((o) => o.value === rules.roundsMode)?.label ?? rules.roundsMode;
  return [
    ruedaFormatLabel(rules.format),
    ruedaScoringText(rules),
    rules.allowDraw ? "Con empates" : null,
    `Rondas ${roundsMode.toLowerCase()}`,
    `Clasificación ${ranking.toLowerCase()}`,
  ].filter(Boolean).join(" · ");
}

/**
 * Por qué las inscripciones de la rueda ya no cambian, según en qué punto está:
 * cancelada, terminada o ya empezada. Null mientras sí cambian. Los cobros se
 * pueden hacer siempre, salvo en una cancelada: sus inscripciones están anuladas
 * y lo que pagaron se ve en «Anuladas con cobro».
 */
export function ruedaFrozenNotice(status: TournamentStatus, phase: RuedaPhase): string | null {
  if (status === "CANCELLED") return "La rueda está cancelada: las inscripciones no cambian.";
  const why =
    status === "FINISHED" || phase === "FINISHED" ? "La rueda ha terminado"
    : phase !== "REGISTRATION" ? "La rueda ya ha empezado"
    : null;
  return why && `${why}: las inscripciones no cambian. Los cobros se pueden hacer siempre.`;
}

/** El día en que se juega, en la zona del torneo, para el listado: «4 dic 2026». Una rueda es de un solo día. */
export function ruedaDayText(startDate: string, timeZone: string): string {
  return formatInTimeZone(startDate, timeZone, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Las fechas de un torneo en un listado: una rueda es de un solo día («4 dic 2026», en su zona); un torneo
 * o una liga, un rango («10 abr – 12 abr 2026»).
 */
export function tournamentDatesText(
  t: { kind?: TournamentKind; startDate: string; endDate: string; timezone?: string | null },
): string {
  return t.kind === "RUEDA"
    ? ruedaDayText(t.startDate, tournamentTimeZone(t))
    : formatDateRange(t.startDate, t.endDate);
}

/** Cuándo se juega, en la zona del torneo: «Jueves, 4 de diciembre · 18:00 – 20:00». */
export function ruedaWhenText(startDate: string, endDate: string, timeZone: string): string {
  const day = capitalizeFirst(formatInTimeZone(startDate, timeZone, { weekday: "long", day: "numeric", month: "long" }));
  return `${day} · ${zonedTime(startDate, timeZone)} – ${zonedTime(endDate, timeZone)}`;
}
