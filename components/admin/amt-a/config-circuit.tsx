"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigCircuit } from "@/types";
import { ComingSoon, ConfigBlock, ConfigSaveBar, ConfigSkeleton, NumberField, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["config", "circuit"];

const TIEBREAKERS = [
  { value: "wins", label: "Victorias" },
  { value: "points", label: "Puntos" },
  { value: "head2head", label: "Enfrentamiento directo" },
];

/** Configuración › Circuito: las reglas del ranking del circuito. */
export function ConfigCircuit() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("circuit") as Promise<AppConfigCircuit>,
  });
  const { cfg, local, dirty, set, reset } = useSectionDraft(query.data);

  const save = useMutation({
    mutationFn: () => adminService.config.updateCircuit(local!),
    onSuccess: (updated) => {
      qc.setQueryData(QUERY_KEY, updated);
      reset();
      toast.success("Configuración del circuito guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isError) return <ErrorState title="No se pudo cargar el circuito" onRetry={() => void query.refetch()} />;
  if (!cfg) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      <ConfigBlock title="Ranking de circuito">
        <ComingSoon note="El ranking todavía no usa estos ajustes: cuenta todos los resultados de la temporada.">
          <NumberField
            label="Mejores resultados que cuentan (0 = todos)"
            value={cfg.bestNResults}
            onChange={(v) => set("bestNResults", v)}
            min={0}
          />
          <Switch
            label="Permitir doble categoría"
            checked={cfg.allowDoubleCategory}
            onCheckedChange={(v) => set("allowDoubleCategory", v)}
          />
          <Switch
            label="Mostrar solo la temporada actual"
            checked={cfg.showCurrentSeasonOnly}
            onCheckedChange={(v) => set("showCurrentSeasonOnly", v)}
          />
          <Field label="Criterio de desempate">
            <Select
              value={cfg.tiebreaker}
              onChange={(e) => set("tiebreaker", e.target.value as AppConfigCircuit["tiebreaker"])}
              options={TIEBREAKERS}
            />
          </Field>
          <DateField
            label="Congelación del ranking"
            value={cfg.rankingFreezeDate ?? ""}
            onChange={(v) => set("rankingFreezeDate", v || null)}
          />
        </ComingSoon>
      </ConfigBlock>

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />
    </div>
  );
}
