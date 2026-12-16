import { Globe, MapPin, Trophy, type LucideIcon } from "lucide-react";
import type { SegmentedItem } from "@/components/ui/segmented";
import type { SponsorScope } from "@/types";

/** El filtro de la lista: todos o los de un alcance. */
export type SponsorTab = SponsorScope | "ALL";

/** Cada alcance de un patrocinador: su nombre y dónde sale el banner en la app. */
export const SPONSOR_SCOPES: Record<SponsorScope, { label: string; hint: string; icon: LucideIcon }> = {
  CIRCUIT: { label: "Circuito", hint: "En toda la app", icon: Trophy },
  TOURNAMENT: { label: "Torneo", hint: "Solo en ese torneo", icon: Globe },
  REGIONAL: { label: "Regional", hint: "Al filtrar por comunidad", icon: MapPin },
};

export const SPONSOR_SCOPE_ORDER: readonly SponsorScope[] = ["CIRCUIT", "TOURNAMENT", "REGIONAL"];

export const SPONSOR_TABS: readonly SegmentedItem<SponsorTab>[] = [
  { value: "ALL", label: "Todos" },
  { value: "CIRCUIT", label: "Circuito" },
  { value: "TOURNAMENT", label: "Por torneo" },
  { value: "REGIONAL", label: "Regional" },
];

/** Un club solo gestiona los de sus torneos: ve «Todos» y «Por torneo». */
export const CLUB_SPONSOR_TABS: readonly SponsorTab[] = ["ALL", "TOURNAMENT"];
