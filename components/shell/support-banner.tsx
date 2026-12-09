"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { activateClub } from "@/lib/auth";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { ME_QUERY_KEY, useMe } from "@/lib/use-me";

/**
 * Modo soporte de AMT en el tema A (spec §3.3): un aviso `warning` a todo el
 * ancho, encima de la barra superior, con «Salir del modo soporte». Sale por el
 * mismo endpoint que el del tema actual (`/auth/active-club`); nada si no se
 * está en soporte.
 */
export function SupportBanner() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const clubId = me?.supportClubId ?? null;

  const { data: club } = useQuery({
    queryKey: ["support-club", clubId],
    queryFn: () => adminService.clubs.findOne(clubId as string),
    enabled: !!clubId,
    staleTime: 5 * 60_000,
  });

  if (!clubId) return null;

  const leave = async () => {
    setLeaving(true);
    try {
      await activateClub(null);
      // Nada del club en la caché ni en el router: carga entera de la vista de AMT
      qc.clear();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/clubes";
    } catch (err) {
      setLeaving(false);
      toast.error(err instanceof Error ? err.message : "No se pudo salir del modo soporte");
      qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    }
  };

  return (
    <Banner
      tone="warning"
      className="items-center rounded-none px-4 sm:px-5 xl:px-7"
      action={
        <Button variant="secondary" size="sm" loading={leaving} loadingLabel="Saliendo…" onClick={leave}>
          Salir del modo soporte
        </Button>
      }
    >
      Soporte AMT · {club?.name ?? "…"}
    </Banner>
  );
}
