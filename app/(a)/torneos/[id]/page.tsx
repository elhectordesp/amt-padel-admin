"use client";

import { Suspense, use } from "react";
import { TournamentFicha } from "@/components/admin/torneo-a/tournament-ficha";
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
 * La ficha de un torneo o de una liga en el diseño nuevo (R3 E3). Delgada: la
 * pestaña sale de `?tab=` (useSearchParams) y `params` suspende, así que todo va
 * dentro de Suspense; la ficha entera está en `components/admin/torneo-a/`.
 */
export default function TournamentDetailAPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Detail params={params} />
    </Suspense>
  );
}

function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <TournamentFicha id={id} />;
}
