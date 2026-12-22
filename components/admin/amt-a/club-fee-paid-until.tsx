"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import { amtPlanQK, useAmtPlan } from "@/components/admin/club-amt-plan-card";

/**
 * Solo AMT: hasta qué día tiene el club pagada la cuota (se puede vaciar). Se
 * guarda aparte del formulario del club, con su propio botón.
 */
export function ClubFeePaidUntilField({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { data: plan } = useAmtPlan(clubId);
  // Lo que ha tecleado AMT; mientras no toca nada, lo guardado
  const [edited, setEdited] = useState<string | null>(null);
  const value = edited ?? plan?.feePaidUntil ?? "";

  const save = useMutation({
    mutationFn: (day: string) => adminService.clubs.setFeePaidUntil(clubId, day || null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: amtPlanQK(clubId) });
      setEdited(null);
      toast.success("Fecha de pago guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <DateField label="Cuota pagada hasta" value={value} onChange={setEdited} />
        <Button
          type="button"
          variant="secondary"
          disabled={save.isPending || edited === null}
          loading={save.isPending}
          onClick={() => save.mutate(value)}
        >
          Apuntar fecha
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Vacío = sin dato. Con plan de pago, sin fecha cuenta como pendiente.</p>
    </div>
  );
}
