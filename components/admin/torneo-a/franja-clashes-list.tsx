"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { franjaClashRows, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";

/**
 * Lo que ya ocupa las pistas de una rueda a su hora (el 409 COURT_BLOCK_HAS_CONFLICTS):
 * código o nombre, pista, día y hora, y el enlace al calendario de ese día. El
 * back no manda nombres de clientes: el código de la reserva se busca en el
 * calendario. El enlace se abre en otra pestaña: quien está creando o duplicando
 * no pierde lo que lleva escrito.
 */
export function FranjaClashesList({
  clashes,
  courtNames,
  timeZone,
}: {
  clashes: FranjaClashes;
  /** Nombre de cada pista por su id. */
  courtNames: ReadonlyMap<string, string>;
  /** La zona del club: en ella se leen el día y la hora. */
  timeZone: string;
}) {
  const rows = franjaClashRows(clashes, { courtName: (id) => courtNames.get(id) ?? "Pista", timeZone });

  return (
    <ul aria-label="Lo que ocupa las pistas de la rueda" className="space-y-2">
      {rows.map((row) => (
        <li
          key={row.key}
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{row.title}</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {row.court} · {row.dayLabel} · {row.time}
            </p>
          </div>
          <Link
            href={row.calendarHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ver el calendario de ${row.dayLabel} (${row.title})`}
            className="-mr-1 inline-flex min-h-11 shrink-0 items-center gap-1.5 px-1 text-sm font-medium text-foreground underline underline-offset-2 hover:decoration-2"
          >
            <CalendarDays aria-hidden className="size-4" />
            Ver día
          </Link>
        </li>
      ))}
    </ul>
  );
}
