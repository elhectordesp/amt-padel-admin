"use client";

/**
 * «Cuentas» → «Ocupación» (F8-C4b, en A): cuánto del tiempo abierto de las pistas
 * está ocupado, en total y por tipo (reservas, contrato de pistas, clases y
 * eventos), por pista, franja, hora y día de la semana; y el efecto de un cambio
 * de precios. Las barras son de CSS, con la leyenda y las cifras al lado: el color
 * no es lo único que dice cada tipo.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { InlineError } from "@/components/admin/cuentas-a/ledger-form-parts";
import { OccupancyPriceChange } from "@/components/admin/cuentas-a/occupancy-price-change";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OCCUPANCY_BANDS, OCCUPANCY_TYPES, occupancyQK, occupancyService,
  type OccupancyCell, type OccupancyType,
} from "@/lib/services/club-occupancy";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import {
  OCCUPANCY_BAND_LABEL, OCCUPANCY_PRESETS, OCCUPANCY_TYPE_LABEL, WEEKDAY_LABEL,
  formatMinutes, formatPct, presetRange, rangeError,
  type OccupancyPreset,
} from "@/lib/utils/club-occupancy";
import { formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** Un tono del tema A por tipo (las barras de CSS de la ocupación). */
const TYPE_BAR: Record<OccupancyType, string> = {
  BOOKING: "bg-primary",
  CONTRACT: "bg-info",
  CLASS: "bg-success",
  EVENT: "bg-event",
};

/** Una barra apilada: lo ocupado por tipo sobre el tiempo abierto. */
function OccupancyBar({ cell, label }: { cell: OccupancyCell; label: string }) {
  return (
    <div
      role="img"
      aria-label={`${label}: ${formatPct(cell.pct)} ocupado`}
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
    >
      {cell.openMinutes > 0 &&
        OCCUPANCY_TYPES.map((t) =>
          cell.byType[t] > 0 ? (
            <div key={t} className={TYPE_BAR[t]} style={{ width: `${(cell.byType[t] / cell.openMinutes) * 100}%` }} />
          ) : null,
        )}
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {OCCUPANCY_TYPES.map((t) => (
        <li key={t} className="flex items-center gap-1.5">
          <span aria-hidden className={`inline-block size-2.5 rounded-full ${TYPE_BAR[t]}`} />
          {OCCUPANCY_TYPE_LABEL[t]}
        </li>
      ))}
    </ul>
  );
}

/** Un bloque de filas: nombre, barra, porcentaje y horas ocupadas de las abiertas. */
function BreakdownBlock({ title, rows }: { title: string; rows: { key: string; label: string; cell: OccupancyCell }[] }) {
  return (
    <section aria-label={title}>
      <Card title={title}>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin tiempo abierto en este rango.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {rows.map(({ key, label, cell }) => (
              <li key={key} className="grid grid-cols-1 items-center gap-1.5 text-sm sm:grid-cols-[12rem_1fr_auto] sm:gap-3">
                <span className="truncate text-foreground">{label}</span>
                <OccupancyBar cell={cell} label={label} />
                <span className="whitespace-nowrap text-muted-foreground sm:text-right">
                  <span className="font-medium text-foreground">{formatPct(cell.pct)}</span>
                  {" · "}
                  {formatMinutes(cell.occupiedMinutes)} de {formatMinutes(cell.openMinutes)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

export function Occupancy({ clubId }: { clubId: string }) {
  const { timeZone } = useClubTimeZone(clubId);
  const today = timeZone ? zonedDayKey(new Date(), timeZone) : null;
  const [preset, setPreset] = useState<OccupancyPreset>("MONTH");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const range =
    preset === "CUSTOM"
      ? { from: customFrom, to: customTo }
      : today
        ? presetRange(preset, today)
        : { from: "", to: "" };
  const error = preset === "CUSTOM" ? rangeError(range.from, range.to) : null;
  const ready = !!range.from && !!range.to && !error;

  const query = useQuery({
    queryKey: occupancyQK.range(clubId, range.from, range.to),
    queryFn: () => occupancyService.get(clubId, range.from, range.to),
    enabled: ready,
  });
  const data = query.data;

  return (
    <section aria-label="Ocupación" className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <Segmented label="Rango" value={preset} onValueChange={setPreset} items={OCCUPANCY_PRESETS} />
        {preset === "CUSTOM" && (
          <>
            <DateField label="Desde" value={customFrom} onChange={setCustomFrom} />
            <DateField label="Hasta" value={customTo} onChange={setCustomTo} />
          </>
        )}
      </div>
      {error && customFrom && customTo && <InlineError id="occupancy-range-error">{error}</InlineError>}

      {query.isError && <ErrorState title="No se pudo cargar la ocupación" onRetry={() => void query.refetch()} />}
      {query.isFetching && !data && <Skeleton variant="table" rows={4} />}

      {data && (
        <>
          <p className="text-sm text-muted-foreground">
            {formatDayKey(data.from, DAY)} – {formatDayKey(data.to, DAY)}. Solo cuenta el tiempo en que las pistas están
            abiertas (sin las que están en mantenimiento).
          </p>

          <section aria-label="Ocupación total">
            <Card>
              <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Ocupación total</p>
                  <p className="text-3xl font-bold tracking-[-0.02em]">{formatPct(data.totals.pct)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatMinutes(data.totals.occupiedMinutes)} de {formatMinutes(data.totals.openMinutes)} abiertas
                  </p>
                </div>
                {OCCUPANCY_TYPES.map((t) => (
                  <div key={t}>
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <span aria-hidden className={`inline-block size-2.5 rounded-full ${TYPE_BAR[t]}`} />
                      {OCCUPANCY_TYPE_LABEL[t]}
                    </p>
                    <p className="text-lg font-semibold">
                      {formatPct(
                        data.totals.openMinutes > 0
                          ? Math.round((data.totals.byType[t] / data.totals.openMinutes) * 1000) / 10
                          : 0,
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatMinutes(data.totals.byType[t])}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <OccupancyBar cell={data.totals} label="Total" />
                <Legend />
              </div>
            </Card>
          </section>

          <BreakdownBlock title="Por pista" rows={data.byCourt.map((c) => ({ key: c.courtId, label: c.name, cell: c }))} />
          <BreakdownBlock
            title="Por franja"
            rows={OCCUPANCY_BANDS.map((b) => ({ key: b, label: OCCUPANCY_BAND_LABEL[b], cell: data.byBand[b] }))}
          />
          <BreakdownBlock
            title="Por hora"
            rows={data.byHour
              .filter((h) => h.openMinutes > 0)
              .map((h) => ({ key: String(h.hour), label: `${String(h.hour).padStart(2, "0")}:00`, cell: h }))}
          />
          <BreakdownBlock
            title="Por día de la semana"
            rows={data.byWeekday.map((d) => ({ key: String(d.weekday), label: WEEKDAY_LABEL[d.weekday - 1], cell: d }))}
          />
        </>
      )}

      <OccupancyPriceChange clubId={clubId} today={today} />
    </section>
  );
}
