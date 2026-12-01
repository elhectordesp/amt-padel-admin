/**
 * Lo propio de una rueda (americana o pozo) que no es de torneo: sus reglas y
 * lo que ofrece cada formato, las rondas que caben, el precio por jugador y las
 * fechas de una rueda copiada. El formulario del alta, en rueda-form.ts.
 */

import { eurosToCents, formatCents } from "@/lib/utils/booking-price";
import { tournamentTimeZone, zonedDateTimeToIso, zonedTime } from "@/lib/utils/time-zone";
import type { RuedaFormat, RuedaRanking, RuedaRoundsMode, RuedaScoring } from "@/types";

// ── Reglas ───────────────────────────────────────────────────────────────────
// Lo que el back admite (`ruedaConfigProblem`): el empate solo en la americana
// y la clasificación por pista final solo en el pozo (en el pozo hay que saber
// quién sube); el objetivo del marcador, de 1 a 99 y solo con puntos o juegos a N.

export const RUEDA_FORMAT_OPTIONS: { value: RuedaFormat; label: string; help: string }[] = [
  {
    value: "AMERICANA",
    label: "Americana",
    help:  "Cambian los rivales en cada ronda: todos contra todos, sin repetir rival mientras se pueda.",
  },
  {
    value: "POZO",
    label: "Pozo",
    help:  "Quien gana sube de pista y quien pierde baja: cada pareja acaba jugando con las de su nivel.",
  },
];

export const RUEDA_SCORING_OPTIONS: { value: RuedaScoring; label: string; help: string }[] = [
  { value: "TIMED_GAMES", label: "Juegos en el tiempo de la ronda", help: "Se juega mientras dura la ronda y se apuntan los juegos ganados." },
  { value: "POINTS_TO",   label: "A N puntos",                      help: "Gana quien llega antes al objetivo en puntos." },
  { value: "GAMES_TO",    label: "A N juegos",                      help: "Gana quien llega antes al objetivo en juegos." },
];

export const RUEDA_RANKING_OPTIONS: { value: RuedaRanking; label: string; help: string; formats: readonly RuedaFormat[] }[] = [
  { value: "SCORE",           label: "Por juegos o puntos", help: "Gana quien suma más; a igualdad, la diferencia.", formats: ["AMERICANA", "POZO"] },
  { value: "WINS_THEN_SCORE", label: "Por victorias",       help: "Primero las victorias, después los empates y, a igualdad, los juegos o puntos.", formats: ["AMERICANA", "POZO"] },
  { value: "FINAL_COURT",     label: "Por la pista final",  help: "Cuenta la pista en la que se acaba la última ronda completa.", formats: ["POZO"] },
];

export const RUEDA_ROUNDS_MODE_OPTIONS: { value: RuedaRoundsMode; label: string; help: string }[] = [
  { value: "AUTO",   label: "Automáticas", help: "AMT monta las rondas: en la americana, todas al empezar; en el pozo, cada una al cerrar la anterior." },
  { value: "MANUAL", label: "A mano",      help: "Pones tú las parejas de cada pista en cada ronda." },
];

/** Objetivo del marcador a puntos o a juegos: de 1 a 99. */
export const SCORING_TARGET_MIN = 1;
export const SCORING_TARGET_MAX = 99;

/** Las formas de clasificar que admite el formato: la pista final, solo el pozo. */
export function ruedaRankingOptions(format: RuedaFormat) {
  return RUEDA_RANKING_OPTIONS.filter((o) => o.formats.includes(format));
}

/** Si el formato admite el empate: solo la americana. */
export function ruedaAllowsDraw(format: RuedaFormat): boolean {
  return format === "AMERICANA";
}

/** Si el marcador pide un objetivo (N): con puntos o juegos a N, no con juegos por tiempo. */
export function ruedaScoringNeedsTarget(scoring: RuedaScoring): boolean {
  return scoring !== "TIMED_GAMES";
}

/**
 * Las reglas con lo que el formato no admite quitado: al pasar a pozo se va el
 * empate, y al pasar a americana se va la clasificación por pista final (vuelve
 * a la de siempre, por juegos o puntos).
 */
export function normalizeRuedaRules<T extends { format: RuedaFormat; allowDraw: boolean; ranking: RuedaRanking }>(rules: T): T {
  return {
    ...rules,
    allowDraw: ruedaAllowsDraw(rules.format) && rules.allowDraw,
    ranking: ruedaRankingOptions(rules.format).some((o) => o.value === rules.ranking) ? rules.ranking : "SCORE",
  };
}

/**
 * Las rondas que caben entre el inicio y el fin, con la fórmula del back
 * (`ruedaMaxRounds`): la duración de la ronda es los minutos por ronda.
 */
export function ruedaMaxRounds(startDate: Date, endDate: Date, roundMinutes: number): number {
  return Math.floor((endDate.getTime() - startDate.getTime()) / (roundMinutes * 60_000));
}

// ── Precio ───────────────────────────────────────────────────────────────────
// El back guarda el de una categoría en euros enteros POR PAREJA (`price`);
// una rueda se cobra por jugador, que paga la mitad. Por eso el precio por
// jugador va de 0,50 € en 0,50 €: el doble tiene que ser un entero.

/** Paso del precio por jugador, en céntimos: la mitad de un euro de pareja. */
export const PLAYER_PRICE_STEP_CENTS = 50;

/** El precio por jugador, en céntimos, de uno por pareja en euros enteros: la mitad. */
export function playerPriceCents(pairPrice: number): number {
  return pairPrice * PLAYER_PRICE_STEP_CENTS;
}

/** El precio por jugador para leer, de uno por pareja guardado: «7,50 €». */
export function formatPlayerPrice(pairPrice: number): string {
  return formatCents(playerPriceCents(pairPrice));
}

/** Lo que se escribe en el campo del precio por jugador («7,5»), de uno por pareja guardado. */
export function playerPriceText(pairPrice: number): string {
  return String(playerPriceCents(pairPrice) / 100);
}

/**
 * El precio por pareja, en euros enteros (lo que guarda el back), de lo escrito
 * como precio por jugador en euros («7», «7,5», «7.50»). Null si no es un
 * precio o no es múltiplo de 0,50 € (con 7,25 € por jugador, la pareja pagaría
 * 14,50 €, y el back no guarda céntimos).
 */
export function pairPriceFromPlayerText(text: string): number | null {
  const cents = eurosToCents(text);
  if (cents === null || cents % PLAYER_PRICE_STEP_CENTS !== 0) return null;
  return cents / PLAYER_PRICE_STEP_CENTS;
}

// ── Copiar una rueda ─────────────────────────────────────────────────────────

/**
 * Las fechas de una rueda copiada a otro día. Las de una rueda son instantes
 * (la primera ronda empieza a su hora de inicio), no días de calendario como
 * las de un torneo: la copia conserva la hora de inicio y de fin de la
 * original, en su zona, y cambia el día. Null si el día no es válido.
 */
export function ruedaCloneDates(
  original: { startDate: string; endDate: string; timezone?: string | null },
  day: string,
): { startDate: string; endDate: string } | null {
  const tz = tournamentTimeZone(original);
  const startDate = zonedDateTimeToIso(`${day}T${zonedTime(original.startDate, tz)}`, tz);
  const endDate = zonedDateTimeToIso(`${day}T${zonedTime(original.endDate, tz)}`, tz);
  return startDate && endDate ? { startDate, endDate } : null;
}
