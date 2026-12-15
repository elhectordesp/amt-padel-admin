"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { BookingBlock } from "@/components/ui/booking-block";
import { cn } from "@/lib/utils";
import { bookingsByCourtAndDay } from "@/lib/utils/booking-day-grid";
import { isFixedBooking } from "@/lib/utils/booking-series";
import { occupationHref, occupationText } from "@/lib/utils/court-occupation";
import { formatDayKey, zonedDayKey, zonedTime } from "@/lib/utils/time-zone";
import type { Court, CourtOccupation } from "@/types";
import type { Booking } from "@/types/bookings";
import { CALENDAR_GRID_ID } from "./calendar-day-grid";
import { blockOrigin, blockPayment, blockPlayers, bookingTitle, occupationBlockKind } from "./calendar-model";

const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Las ocupaciones por pista y por día del club, cada día por hora de inicio. */
function occupationsByCourtAndDay(occupations: CourtOccupation[], timeZone: string) {
  const map: Record<string, Record<string, CourtOccupation[]>> = {};
  for (const o of [...occupations].sort((x, y) => x.startsAt.localeCompare(y.startsAt))) {
    ((map[o.courtId] ??= {})[zonedDayKey(o.startsAt, timeZone)] ??= []).push(o);
  }
  return map;
}

/**
 * La semana en A (contrato de R2a, E3-2): la tabla de hoy, pistas por días,
 * en su caja con desplazamiento interno. En el móvil, dos días a la vista, la
 * columna de pistas fija y encaje por día. Cada reserva es un bloque que abre
 * la misma hoja que en el día; las canceladas no se pintan (spec §4.22).
 */
export function CalendarWeekGrid({
  weekKeys,
  timeZone,
  courts,
  bookings,
  occupations,
  now,
  selectedId,
  onBooking,
  className,
}: {
  /** Lunes a domingo, `AAAA-MM-DD`. */
  weekKeys: readonly string[];
  timeZone: string;
  courts: Court[];
  bookings: Booking[];
  occupations: CourtOccupation[];
  now: Date;
  selectedId: string | null;
  onBooking: (booking: Booking) => void;
  className?: string;
}) {
  const router = useRouter();
  const live = useMemo(() => bookings.filter((b) => b.status !== "CANCELLED"), [bookings]);
  const grid = useMemo(() => bookingsByCourtAndDay(live, timeZone), [live, timeZone]);
  const blocked = useMemo(() => occupationsByCourtAndDay(occupations, timeZone), [occupations, timeZone]);

  return (
    <div
      id={CALENDAR_GRID_ID}
      tabIndex={-1}
      data-slot="booking-week"
      className={cn(
        "outline-none overflow-auto overscroll-contain rounded-lg border border-border bg-surface [--courts-col-w:6.5rem] [--day-w:max(140px,calc((100cqi-var(--courts-col-w))/7))] [container-type:inline-size] [scroll-padding-left:var(--courts-col-w)] [scroll-snap-type:x_mandatory] max-sm:[--day-w:calc((100cqi-var(--courts-col-w))/2)]",
        className,
      )}
    >
      <table className="w-[calc(var(--courts-col-w)+7*var(--day-w))] table-fixed border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Reservas de la semana por pista y día</caption>
        <colgroup>
          <col className="w-(--courts-col-w)" />
          {weekKeys.map((k) => (
            <col key={k} className="w-(--day-w)" />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky top-0 left-0 z-30 h-10 border-b border-border bg-surface-muted px-2 text-left text-xs font-medium text-muted-foreground"
            >
              Pista
            </th>
            {weekKeys.map((key, i) => (
              <th
                key={key}
                scope="col"
                className="sticky top-0 z-20 h-10 border-b border-l border-border bg-surface-muted px-2 text-left font-semibold [scroll-snap-align:none_start]"
              >
                {DAY_NAMES[i]} <span className="font-normal text-muted-foreground">{formatDayKey(key, { day: "numeric", month: "numeric" })}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {courts.map((c) => (
            <tr key={c.id}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-t border-border bg-surface px-2 py-2 text-left align-top text-sm font-semibold"
              >
                {c.name}
              </th>
              {weekKeys.map((key) => {
                const dayBookings = grid[c.id]?.[key] ?? [];
                const dayBlocked = blocked[c.id]?.[key] ?? [];
                return (
                  <td key={key} className="border-t border-l border-border p-1 align-top">
                    {dayBookings.length === 0 && dayBlocked.length === 0 ? (
                      <span className="block px-1 py-1 text-xs text-muted-foreground">Libre</span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {dayBlocked.map((o) => {
                          const href = occupationHref(o);
                          return (
                            <BookingBlock
                              key={`${o.source}-${o.refId}-${o.startsAt}`}
                              kind={occupationBlockKind(o.kind)}
                              court={c.name}
                              start={zonedTime(o.startsAt, timeZone)}
                              end={zonedTime(o.endsAt, timeZone)}
                              title={occupationText(o)}
                              aria-disabled={href ? undefined : true}
                              onClick={href ? () => router.push(href) : undefined}
                              className="static"
                            />
                          );
                        })}
                        {dayBookings.map((b) => (
                          <BookingBlock
                            key={b.id}
                            court={c.name}
                            start={zonedTime(b.startsAt, timeZone)}
                            end={zonedTime(b.endsAt, timeZone)}
                            title={bookingTitle(b)}
                            payment={blockPayment(b)}
                            origin={blockOrigin(b)}
                            players={blockPlayers(b)}
                            fixed={isFixedBooking(b)}
                            past={Date.parse(b.endsAt) <= now.getTime()}
                            selected={selectedId === b.id}
                            aria-haspopup="dialog"
                            onClick={() => onBooking(b)}
                            className="static"
                          />
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
