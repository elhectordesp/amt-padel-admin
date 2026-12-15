/**
 * Lo que manda «Crear reserva» (el alta del club), a partir de lo que hay en el
 * formulario. Puro: lo usan los dos temas, así que la misma entrada da la misma
 * petición en los dos.
 */
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type { CreateBookingPayload } from "@/types/bookings";

/** Lo que pide el back para el rango de un partido abierto (enteros, mín. 40). */
export const MIN_LSPA = 40;

/**
 * Si la reserva ya ha empezado (el club apunta una ya jugada o en juego). El
 * back la guarda como registro de la pista: nunca competitiva ni abierta
 * (fila 39; BOOKING_PAST_NOT_COMPETITIVE y BOOKING_PAST_OPEN_MATCH).
 */
export function hasStarted(startsAtIso: string, nowMs: number = Date.now()): boolean {
  return !!startsAtIso && Date.parse(startsAtIso) <= nowMs;
}

/** Error del rango LSPA (vacío = sin límite), o null si vale. */
export function lspaRangeError(min: string, max: string): string | null {
  const parse = (v: string) => (v.trim() ? Number(v) : null);
  const lo = parse(min);
  const hi = parse(max);
  for (const v of [lo, hi]) {
    if (v !== null && (!Number.isInteger(v) || v < MIN_LSPA)) {
      return `El LSPA es un número entero de ${MIN_LSPA} o más.`;
    }
  }
  if (lo !== null && hi !== null && lo > hi) {
    return "El LSPA mínimo no puede ser mayor que el máximo.";
  }
  return null;
}

/** Abierta a otros jugadores, con jugadores de la app o invitados, o por teléfono (solo el cliente). */
export type BookingCreateMode = "OPEN" | "PLAYERS" | "PHONE";

/** El formulario del alta, tal cual. */
export interface BookingCreateForm {
  courtId:           string;
  /** La hora elegida (ISO UTC): uno de los huecos libres. */
  startsAt:          string;
  durationMinutes:   number;
  mode:              BookingCreateMode;
  /** La casilla «Partido competitivo». */
  isCompetitive:     boolean;
  /** La hora ya ha empezado: se apunta como registro de la pista, nunca competitiva (fila 39). */
  started:           boolean;
  notes:             string;
  /** El cliente del club a quien se reserva, si lo hay. */
  clubCustomerId:    string | null;
  skipPlayerNotices: boolean;
  /** «Repetir cada semana»: una fija se cobra cada fecha a su tiempo, no al crearla. */
  repeat:            boolean;
  /**
   * «Cobrada ahora», con su método y su importe (null si lo escrito no es un
   * importe); null si no se marca. `bizumPartnerId`, solo si se preguntó a qué
   * móvil llegó el Bizum (con Cuentas): el socio, o null para «Club».
   */
  payNow:            { method: CounterPaymentMethod; amountCents: number | null; bizumPartnerId?: string | null } | null;
  /** El precio del hueco elegido: una reserva sin importe no se cobra al crearla. */
  slotPriceCents:    number;
  /** Nivel mínimo y máximo de una abierta, como se escriben (vacío = sin límite). */
  minLspa:           string;
  maxLspa:           string;
  /** Con jugadores: los de la app y los invitados por nombre. */
  players:           { id: string }[];
  guests:            { guestName: string }[];
}

export function buildBookingCreatePayload(f: BookingCreateForm): CreateBookingPayload {
  const base = {
    courtId: f.courtId,
    startsAt: f.startsAt,
    durationMinutes: f.durationMinutes,
    isCompetitive: f.isCompetitive && !f.started,
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
    ...(f.clubCustomerId ? { clubCustomerId: f.clubCustomerId } : {}),
    ...(f.skipPlayerNotices ? { skipPlayerNotices: true } : {}),
    ...(!f.repeat && f.payNow && f.slotPriceCents > 0
      ? {
          payNow: {
            method: f.payNow.method,
            ...(f.payNow.amountCents !== null ? { amountCents: f.payNow.amountCents } : {}),
            ...(f.payNow.method === "BIZUM" && f.payNow.bizumPartnerId !== undefined
              ? { bizumPartnerId: f.payNow.bizumPartnerId }
              : {}),
          },
        }
      : {}),
  };

  if (f.mode === "OPEN") {
    const min = f.minLspa.trim() ? Number(f.minLspa) : undefined;
    const max = f.maxLspa.trim() ? Number(f.maxLspa) : undefined;
    return {
      ...base,
      matchMode: "OPEN",
      ...(min !== undefined ? { openMatchMinLspa: min } : {}),
      ...(max !== undefined ? { openMatchMaxLspa: max } : {}),
    };
  }

  if (f.mode === "PHONE") {
    return { ...base, matchMode: "ADMIN_MANUAL" };
  }

  // PLAYERS
  const participants = [
    ...f.players.map((p) => ({ userId: p.id })),
    ...f.guests.map((g) => ({ guestName: g.guestName })),
  ];
  return {
    ...base,
    matchMode: f.guests.length > 0 ? "PRIVATE_WITH_GUESTS" : "PRIVATE_AMT",
    ...(participants.length > 0 ? { participants } : {}),
  };
}
