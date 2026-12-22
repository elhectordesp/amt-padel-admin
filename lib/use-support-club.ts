"use client";

import { useQuery } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";

/**
 * El club en el que AMT está en modo soporte (`me.supportClubId`), para su
 * nombre en el aviso de soporte de los dos temas (`components/admin/support-mode.tsx`
 * y `components/shell/support-banner.tsx`): los dos leen la misma consulta.
 * Sin club (fuera de soporte) no se pide nada.
 */
export function useSupportClub(clubId: string | null) {
  const { data } = useQuery({
    queryKey:  ["support-club", clubId],
    queryFn:   () => adminService.clubs.findOne(clubId as string),
    enabled:   !!clubId,
    staleTime: 5 * 60_000,
  });
  return data;
}
