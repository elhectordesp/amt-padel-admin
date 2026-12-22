"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { CalendarX } from "lucide-react";
import { BookingBlock, FreeSlot } from "@/components/ui/booking-block";
import { EmptyState } from "@/components/ui/empty-state";
import { useGridNavigation, type GridSpan } from "@/lib/use-grid-navigation";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import {
  buildDayGrid,
  minutesToHhmm,
  nowMarker,
  sliceDayGrid,
  type DayPeriod,
  type DayWindow,
} from "@/lib/utils/booking-day-grid";
import { isFixedBooking } from "@/lib/utils/booking-series";
import { occupationHref, occupationText } from "@/lib/utils/court-occupation";
import { zonedTime, zonedToDate } from "@/lib/utils/time-zone";
import type { Court, CourtOccupation } from "@/types";
import type { Booking } from "@/types/bookings";
import {
  blockOrigin,
  blockPayment,
  blockPlayers,
  bookingTitle,
  calendarGrid,
  dayLabelLong,
  occupationBlockKind,
  type CalendarCell,
} from "./calendar-model";

/** El id de la caja de la rejilla: a ella lleva «Saltar al calendario». */
export const CALENDAR_GRID_ID = "rejilla-calendario";

/**
 * La caja de la rejilla (contrato de R2a, E2-9 y E3-2, como la del catálogo):
 * se desplaza en los dos sentidos; columna de horas fija a la izquierda y fila
 * de pistas fija arriba; en el PC, pistas de 130 px como mínimo y todas a la
 * vista si caben; en el móvil, 2,5 pistas a la vista a cualquier ancho
 * (`100cqi`) y encaje por pista justo a la derecha de las horas.
 */
export const GRID_BOX_CLASS =
  "overflow-auto overscroll-contain rounded-lg border border-border bg-surface [--court-w:max(130px,calc((100cqi-var(--hours-col-w))/var(--courts)))] [--grid-head-h:40px] [--hours-col-w:56px] [container-type:inline-size] [scroll-padding-left:var(--hours-col-w)] [scroll-padding-top:var(--grid-head-h)] [scroll-snap-type:x_mandatory] max-sm:[--court-w:calc((100cqi-var(--hours-col-w))/2.5)]";

/**
 * La línea de «ahora» en una celda, a la altura `at` (0 arriba, 1 abajo): 2 px
 * de `danger` (spec §4.22). Deja pasar los toques. Solo la de la columna de
 * horas se anuncia y lleva la hora; las demás son decorado.
 */
function NowLine({ at, label }: { at: number; label?: string }) {
  return (
    <div
      role={label ? "separator" : undefined}
      aria-label={label ? `Hora actual, ${label}` : undefined}
      aria-hidden={label ? undefined : true}
      data-slot="now-line"
      className="pointer-events-none absolute inset-x-0 z-[2] h-0.5 -translate-y-1/2 bg-danger"
      style={{ top: `${at * 100}%` }}
    >
      {label && (
        <span className="absolute -top-2.5 left-1 rounded-sm bg-surface px-0.5 text-xs leading-4 font-bold text-danger tabular-nums">
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * La rejilla del día en A (spec §4.22): una tabla `role="grid"` con una fila
 * por media hora y una columna por pista (cada celda, `gridcell` explícito:
 * no todos los lectores lo deducen de un `td` dentro de un `grid`), en su caja con desplazamiento
 * interno. Una reserva o un bloqueo viven en la celda donde empiezan, con su
 * alto. Una sola parada del tabulador (`useGridNavigation`). La línea de
 * «ahora» se pone a la vista al abrir hoy desplazando la caja, nunca la página.
 *
 * - Un bloque de reserva abre su hoja (`onBooking`).
 * - Un hueco libre, con permiso de escritura (`onSlot`), abre «Nueva reserva»
 *   con la pista y la hora; sin él, se lee pero no se pulsa.
 * - Un partido de torneo o una rueda llevan a su ficha; un bloqueo, a ningún sitio.
 */
export function CalendarDayGrid({
  date,
  timeZone,
  courts,
  bookings,
  occupations,
  window,
  period,
  nowMinutes,
  now: clock,
  selectedId,
  onBooking,
  onSlot,
  className,
}: {
  /** El día del club, `AAAA-MM-DD`. */
  date: string;
  timeZone: string;
  courts: Court[];
  bookings: Booking[];
  occupations: CourtOccupation[];
  /** El horario del día; null, cerrado. */
  window: DayWindow | null;
  period: DayPeriod;
  /** Minutos desde las 00:00 del club ahora mismo, solo si `date` es hoy: la línea de «ahora». */
  nowMinutes: number | null;
  /** La hora actual: lo que ya ha terminado se pinta como pasado. */
  now: Date;
  /** La reserva cuya hoja está abierta. */
  selectedId: string | null;
  onBooking: (booking: Booking) => void;
  /** Sin él (quien solo lee las reservas), los huecos no se pulsan. */
  onSlot?: (slot: { courtId: string; startsAt: string }) => void;
  className?: string;
}) {
  const router = useRouter();
  const fine = useMediaQuery("(pointer: fine)");
  const boxRef = useRef<HTMLDivElement>(null);
  const nowRowRef = useRef<HTMLTableRowElement>(null);

  const full = useMemo(
    () => buildDayGrid({ dayKey: date, courts, bookings, occupations, window, timeZone }),
    [date, courts, bookings, occupations, window, timeZone],
  );
  const grid = useMemo(() => (full ? calendarGrid(sliceDayGrid(full, period), courts) : null), [full, period, courts]);
  const rows = grid?.rows ?? [];
  const now = nowMinutes === null ? null : nowMarker(rows, nowMinutes);

  const cellAt = (row: number, col: number): GridSpan => {
    const cell = grid?.columns[col]?.[row];
    return cell ? { row: cell.row, span: cell.span } : { row, span: 1 };
  };
  const nav = useGridNavigation({
    rows: rows.length,
    cols: courts.length,
    cellAt,
    initial: now ? { row: now.row, col: 0 } : undefined,
  });

  // Hoy, la caja arranca en la hora actual: se desplaza la caja, no la página
  const isToday = nowMinutes !== null;
  useLayoutEffect(() => {
    const box = boxRef.current;
    const row = nowRowRef.current;
    if (!isToday || !box || !row) return;
    const offset = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = Math.max(0, offset - box.clientHeight / 2);
  }, [date, isToday]);

  if (!grid) {
    return <EmptyState kind="no-results" icon={CalendarX} title="El club está cerrado este día" />;
  }
  if (rows.length === 0) {
    return (
      <EmptyState kind="no-results" icon={CalendarX} title={`Este día no hay franjas por la ${period === "manana" ? "mañana" : "tarde"}`} />
    );
  }

  const dayLabel = dayLabelLong(date);
  const time = (row: number) => minutesToHhmm(rows[row]);
  /** Dónde cruza la línea de «ahora» una celda que empieza en `row` y ocupa `span` filas. */
  const nowIn = (row: number, span: number) =>
    now && now.row >= row && now.row < row + span ? (now.row - row + now.offset) / span : null;

  const renderCell = (cell: CalendarCell, row: number, col: number) => {
    const court = courts[col];
    if (cell.kind === "covered") return null; // la tapa la reserva o el bloqueo de arriba
    const line = nowIn(row, cell.span);
    const nowLine = line !== null && <NowLine at={line} />;

    if (cell.kind === "booking") {
      const b = cell.booking;
      return (
        <td key={court.id} role="gridcell" rowSpan={cell.span} className="relative border-t border-l border-border p-0 align-top">
          <BookingBlock
            {...nav.cellProps(row, col)}
            court={court.name}
            start={zonedTime(b.startsAt, timeZone)}
            end={zonedTime(b.endsAt, timeZone)}
            title={bookingTitle(b)}
            payment={blockPayment(b)}
            origin={blockOrigin(b)}
            players={blockPlayers(b)}
            showDetail={fine && cell.span >= 2}
            fixed={isFixedBooking(b)}
            past={Date.parse(b.endsAt) <= clock.getTime()}
            selected={selectedId === b.id}
            aria-haspopup="dialog"
            onClick={() => onBooking(b)}
          />
          {nowLine}
        </td>
      );
    }

    if (cell.kind === "occupation") {
      const o = cell.occupation;
      const href = occupationHref(o);
      return (
        <td key={court.id} role="gridcell" rowSpan={cell.span} className="relative border-t border-l border-border p-0 align-top">
          <BookingBlock
            {...nav.cellProps(row, col)}
            kind={occupationBlockKind(o.kind)}
            court={court.name}
            start={zonedTime(o.startsAt, timeZone)}
            end={zonedTime(o.endsAt, timeZone)}
            title={occupationText(o)}
            aria-disabled={href ? undefined : true}
            onClick={href ? () => router.push(href) : undefined}
          />
          {nowLine}
        </td>
      );
    }

    // Libre: con permiso, el hueco que crea; sin él o fuera del horario, la celda solo se lee
    if (cell.bookable && onSlot) {
      return (
        <td key={court.id} role="gridcell" className="relative border-t border-l border-border p-0">
          <FreeSlot
            {...nav.cellProps(row, col)}
            court={court.name}
            dayLabel={dayLabel}
            time={time(row)}
            aria-haspopup="dialog"
            onClick={() => {
              const startsAt = zonedToDate(`${date}T${time(row)}`, timeZone);
              if (startsAt) onSlot({ courtId: court.id, startsAt: startsAt.toISOString() });
            }}
          />
          {nowLine}
        </td>
      );
    }
    return (
      <td
        key={court.id}
        role="gridcell"
        {...nav.cellProps(row, col)}
        data-focus="inset"
        aria-label={
          cell.bookable ? `${court.name}, ${dayLabel}, ${time(row)}, libre` : `${court.name}, ${time(row)}, fuera del horario`
        }
        className={cn("relative h-(--slot-h) border-t border-l border-border p-0", !cell.bookable && "bg-muted")}
      >
        {nowLine}
      </td>
    );
  };

  return (
    <div
      ref={boxRef}
      id={CALENDAR_GRID_ID}
      tabIndex={-1}
      data-slot="booking-grid"
      className={cn(GRID_BOX_CLASS, "outline-none", className)}
      style={{ "--courts": courts.length } as React.CSSProperties}
    >
      {!window && (
        <p className="sticky left-0 px-3 py-2 text-sm text-muted-foreground">
          El club está cerrado este día; se ven solo las reservas que tiene.
        </p>
      )}
      <table
        role="grid"
        aria-label={`Reservas del ${dayLabel}`}
        className="w-[calc(var(--hours-col-w)+var(--courts)*var(--court-w))] table-fixed border-separate border-spacing-0 text-sm"
      >
        <colgroup>
          <col className="w-(--hours-col-w)" />
          {courts.map((c) => (
            <col key={c.id} className="w-(--court-w)" />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky top-0 left-0 z-30 h-(--grid-head-h) border-b border-border bg-surface-muted px-2 text-left text-xs font-medium text-muted-foreground"
            >
              Hora
            </th>
            {courts.map((c) => (
              <th
                key={c.id}
                scope="col"
                className="sticky top-0 z-20 h-(--grid-head-h) truncate border-b border-l border-border bg-surface-muted px-2 text-left font-semibold [scroll-snap-align:none_start]"
              >
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((minutes, row) => {
            const hhmm = minutesToHhmm(minutes);
            const nowHere = now?.row === row ? now.offset : null;
            return (
              <tr key={minutes} ref={nowHere !== null ? nowRowRef : undefined}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 h-(--slot-h) border-t border-border bg-surface px-2 text-left align-top text-xs font-medium text-muted-foreground tabular-nums"
                >
                  {minutes % 60 === 0 ? hhmm : <span className="sr-only">{hhmm}</span>}
                  {nowHere !== null && nowMinutes !== null && <NowLine at={nowHere} label={minutesToHhmm(nowMinutes)} />}
                </th>
                {courts.map((_, col) => renderCell(grid.columns[col][row], row, col))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** La leyenda de la rejilla (spec §4.22), encima y en una sola fila que se desplaza en el móvil. */
export function CalendarLegend({ showFixed }: { showFixed: boolean }) {
  const items: { label: string; swatch: string }[] = [
    { label: "Cobrada", swatch: "border-booking-border bg-booking border-l-success" },
    { label: "Sin cobrar", swatch: "border-booking-pending-border bg-booking-pending border-l-warning" },
    { label: "Clase", swatch: "border-info-soft bg-info-soft border-l-info" },
    { label: "Torneo", swatch: "border-event-soft bg-event-soft border-l-event" },
    {
      label: "Bloqueada",
      swatch: "border-border bg-muted bg-[repeating-linear-gradient(135deg,var(--border)_0_4px,transparent_4px_8px)]",
    },
  ];
  return (
    <ul
      aria-label="Leyenda"
      className="flex items-center gap-x-4 overflow-x-auto pb-1 text-xs whitespace-nowrap text-muted-foreground"
    >
      {items.map((i) => (
        <li key={i.label} className="flex shrink-0 items-center gap-1.5">
          <span aria-hidden className={cn("h-3 w-5 rounded-sm border border-l-4", i.swatch)} />
          {i.label}
        </li>
      ))}
      {showFixed && <li className="shrink-0">Fija: se repite cada semana</li>}
    </ul>
  );
}
