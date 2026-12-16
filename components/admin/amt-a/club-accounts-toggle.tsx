"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";
import { accountsService } from "@/lib/services/accounts";
import { accountsErrorText } from "@/lib/utils/booking-parts";

/**
 * Un interruptor de módulo con su título y su explicación (los dos de AMT lo comparten).
 * En una lista, `clubName` hace único el nombre que lee el lector de pantalla.
 */
function ModuleSwitch({ title, clubName, description, enabled, pending, disabled = false, onToggle }: {
  title:       string;
  clubName?:   string;
  description: string;
  enabled:     boolean;
  pending:     boolean;
  disabled?:   boolean;
  onToggle:    (next: boolean) => void;
}) {
  return (
    <Switch
      label={
        clubName ? (
          <>
            {title}
            <span className="sr-only"> de {clubName}</span>
          </>
        ) : (
          title
        )
      }
      description={description}
      checked={enabled}
      disabled={pending || disabled}
      onCheckedChange={onToggle}
    />
  );
}

/**
 * Interruptor del módulo «Cuentas» de un club (solo AMT): cobro de reservas por
 * partes, socios del Bizum y precios especiales. Apagado, el club sigue como
 * antes; lo ya apuntado no se borra.
 */
export function ClubAccountsToggle({ clubId, clubName, enabled }: { clubId: string; clubName?: string; enabled: boolean }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (next: boolean) => accountsService.setEnabled(clubId, next),
    onSuccess: async ({ accountsEnabled }) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-clubs"] }),
        qc.invalidateQueries({ queryKey: ["my-club", clubId] }),
      ]);
      toast.success(accountsEnabled ? "Módulo Cuentas activado" : "Módulo Cuentas desactivado");
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <ModuleSwitch
      title="Módulo Cuentas"
      clubName={clubName}
      description="Cobro por partes, socios del Bizum y precios especiales"
      enabled={enabled}
      pending={toggle.isPending}
      onToggle={(next) => toggle.mutate(next)}
    />
  );
}

/**
 * Interruptor de «Socios y tesorería» (solo AMT): dónde está el dinero del
 * club, traspasos y cuadres. Va sobre «Cuentas»: con Cuentas apagado no se
 * puede encender, y al apagar Cuentas se apaga también. Lo ya apuntado no se
 * borra.
 */
export function ClubTreasuryToggle({ clubId, clubName, enabled, accountsEnabled }: {
  clubId:          string;
  clubName?:       string;
  enabled:         boolean;
  /** Sin «Cuentas» encendido, la tesorería no se puede encender. */
  accountsEnabled: boolean;
}) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (next: boolean) => accountsService.setTreasuryEnabled(clubId, next),
    onSuccess: async ({ treasuryEnabled }) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-clubs"] }),
        qc.invalidateQueries({ queryKey: ["my-club", clubId] }),
      ]);
      toast.success(treasuryEnabled ? "Socios y tesorería activados" : "Socios y tesorería desactivados");
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <ModuleSwitch
      title="Socios y tesorería"
      clubName={clubName}
      description={accountsEnabled
        ? "Dónde está el dinero del club, traspasos y cuadres"
        : "Necesita el módulo Cuentas encendido"}
      enabled={enabled}
      pending={toggle.isPending}
      // Apagarla siempre se puede; encenderla, solo con Cuentas
      disabled={!enabled && !accountsEnabled}
      onToggle={(next) => toggle.mutate(next)}
    />
  );
}
