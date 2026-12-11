"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { leaveSupport } from "@/lib/active-club";
import { toast } from "@/lib/toast";
import { useMe } from "@/lib/use-me";
import { useSupportClub } from "@/lib/use-support-club";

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
  const club = useSupportClub(clubId);

  if (!clubId) return null;

  const leave = async () => {
    setLeaving(true);
    try {
      await leaveSupport(qc);
    } catch (err) {
      setLeaving(false);
      toast.error(err instanceof Error ? err.message : "No se pudo salir del modo soporte");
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
