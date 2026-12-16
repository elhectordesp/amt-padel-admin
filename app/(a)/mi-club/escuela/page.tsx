"use client";

import { Suspense } from "react";
import { EscuelaPage } from "@/components/admin/escuela-a/escuela-page";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * La Escuela del club en el diseño nuevo (R4 E1). Delgada: `useSearchParams` (la
 * pestaña va en `?tab=`) suspende, así que todo va dentro de Suspense; la página
 * entera está en `escuela-a/escuela-page`.
 */
export default function EscuelaRoute() {
  return (
    <Suspense
      fallback={
        <PageContainer width="full">
          <Skeleton variant="table" rows={5} />
        </PageContainer>
      }
    >
      <EscuelaPage />
    </Suspense>
  );
}
