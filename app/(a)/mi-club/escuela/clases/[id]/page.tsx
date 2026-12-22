"use client";

import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import { AttendanceSheet } from "@/components/admin/escuela-a/attendance-sheet";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";

function Loading() {
  return (
    <PageContainer width="full">
      <Skeleton variant="table" rows={6} />
    </PageContainer>
  );
}

/**
 * La clase de la Escuela en el diseño nuevo (R4 E1): pasar lista. Delgada:
 * `params` y `?volver=` (de dónde se llegó: «Pasar lista» de Hoy) suspenden, así
 * que todo va dentro de Suspense; la hoja entera está en `escuela-a/attendance-sheet`.
 */
export default function EscuelaClasePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Clase params={params} />
    </Suspense>
  );
}

function Clase({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const volver = useSearchParams().get("volver");
  return <AttendanceSheet id={id} volver={volver} />;
}
