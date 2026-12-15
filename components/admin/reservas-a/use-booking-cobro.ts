"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { PaymentResult } from "@/components/admin/payment/use-payment-form";
import { bookingPartsQK, bookingPartsService, type BookingPartsView, type PayPartsPayload } from "@/lib/services/booking-parts";
import { bookingsService } from "@/lib/services/bookings";
import { clubVouchersQK, clubVouchersService } from "@/lib/services/club-vouchers";
import { bookingCollectRequest, useBookingPayment, type BookingCollect } from "@/lib/use-booking-payment";
import { accountsErrorText } from "@/lib/utils/booking-parts";

/** Cobrar partes desde A: siempre con las que se ven (`partIds`), nunca «todas las pendientes» del back. */
export type PayPartsRequest = PayPartsPayload & { partIds: string[] };

/**
 * Los cobros de una reserva que hace A con la ventana de cobro (`PaymentForm`)
 * y con el toque de una parte: esperan la respuesta (la ventana se queda
 * `busy` y, si falla, lo dice dentro) y devuelven el «Deshacer» del aviso
 * cuando el back sabe deshacer (tabla de deshacer de R2a).
 *
 * Por qué no son las mutaciones de `useBookingPayment` y `useBookingParts`:
 * esas ya dan su propio aviso («Cobrado», el error) y las de partes no
 * devuelven la respuesta, así que en A saldrían dos avisos y la ventana no
 * sabría cuándo ha terminado. Por eso aquí van la petición de E1
 * (`bookingCollectRequest`) y su recarga (`collected`), y solo lo que E1 no da
 * suelto (cobrar o deshacer partes, el bono) va a su servicio, con la misma
 * recarga que hace el hook. Lo demás (deshacer con confirmación, quitar el
 * bono, repartir, a deber, invitar, devolver) usa los hooks de E1 tal cual.
 *
 * Tras un error se recargan la reserva y sus partes: otro aparato pudo
 * cambiarlas, y así se ve lo que hay de verdad.
 */
export function useBookingCobro({
  clubId,
  bookingId,
  onChanged,
}: {
  clubId:    string;
  bookingId: string;
  /** Lo que recarga la pantalla tras cualquier cambio (en la ficha, `refreshBookingMoney`). */
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const payment = useBookingPayment({ clubId, bookingId, onChanged });
  /** La reserva, sus partes, sus listas y la caja. */
  const reload = payment.collected;

  /** Lo que devuelve una escritura de partes se queda como la vista, como en `useBookingParts`. */
  const showParts = (next: BookingPartsView) => {
    qc.setQueryData(bookingPartsQK.view(clubId, bookingId), next);
    onChanged();
  };

  const failed = (err: unknown): never => {
    reload();
    throw new Error(accountsErrorText(err));
  };

  /** Deshace el cobro de la reserva entera: lo que ofrece el aviso tras cobrarla. */
  const undoWhole = async () => {
    try {
      await bookingsService.bookings.markPaid(bookingId, { method: "PENDING" });
    } finally {
      reload();
    }
  };

  /** Deshace el cobro de una parte: lo que ofrece el aviso tras cobrar solo esa. */
  const undoPart = async (partId: string) => {
    const next = await bookingPartsService.undo(clubId, bookingId, partId).catch(failed);
    showParts(next);
  };

  /** Cobrar la reserva entera: con «Deshacer». */
  const collect = async (values: BookingCollect): Promise<PaymentResult> => {
    await bookingCollectRequest(bookingId, values).catch(failed);
    reload();
    return { undo: undoWhole };
  };

  /** Pagar con una sesión de un bono: sin «Deshacer», el bono no es dinero (se quita con «Quitar el bono»). */
  const payWithVoucher = async (voucherId: string): Promise<PaymentResult> => {
    await clubVouchersService.booking.use(clubId, bookingId, voucherId).catch(failed);
    onChanged();
    qc.invalidateQueries({ queryKey: clubVouchersQK.all(clubId) });
    return {};
  };

  /**
   * Cobrar partes. Con una sola, el aviso la deja deshacer; con varias, no:
   * deshacerlas una a una podría quedarse a medias (el back aún no las deshace
   * todas de una vez).
   */
  const payParts = async (request: PayPartsRequest): Promise<PaymentResult> => {
    const next = await bookingPartsService.pay(clubId, bookingId, request).catch(failed);
    showParts(next);
    const [only] = request.partIds;
    return request.partIds.length === 1 ? { undo: () => undoPart(only) } : {};
  };

  return { payment, collect, payWithVoucher, payParts };
}
