import { ApiError } from "@/lib/api";

/**
 * El back no deja borrar un torneo (409 TOURNAMENT_HAS_PAYMENTS) ni una
 * categoría (409 CATEGORY_HAS_PAYMENTS) con algún cobro de inscripción, en
 * cualquier estado y aunque se fuerce: un cobro no se pierde en silencio. El
 * panel enseña su mensaje (cuántos cobros, cuánto y qué hacer) en un aviso que
 * no se va solo, sin ofrecer «Eliminar igualmente».
 */
export function isDeleteBlockedByPayments(err: unknown): err is ApiError {
  return err instanceof ApiError && (err.code === "TOURNAMENT_HAS_PAYMENTS" || err.code === "CATEGORY_HAS_PAYMENTS");
}
