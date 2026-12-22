import type { TabItem } from "@/components/ui/tabs";
import type { Tournament } from "@/types";

/** Las pestañas de la ficha de un torneo o de una liga. */
export type TournamentTab =
  | "resumen"
  | "cuadro"
  | "jornadas"
  | "calendario"
  | "clasificacion"
  | "inscripciones"
  | "horarios"
  | "mas";

/**
 * Las pestañas de la ficha, en el orden del contrato (R3 E3): Resumen · Cuadro
 * (Grupos en una liga) · [Jornadas · Calendario · Clasificación, solo liga] ·
 * Inscripciones · Horarios (Disponibilidad en una liga, que no tiene fecha ni
 * pista por partido) · Más.
 *
 * `registrations`: las parejas que cuentan (las que ocupan plaza y las que
 * esperan, `categories[].occupiedCount + waitlistCount`), el mismo número en
 * la cabecera y en la pestaña desde que llega el torneo.
 */
export function tournamentTabItems(league: boolean, registrations: number): TabItem<TournamentTab>[] {
  return [
    { value: "resumen", label: "Resumen" },
    { value: "cuadro", label: league ? "Grupos" : "Cuadro" },
    ...(league
      ? ([
          { value: "jornadas", label: "Jornadas" },
          { value: "calendario", label: "Calendario" },
          { value: "clasificacion", label: "Clasificación" },
        ] satisfies TabItem<TournamentTab>[])
      : []),
    { value: "inscripciones", label: "Inscripciones", count: registrations },
    { value: "horarios", label: league ? "Disponibilidad" : "Horarios" },
    { value: "mas", label: "Más" },
  ];
}

/**
 * La pestaña que dice `?tab=` (la que no existe, o una de liga en un torneo,
 * cae a Resumen).
 */
export function parseTournamentTab(raw: string | null | undefined, league: boolean): TournamentTab {
  const items = tournamentTabItems(league, 0);
  return items.find((item) => item.value === raw)?.value ?? "resumen";
}

/** Las parejas que ocupan plaza o esperan, de las categorías del torneo (no cuenta las canceladas). */
export function registeredPairs(categories: Tournament["categories"]): number {
  return categories.reduce((total, c) => total + c.occupiedCount + c.waitlistCount, 0);
}
