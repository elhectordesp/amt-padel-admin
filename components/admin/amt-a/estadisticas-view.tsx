"use client";

import { useQuery } from "@tanstack/react-query";
import { EstadisticasChart } from "@/components/admin/amt-a/estadisticas-chart";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { categoryLabel } from "@/lib/category-gender";
import { adminService } from "@/lib/services/admin";

/** Por encima de esta tasa, la de cancelación se marca como alta. */
const HIGH_CANCELLATION_PCT = 20;

/**
 * /estadisticas en A (T6): los cuatro KPI de la temporada, las inscripciones por semana y las
 * categorías con lista de espera. Mismos datos que siempre (`growthStats`).
 */
export function EstadisticasView() {
  const season = new Date().getFullYear();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["growth-stats", season],
    queryFn: () => adminService.growthStats(season),
    staleTime: 5 * 60 * 1000,
  });

  // Con la temporada recién abierta no hay semanas: el máximo es 0, no -Infinity
  const peak = data ? Math.max(0, ...data.weeklyRegistrations.map((w) => w.count)) : 0;
  const highCancellation = !!data && data.cancellationRate > HIGH_CANCELLATION_PCT;

  return (
    <PageContainer width="full">
      <PageHeader title="Estadísticas" subtitle={`Temporada ${season}`} />

      {isError ? (
        <ErrorState title="Error al cargar las estadísticas" onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Conversión de inscripción a confirmación"
              loading={isLoading}
              value={data ? `${data.conversion.rate}%` : ""}
              hint={data && `${data.conversion.confirmed} confirmadas de ${data.conversion.total}`}
            />
            <Stat
              label="Tasa de cancelación"
              loading={isLoading}
              value={data ? <span className={highCancellation ? "text-danger" : undefined}>{data.cancellationRate}%</span> : ""}
              hint={data && `sobre el total de inscripciones${highCancellation ? ` · por encima del ${HIGH_CANCELLATION_PCT} %` : ""}`}
            />
            <Stat
              label="Jugadores registrados"
              loading={isLoading}
              value={data ? data.players.total : ""}
              hint={data && `${data.players.newThisSeason} nuevos en ${season} (${data.players.newPct}%)`}
            />
            <Stat
              label="Semana más activa (últimas 12)"
              loading={isLoading}
              value={data ? peak : ""}
              hint="inscripciones en una semana"
            />
          </div>

          {data && (
            <>
              <Card title="Inscripciones por semana (últimas 12)">
                <EstadisticasChart weeks={data.weeklyRegistrations} peak={peak} />
              </Card>

              {data.highDemandCategories.length > 0 && (
                <Table label="Categorías con lista de espera" title="Categorías con lista de espera">
                  <Table.Head>
                    <Table.Col>Torneo</Table.Col>
                    <Table.Col>Categoría</Table.Col>
                    <Table.Col numeric>Plazas</Table.Col>
                    <Table.Col numeric>Inscritos</Table.Col>
                    <Table.Col status>En espera</Table.Col>
                  </Table.Head>
                  {data.highDemandCategories.map((cat) => (
                    <Table.Row key={`${cat.tournamentName}-${cat.gender}-${cat.level}`}>
                      <Table.Cell className="font-semibold">{cat.tournamentName}</Table.Cell>
                      <Table.Cell>{categoryLabel(cat)}</Table.Cell>
                      <Table.Cell>{cat.totalSpots}</Table.Cell>
                      <Table.Cell>{cat.registered}</Table.Cell>
                      <Table.Cell>
                        {/* overflow: lo que pasa del aforo, en parejas (con plazas libres y cola, 0) */}
                        <StatusChip tone="warning">{cat.overflow > 0 ? `+${cat.overflow} espera` : "con espera"}</StatusChip>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table>
              )}
            </>
          )}
        </div>
      )}
    </PageContainer>
  );
}
