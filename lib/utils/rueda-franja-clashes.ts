/**
 * Lo que choca con las pistas de una rueda. Una rueda ocupa sus pistas, de su
 * inicio a su fin, desde que existe y hasta que termina; si al crearla, al
 * cambiar su horario o sus pistas o al reabrirla algo ya las ocupa (una reserva,
 * un bloqueo, el partido de otro torneo), el back responde 409
 * `COURT_BLOCK_HAS_CONFLICTS` con la lista en `details` (`FranjaClashes` en
 * `court-occupancy.ts` del back). La rueda no cancela nada: el trabajador tiene
 * que ver qué es y dónde para liberarlo.
 */

import { ApiError } from "@/lib/api";
import { formatInTimeZone, zonedDayKey, zonedTime } from "@/lib/utils/time-zone";

/** El código del 409 de una franja ocupada. */
export const COURT_BLOCK_HAS_CONFLICTS = "COURT_BLOCK_HAS_CONFLICTS";

/** Lo que el back manda en `details`: reservas, bloqueos y partidos o franjas de otras ruedas, con su pista y su hora (ISO). */
export interface FranjaClashes {
  bookings: {
    id:        string;
    shortCode: string;
    courtId:   string;
    startsAt:  string;
    endsAt:    string;
    /** El back no manda nombres ni contactos hoy; si algún día manda el cliente, se enseña. */
    customerName?: string | null;
  }[];
  blocks: { id: string; courtId: string; label: string; startsAt: string; endsAt: string }[];
  matches: { id: string; courtId: string; label: string; startsAt: string; endsAt: string; tournamentId: string | null }[];
}

/**
 * La lista de lo que choca, si el error es el 409 de una franja ocupada y trae
 * algo en `details`; null si es otro error o no hay nada que enseñar.
 */
export function franjaClashesOf(error: unknown): FranjaClashes | null {
  if (!(error instanceof ApiError) || error.code !== COURT_BLOCK_HAS_CONFLICTS) return null;
  const details = error.details as Partial<FranjaClashes> | null | undefined;
  if (!details || typeof details !== "object") return null;
  const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
  const clashes: FranjaClashes = {
    bookings: list(details.bookings),
    blocks:   list(details.blocks),
    matches:  list(details.matches),
  };
  return clashes.bookings.length + clashes.blocks.length + clashes.matches.length > 0 ? clashes : null;
}

/** Una fila de la lista: qué es, en qué pista, cuándo y a dónde ir a verlo. */
export interface FranjaClashRow {
  key:      string;
  kind:     "booking" | "block" | "match";
  /** «Reserva AB12», o lo que dice el bloqueo o el partido. */
  title:    string;
  court:    string;
  /** El día, en la zona del club: «vie, 4 dic». */
  dayLabel: string;
  /** La hora, en la zona del club: «18:00–19:30». */
  time:     string;
  customer: string | null;
  /** El calendario de reservas de ese día. */
  calendarHref: string;
}

/** El calendario de reservas de un día («YYYY-MM-DD»). */
export const calendarDayLink = (day: string) => `/mi-club/reservas/calendario?fecha=${day}`;

/**
 * Las filas de la lista, por hora y pista. Horas y días, en la zona del club
 * (las del back van en instantes); la pista, por su nombre (`courtName`).
 */
export function franjaClashRows(
  clashes: FranjaClashes,
  { courtName, timeZone }: { courtName: (courtId: string) => string; timeZone: string },
): FranjaClashRow[] {
  const row = (
    kind: FranjaClashRow["kind"],
    key: string,
    title: string,
    c: { courtId: string; startsAt: string; endsAt: string },
    customer: string | null = null,
  ): FranjaClashRow => ({
    key,
    kind,
    title,
    court:    courtName(c.courtId),
    dayLabel: formatInTimeZone(c.startsAt, timeZone, { weekday: "short", day: "numeric", month: "short" }),
    time:     `${zonedTime(c.startsAt, timeZone)}–${zonedTime(c.endsAt, timeZone)}`,
    customer,
    calendarHref: calendarDayLink(zonedDayKey(c.startsAt, timeZone)),
  });
  const items = [
    ...clashes.bookings.map((b) => ({ at: b.startsAt, value: row("booking", `booking-${b.id}`, `Reserva ${b.shortCode}`, b, b.customerName?.trim() || null) })),
    ...clashes.blocks.map((b) => ({ at: b.startsAt, value: row("block", `block-${b.id}`, b.label, b) })),
    ...clashes.matches.map((m) => ({ at: m.startsAt, value: row("match", `match-${m.id}`, m.label, m) })),
  ];
  return items
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || a.value.court.localeCompare(b.value.court, "es"))
    .map((item) => item.value);
}
