"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clubNoticesQK, clubNoticesService } from "@/lib/services/club-notices";

/**
 * Los avisos de la campana del equipo de un club, en los dos temas: lo que
 * hacen los jugadores (reservas e inscripciones nuevas y anuladas). Se
 * refrescan cada minuto. `markRead` marca leídos los `ids` (sin ellos, todos) y
 * vuelve a pedir la lista.
 */
export function useClubNotices(clubId: string) {
  const qc = useQueryClient();
  const { data, isError, isLoading } = useQuery({
    queryKey: clubNoticesQK.list(clubId),
    queryFn: () => clubNoticesService.list(clubId),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => clubNoticesService.markRead(clubId, ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: clubNoticesQK.list(clubId) }),
  });
  return { unread: data?.unread ?? 0, items: data?.items ?? [], isError, isLoading, markRead };
}
