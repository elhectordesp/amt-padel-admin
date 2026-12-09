"use client";

import { activeNavEntry, navForRole } from "@/lib/nav-config";
import { useAccountsEnabled } from "@/lib/use-accounts-enabled";
import { useAppPathname } from "@/lib/use-app-pathname";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

/**
 * El menú de quien tiene la sesión puesta y la entrada de la pantalla abierta.
 * Lo comparten el menú lateral, el cajón, la barra inferior y `PageHeader`.
 * Hasta saber el rol (después del primer pintado) no hay menú: así el servidor
 * y el navegador pintan lo mismo.
 */
export function useShellNav() {
  const { role, clubId } = useRole();
  const access = useClubAccess();
  const accountsEnabled = useAccountsEnabled(clubId, isClub(role));
  const pathname = useAppPathname();
  const groups = navForRole(role, access, accountsEnabled);
  return { role, groups, active: activeNavEntry(groups, pathname) };
}
