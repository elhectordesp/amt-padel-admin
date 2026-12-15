/**
 * Los chips de una reserva en las pantallas A (spec §5.3 y R2a): su cobro, si
 * es fija y su estado cuando no está confirmada. Los usan la hoja de la reserva
 * del calendario, la ficha (cabecera) y la lista (columna «Cobro»). Solo con lo
 * que trae la reserva: el resumen de partes da cuántas hay de cada estado y lo
 * apuntado a deber, no lo que falta por cobrar.
 */
import { formatAmountCents } from "@/lib/format";
import type { StatusTone } from "@/lib/status";
import { isUnpaid } from "@/lib/utils/booking-labels";
import { partsOpenDebtCents } from "@/lib/utils/booking-parts";
import type { Booking, BookingStatus } from "@/types/bookings";

export interface BookingChip {
  tone:  StatusTone;
  label: string;
}

/**
 * «Cobrada», «Sin cobrar · 20,00 €», «Cobrada en parte», «Con bono» o
 * «A deber · 5,50 €». Sin chip: cancelada, sin nada que cobrar (precio 0) o sin
 * datos de cobro (el back los borra a los 6 años).
 *
 * Con partes, lo que falta solo lo sabe su hoja (cada parte puede tener otro
 * precio): sin cobrar ninguna, «Sin cobrar» sin importe, como el bloque del
 * calendario («Por cobrar»). Con alguna sin cobrar no es «A deber» todavía.
 */
export function bookingPaymentChip(
  b: Pick<Booking, "status" | "paymentMethod" | "priceCents" | "partsSummary">,
): BookingChip | null {
  if (b.status === "CANCELLED" || b.paymentMethod === null) return null;
  if (b.paymentMethod === "VOUCHER") return { tone: "success", label: "Con bono" };
  const s = b.partsSummary;
  if (s) {
    if (s.pending > 0) return { tone: "warning", label: s.paid > 0 ? "Cobrada en parte" : "Sin cobrar" };
    if (s.debt > 0) {
      // Sin el importe (un back anterior no lo manda), «A deber» a secas: nunca «Cobrada»
      const owed = partsOpenDebtCents(s);
      return { tone: "warning", label: owed > 0 ? `A deber · ${formatAmountCents(owed)}` : "A deber" };
    }
    return { tone: "success", label: "Cobrada" };
  }
  if (isUnpaid(b)) return { tone: "warning", label: `Sin cobrar · ${formatAmountCents(b.priceCents)}` };
  // Sin importe no hay nada que cobrar
  return b.paymentMethod === "PENDING" ? null : { tone: "success", label: "Cobrada" };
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
