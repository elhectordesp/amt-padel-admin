import { usePathname } from "next/navigation";
import type { TournamentKind } from "@/types";

/** Las rutas de las ligas cuelgan de `/ligas`; las de los torneos, de `/torneos`. */
export function isLeaguePath(pathname: string | null | undefined): boolean {
  return pathname === "/ligas" || !!pathname?.startsWith("/ligas/");
}

/** Las rutas de las ruedas cuelgan de `/ruedas`. */
export function isRuedaPath(pathname: string | null | undefined): boolean {
  return pathname === "/ruedas" || !!pathname?.startsWith("/ruedas/");
}

/** Raíz de las pantallas de un tipo: a donde vuelven los enlaces y las redirecciones. */
export function tournamentsBase(kind: TournamentKind | undefined): "/ruedas" | "/ligas" | "/torneos" {
  if (kind === "RUEDA") return "/ruedas";
  return kind === "LEAGUE" ? "/ligas" : "/torneos";
}

/** Palabra del tipo en los textos («torneo», «liga» o «rueda»). */
export function kindWord(kind: TournamentKind | undefined): "torneo" | "liga" | "rueda" {
  if (kind === "RUEDA") return "rueda";
  return kind === "LEAGUE" ? "liga" : "torneo";
}

/**
 * Las pantallas de torneos, de ligas y de ruedas (el listado) son las mismas:
 * la ruta decide el tipo (`/ligas/...` es una liga, `/ruedas/...` una rueda).
 * La ficha, en cambio, lo lee del propio torneo.
 */
export function useRouteKind(): TournamentKind {
  const pathname = usePathname();
  if (isRuedaPath(pathname)) return "RUEDA";
  return isLeaguePath(pathname) ? "LEAGUE" : "TOURNAMENT";
}
