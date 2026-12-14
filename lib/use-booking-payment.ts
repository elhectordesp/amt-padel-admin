"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { bookingPartsQK } from "@/lib/services/booking-parts";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { clubVouchersQK, clubVouchersService } from "@/lib/services/club-vouchers";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";

/** Lo que se cobra de una reserva entera. */
export interface BookingCollect {
  method:          CounterPaymentMethod;
  /** Sin él, el back cobra el precio de la reserva. */
  amountCents?:    number;
  /** Solo con Bizum y el módulo Cuentas: el socio a cuyo móvil llegó, o null para «Club». Sin él, no se manda. */
  bizumPartnerId?: string | null;
}

/**
 * La petición de cobrar una reserva entera: la misma desde la ficha, su hoja
 * de cobro y la Caja («Sin cobrar»). Hoy tiene dos formas, y las dos se
 * quedan así en R2a: la hoja de cobro (con Cuentas) no manda el importe y el
 * back pone el precio; la ventana de cobro (sin Cuentas, «otro importe» y la
 * Caja), sí.
 */
export function bookingCollectRequest(bookingId: string, { method, amountCents, bizumPartnerId }: BookingCollect) {
  return bookingsService.bookings.markPaid(bookingId, {
    method,
    ...(amountCents !== undefined ? { amountCents } : {}),
    ...(method === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
  });
}

/**
 * Lo que cambia al mover el dinero de una reserva (cobrarla, deshacer su
 * cobro, sus partes, un bono o una venta en ella): su ficha, las listas (el
 * calendario y «Hoy» cuelgan de ellas) y la caja.
 */
export function refreshBookingMoney(qc: QueryClient, bookingId: string) {
  qc.invalidateQueries({ queryKey: bookingsQK.bookingDetail(bookingId) });
  qc.invalidateQueries({ queryKey: ["bookings", "list"] });
  qc.invalidateQueries({ queryKey: ["club-cash"] });
}

/** El mensaje del back, si lo hay; si no, el del error o, sin él, el de reserva. */
function backMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    fallback
  );
}

interface Options {
  clubId:    string | null;
  bookingId: string;
  /** Lo que recarga la pantalla tras cualquier cambio; en la ficha, `refreshBookingMoney`. */
  onChanged: () => void;
}

/**
 * El cobro de una reserva entera, en los dos temas: cobrarla, deshacer el
 * cobro, pagarla con un bono y quitárselo. Cada uno con su petición, lo que
 * recarga y sus avisos. Durante la ventana de R2a, los arreglos van aquí y
 * llegan a los dos temas (spec §2.9, «Congelación»).
 *
 * Los avisos y la recarga van en las opciones de la mutación, no en las de
 * `mutate`: así se ejecutan aunque la pantalla ya se haya cerrado.
 */
export function useBookingPayment({ clubId, bookingId, onChanged }: Options) {
  const qc = useQueryClient();

  /** Tras cobrar la reserva entera desde su hoja: la hoja de partes y lo que recargue la pantalla. */
  const collected = () => {
    if (clubId) qc.invalidateQueries({ queryKey: bookingPartsQK.view(clubId, bookingId) });
    onChanged();
  };

  /** Un bono cambia también los bonos del club (sus sesiones). */
  const voucherChanged = () => {
    onChanged();
    if (clubId) qc.invalidateQueries({ queryKey: clubVouchersQK.all(clubId) });
  };

  /** Cobrarla entera desde su hoja de cobro, con un toque al método. */
  const collect = useMutation({
    mutationFn: (v: BookingCollect) => bookingCollectRequest(bookingId, v),
    onSuccess: () => {
      toast.success("Cobrado");
      collected();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const undo = useMutation({
    mutationFn: () => bookingsService.bookings.markPaid(bookingId, { method: "PENDING" }),
    onSuccess: () => {
      toast.success("Cobro deshecho");
      onChanged();
    },
    onError: (err: unknown) => toast.error(backMessage(err, "No se pudo deshacer el cobro")),
  });

  const payWithVoucher = useMutation({
    mutationFn: (voucherId: string) => clubVouchersService.booking.use(clubId!, bookingId, voucherId),
    onSuccess: () => {
      toast.success("Reserva cobrada con bono");
      voucherChanged();
    },
    onError: (err: unknown) => toast.error(backMessage(err, "Error")),
  });

  const removeVoucher = useMutation({
    mutationFn: () => clubVouchersService.booking.remove(clubId!, bookingId),
    onSuccess: () => {
      toast.success("Bono quitado: la sesión vuelve al bono y la reserva queda sin cobrar");
      voucherChanged();
    },
    onError: (err: unknown) => toast.error(backMessage(err, "Error al quitar el bono")),
  });

  return { collect, collected, undo, payWithVoucher, removeVoucher };
}
