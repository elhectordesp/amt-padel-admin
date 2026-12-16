"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import {
  OCCUPANCY_BANDS, occupancyQK, occupancyService,
  type PriceChange, type PriceMetrics,
} from "@/lib/services/club-occupancy";
import { OCCUPANCY_BAND_LABEL, formatPct } from "@/lib/utils/club-occupancy";
import { formatDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const money = (cents: number | null) => (cents === null ? "—" : formatAmountCents(cents));

/** «Efecto de un cambio de precios»: las 4 semanas de antes frente a las de después (hasta hoy). */
export function OccupancyPriceChange({ clubId, today }: { clubId: string; today: string | null }) {
  const [date, setDate] = useState("");
  const query = useQuery({
    queryKey: occupancyQK.priceChange(clubId, date),
    queryFn: () => occupancyService.priceChange(clubId, date),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
  });
  const data: PriceChange | undefined = query.data;

  const rows: { key: string; label: string; before: PriceMetrics; after: PriceMetrics | null }[] = data
    ? [
        { key: "TOTAL", label: "Total", before: data.before.total, after: data.after?.total ?? null },
        ...OCCUPANCY_BANDS.map((b) => ({
          key: b,
          label: OCCUPANCY_BAND_LABEL[b],
          before: data.before.byBand[b],
          after: data.after?.byBand[b] ?? null,
        })),
      ]
    : [];

  return (
    <section aria-label="Efecto de un cambio de precios">
      <Card title="Efecto de un cambio de precios">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Elige el día en que cambiaron los precios: se comparan las 4 semanas de antes con las 4 de después (hasta hoy).
          </p>
          <div className="max-w-xs">
            <DateField label="Fecha del cambio de precios" value={date} max={today ?? undefined} onChange={setDate} />
          </div>

          {query.isFetching && <Skeleton variant="table" rows={3} />}
          {query.isError && (
            <ErrorState title="No se pudo calcular el efecto del cambio" onRetry={() => void query.refetch()} />
          )}

          {data && !query.isFetching && (
            <div className="space-y-3">
              {data.lowData && <Banner tone="warning">Pocos datos: menos de 7 días después del cambio.</Banner>}
              <p className="text-sm text-muted-foreground">
                Antes: {formatDayKey(data.before.from, DAY)} – {formatDayKey(data.before.to, DAY)} ({data.before.days} días).{" "}
                {data.after
                  ? `Después: ${formatDayKey(data.after.from, DAY)} – ${formatDayKey(data.after.to, DAY)} (${data.after.days} días).`
                  : "Esa fecha todavía no ha llegado: aún no hay datos de después."}
              </p>
              <Table label="Antes y después del cambio de precios">
                <Table.Head>
                  <Table.Col primary>Franja</Table.Col>
                  <Table.Col>Ocupación antes</Table.Col>
                  <Table.Col>Ocupación después</Table.Col>
                  <Table.Col priority={2}>Precio medio por hora, antes</Table.Col>
                  <Table.Col priority={2}>Precio medio por hora, después</Table.Col>
                  <Table.Col priority={3}>Reservado por día abierto, antes</Table.Col>
                  <Table.Col priority={3}>Reservado por día abierto, después</Table.Col>
                </Table.Head>
                {rows.map((r) => (
                  <Table.Row key={r.key}>
                    <Table.Cell>{r.label}</Table.Cell>
                    <Table.Cell>{formatPct(r.before.pct)}</Table.Cell>
                    <Table.Cell>{r.after ? formatPct(r.after.pct) : "—"}</Table.Cell>
                    <Table.Cell>{money(r.before.avgPricePerHourCents)}</Table.Cell>
                    <Table.Cell>{money(r.after?.avgPricePerHourCents ?? null)}</Table.Cell>
                    <Table.Cell>{money(r.before.bookedPerOpenDayCents)}</Table.Cell>
                    <Table.Cell>{money(r.after?.bookedPerOpenDayCents ?? null)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table>
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}
