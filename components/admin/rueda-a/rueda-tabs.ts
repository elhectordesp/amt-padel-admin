import type { TabItem } from "@/components/ui/tabs";
import type { RuedaPhase, Tournament } from "@/types";

/** Las pestañas de la ficha de una rueda. */
export type RuedaTab = "inscritos" | "pistas" | "rondas" | "clasificacion" | "ajustes";

/**
 * Las pestañas de la ficha, en este orden: Inscritos · Pistas · Rondas ·
 * Clasificación · Ajustes. «Inscritos» cuenta jugadores con plaza, como la
 * cabecera (una pareja son dos): contar inscripciones daba otra cifra.
 */
export function ruedaTabItems(category: Tournament["categories"][number] | undefined): TabItem<RuedaTab>[] {
  const players = category?.occupiedCount;
  return [
    {
      value: "inscritos",
      label: players === undefined ? "Inscritos" : `Inscritos (${players} ${players === 1 ? "jugador" : "jugadores"})`,
    },
    { value: "pistas", label: "Pistas" },
    { value: "rondas", label: "Rondas" },
    { value: "clasificacion", label: "Clasificación" },
    { value: "ajustes", label: "Ajustes" },
  ];
}

/**
 * La pestaña que dice `?tab=`; sin ella (o con una que no existe), la que toca
 * según la fase: antes de empezar, los inscritos; ya empezada, las rondas.
 */
export function parseRuedaTab(raw: string | null | undefined, phase: RuedaPhase): RuedaTab {
  const items = ruedaTabItems(undefined);
  return items.find((item) => item.value === raw)?.value ?? (phase === "REGISTRATION" ? "inscritos" : "rondas");
}
