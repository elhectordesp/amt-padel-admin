"use client";

import { Suspense } from "react";
import { InscripcionesPage } from "@/components/admin/inscripciones-a/inscripciones-page";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";

function Loading() {
  return (
    <PageContainer width="full">
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * Inscripciones en el diseño nuevo (R3 E5). Delgada: el torneo sale de `?torneo=`
 * (useSearchParams), así que va dentro de Suspense; la página entera está en
 * `components/admin/inscripciones-a/inscripciones-page.tsx`.
 */
export default function InscripcionesAPage() {
  return (
    <Suspense fallback={<Loading />}>
      <InscripcionesPage />
    </Suspense>
  );
}
