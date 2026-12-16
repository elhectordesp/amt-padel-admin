"use client";

import { SettingsPage } from "@/components/shell/settings-nav";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

/** Mientras no se sabe el rol (primer pintado): la cabecera y un esqueleto, sin navegación. */
export function SettingsLoading({ title }: { title: string }) {
  return (
    <SettingsPage title={title}>
      <Skeleton variant="block" />
    </SettingsPage>
  );
}

/**
 * Los ajustes del club son de cada club: AMT (o una sesión sin club) ve el armazón y este
 * aviso, con el mismo sentido que el «Requiere usuario CLUB» de antes.
 */
export function ClubOnlyPage({ title }: { title: string }) {
  return (
    <SettingsPage title={title}>
      <EmptyState
        kind="first-use"
        title="Solo para el equipo del club"
        description="Entra con una cuenta de un club para ver esta pantalla."
      />
    </SettingsPage>
  );
}
