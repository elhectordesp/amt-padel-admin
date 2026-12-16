import { CATEGORY_LABEL } from "@/lib/constants";
import type { ClubMessageSegment } from "@/lib/services/club-messages";
import type { CategoryLevel } from "@/types";

/** Los filtros del formulario, en la forma que pide el back (solo los que filtran). */
export function buildSegment(f: { members: boolean; tags: string[]; levels: string[]; inactiveDays: number | null }): ClubMessageSegment {
  const segment: ClubMessageSegment = {};
  if (f.members) segment.members = true;
  if (f.tags.length) segment.tags = f.tags;
  if (f.levels.length) segment.levels = f.levels;
  if (f.inactiveDays) segment.inactiveDays = f.inactiveDays;
  return segment;
}

/** Los filtros de un envío del historial, en una línea. */
export function describeSegment(s: ClubMessageSegment): string {
  const parts: string[] = [];
  if (s.members) parts.push("socios");
  if (s.tags?.length) parts.push(`etiqueta ${s.tags.join(" o ")}`);
  if (s.levels?.length) parts.push(`nivel ${s.levels.map((l) => CATEGORY_LABEL[l as CategoryLevel] ?? l).join(" o ")}`);
  if (s.inactiveDays) parts.push(`sin reservar en ${s.inactiveDays} ${s.inactiveDays === 1 ? "día" : "días"}`);
  return parts.length ? parts.join(" · ") : "todos los clientes";
}
