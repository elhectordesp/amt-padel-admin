/**
 * Los chips de una reserva en las pantallas A (spec §5.3 y R2a): su cobro, si
 * es fija y su estado cuando no está confirmada. Los usan la ficha (cabecera) y
 * la lista (columna «Cobro»). Solo con lo que trae la reserva: el resumen de
 * partes da cuántas hay de cada estado, no sus importes.
 */
import { formatAmountCents } from "@/lib/format";
import type { StatusTone } from "@/lib/status";
import type { Booking, BookingStatus } from "@/types/bookings";

export interface BookingChip {
  tone:  StatusTone;
  label: string;
}

/**
 * «Cobrada», «Sin cobrar · 20,00 €», «Cobrada en parte», «Con bono» o
 * «A deber · 5,50 €». Sin chip: cancelada, sin nada que cobrar (precio 0) o sin
 * datos de cobro (el back los borra a los 6 años).
 */
export function bookingPaymentChip(
  b: Pick<Booking, "status" | "paymentMethod" | "priceCents" | "partsSummary">,
): BookingChip | null {
  if (b.status === "CANCELLED" || b.paymentMethod === null) return null;
  if (b.paymentMethod === "VOUCHER") return { tone: "success", label: "Con bono" };
  const s = b.partsSummary;
  if (s) {
    if (s.pending > 0) {
      if (s.paid > 0) return { tone: "warning", label: "Cobrada en parte" };
      // Con alguna invitada o a deber, lo que falta ya no es el precio entero
      const untouched = s.debt === 0 && s.invited === 0;
      return { tone: "warning", label: untouched ? `Sin cobrar · ${formatAmountCents(b.priceCents)}` : "Sin cobrar" };
    }
    if (s.debt > 0) {
      return { tone: "warning", label: s.debtCents ? `A deber · ${formatAmountCents(s.debtCents)}` : "A deber" };
    }
    return { tone: "success", label: "Cobrada" };
  }
  if (b.paymentMethod === "PENDING") {
    return b.priceCents > 0 ? { tone: "warning", label: `Sin cobrar · ${formatAmountCents(b.priceCents)}` } : null;
  }
  return { tone: "success", label: "Cobrada" };
}

const STATUS: Record<Exclude<BookingStatus, "CONFIRMED">, BookingChip> = {
  PENDING_INVITES: { tone: "warning", label: "Esperando invitaciones" },
  IN_PROGRESS:     { tone: "info", label: "En curso" },
  COMPLETED:       { tone: "neutral", label: "Completada" },
  WITHOUT_RESULT:  { tone: "neutral", label: "Sin resultado" },
  CANCELLED:       { tone: "neutral", label: "Cancelada" },
};

/** El estado, solo si no está confirmada: confirmada es lo normal y no se dice. */
export function bookingStatusChip(b: Pick<Booking, "status">): BookingChip | null {
  return b.status === "CONFIRMED" ? null : STATUS[b.status];
}

export const FIXED_CHIP: BookingChip = { tone: "neutral", label: "Fija" };
