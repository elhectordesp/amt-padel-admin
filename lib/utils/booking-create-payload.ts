/**
 * Lo que manda «Crear reserva» (el alta del club), a partir de lo que hay en el
 * formulario. Puro: lo usan los dos temas, así que la misma entrada da la misma
 * petición en los dos.
 */
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type { CreateBookingPayload } from "@/types/bookings";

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
  /** «Cobrada ahora», con su método y su importe (null si lo escrito no es un importe); null si no se marca. */
  payNow:            { method: CounterPaymentMethod; amountCents: number | null } | null;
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
