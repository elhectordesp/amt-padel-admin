import type { CreatePlayerPayload, Gender, Player } from "@/types";

/** Filtro por acceso a la app («Caducadas»: invitación con el enlace ya caducado). */
export type ActivationFilter = "all" | "unactivated" | "invite_expired" | "active";

/** Por qué se ordena la lista: son los campos que el back sabe ordenar. */
export type JugadoresSortId = "name" | "level" | "points" | "played";

export interface JugadoresSort {
  id:  JugadoresSortId;
  dir: "asc" | "desc";
}

export const DEFAULT_SORT: JugadoresSort = { id: "points", dir: "desc" };

export const GENDER_FILTER_ITEMS: { value: "all" | Gender; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "M",   label: "Masc." },
  { value: "F",   label: "Fem."  },
];

export const ACTIVATION_FILTER_ITEMS: { value: ActivationFilter; label: string }[] = [
  { value: "all",            label: "Todos"       },
  { value: "unactivated",    label: "Sin activar" },
  { value: "invite_expired", label: "Caducadas"   },
  { value: "active",         label: "Activados"   },
];

export const EMPTY_PLAYER_FORM: CreatePlayerPayload = {
  firstName: "", lastName: "", gender: "M",
  email: "", phone: "", city: "", categoryLevel: undefined,
};

export const GENDER_CHOICES: { value: Gender; label: string }[] = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino"  },
];

export const POSITION_OPTIONS = [
  { value: "",            label: "No indicado" },
  { value: "reves",       label: "Revés"       },
  { value: "drive",       label: "Drive"       },
  { value: "indiferente", label: "Indiferente" },
];

export const HAND_OPTIONS = [
  { value: "",            label: "No indicado" },
  { value: "diestro",     label: "Diestro"     },
  { value: "zurdo",       label: "Zurdo"       },
  { value: "ambidiestro", label: "Ambidiestro" },
];

/** El aviso bajo el nombre de un jugador sin acceso a la app; null si no hace falta. */
export function accessWarning(status: Player["activationStatus"]): string | null {
  if (status === "pending_invite") return "Sin acceso a la app — añadir email";
  if (status === "invite_expired") return "Invitación caducada — reenviarla";
  return null;
}

/** Porcentaje de partidos ganados, redondeado; 0 sin partidos. */
export function winRateOf(player: Pick<Player, "played" | "wins">): number {
  return player.played > 0 ? Math.round((player.wins / player.played) * 100) : 0;
}
