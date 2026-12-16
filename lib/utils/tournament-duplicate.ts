/**
 * Las fechas al duplicar un torneo o una liga. El back (`duplicateTournament`)
 * calcula el inicio y el fin de la copia y rechaza con 400
 * TOURNAMENT_END_BEFORE_START si el fin queda antes del inicio, como al crear
 * y al editar. Aquí, la misma comprobación antes de enviar, con el mismo texto.
 */
import { addDaysToKey, dateOnlyKey } from "./time-zone";

/** El texto del 400 del back (`admin.service.ts`, duplicar, crear y editar). */
export const TOURNAMENT_END_BEFORE_START_MESSAGE = "La fecha de fin no puede ser anterior a la de inicio";

/** Sin fechas, el back desplaza la copia un año (365 días). */
export const DUPLICATE_DEFAULT_SHIFT_DAYS = 365;

/**
 * El día en que empieza la copia: el que se escribe o, sin él, el del original
 * desplazado un año. Cadena vacía si el original no tiene fecha válida.
 */
export function duplicateStartDay(original: { startDate: string }, startDate: string): string {
  if (startDate) return startDate;
  const key = dateOnlyKey(original.startDate);
  return key ? addDaysToKey(key, DUPLICATE_DEFAULT_SHIFT_DAYS) : "";
}

/**
 * Lo que impide duplicar con esas fechas, o null. Fin = inicio es un torneo de
 * un día. Con solo el fin, el inicio es el del original desplazado un año; con
 * solo el inicio, el fin es el del original desplazado lo mismo y no puede
 * quedar antes.
 */
export function duplicateDatesIssue(
  original: { startDate: string },
  startDate: string,
  endDate: string,
): string | null {
  if (!endDate) return null;
  const start = duplicateStartDay(original, startDate);
  return start && endDate < start ? TOURNAMENT_END_BEFORE_START_MESSAGE : null;
}
