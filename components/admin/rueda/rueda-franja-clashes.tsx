"use client";

import { useEffect, useId } from "react";
import Link from "next/link";
import { CalendarDays, X } from "lucide-react";
import { franjaClashRows, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";

interface ListProps {
  clashes:    FranjaClashes;
  /** Nombre de cada pista por su id. */
  courtNames: ReadonlyMap<string, string>;
  /** La zona del club: en ella se leen el día y la hora. */
  timeZone:   string;
}

/**
 * Lo que ya ocupa las pistas de la rueda a su hora (el `details` del 409
 * COURT_BLOCK_HAS_CONFLICTS): código o nombre, pista, día y hora, el cliente si
 * se sabe y un enlace al calendario de ese día. El enlace se abre en otra
 * pestaña: quien crea o cambia la rueda no pierde lo que lleva escrito.
 */
export function RuedaFranjaClashes({ clashes, courtNames, timeZone }: ListProps) {
  const rows = franjaClashRows(clashes, { courtName: (id) => courtNames.get(id) ?? "Pista", timeZone });
  return (
    <ul aria-label="Lo que ocupa las pistas de la rueda" className="max-h-60 space-y-1.5 overflow-y-auto">
      {rows.map((row) => (
        <li key={row.key} className="flex items-start justify-between gap-3 rounded-md border border-border bg-secondary/40 px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-foreground">
              {row.title}
              {row.customer && <span className="font-normal text-muted-foreground"> · {row.customer}</span>}
            </p>
            <p className="text-muted-foreground">{row.court} · {row.dayLabel} · {row.time}</p>
          </div>
          <Link
            href={row.calendarHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ver el calendario de ${row.dayLabel} (${row.title})`}
            className="inline-flex shrink-0 items-center gap-1 text-[#D4AF37] hover:underline"
          >
            <CalendarDays size={12} /> Ver día
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface DialogProps extends ListProps {
  /** Lo que dice el back de este caso (crear, cambiar o reabrir): se enseña tal cual. */
  message: string;
  onClose: () => void;
}

/**
 * El 409 de una franja ocupada, en un diálogo que se queda abierto hasta
 * cerrarlo (un aviso que se va solo no da tiempo a leer ni a apuntar la lista).
 */
export function RuedaFranjaClashesDialog({ message, onClose, ...list }: DialogProps) {
  const titleId = useId();
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="font-heading text-lg text-foreground">Las pistas ya están ocupadas</h2>
            <p role="alert" className="text-sm text-muted-foreground mt-1">{message}</p>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground">
            <X size={15} />
          </button>
        </div>
        <RuedaFranjaClashes {...list} />
        <div className="flex justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:bg-secondary transition-colors">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
