"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange } from "lucide-react";
import { SeriesDetailDialog } from "@/components/admin/booking-series-detail-dialog";
import { SeriesEndDialog } from "@/components/admin/booking-series-end-dialog";
import { SeriesExtendDialog } from "@/components/admin/booking-series-extend-dialog";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { bookingSeriesQK, bookingSeriesService, type SeriesView } from "@/lib/services/booking-series";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import {
  SERIES_STATE_LABEL, bookingDayLabel, canEndSeries, canExtendSeries, seriesErrorText, seriesRangeLabel,
  seriesSlotLabel, seriesState, upcomingText,
} from "@/lib/utils/booking-series";
import { zonedDayKey } from "@/lib/utils/time-zone";

const HOME = "/mi-club/reservas/fijas";
const SUBTITLE = "El mismo hueco cada semana para un cliente del club.";

type Filter = "active" | "ended";

const FILTERS: readonly SegmentedItem<Filter>[] = [
  { value: "active", label: "Activas" },
  { value: "ended", label: "Terminadas" },
];

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Reservas" subtitle={SUBTITLE} sections="auto" />
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * Las reservas fijas en el diseño nuevo (R2a E3-7, T2): Activas · Terminadas y
 * la tabla con el titular, el día y la hora, la pista, de cuándo a cuándo y
 * cuántas quedan. La fila abre «Ver» (con todas sus reservas) y «⋯» tiene
 * «Ampliar» y «Terminar», con las ventanas de hoy. Se crean desde el
 * calendario, con «Repetir cada semana».
 *
 * El aviso de la ficha de una reserva fija llega con `?serie=<id>`: abre su «Ver».
 */
export default function SeriesAPage() {
  // ?serie= sale de la URL (useSearchParams): dentro de Suspense
  return (
    <Suspense fallback={<Loading />}>
      <SeriesList />
    </Suspense>
  );
}

function SeriesList() {
  const { role, clubId } = useRole();
  const club = isClub(role);
  const router = useRouter();
  const searchParams = useSearchParams();
  // Ampliar y terminar escriben reservas: son de quien escribe; quien solo lee ve la lista y «Ver»
  const canWrite = useClubAccess().can("bookings", "write");
  const clubTimeZone = useClubTimeZone(clubId, club);
  const timeZone = clubTimeZone.timeZone;
  const [filter, setFilter] = useState<Filter>("active");
  const [viewId, setViewId] = useState<string | null>(() => searchParams.get("serie"));
  const [extending, setExtending] = useState<SeriesView | null>(null);
  const [ending, setEnding] = useState<SeriesView | null>(null);

  const query = useQuery({
    queryKey: bookingSeriesQK.list(clubId ?? "", filter),
    queryFn: () => bookingSeriesService.list(clubId!, filter),
    enabled: !!clubId && club,
  });

  if (role === null) return <Loading />;
  if (!club || !clubId) {
    return (
      <PageContainer width="full">
        <PageHeader title="Reservas" />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }
  // Sin la zona del club no se pinta ninguna fecha ni hora
  if (!timeZone) {
    return clubTimeZone.isError ? (
      <PageContainer width="full">
        <PageHeader title="Reservas" subtitle={SUBTITLE} sections="auto" />
        <ErrorState message="No se pudieron cargar los datos del club." onRetry={() => void clubTimeZone.refetch()} />
      </PageContainer>
    ) : (
      <Loading />
    );
  }

  const today = zonedDayKey(new Date(), timeZone);
  const items = query.data ?? [];

  const closeView = () => {
    setViewId(null);
    // Si se llegó con ?serie=, se quita para que recargar no lo vuelva a abrir
    if (searchParams.get("serie")) router.replace(HOME);
  };

  return (
    <PageContainer width="full">
      <PageHeader title="Reservas" subtitle={SUBTITLE} sections="auto" />
      <div className="space-y-4">
        <Segmented label="Qué reservas fijas" value={filter} onValueChange={setFilter} items={FILTERS} />

        {query.isError ? (
          <Card>
            <ErrorState
              message={seriesErrorText(query.error) || "No se pudieron cargar las reservas fijas."}
              onRetry={() => void query.refetch()}
            />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={5} />
        ) : items.length === 0 ? (
          <Card>
            {filter === "active" ? (
              <EmptyState
                kind="first-use"
                icon={CalendarRange}
                title="Aún no hay reservas fijas"
                description="Se crean desde el calendario: elige el hueco y marca «Repetir cada semana»."
                action={
                  canWrite ? (
                    <Link href="/mi-club/reservas/calendario?nueva=1" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      Nueva reserva
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <EmptyState kind="no-results" title="No hay reservas fijas terminadas" />
            )}
          </Card>
        ) : (
          <Table label={filter === "active" ? "Reservas fijas activas" : "Reservas fijas terminadas"}>
            <Table.Head>
              <Table.Col primary>Titular</Table.Col>
              <Table.Col>Día y hora</Table.Col>
              <Table.Col>Pista</Table.Col>
              <Table.Col priority={2}>Fechas</Table.Col>
              <Table.Col>Quedan</Table.Col>
              <Table.Col actions>Acciones</Table.Col>
            </Table.Head>
            {items.map((s) => {
              const state = seriesState(s, today);
              const name = s.customerName ?? "Sin titular";
              const menu: MenuItem[] = canWrite
                ? [
                    ...(canExtendSeries(s, today) ? [{ label: "Ampliar", onSelect: () => setExtending(s) }] : []),
                    // Terminar no se deshace: al final y en rojo, solo dentro de «⋯» (E0 de R1 le quitó el rojo de la fila)
                    ...(canEndSeries(s, today) ? [{ label: "Terminar", danger: true, onSelect: () => setEnding(s) }] : []),
                  ]
                : [];
              return (
                <Table.Row key={s.id}>
                  <Table.Cell>
                    {/* Como `Table.Link`, pero abre «Ver»: la fila entera se pulsa */}
                    <button
                      type="button"
                      aria-label={`Ver la reserva fija de ${name}`}
                      onClick={() => setViewId(s.id)}
                      className="text-left font-semibold text-foreground after:absolute after:inset-0 after:content-[''] pointer-fine:hover:underline"
                    >
                      {name}
                    </button>
                    {/* Las fechas, aquí cuando su columna no cabe */}
                    <span className="block text-xs text-muted-foreground lg:hidden">{seriesRangeLabel(s)}</span>
                  </Table.Cell>
                  <Table.Cell className="tabular-nums">{seriesSlotLabel(s)}</Table.Cell>
                  <Table.Cell>{s.courtName}</Table.Cell>
                  <Table.Cell>
                    {seriesRangeLabel(s)}
                    {state !== "active" && (
                      <StatusChip tone="neutral" className="ml-2">
                        {SERIES_STATE_LABEL[state]}
                      </StatusChip>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {upcomingText(s.upcomingCount)}
                    {s.nextStartsAt && (
                      <span className="block text-xs text-muted-foreground">
                        Siguiente: {bookingDayLabel(s.nextStartsAt, timeZone)}
                      </span>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <RowActions menuLabel={`Más acciones de la reserva fija de ${name}`} items={menu} />
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table>
        )}
      </div>

      {viewId && (
        <SeriesDetailDialog clubId={clubId} seriesId={viewId} timeZone={timeZone} today={today} onClose={closeView} />
      )}
      {extending && <SeriesExtendDialog clubId={clubId} series={extending} today={today} onClose={() => setExtending(null)} />}
      {ending && (
        <SeriesEndDialog clubId={clubId} series={ending} timeZone={timeZone} today={today} onClose={() => setEnding(null)} />
      )}
    </PageContainer>
  );
}
