import type { QueryClient } from "@tanstack/react-query";
import { activateClub } from "@/lib/auth";
import { ME_QUERY_KEY } from "@/lib/use-me";

/*
 * Cambiar el club con el que trabaja la sesión, en los dos temas: el selector de
 * club y «Salir del modo soporte» del menú antiguo y del armazón A. Cada uno avisa
 * del error a su manera; lo que se pide y a dónde se va, aquí.
 */

/**
 * Pide la sesión nueva y carga `destination` entera: nada del club anterior en
 * la caché ni en el router. Si falla, vuelve a pedir la cuenta (el selector
 * enseña el club en el que sigue) y lanza el error para que quien llama lo avise.
 */
async function changeActiveClub(qc: QueryClient, clubId: string | null, destination: string): Promise<void> {
  try {
    await activateClub(clubId);
    qc.clear();
    window.location.href = destination;
  } catch (err) {
    qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    throw err;
  }
}

/** Pasa a trabajar con otro de sus clubes y carga su portada. */
export function switchClub(qc: QueryClient, clubId: string): Promise<void> {
  return changeActiveClub(qc, clubId, "/");
}

/** AMT sale del modo soporte y vuelve a su lista de clubes. */
export function leaveSupport(qc: QueryClient): Promise<void> {
  return changeActiveClub(qc, null, "/clubes");
}
