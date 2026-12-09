/**
 * El vocabulario común del estado (spec §4.9): los tonos que lleva un chip y el
 * icono que acompaña a cada uno, porque el estado nunca se dice solo con color
 * (principio 4). Los textos de cada dominio (§5.3) y la acción principal de una
 * fila (§4.7) llegan aquí con su primer uso, en el bloque de su pantalla.
 */
import { CalendarDays, Check, CircleX, Clock, Info, type LucideIcon } from "lucide-react";

export const STATUS_TONES = ["success", "warning", "danger", "info", "event", "neutral", "primary"] as const;

export type StatusTone = (typeof STATUS_TONES)[number];

/** Icono por defecto de cada tono; `neutral` y `primary` van sin icono. */
export const STATUS_TONE_ICON: Readonly<Record<StatusTone, LucideIcon | null>> = {
  success: Check,
  warning: Clock,
  danger: CircleX,
  info: Info,
  event: CalendarDays,
  neutral: null,
  primary: null,
};
