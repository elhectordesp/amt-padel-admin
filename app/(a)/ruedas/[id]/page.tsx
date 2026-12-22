"use client";

import { Suspense, use } from "react";
import { RuedaFicha } from "@/components/admin/rueda-a/rueda-ficha";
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
 * La ficha de una rueda en el diseño nuevo (R3 E5). Delgada: la pestaña sale de
 * `?tab=` (useSearchParams) y `params` suspende, así que todo va dentro de
 * Suspense; la ficha entera está en `components/admin/rueda-a/`.
 */
export default function RuedaDetailAPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Detail params={params} />
    </Suspense>
  );
}

function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RuedaFicha id={id} />;
}
