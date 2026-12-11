"use client";

import { Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { areaForPath, NO_SECTION_ACCESS_MESSAGE } from "@/lib/club-permissions";
import { useAppPathname } from "@/lib/use-app-pathname";
import { useClubAccess } from "@/lib/use-club-access";

/**
 * La puerta de cada pantalla del tema A (spec §2.9, revisión C4): si el rol del
 * equipo no puede ni leer la sección, un aviso en lugar de la página (que solo
 * traería errores 403). La misma regla que la del tema actual; lee la ruta con
 * `useAppPathname`, la misma en el servidor y en el navegador con la reescritura.
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const pathname = useAppPathname();
  const { can } = useClubAccess();
  const area = areaForPath(pathname);

  if (area && !can(area, "read")) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Sin acceso" />
        <EmptyState
          kind="first-use"
          icon={Lock}
          title={NO_SECTION_ACCESS_MESSAGE}
          description="Si lo necesitas, pídele al propietario del club que amplíe tus roles."
        />
      </PageContainer>
    );
  }
  return <>{children}</>;
}
