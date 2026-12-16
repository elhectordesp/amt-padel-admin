"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigPush } from "@/types";
import { ComingSoon, ConfigBlock, ConfigSaveBar, ConfigSkeleton, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["config", "push"];

const TOGGLES: [keyof AppConfigPush, string][] = [
  ["enableMatchScheduled", "Partido programado"],
  ["enableResultRecorded", "Resultado registrado"],
  ["enableTournamentPublished", "Torneo publicado"],
  ["enableMatchReminder", "Recordatorio de partido"],
  ["enableRegistrationConfirmed", "Inscripción confirmada"],
  ["enableCategoryChange", "Cambio de categoría"],
];

/** Configuración › Notificaciones: qué avisos push salen y la prueba de envío. */
export function ConfigPush() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("push") as Promise<AppConfigPush>,
  });
  const { cfg, local, dirty, set, reset } = useSectionDraft(query.data);

  const save = useMutation({
    mutationFn: () => adminService.config.updatePush(local!),
    onSuccess: (updated) => {
      qc.setQueryData(QUERY_KEY, updated);
      reset();
      toast.success("Configuración de notificaciones guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const testPush = useMutation({
    mutationFn: () => adminService.config.testPush(),
    // El back espera el recibo unos segundos: dice si Apple/Google lo recibieron
    onSuccess: ({ delivery }) => {
      if (delivery === "confirmed") toast.success("Push de prueba entregado: debería llegarte al móvil");
      else if (delivery === "pending")
        toast.info("El push de prueba ha salido, pero aún no hay confirmación de entrega. Si no te llega en unos minutos, revisa las notificaciones del móvil.");
      // Un back anterior no lo dice
      else toast.success("Push de prueba enviado a tu dispositivo");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isError) return <ErrorState title="No se pudo cargar las notificaciones" onRetry={() => void query.refetch()} />;
  if (!cfg) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      <ConfigBlock title="Notificaciones push habilitadas" description="Los jugadores pueden desactivarlas por su cuenta en la app.">
        <ComingSoon note="Las notificaciones salen igual: apagarlas aquí todavía no las para.">
          {TOGGLES.map(([key, label]) => (
            <Switch key={key} label={label} checked={cfg[key] as boolean} onCheckedChange={(v) => set(key, v as boolean)} />
          ))}
        </ComingSoon>
      </ConfigBlock>

      <ConfigBlock
        title="Prueba de envío"
        description="Lanza una notificación push de prueba a tu dispositivo. Necesitas haber abierto la app móvil con esta cuenta y aceptado las notificaciones."
      >
        <Button variant="secondary" size="md" iconStart={Bell} loading={testPush.isPending} onClick={() => testPush.mutate()}>
          Enviar push de prueba
        </Button>
      </ConfigBlock>

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />
    </div>
  );
}
