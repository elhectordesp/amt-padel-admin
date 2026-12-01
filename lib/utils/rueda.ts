/**
 * Lo propio de una rueda (americana o pozo) que no es de torneo: el precio por
 * jugador y las fechas de una rueda copiada. Las reglas, el alta y la vista de
 * la rueda, en este mismo fichero.
 */

import { eurosToCents, formatCents } from "@/lib/utils/booking-price";
import { tournamentTimeZone, zonedDateTimeToIso, zonedTime } from "@/lib/utils/time-zone";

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
