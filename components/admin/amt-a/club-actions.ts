"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { activateClub } from "@/lib/auth";
import { adminService } from "@/lib/services/admin";
import type { ClubToggle } from "@/lib/utils/club-status";
import type { Club } from "@/types";

/**
 * Desactivar, reactivar o activar un club. El club y la acción van en las
 * variables; `onDone` se llama cuando la lista ya se ha vuelto a pedir (así la
 * ventana de confirmación sigue en carga hasta entonces).
 */
export function useClubToggle(onDone: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: ClubToggle }): Promise<Club | undefined> =>
      action === "deactivate"
        ? adminService.clubs.deactivate(id)
        : adminService.clubs.update(id, { active: true }),
    onSuccess: async (updated, { action }) => {
      await qc.invalidateQueries({ queryKey: ["admin-clubs"] });
      onDone();
      if (action === "deactivate") toast.success("Club desactivado");
      // Reactivado pero aún por configurar: no sale en la app todavía
      else if (updated?.status === "pending")
        toast.success("Club reactivado. Sigue por configurar: saldrá en la app cuando su admin ponga sus datos.");
      else toast.success(action === "reactivate" ? "Club reactivado" : "Club activado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/**
 * Modo soporte: AMT entra a trabajar en el panel de un club tal como lo ve el
 * club. Usa el mismo endpoint que el selector de club (`/auth/active-club`); el
 * back deja constancia de la entrada y la salida.
 */
export function useEnterSupport() {
  const qc = useQueryClient();
  const [enteringId, setEnteringId] = useState<string | null>(null);

  const enter = async (clubId: string) => {
    setEnteringId(clubId);
    try {
      await activateClub(clubId);
      // Nada de la vista de AMT en la caché; carga la portada del club
      qc.clear();
      // Carga completa a propósito (no `router.push`): la sesión es otra y no debe quedar estado de la de AMT. La raíz
      // del propio sitio, por su URL absoluta: es lo que distingue esta carga de una navegación interna a la que
      // la regla `no-location-assign-relative-destination` manda por el router
      window.location.assign(window.location.origin);
    } catch (err) {
      setEnteringId(null);
      toast.error(err instanceof Error ? err.message : "No se pudo entrar como soporte");
    }
  };

  return { enter, enteringId };
}
