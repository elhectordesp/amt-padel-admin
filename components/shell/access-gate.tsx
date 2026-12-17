"use client";

import { Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { areaForPath, NO_SECTION_ACCESS_MESSAGE } from "@/lib/club-permissions";
import { useAppPathname } from "@/lib/use-app-pathname";
import { useClubAccess } from "@/lib/use-club-access";
import { useMe } from "@/lib/use-me";

/**
 * La puerta de cada pantalla del tema A (spec §2.9, revisión C4): si el rol del
 * equipo no puede ni leer la sección, un aviso en lugar de la página (que solo
 * traería errores 403). La misma regla que la del tema actual; lee la ruta con
 * `useAppPathname`, la misma en el servidor y en el navegador con la reescritura.
 *
 * Mientras no se saben los roles del equipo (`/auth/me` aún no ha llegado) `can`
 * lo concede todo, y la pantalla de detrás enseñaría botones y pediría datos que
 * el back niega con 403: hasta saberlo se pinta un esqueleto. Si `/auth/me`
 * falla no se pinta nada (el aviso del armazón lo dice y tiene «Reintentar»): un
 * esqueleto eterno diría «cargando» sin que se cargue nada.
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const pathname = useAppPathname();
  const { can, known } = useClubAccess();
  const { isError } = useMe();
  const area = areaForPath(pathname);

  if (!known) {
    if (isError) return null;
    return (
      <PageContainer>
        <Skeleton variant="table" rows={6} />
      </PageContainer>
    );
  }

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
