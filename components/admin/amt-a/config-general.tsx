"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigGeneral } from "@/types";
import { ComingSoon, ConfigBlock, ConfigSaveBar, ConfigSkeleton, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["config", "general"];

const BANNER_TYPES = [
  { value: "info", label: "Información" },
  { value: "warning", label: "Aviso" },
  { value: "error", label: "Urgente" },
];

/** Configuración › General: contacto y reglamento (lo único que hoy tiene efecto), identidad, banner y mantenimiento. */
export function ConfigGeneral() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("general") as Promise<AppConfigGeneral>,
  });
  const { cfg, local, dirty, set, reset } = useSectionDraft(query.data);

  const save = useMutation({
    mutationFn: () => adminService.config.updateGeneral(local!),
    onSuccess: (updated) => {
      qc.setQueryData(QUERY_KEY, updated);
      reset();
      toast.success("Configuración general guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isError) return <ErrorState title="No se pudo cargar la configuración" onRetry={() => void query.refetch()} />;
  if (!cfg) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      <ConfigBlock title="Contacto y reglamento" description="Salen en la pantalla de ayuda de la app.">
        <Field label="Email de contacto">
          <Input type="email" value={cfg.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
        </Field>
        <Field label="WhatsApp de soporte">
          <Input
            value={cfg.supportWhatsapp}
            onChange={(e) => set("supportWhatsapp", e.target.value)}
            placeholder="+34 600 000 000"
          />
        </Field>
        <Field label="URL del reglamento">
          <Input value={cfg.reglamentoUrl} onChange={(e) => set("reglamentoUrl", e.target.value)} placeholder="https://…" />
        </Field>
      </ConfigBlock>

      <ConfigBlock title="Identidad del circuito">
        <ComingSoon note="La app y el panel aún no usan el nombre ni esta URL (la política de privacidad es la página /privacidad del panel).">
          <Field label="Nombre del circuito">
            <Input value={cfg.circuitName} onChange={(e) => set("circuitName", e.target.value)} />
          </Field>
          <Field label="URL de la política de privacidad">
            <Input
              value={cfg.privacyPolicyUrl}
              onChange={(e) => set("privacyPolicyUrl", e.target.value)}
              placeholder="https://…"
            />
          </Field>
        </ComingSoon>
      </ConfigBlock>

      <ConfigBlock title="Banner de anuncio" description="Aparecerá en la parte superior de la app para todos los jugadores.">
        <ComingSoon note="La app todavía no lo muestra.">
          <Switch
            label="Activado"
            checked={cfg.announcementBanner.enabled}
            onCheckedChange={(v) => set("announcementBanner", { ...cfg.announcementBanner, enabled: v })}
          />
          <Field label="Tipo">
            <Select
              value={cfg.announcementBanner.type}
              onChange={(e) =>
                set("announcementBanner", { ...cfg.announcementBanner, type: e.target.value as "info" | "warning" | "error" })
              }
              options={BANNER_TYPES}
            />
          </Field>
          <Field label="Mensaje">
            <Input
              value={cfg.announcementBanner.text}
              onChange={(e) => set("announcementBanner", { ...cfg.announcementBanner, text: e.target.value })}
              placeholder="Texto del banner…"
            />
          </Field>
        </ComingSoon>
      </ConfigBlock>

      <ConfigBlock title="Modo mantenimiento" description="Bloqueará el acceso a la app y mostrará un mensaje personalizado.">
        <ComingSoon note="La app todavía no lo aplica: activarlo no bloquea nada.">
          <Switch
            label="Activado"
            checked={cfg.maintenanceMode.enabled}
            onCheckedChange={(v) => set("maintenanceMode", { ...cfg.maintenanceMode, enabled: v })}
          />
          <Field label="Mensaje">
            <Input
              value={cfg.maintenanceMode.message}
              onChange={(e) => set("maintenanceMode", { ...cfg.maintenanceMode, message: e.target.value })}
            />
          </Field>
        </ComingSoon>
      </ConfigBlock>

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />
    </div>
  );
}
