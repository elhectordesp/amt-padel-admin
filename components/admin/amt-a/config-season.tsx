"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigSeason } from "@/types";
import { ComingSoon, ConfigBlock, ConfigSaveBar, ConfigSkeleton, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["config", "season"];

/** Configuración › Temporada: la activa, y cerrarla o avanzar a la siguiente (no se deshace). */
export function ConfigSeason() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("season") as Promise<AppConfigSeason>,
  });
  const { cfg, local, dirty, set, reset } = useSectionDraft(query.data);
  const [showClose, setShowClose] = useState(false);
  const [showAdvance, setShowAdvance] = useState(false);
  // La temporada que de verdad se usa (la del servidor), la misma del dashboard
  const { data: stats } = useQuery({ queryKey: ["admin-stats"], queryFn: adminService.stats });

  const save = useMutation({
    mutationFn: () => adminService.config.updateSeason(local!),
    onSuccess: (updated) => {
      qc.setQueryData(QUERY_KEY, updated);
      reset();
      toast.success("Temporada guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const closeSeason = useMutation({
    mutationFn: adminService.config.closeSeason,
    onSuccess: (res) => {
      toast.success(`Temporada ${res.previousSeason} cerrada`);
      setShowClose(false);
      qc.invalidateQueries({ queryKey: QUERY_KEY });
      reset();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const advanceSeason = useMutation({
    mutationFn: adminService.config.advanceSeason,
    onSuccess: (res) => {
      toast.success(`Temporada avanzada a ${res.newSeason}`);
      setShowAdvance(false);
      qc.invalidateQueries({ queryKey: QUERY_KEY });
      reset();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isError) return <ErrorState title="No se pudo cargar la temporada" onRetry={() => void query.refetch()} />;
  if (!cfg) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      {stats?.season && (
        <Card padding="lg">
          <p className="text-sm">
            Temporada en uso: <span className="font-semibold">{stats.season}</span>
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Es la de los torneos nuevos, el ranking y el dashboard. Hoy la fija el servidor.
          </p>
        </Card>
      )}

      <ComingSoon note="Ni estas fechas ni cerrar o avanzar la temporada cambian todavía la temporada en uso.">
        <ConfigBlock title="Temporada activa">
          <Field label="Año de temporada">
            <Input
              type="number"
              inputMode="numeric"
              value={cfg.currentSeason}
              onChange={(e) => set("currentSeason", Number(e.target.value))}
              className="max-w-32 text-right"
            />
          </Field>
          <DateField label="Fecha de inicio" value={cfg.startDate} onChange={(v) => set("startDate", v)} />
          <DateField label="Fecha de fin" value={cfg.endDate} onChange={(v) => set("endDate", v)} />
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Estado</p>
            <StatusChip tone={cfg.status === "ACTIVE" ? "success" : "neutral"}>
              {cfg.status === "ACTIVE" ? "Activa" : "Cerrada"}
            </StatusChip>
          </div>
        </ConfigBlock>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Cerrar temporada" padding="lg">
            <p className="mb-4 text-sm text-muted-foreground">
              Marca la temporada actual como cerrada. El ranking queda congelado. No crea todavía la nueva temporada.
            </p>
            <Button variant="secondary" size="md" onClick={() => setShowClose(true)} disabled={cfg.status === "CLOSED"}>
              Cerrar temporada {cfg.currentSeason}
            </Button>
          </Card>

          <Card title="Avanzar temporada" padding="lg">
            <p className="mb-4 text-sm text-muted-foreground">
              Incrementa el año de temporada en 1, pone las fechas del año nuevo y vuelve al estado activa.
            </p>
            <Button variant="primary" size="md" onClick={() => setShowAdvance(true)}>
              Avanzar a {cfg.currentSeason + 1}
            </Button>
          </Card>
        </div>
      </ComingSoon>

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />

      <ConfirmModal
        open={showClose}
        title={`¿Cerrar temporada ${cfg.currentSeason}?`}
        description="El ranking quedará congelado y la temporada marcada como cerrada. Podrás avanzar después."
        confirmLabel={`Cerrar temporada ${cfg.currentSeason}`}
        danger
        loading={closeSeason.isPending}
        onClose={() => setShowClose(false)}
        onConfirm={() => closeSeason.mutate()}
      />
      <ConfirmModal
        open={showAdvance}
        title={`¿Avanzar a temporada ${cfg.currentSeason + 1}?`}
        description={`Se creará la temporada ${cfg.currentSeason + 1} con fechas ${cfg.currentSeason + 1}-01-01 → ${cfg.currentSeason + 1}-12-31 y estado activa.`}
        confirmLabel={`Avanzar a ${cfg.currentSeason + 1}`}
        focusCancel
        loading={advanceSeason.isPending}
        onClose={() => setShowAdvance(false)}
        onConfirm={() => advanceSeason.mutate()}
      />
    </div>
  );
}
