/**
 * Los ajustes de una rueda (la pestaña «Ajustes» de su ficha): qué se puede
 * cambiar según la fase (B1 del contrato) y qué se manda al guardar. Los
 * valores y sus fallos son los del alta (rueda-form.ts); aquí, además, el
 * premio y lo que cambia con la rueda empezada.
 *
 * Antes de empezar (la categoría en REGISTRATION) se puede cambiar todo menos
 * el club, el género y el nivel (y las pistas, que se ordenan en su pestaña).
 * Después, solo el nombre, la descripción, las normas y los premios, la hora de
 * fin (si no queda antes de acabar la última ronda) y pasar las rondas de
 * automáticas a manuales; cualquier otro cambio lo rechaza el back con 409
 * RUEDA_ALREADY_STARTED, así que el panel ni lo ofrece.
 */

import { ruedaFormDates, ruedaFormIssues, type RuedaForm } from "@/lib/utils/rueda-form";
import { playerPriceText, pairPriceFromPlayerText, ruedaAllowsDraw, ruedaScoringNeedsTarget } from "@/lib/utils/rueda";
import { plainText, plainTextOrNull } from "@/lib/utils/tournament-options";
import { zonedDayKey, zonedTime, formatInTimeZone } from "@/lib/utils/time-zone";
import type { RuedaPhase, RuedaRoundsMode, RuedaView, Tournament } from "@/types";

/** El formulario de ajustes: el del alta y el premio. */
export interface RuedaSettingsForm extends RuedaForm {
  prize: string;
}

export type RuedaSettingsField = keyof RuedaSettingsForm;

/** Lo que se puede cambiar con la rueda sin empezar. */
const BEFORE_START: readonly RuedaSettingsField[] = [
  "name", "day", "startTime", "endTime", "roundMinutes",
  "format", "scoring", "scoringTarget", "allowDraw", "ranking", "roundsMode",
  "totalSpots", "playerPrice", "description", "rules", "prize",
];

/** Lo que se puede cambiar con la rueda empezada (o terminada). */
const AFTER_START: readonly RuedaSettingsField[] = ["name", "endTime", "description", "rules", "prize"];

/**
 * Los campos que se pueden cambiar en esa fase. Empezada, las rondas solo
 * pasan de automáticas a manuales (volver a automáticas no: la americana monta
 * todas sus rondas al empezar), así que el modo solo se ofrece si eran
 * automáticas.
 */
export function editableRuedaFields(phase: RuedaPhase, roundsMode: RuedaRoundsMode): ReadonlySet<RuedaSettingsField> {
  if (phase === "REGISTRATION") return new Set(BEFORE_START);
  return new Set<RuedaSettingsField>([...AFTER_START, ...(roundsMode === "AUTO" ? (["roundsMode"] as const) : [])]);
}

/** Los valores del formulario, de lo guardado de la rueda; null si falta algo (sin reglas o sin categoría). */
export function ruedaSettingsForm(tournament: Tournament, view: Pick<RuedaView, "roundMinutes">, timeZone: string): RuedaSettingsForm | null {
  const rules = tournament.ruedaConfig;
  const category = tournament.categories[0];
  if (!rules || !category) return null;
  return {
    name:          tournament.name,
    clubId:        tournament.club.id,
    day:           zonedDayKey(tournament.startDate, timeZone),
    startTime:     zonedTime(tournament.startDate, timeZone),
    endTime:       zonedTime(tournament.endDate, timeZone),
    roundMinutes:  String(view.roundMinutes),
    courtIds:      rules.courtIds,
    format:        rules.format,
    scoring:       rules.scoring,
    scoringTarget: rules.scoringTarget === null ? "" : String(rules.scoringTarget),
    allowDraw:     rules.allowDraw,
    ranking:       rules.ranking,
    roundsMode:    rules.roundsMode,
    gender:        category.gender,
    level:         category.level,
    totalSpots:    String(category.totalSpots),
    playerPrice:   playerPriceText(category.price ?? 0),
    description:   tournament.description ?? "",
    rules:         tournament.rules ?? "",
    prize:         tournament.prize ?? "",
  };
}

/** Las reglas que se mandan de un formulario: lo que el formato no admite, quitado, y el objetivo solo si el marcador lo pide. */
function rulesOf(form: RuedaSettingsForm) {
  const target = Number(form.scoringTarget.trim());
  return {
    format:        form.format,
    scoring:       form.scoring,
    scoringTarget: ruedaScoringNeedsTarget(form.scoring) && /^\d+$/.test(form.scoringTarget.trim()) ? target : null,
    allowDraw:     ruedaAllowsDraw(form.format) && form.allowDraw,
    ranking:       form.ranking,
    roundsMode:    form.roundsMode,
  };
}

/** Lo que cambia al guardar: el cuerpo de `PATCH /admin/tournaments/:id` y el de la categoría (plazas y precio). */
export interface RuedaSettingsChanges {
  tournament: Record<string, unknown>;
  category:   { totalSpots?: number; price?: number };
}

/**
 * Lo que hay que mandar para pasar de `initial` a `form`: solo lo que cambia y
 * se puede cambiar en esa fase (el back da por no cambiado un valor igual, pero
 * así el cuerpo dice qué se tocó). Las plazas son jugadores y el precio, por
 * jugador: se guarda por pareja (× 2, en euros enteros).
 */
export function ruedaSettingsChanges(
  initial: RuedaSettingsForm,
  form: RuedaSettingsForm,
  timeZone: string,
  phase: RuedaPhase,
): RuedaSettingsChanges {
  const editable = editableRuedaFields(phase, initial.roundsMode);
  // Lo que no se puede cambiar en esta fase se queda como estaba, se haya tocado o no: así el día
  // de una rueda empezada no arrastra su fin, ni el formato sus reglas
  const next = Object.fromEntries(
    (Object.keys(initial) as RuedaSettingsField[]).map((field) => [field, editable.has(field) ? form[field] : initial[field]]),
  ) as unknown as RuedaSettingsForm;
  const changed = (field: RuedaSettingsField) => next[field] !== initial[field];
  // Los textos se mandan sin los espacios de los bordes: dejarlos o quitarlos no es un cambio
  const textChanged = (field: "name" | "description" | "rules" | "prize") =>
    plainText(next[field]) !== plainText(initial[field]);
  const tournament: Record<string, unknown> = {};
  const category: RuedaSettingsChanges["category"] = {};

  if (textChanged("name")) tournament.name = plainText(next.name);
  if (textChanged("description")) tournament.description = plainTextOrNull(next.description);
  if (textChanged("rules")) tournament.rules = plainTextOrNull(next.rules);
  if (textChanged("prize")) tournament.prize = plainText(next.prize);

  const from = ruedaFormDates(initial, timeZone);
  const to = ruedaFormDates(next, timeZone);
  if (to && from) {
    if (to.start.getTime() !== from.start.getTime()) tournament.startDate = to.start.toISOString();
    if (to.end.getTime() !== from.end.getTime()) tournament.endDate = to.end.toISOString();
  }
  if (changed("roundMinutes")) tournament.matchDuration = Number(next.roundMinutes.trim());

  const before = rulesOf(initial);
  const after = rulesOf(next);
  const rules: Record<string, unknown> = {};
  for (const key of ["format", "scoring", "scoringTarget", "allowDraw", "ranking", "roundsMode"] as const) {
    if (after[key] !== before[key]) rules[key] = after[key];
  }
  if (Object.keys(rules).length > 0) tournament.rueda = rules;

  if (changed("totalSpots")) category.totalSpots = Number(next.totalSpots.trim());
  if (changed("playerPrice")) {
    const price = pairPriceFromPlayerText(next.playerPrice);
    if (price !== null && price !== pairPriceFromPlayerText(initial.playerPrice)) category.price = price;
  }
  return { tournament, category };
}

/**
 * Qué falla en el formulario, por campo, solo de lo que se puede cambiar: las
 * reglas del back (rueda-form.ts) y, con la rueda empezada, que el fin no quede
 * antes de acabar la última ronda (`lastRoundEnd`).
 */
export function ruedaSettingsIssues(
  form: RuedaSettingsForm,
  timeZone: string,
  phase: RuedaPhase,
  roundsMode: RuedaRoundsMode,
  lastRoundEnd: Date | null,
): Partial<Record<RuedaSettingsField, string>> {
  const editable = editableRuedaFields(phase, roundsMode);
  const all: Partial<Record<RuedaSettingsField, string>> = ruedaFormIssues(form, timeZone);
  // Empezada, la duración de la ronda no se toca: que no quepa ninguna ronda es del fin
  if (!editable.has("roundMinutes") && all.roundMinutes && !all.endTime) all.endTime = all.roundMinutes;
  const issues: Partial<Record<RuedaSettingsField, string>> = {};
  for (const [field, message] of Object.entries(all) as [RuedaSettingsField, string][]) {
    if (editable.has(field)) issues[field] = message;
  }
  if (plainText(form.prize).length > 500) issues.prize = "Como mucho 500 caracteres";
  if (phase !== "REGISTRATION" && lastRoundEnd && !issues.endTime) {
    const dates = ruedaFormDates(form, timeZone);
    if (dates && dates.end < lastRoundEnd) {
      issues.endTime = `No puede acabar antes de que termine la última ronda (${formatInTimeZone(lastRoundEnd, timeZone, { hour: "2-digit", minute: "2-digit" })})`;
    }
  }
  return issues;
}
