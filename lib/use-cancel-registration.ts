"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { adminService, invalidateRegistrations } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { leftMatchesNotice, type LeftMatch } from "@/lib/utils/registration-left-matches";

/**
 * Cancelar una inscripción con el aviso a los jugadores a elección (O2 del
 * dueño, R3 E2): `notify: false` no avisa; sin él, el back avisa como siempre.
 * Es el mismo cambio de estado en bloque de hoy (`bulkStatus`) con la bandera
 * que antes no llevaba: el hook de la lista (E0) no la manda, así que la
 * cancelación de A tiene su propia mutación y no toca la de las pantallas de hoy.
 *
 * - Cancelar con el sorteo hecho deja partidos sin jugar: se avisa con la lista.
 * - El error del back se queda en `error` para decirlo en el mismo diálogo
 *   (no se cierra ni se pierde en un aviso que desaparece).
 */
export function useCancelRegistration({ tournamentId, onDone }: { tournamentId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ ids, notify }: { ids: string[]; notify: boolean }) =>
      adminService.registrations.bulkStatus(ids, "CANCELLED", undefined, notify),
    onSuccess: (res: { leftMatches?: LeftMatch[] } | null | undefined, { notify }) => {
      invalidateRegistrations(qc, tournamentId);
      toast.success(notify ? "Inscripción cancelada" : "Inscripción cancelada. No se ha avisado a los jugadores");
      // Cancelar con el sorteo hecho deja partidos sin jugar
      const left = leftMatchesNotice(res?.leftMatches);
      if (left) toast.warning(left, { duration: 20_000 });
      onDone();
    },
  });

  return {
    cancel: (ids: string[], notify: boolean) => {
      // Un segundo toque mientras trabaja no repite la cancelación
      if (!mutation.isPending) mutation.mutate({ ids, notify });
    },
    pending: mutation.isPending,
    error: mutation.error ? mutation.error.message || "No se ha podido cancelar la inscripción." : null,
    reset: mutation.reset,
  };
}
