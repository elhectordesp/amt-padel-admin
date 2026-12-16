"use client";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { TodayTournaments } from "./today-tournaments";

/**
 * La portada de AMT (rol `admin`) en el diseño nuevo: lo mismo que la de
 * `app/(admin)/dashboard`, sin el saludo. Las cifras de la plataforma, las
 * alertas, la actividad reciente y los torneos activos y próximos, con las
 * mismas consultas y las etiquetas neutras de AMT (`scope="amt"`).
 */
export function AmtPortada() {
  return (
    <PageContainer width="full">
      <PageHeader title="Dashboard" subtitle="Resumen de la plataforma" />
      <TodayTournaments scope="amt" />
    </PageContainer>
  );
}
