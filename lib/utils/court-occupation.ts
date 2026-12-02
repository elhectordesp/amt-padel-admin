/**
 * Qué ocupa una pista además de las reservas (bloqueos del club, partidos de
 * torneo y ruedas): nombre, color y orden de cada tipo. Lo usan el calendario
 * (Día y Semana, con su leyenda) y el formulario de bloqueos.
 */

import type { CourtBlockKind, CourtOccupation, CourtOccupationKind } from "@/types";

export interface OccupationKindInfo<K extends CourtOccupationKind = CourtBlockKind> {
  value: K;
  label: string;
  /** Fondo y texto del bloque en el calendario. */
  className: string;
  /** Cuadradito de la leyenda. */
  swatch: string;
}

export const OCCUPATION_KINDS: OccupationKindInfo[] = [
  {
    value: "MAINTENANCE",
    label: "Mantenimiento",
    className: "bg-zinc-500/25 text-zinc-700 dark:text-zinc-300",
    swatch: "border-zinc-500/50 bg-zinc-500/25",
  },
  {
    value: "CLASS",
    label: "Clase",
    className: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
    swatch: "border-emerald-500/50 bg-emerald-500/20",
  },
  {
    value: "TOURNAMENT",
    label: "Torneo",
    className: "bg-violet-500/20 text-violet-700 dark:text-violet-300",
    swatch: "border-violet-500/50 bg-violet-500/20",
  },
  {
    value: "LEAGUE",
    label: "Liga",
    className: "bg-teal-500/20 text-teal-700 dark:text-teal-300",
    swatch: "border-teal-500/50 bg-teal-500/20",
  },
  {
    value: "EVENT",
    label: "Evento",
    className: "bg-pink-500/20 text-pink-700 dark:text-pink-300",
    swatch: "border-pink-500/50 bg-pink-500/20",
  },
  {
    value: "OTHER",
    label: "Otro",
    className: "bg-muted text-muted-foreground",
    swatch: "border-border bg-muted",
  },
];

/**
 * Una rueda no es un tipo de bloqueo (no sale en el formulario): ocupa sus pistas mientras dura.
 * Lima: el ámbar es el de una reserva abierta, y los demás tonos (azul, violeta, verde, turquesa,
 * rosa) ya los llevan las reservas y los otros tipos.
 */
const RUEDA_KIND: OccupationKindInfo<"RUEDA"> = {
  value: "RUEDA",
  label: "Rueda",
  className: "bg-lime-500/20 text-lime-700 dark:text-lime-300",
  swatch: "border-lime-500/50 bg-lime-500/20",
};

/** La leyenda del calendario: los tipos de bloqueo y, tras las ligas, las ruedas. */
export const OCCUPATION_LEGEND: OccupationKindInfo<CourtOccupationKind>[] = OCCUPATION_KINDS.flatMap(
  (k): OccupationKindInfo<CourtOccupationKind>[] => (k.value === "LEAGUE" ? [k, RUEDA_KIND] : [k]),
);

const BY_KIND = new Map(OCCUPATION_LEGEND.map((k) => [k.value, k]));

/** Un bloqueo sin tipo (de antes de que existiera) es «Otro». */
export function occupationKindInfo(kind: CourtOccupationKind | null | undefined): OccupationKindInfo<CourtOccupationKind> {
  return BY_KIND.get(kind ?? "OTHER") ?? BY_KIND.get("OTHER")!;
}

/**
 * El texto de una ocupación en el calendario: «Tipo · motivo». El motivo de una rueda
 * llega con la fase, que repite el tipo: «Nombre · Rueda» mientras ocupa su franja y
 * «Nombre · Ronda de rueda» en cada partido jugado de una terminada. Sale solo «Rueda · Nombre».
 */
export function occupationText(o: Pick<CourtOccupation, "kind" | "label">): string {
  const reason = o.kind === "RUEDA" ? o.label.replace(/ · (Rueda|Ronda de rueda)$/, "") : o.label;
  return `${occupationKindInfo(o.kind).label} · ${reason}`;
}

/** A dónde lleva en el calendario: un partido o una rueda, a su ficha; un bloqueo, a ningún sitio. */
export function occupationHref(o: Pick<CourtOccupation, "kind" | "source" | "tournamentId">): string | null {
  if (o.source !== "MATCH" || !o.tournamentId) return null;
  return `${o.kind === "RUEDA" ? "/ruedas" : "/torneos"}/${o.tournamentId}`;
}
