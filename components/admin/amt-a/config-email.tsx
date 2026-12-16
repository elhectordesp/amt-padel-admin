"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { AppConfigEmail } from "@/types";
import { ComingSoon, ConfigBlock, ConfigSaveBar, ConfigSkeleton, useSectionDraft } from "./config-parts";

const QUERY_KEY = ["config", "email"];

// Emails que todavía no existen: el interruptor no tendría nada que apagar.
// «Restablecimiento de contraseña» no se ofrece: apagarlo dejaría sin forma
// de recuperar la cuenta.
const SOON_TOGGLES: [keyof AppConfigEmail, string][] = [
  ["enableRegistrationConfirmation", "Confirmación de inscripción"],
  ["enableResultNotification", "Notificación de resultado"],
  ["enableCategoryChange", "Cambio de categoría"],
  ["enableWelcomeEmail", "Bienvenida al circuito"],
];

/** Configuración › Comunicaciones: los emails del circuito y la prueba de envío. */
export function ConfigEmail() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => adminService.config.getSection("email") as Promise<AppConfigEmail>,
  });
  const { cfg, local, dirty, set, reset } = useSectionDraft(query.data);
  const [testTo, setTestTo] = useState("");

  const save = useMutation({
    mutationFn: () => adminService.config.updateEmail(local!),
    onSuccess: (updated) => {
      qc.setQueryData(QUERY_KEY, updated);
      reset();
      toast.success("Configuración de emails guardada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const testEmail = useMutation({
    mutationFn: () => adminService.config.testEmail(testTo.trim() || undefined),
    onSuccess: (res) => toast.success(`Email de prueba enviado a ${res.to}`),
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isError) return <ErrorState title="No se pudo cargar los emails" onRetry={() => void query.refetch()} />;
  if (!cfg) return <ConfigSkeleton />;

  return (
    <div className="space-y-4">
      <ConfigBlock title="Email de invitación">
        <Switch
          label="Enviar la invitación al dar de alta a un jugador con email"
          description="También al cambiarle el email antes de que active su cuenta. Apagado, no se le envía nada: puedes enviársela después desde su ficha («Enviar invitación» o «Compartir invitación») o con «Invitar pendientes»."
          checked={cfg.enableInviteEmail}
          onCheckedChange={(v) => set("enableInviteEmail", v)}
        />
      </ConfigBlock>

      <ConfigBlock title="Remitente">
        <ComingSoon note="Los emails todavía salen con el remitente del servidor.">
          <Field label="Nombre del remitente">
            <Input value={cfg.fromName} onChange={(e) => set("fromName", e.target.value)} />
          </Field>
          <Field label="Responder a">
            <Input type="email" value={cfg.replyTo} onChange={(e) => set("replyTo", e.target.value)} />
          </Field>
        </ComingSoon>
      </ConfigBlock>

      <ConfigBlock title="Otros emails">
        <ComingSoon note="Estos emails todavía no se envían.">
          {SOON_TOGGLES.map(([key, label]) => (
            <Switch key={key} label={label} checked={cfg[key] as boolean} onCheckedChange={(v) => set(key, v as boolean)} />
          ))}
        </ComingSoon>
      </ConfigBlock>

      <ConfigBlock
        title="Prueba de envío"
        description="Comprueba que el correo funciona antes de mandar comunicaciones reales. Si dejas el destino vacío, se envía al email de tu cuenta."
      >
        <Field label="Email de destino" optional>
          <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
        </Field>
        <Button variant="secondary" size="md" iconStart={Mail} loading={testEmail.isPending} onClick={() => testEmail.mutate()}>
          Enviar email de prueba
        </Button>
      </ConfigBlock>

      <ConfigSaveBar dirty={dirty} saving={save.isPending} onSave={() => save.mutate()} onDiscard={reset} />
    </div>
  );
}
