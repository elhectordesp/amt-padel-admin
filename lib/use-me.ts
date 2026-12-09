"use client";

import { useQuery } from "@tanstack/react-query";
import { getToken } from "@/lib/api";
import { useHydrated } from "@/lib/use-hydrated";
import { adminService, type AccountRole, type AdminUser } from "@/lib/services/admin";

export type { AccountRole };
export type Me = AdminUser;

/** Clave de caché de la cuenta; el login y el logout la vacían. */
export const ME_QUERY_KEY = ["admin-me"] as const;

export interface MeState {
  data:      Me | undefined;
  isLoading: boolean;
  isError:   boolean;
}

/** Lo que pinta el servidor, que no tiene la sesión (la cookie se lee en el navegador). */
const NOT_KNOWN_YET: MeState = { data: undefined, isLoading: false, isError: false };

/**
 * La cuenta con la que se ha entrado al panel (/auth/me). Se vuelve a pedir
 * al cabo de un minuto y al volver a la pestaña: si a un admin le cambian el
 * rol, deja de ver lo que ya no le toca sin recargar.
 *
 * Mientras React hidrata, «aún no se sabe», como en el servidor (igual que
 * useRole). La página se hidrata después que el menú, que ya ha pedido la
 * cuenta: si /auth/me llegaba antes, la cabecera pintaba las iniciales y el
 * nombre en lugar de los del servidor, y React daba el error #418.
 */
export function useMe(): MeState {
  const hydrated = useHydrated();
  const query = useQuery({
    queryKey:             ME_QUERY_KEY,
    queryFn:              adminService.me,
    staleTime:            60_000,
    refetchOnWindowFocus: true,
    // Sin sesión no hay cuenta que pedir: el 401 recargaba /login en bucle
    enabled:              !!getToken(),
  });
  if (!hydrated) return NOT_KNOWN_YET;
  return { data: query.data, isLoading: query.isLoading, isError: query.isError };
}

const ROLE_LABEL: Record<AccountRole, string> = {
  SUPERADMIN: "Super Admin",
  ADMIN:      "Admin",
  CLUB:       "Admin de club",
  PLAYER:     "Jugador",
};

/** El rol para pantalla; vacío mientras no se sabe. */
export function roleLabel(role: string | undefined | null): string {
  return (role && ROLE_LABEL[role as AccountRole]) || "";
}

/**
 * Si se le enseñan los botones de gestionar administradores: solo al Super
 * Admin. Si el back no manda el rol (versión anterior), sí: decide el back.
 * Mientras no se sabe quién es, no.
 */
export function canManageAdmins(me: Me | undefined): boolean {
  if (!me) return false;
  return me.role === undefined || me.role === "SUPERADMIN";
}
