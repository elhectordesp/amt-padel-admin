"use client";

import { usePathname } from "next/navigation";
import { stripUiAPrefix } from "@/lib/ui-routes";

/**
 * La ruta de la pantalla, la misma en el servidor y en el navegador. Con la
 * reescritura del middleware a la versión A, usePathname() da en el servidor
 * la ruta de destino (/ui-a/dashboard) y en el navegador la URL visible
 * (/dashboard): un error de hidratación como el #418 (guía de Next,
 * use-pathname.md, «Avoid hydration mismatch with rewrites»). Quitando el
 * prefijo, los dos lados dan /dashboard.
 *
 * Todo lo del tema A lo usa en vez de usePathname (lo vigila una regla de
 * ESLint en app/(a), components/shell y components/ui).
 */
export function useAppPathname(): string {
  return stripUiAPrefix(usePathname());
}
