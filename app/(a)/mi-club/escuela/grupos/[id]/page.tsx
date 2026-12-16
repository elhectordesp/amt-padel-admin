"use client";

import { Suspense, use } from "react";
import { GroupDetail } from "@/components/admin/escuela-a/group-detail";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";

function Loading() {
  return (
    <PageContainer width="full">
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * La ficha de un grupo de la Escuela en el diseño nuevo (R4 E1). Delgada:
 * `params` suspende, así que todo va dentro de Suspense; la ficha entera está en
 * `escuela-a/group-detail`.
 */
export default function EscuelaGrupoPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Grupo params={params} />
    </Suspense>
  );
}

function Grupo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <GroupDetail id={id} />;
}
