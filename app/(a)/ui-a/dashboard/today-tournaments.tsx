"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { ErrorState } from "@/components/admin/error-state";
import { TOURNAMENT_STATUS_LABEL } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import { plainActivity } from "@/lib/utils/club-today";
import { activeAndUpcomingTournaments } from "@/lib/utils/dashboard-tournaments";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import type { TournamentStatus } from "@/types";
import { StatGroup, STAT_ROW_ON_MOBILE } from "./stat-group";

/** Cada fila de una lista es un enlace entero: 44 px de alto como mínimo, con el texto centrado. */
const LIST_LINK = "flex min-h-11 flex-col justify-center py-2 underline-offset-2 hover:underline";

/**
 * Quién lo mira: el equipo de un club ve sus torneos («Mis…»); AMT, los de toda
 * la plataforma, con las mismas cifras y consultas (el back da a cada rol lo suyo).
 */
export type TournamentsScope = "club" | "amt";

const COPY = {
  club: {
    active: "Mis torneos activos",
    players: "Jugadores en mis torneos",
    playersHint: (season: string | null) => ["Únicos", season].filter(Boolean).join(" · "),
    table: "Mis torneos activos y próximos",
  },
  amt: {
    active: "Torneos activos",
    players: "Jugadores inscritos",
    playersHint: (season: string | null) => (season ? `Con inscripción en la ${season}` : undefined),
    table: "Torneos activos y próximos",
  },
} as const;

/**
 * Los torneos en la portada, para quien los lee: las mismas cifras, alertas,
 * actividad y torneos activos y próximos que la portada del tema actual
 * (`dashboard/page.tsx`), con las mismas consultas. En «Hoy» de un club, con
 * su título «Torneos»; en la portada de AMT, sin él (la página es esto).
 */
export function TodayTournaments({
  launchPending = false,
  scope = "club",
}: {
  launchPending?: boolean;
  scope?: TournamentsScope;
}) {
  const { data: stats, isLoading, isError: statsError } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: adminService.stats,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const tournamentsQ = useQuery({
    queryKey: ["tournaments"],
    queryFn: adminService.tournaments.list,
    staleTime: 60_000,
  });
  const { data: alerts = [], isError: alertsError } = useQuery({
    queryKey: ["admin-alerts"],
    queryFn: adminService.alerts,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const { data: activity = [], isError: activityError } = useQuery({
    queryKey: ["admin-activity"],
    queryFn: adminService.activity,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const active = activeAndUpcomingTournaments(tournamentsQ.data ?? []);
  const season = stats?.season ? `temporada ${stats.season}` : null;
  const copy = COPY[scope];

  return (
    <section
      aria-labelledby={scope === "club" ? "hoy-torneos" : undefined}
      aria-label={scope === "amt" ? "Resumen de la plataforma" : undefined}
      className="space-y-4"
    >
      {scope === "club" && (
        <h2 id="hoy-torneos" className="text-lg font-semibold">
          Torneos
        </h2>
      )}

      {statsError ? (
        <Card>
          <ErrorState title="No se pudieron cargar las cifras de los torneos" />
        </Card>
      ) : (
        <StatGroup label="Cifras de los torneos">
          <Stat
            label={copy.active}
            value={stats?.activeTournaments ?? "—"}
            loading={isLoading}
            className={STAT_ROW_ON_MOBILE}
          />
          <Stat
            label={copy.players}
            value={stats?.registeredPlayers ?? "—"}
            hint={copy.playersHint(season)}
            loading={isLoading}
            className={STAT_ROW_ON_MOBILE}
          />
          <Stat
            label="Partidos programados"
            value={stats?.scheduledMatches ?? "—"}
            hint="Hoy"
            loading={isLoading}
            className={STAT_ROW_ON_MOBILE}
          />
        </StatGroup>
      )}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="space-y-4">
          <Card title={alerts.length > 0 ? `Alertas (${alerts.length})` : "Alertas"}>
            {alertsError ? (
              <ErrorState title="No se pudieron cargar las alertas" />
            ) : alerts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {launchPending ? "Falta configurar tu club: mira «Para arrancar las reservas»" : "Todo en orden"}
              </p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {alerts.map((a) => (
                  <li key={a.id}>
                    {a.href ? (
                      <Link href={a.href} className={LIST_LINK}>
                        {a.message}
                      </Link>
                    ) : (
                      <p className="py-2">{a.message}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Actividad reciente">
            {activityError ? (
              <ErrorState title="No se pudo cargar la actividad reciente" />
            ) : activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin actividad reciente</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {activity.slice(0, 8).map((item) => {
                  const content = (
                    <>
                      <span className="block">{plainActivity(item.message)}</span>
                      <span className="block text-xs text-muted-foreground">{item.time}</span>
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link href={item.href} className={LIST_LINK}>
                          {content}
                        </Link>
                      ) : (
                        <p className="py-2">{content}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="xl:col-span-2">
          {tournamentsQ.isError ? (
            <Card title={copy.table}>
              <ErrorState title="No se pudieron cargar los torneos" />
            </Card>
          ) : tournamentsQ.isPending ? (
            <Card title={copy.table}>
              <Skeleton variant="table" rows={3} />
            </Card>
          ) : active.length === 0 ? (
            <Card title={copy.table}>
              <p className="text-sm text-muted-foreground">No hay torneos activos</p>
            </Card>
          ) : (
            <Table
              label={copy.table}
              title={copy.table}
              actions={
                <Link
                  href="/torneos"
                  data-slot="button"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Ver todos
                </Link>
              }
            >
              <Table.Head>
                <Table.Col primary>Torneo</Table.Col>
                <Table.Col>Fechas</Table.Col>
                <Table.Col numeric>Inscritos</Table.Col>
                <Table.Col status>Estado</Table.Col>
              </Table.Head>
              {active.map((t) => {
                const spots = t.categories.reduce((sum, c) => sum + c.totalSpots, 0);
                const registered = t.categories.reduce((sum, c) => sum + c.occupiedCount, 0);
                const status = (t.status ?? "").toUpperCase() as TournamentStatus;
                return (
                  <Table.Row key={t.id}>
                    <Table.Cell>
                      <Table.Link href={`/torneos/${t.id}`}>{t.name}</Table.Link>
                    </Table.Cell>
                    <Table.Cell>
                      {formatDateRange(t.startDate, t.endDate)}
                      {t.club?.name ? ` · ${t.club.name}` : ""}
                    </Table.Cell>
                    <Table.Cell>
                      {registered}/{spots}
                    </Table.Cell>
                    <Table.Cell>
                      <StatusChip tone="neutral">{TOURNAMENT_STATUS_LABEL[status] ?? t.status}</StatusChip>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table>
          )}
        </div>
      </div>
    </section>
  );
}
