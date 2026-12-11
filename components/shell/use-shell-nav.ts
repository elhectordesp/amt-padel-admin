"use client";

import { activeNavEntry, navForRole } from "@/lib/nav-config";
import { useAccountsEnabled } from "@/lib/use-accounts-enabled";
import { useAppPathname } from "@/lib/use-app-pathname";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";

/** Sin saber qué puede el equipo de un club: ninguna entrada por área (queda «Hoy»). */
const NOTHING_BY_AREA = { can: () => false };

/**
 * El menú de quien tiene la sesión puesta y la entrada de la pantalla abierta.
 * Lo comparten el menú lateral, el cajón, la barra inferior y `PageHeader`.
 * Hasta saber el rol (después del primer pintado) no hay menú: así el servidor
 * y el navegador pintan lo mismo. Al equipo de un club, hasta saber sus roles
 * (/auth/me), solo lo que no tiene área: un entrenador no ve un instante «Caja».
 * Si /auth/me falla, igual: «no sé quién es» (el aviso lo da `AppShell`).
 */
export function useShellNav() {
  const { role, clubId } = useRole();
  const access = useClubAccess();
  const accountsEnabled = useAccountsEnabled(clubId, isClub(role));
  const pathname = useAppPathname();
  const groups = navForRole(role, access.known ? access : NOTHING_BY_AREA, accountsEnabled);
  return { role, groups, active: activeNavEntry(groups, pathname) };
}
