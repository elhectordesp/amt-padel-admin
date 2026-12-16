import type { TabItem } from "@/components/ui/tabs";

/**
 * Las pestañas de la Escuela (R4 E1). La pestaña sale de `?tab=`: las claves
 * son las que ya enlazan los avisos de las cuotas y de las clases privadas
 * (`fees-model.ts`: `?tab=cuotas`; `private-class-pay.tsx`: `?tab=clases-privadas`).
 */
export type EscuelaTab = "grupos" | "bandeja" | "clases-privadas" | "cuotas" | "recuperaciones" | "entrenadores";

const ALL: readonly EscuelaTab[] = ["grupos", "bandeja", "clases-privadas", "cuotas", "recuperaciones", "entrenadores"];
/** Quien solo lee la escuela (el entrenador): sus grupos, la bandeja y las clases privadas. */
const READ_ONLY: readonly EscuelaTab[] = ["grupos", "bandeja", "clases-privadas"];

export const ESCUELA_TAB_LABEL: Record<EscuelaTab, string> = {
  grupos: "Grupos",
  bandeja: "Bandeja",
  "clases-privadas": "Clases privadas",
  cuotas: "Cuotas",
  recuperaciones: "Recuperaciones",
  entrenadores: "Entrenadores",
};

/** Las pestañas que ve cada quién, en orden. La primera es a la que se cae. */
export function escuelaTabs(canWrite: boolean): readonly EscuelaTab[] {
  return canWrite ? ALL : READ_ONLY;
}

/**
 * La pestaña que dice `?tab=`. Una que no existe, o que no es de quien mira (un
 * entrenador pidiendo «cuotas»), cae a la primera: no hay página de error por
 * un enlace viejo, y el back sigue siendo quien niega.
 */
export function parseEscuelaTab(raw: string | null, canWrite: boolean): EscuelaTab {
  const tabs = escuelaTabs(canWrite);
  return tabs.find((tab) => tab === raw) ?? tabs[0];
}

/** Las pestañas de `Tabs`, con las solicitudes pendientes en «Bandeja». */
export function escuelaTabItems(canWrite: boolean, pendingRequests: number): TabItem<EscuelaTab>[] {
  return escuelaTabs(canWrite).map((value) => ({
    value,
    label: ESCUELA_TAB_LABEL[value],
    ...(value === "bandeja" && pendingRequests > 0 ? { count: pendingRequests } : {}),
  }));
}
