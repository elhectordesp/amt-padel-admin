/**
 * Lo puro del calendario de A (contrato de R2a, E3-2 y E3-3): las URLs, lo que
 * pinta cada bloque, los textos de la hoja de la reserva y la rejilla del día
 * con un bloque por bloqueo (no una celda por media hora). Sin React: lo usan
 * la página, la rejilla, la hoja y sus tests.
 */
import type { BookingBlockKind, BookingBlockPayment, BookingBlockPlayers } from "@/components/ui/booking-block";
import { formatAmountCents, formatCount, formatDateLong, formatDateShort, formatRelative, formatTimeRange } from "@/lib/format";
import type { StatusTone } from "@/lib/status";
import { bookingHolder, isUnpaid } from "@/lib/utils/booking-labels";
import type { DayGrid, DayPeriod } from "@/lib/utils/booking-day-grid";
import { paymentMethodLabel } from "@/lib/utils/booking-payment";
import { activeParticipants, bookingCapacity } from "@/lib/utils/booking-participants";
import { partsOpenDebtCents } from "@/lib/utils/booking-parts";
import type { Court, CourtOccupation, CourtOccupationKind } from "@/types";
import type { Booking, BookingStatus } from "@/types/bookings";

export const CALENDAR_PATH = "/mi-club/reservas/calendario";

/**
 * La URL del calendario: la franja y, si no es hoy, el día. Al volver de la
 * ficha o al recargar, el calendario está donde estaba.
 */
export function calendarHref(period: DayPeriod, day: string | null): string {
  const params = [day && `fecha=${day}`, period !== "todo" && `franja=${period}`].filter(Boolean);
  return params.length === 0 ? CALENDAR_PATH : `${CALENDAR_PATH}?${params.join("&")}`;
}

/** A dónde vuelve la ficha de una reserva (`?volver`): este día y esta franja, como en el tema actual. */
export function calendarBackHref(day: string, period: DayPeriod): string {
  const franja = period === "todo" ? "" : `&franja=${period}`;
  return `${CALENDAR_PATH}?fecha=${day}${franja}`;
}

/** La ficha de la reserva, con la vuelta al calendario si se da. */
export function bookingHref(bookingId: string, back?: string): string {
  const path = `/mi-club/reservas/bookings/${bookingId}`;
  return back ? `${path}?volver=${encodeURIComponent(back)}` : path;
}

/** El día de `?fecha=` si es una fecha válida (AAAA-MM-DD). */
export function dayFromParam(value: string | null): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;
}

const LONG_DAY = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * «jueves 3 de diciembre», para el nombre de un hueco (spec §4.22). Intl pone
 * una coma tras el día de la semana: se compone con sus piezas. Los días van
 * sin hora: a mediodía en UTC, que es el mismo día en cualquier zona.
 */
export function dayLabelLong(dayKey: string): string {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const p of LONG_DAY.formatToParts(new Date(`${dayKey}T12:00:00Z`))) parts[p.type] = p.value;
  return `${parts.weekday} ${parts.day} de ${parts.month}`;
}

/** «Jueves, 3 de diciembre · 28 reservas» (spec §3.5); sin saber cuántas, solo la fecha. */
export function daySubtitle(dayKey: string, count: number | null): string {
  const date = formatDateLong(`${dayKey}T12:00:00Z`, "UTC");
  return count === null ? date : `${date} · ${formatCount(count, "reserva", "reservas")}`;
}

// ── El bloque ───────────────────────────────────────────────────────────────

/**
 * El cobro que pinta el bloque (spec §4.22). Con partes, lo que falta solo se
 * sabe en su hoja: el bloque dice «Por cobrar» sin importe, salvo si lo único
 * que queda es lo apuntado a deber, que el listado sí trae.
 */
export function blockPayment(b: Booking): BookingBlockPayment | undefined {
  if (b.status === "CANCELLED" || b.paymentMethod === null) return undefined;
  if (b.paymentMethod === "VOUCHER") return { state: "voucher" };
  const parts = b.partsSummary;
  if (parts) {
    if (parts.pending > 0) return { state: "partial" };
    const owed = partsOpenDebtCents(parts);
    return owed > 0 ? { state: "partial", pendingCents: owed } : { state: "paid" };
  }
  if (isUnpaid(b)) return { state: "unpaid", amountCents: b.priceCents };
  // Sin importe no hay nada que cobrar
  return b.paymentMethod === "PENDING" ? undefined : { state: "paid" };
}

/** Los jugadores: «4 jugadores» o, si es abierta, «Abierta · 2/4». */
export function blockPlayers(b: Booking): BookingBlockPlayers {
  return { count: activeParticipants(b).length, open: b.matchMode === "OPEN", capacity: bookingCapacity(b) };
}

/** De dónde viene, solo cuando se sabe: una reserva de mostrador es «Por teléfono». */
export function blockOrigin(b: Booking): string | undefined {
  return b.matchMode === "ADMIN_MANUAL" ? "Por teléfono" : undefined;
}

/** El titular; sin él, «Reserva abierta · 2/4» o su código. */
export function bookingTitle(b: Booking): string {
  const holder = bookingHolder(b);
  if (holder) return holder;
  if (b.matchMode === "OPEN") return `Reserva abierta · ${activeParticipants(b).length}/${bookingCapacity(b)}`;
  return `Reserva ${b.shortCode}`;
}

/** El tipo de bloque de lo que ocupa una pista sin ser una reserva (spec §4.22, tabla de fondos). */
export function occupationBlockKind(kind: CourtOccupationKind | null | undefined): BookingBlockKind {
  if (kind === "CLASS") return "class";
  if (kind === "TOURNAMENT" || kind === "LEAGUE" || kind === "RUEDA" || kind === "EVENT") return "event";
  return "blocked";
}

// ── La hoja de la reserva ───────────────────────────────────────────────────

export interface Chip {
  tone: StatusTone;
  label: string;
}

/** «Pista 2 · jue 3 dic, 10:00–11:30 · 90 min», en la zona del club. */
export function bookingConcept(b: Booking, timeZone: string, now: Date = new Date()): string {
  const court = b.court?.name ?? "Pista";
  return `${court} · ${formatDateShort(b.startsAt, timeZone, now)}, ${formatTimeRange(b.startsAt, b.endsAt, timeZone)} · ${b.durationMinutes} min`;
}

/** El chip del cobro (spec §5.3): «Cobrada», «Sin cobrar · 20,00 €», «Cobrada en parte», «Con bono», «A deber · 5,00 €». */
export function paymentChip(b: Booking): Chip | null {
  if (b.status === "CANCELLED" || b.paymentMethod === null) return null;
  if (b.paymentMethod === "VOUCHER") return { tone: "success", label: "Con bono" };
  const parts = b.partsSummary;
  if (parts) {
    if (parts.pending > 0) {
      return { tone: "warning", label: parts.pending === parts.count ? "Sin cobrar" : "Cobrada en parte" };
    }
    const owed = partsOpenDebtCents(parts);
    return owed > 0 ? { tone: "warning", label: `A deber · ${formatAmountCents(owed)}` } : { tone: "success", label: "Cobrada" };
  }
  if (isUnpaid(b)) return { tone: "warning", label: `Sin cobrar · ${formatAmountCents(b.priceCents)}` };
  return b.paymentMethod === "PENDING" ? null : { tone: "success", label: "Cobrada" };
}

const STATUS_CHIP: Partial<Record<BookingStatus, Chip>> = {
  PENDING_INVITES: { tone: "warning", label: "Esperando invitaciones" },
  IN_PROGRESS: { tone: "info", label: "En curso" },
  COMPLETED: { tone: "neutral", label: "Completada" },
  CANCELLED: { tone: "neutral", label: "Cancelada" },
  WITHOUT_RESULT: { tone: "neutral", label: "Sin resultado" },
};

/** El estado de la reserva, solo si no está confirmada. */
export function statusChip(b: Pick<Booking, "status">): Chip | null {
  return STATUS_CHIP[b.status] ?? null;
}

/**
 * Cómo se cobró: «Cobrada · 20,00 € · Efectivo · hoy, 18:02». Un Bizum dice a
 * qué móvil llegó; sin fecha de cobro (reservas antiguas), sin ella.
 */
export function paidLine(b: Booking, timeZone: string, now: Date = new Date()): string {
  const amount = formatAmountCents(b.paidAmountCents ?? b.priceCents);
  const how =
    b.paymentMethod === "BIZUM" ? `Bizum · ${b.bizumPartnerName ?? "Club"}` : paymentMethodLabel(b.paymentMethod);
  const when = b.paidAt ? ` · ${formatRelative(b.paidAt, timeZone, now)}` : "";
  return `Cobrada · ${amount} · ${how}${when}`;
}

// ── La rejilla del día ──────────────────────────────────────────────────────

/** Una celda de la rejilla de A: una reserva o un bloqueo ocupan `span` filas desde `row`. */
export type CalendarCell =
  | { kind: "booking"; row: number; span: number; booking: Booking }
  | { kind: "occupation"; row: number; span: number; occupation: CourtOccupation }
  | { kind: "free"; row: number; span: 1; bookable: boolean }
  /** Tapada por la reserva o el bloqueo que empieza en `row`. */
  | { kind: "covered"; row: number; span: number };

export interface CalendarGrid {
  rows: number[];
  /** Una columna por pista, en el orden de `courts`; una celda por fila. */
  columns: CalendarCell[][];
}

/**
 * La rejilla del día para A, a partir de la de hoy (`buildDayGrid` y
 * `sliceDayGrid`): lo mismo, salvo que un bloqueo es un solo bloque con su
 * alto (hoy es una celda por media hora) y que cada celda tapada sabe de quién
 * es, para el teclado de la rejilla.
 */
export function calendarGrid(grid: DayGrid, courts: readonly Court[]): CalendarGrid {
  const columns = courts.map((court) => {
    const source = grid.cells[court.id] ?? [];
    const out: CalendarCell[] = [];
    // La reserva o el bloqueo que ocupa las filas siguientes
    let owner: { row: number; span: number } | null = null;
    source.forEach((cell, row) => {
      if (owner && row < owner.row + owner.span) {
        out.push({ kind: "covered", row: owner.row, span: owner.span });
        return;
      }
      owner = null;
      if (cell.kind === "booking") {
        owner = { row, span: cell.span };
        out.push({ kind: "booking", row, span: cell.span, booking: cell.booking });
      } else if (cell.kind === "blocked") {
        let span = 1;
        while (row + span < source.length) {
          const next = source[row + span];
          if (next.kind !== "blocked" || next.occupation !== cell.occupation) break;
          span += 1;
        }
        owner = { row, span };
        out.push({ kind: "occupation", row, span, occupation: cell.occupation });
      } else if (cell.kind === "free") {
        out.push({ kind: "free", row, span: 1, bookable: cell.bookable });
      } else {
        // `buildDayGrid` y `sliceDayGrid` solo tapan filas dentro del alto de la reserva
        // de arriba, que ya las ha cogido: esta rama no llega a pintarse
        out.push({ kind: "covered", row, span: 1 });
      }
    });
    return out;
  });
  return { rows: grid.rows, columns };
}
