import { categoryLabel } from "@/lib/category-gender";
import { phaseLabel } from "@/lib/constants";
import { hasDate, isMatchFinished } from "@/lib/utils/match-status";
import { groupByPair } from "@/lib/utils/registration-pairs";
import { formatInTimeZone, zonedDayKey } from "@/lib/utils/time-zone";
import type { AdminRegistration, MatchResult, TournamentCategory } from "@/types";

/**
 * La lógica de la pestaña Horarios de un torneo en A (R3 E3b): cómo se agrupan
 * los partidos para la lista, el CSV del horario y las parejas que se ofrecen
 * al crear o cambiar un partido. Sin pantalla. La ficha de hoy (`torneos/[id]`)
 * tiene su copia hasta R5.
 */

/** La clave de «sin fecha» en los días de la lista. */
export const NO_DATE_KEY = "sin-fecha";

const PHASE_ORDER: Record<string, number> = {
  GROUPS: 0,
  R32: 1,
  R16: 2,
  QF: 3,
  SF: 4,
  FINAL: 5,
  CONSOLATION: 6,
};

/** El orden de las fases en un día: Grupos → … → Final → Consolación (una desconocida, al final). */
export const phaseRank = (phase?: string | null): number => PHASE_ORDER[phase ?? ""] ?? 99;

export interface ScheduleListDay {
  /** `YYYY-MM-DD` en la zona del torneo, o `NO_DATE_KEY`. */
  dayKey: string;
  /** Por fase y, dentro de ella, por hora. */
  matches: MatchResult[];
  /** Los que aún no tienen resultado. */
  toPlay: number;
  /** Los que ya lo tienen. */
  played: number;
}

export interface ScheduleListCategory {
  category: TournamentCategory;
  days: ScheduleListDay[];
  /** Todos los partidos de la categoría. */
  total: number;
}

const byPhaseThenTime = (a: MatchResult, b: MatchResult) =>
  phaseRank(a.phase) - phaseRank(b.phase) ||
  (a.date ? new Date(a.date).getTime() : 0) - (b.date ? new Date(b.date).getTime() : 0);

/**
 * Los partidos por categoría (en el orden del torneo; sin partidos, no sale) y,
 * dentro, por día de la zona del torneo: los días con fecha de menor a mayor y,
 * al final, «sin fecha». El día es el de la zona, no el de UTC (uno de las
 * 00:00-02:00 salía en el día anterior).
 */
export function scheduleByCategory(
  matches: readonly MatchResult[],
  categories: readonly TournamentCategory[],
  timeZone: string,
): ScheduleListCategory[] {
  return categories.flatMap((category) => {
    const own = matches.filter((m) => m.categoryId === category.id);
    if (own.length === 0) return [];

    const byDay = new Map<string, MatchResult[]>();
    for (const m of own) {
      const key = m.date ? zonedDayKey(m.date, timeZone) : NO_DATE_KEY;
      byDay.set(key, [...(byDay.get(key) ?? []), m]);
    }
    const keys = [...byDay.keys()].sort((a, b) =>
      a === NO_DATE_KEY ? 1 : b === NO_DATE_KEY ? -1 : a.localeCompare(b),
    );
    const days = keys.map((dayKey) => {
      const dayMatches = [...(byDay.get(dayKey) ?? [])].sort(byPhaseThenTime);
      const played = dayMatches.filter((m) => m.isResult).length;
      return { dayKey, matches: dayMatches, toPlay: dayMatches.length - played, played };
    });
    return [{ category, days, total: own.length }];
  });
}

/** Las filas del CSV del horario: los partidos con fecha, por hora. */
export function scheduleCsvRows(
  matches: readonly MatchResult[],
  timeZone: string,
  categoryNames: Record<string, string>,
): Record<string, string>[] {
  return matches
    .filter(hasDate)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map((m) => ({
      Fecha: formatInTimeZone(m.date, timeZone, { day: "2-digit", month: "2-digit", year: "numeric" }),
      Hora: formatInTimeZone(m.date, timeZone, { hour: "2-digit", minute: "2-digit" }),
      Pista: m.court ?? "—",
      Categoría: categoryNames[m.categoryId ?? ""] ?? "—",
      Fase: phaseLabel(m.phase),
      "Equipo 1": m.team1.join(" / "),
      "Equipo 2": m.team2.join(" / "),
      Estado: isMatchFinished(m) ? "Finalizado" : "Pendiente",
    }));
}

/** El nombre del fichero del CSV: `horario_open_castellón`. */
export function scheduleFileName(tournamentName?: string | null): string {
  return tournamentName ? `horario_${tournamentName.replace(/\s+/g, "_").toLowerCase()}` : "horario";
}

/** Los nombres de las categorías por id (para el CSV y el informe). */
export function categoryNames(categories: readonly TournamentCategory[]): Record<string, string> {
  return Object.fromEntries(categories.map((c) => [c.id, categoryLabel(c)]));
}

/** Una pareja que se puede poner en un partido (la de las inscripciones confirmadas de la categoría). */
export interface SchedulePairOption {
  userId: string;
  partnerId: string | null;
  label: string;
}

/** Las parejas confirmadas de una categoría, para crear un partido o cambiar sus parejas. */
export function confirmedPairOptions(
  registrations: readonly AdminRegistration[],
  categoryId: string | undefined,
): SchedulePairOption[] {
  return groupByPair(registrations.filter((r) => r.categoryId === categoryId && r.status === "CONFIRMED")).map((p) => ({
    userId: p.primary.userId,
    partnerId: p.primary.partnerId ?? null,
    label: p.primary.partner ? `${p.primary.user.name} / ${p.primary.partner.name}` : p.primary.user.name,
  }));
}
