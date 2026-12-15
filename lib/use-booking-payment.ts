"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { bookingPartsQK } from "@/lib/services/booking-parts";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { clubVouchersQK, clubVouchersService } from "@/lib/services/club-vouchers";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import {
  bookingPaymentExpected, isPaymentConflict, unpaidExpected, type BookingPaymentSeen,
} from "@/lib/utils/booking-payment";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";

/** Lo que se cobra de una reserva entera. */
export interface BookingCollect {
  method:          CounterPaymentMethod;
  /** El precio de la reserva tal como lo ve quien cobra: si otro aparato lo ha cambiado, 409 en vez de cobrar otra cifra. */
  priceCents:      number;
  /** Lo que se cobra. Sin él, el back cobra el precio de la reserva. */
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
 *
 * Con la guarda de cobro (R2a): solo si sigue sin cobrar y con el precio que se
 * ve. Si otro aparato la ha cobrado o le ha cambiado el precio entretanto, o es
 * un segundo toque, el back da 409 PAYMENT_CHANGED y no cambia nada.
 */
export function bookingCollectRequest(bookingId: string, { method, priceCents, amountCents, bizumPartnerId }: BookingCollect) {
  return bookingsService.bookings.markPaid(bookingId, {
    method,
    ...(amountCents !== undefined ? { amountCents } : {}),
    ...(method === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
    expected: unpaidExpected(priceCents),
  });
}

/**
 * La petición de deshacer el cobro de una reserva entera. Siempre con el cobro
 * que se vio (`seen`: la ficha al abrir la confirmación, o lo que devolvió el
 * cobro), solo si sigue siendo ése: si otro aparato lo ha deshecho o cambiado,
 * 409 PAYMENT_CHANGED. Un cobro sin fecha (reservas antiguas) va con
 * `paidAt: null`. Sin los datos del cobro (borrados a los 6 años) no hay nada
 * que comparar y, sin guarda, no se deshace.
 */
export async function bookingUndoRequest(bookingId: string, seen: BookingPaymentSeen) {
  const expected = bookingPaymentExpected(seen);
  if (!expected) throw new Error("Esta reserva ya no tiene los datos de su cobro: no se puede deshacer.");
  return bookingsService.bookings.markPaid(bookingId, { method: "PENDING", expected });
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

  /**
   * Un 409 de la guarda de cobro (R2a): otro aparato ha cobrado o deshecho
   * esta reserva, o alguna de sus partes, entretanto. Se recarga la reserva y
   * su hoja de partes, y sale el mensaje del back, que dice qué ha pasado.
   * `true` si era eso y ya está avisado: lo usan también las ventanas de cobro
   * (`CollectModal`, con `onSubmitError`).
   */
  const onConflict = (err: unknown): boolean => {
    if (!isPaymentConflict(err)) return false;
    collected();
    toast.error((err as Error).message);
    return true;
  };

  /** Cobrarla entera desde su hoja de cobro, con un toque al método. */
  const collect = useMutation({
    mutationFn: (v: BookingCollect) => bookingCollectRequest(bookingId, v),
    onSuccess: () => {
      toast.success("Cobrado");
      collected();
    },
    onError: (err: unknown) => {
      if (!onConflict(err)) toast.error(accountsErrorText(err));
    },
  });

  /**
   * Deshacer el cobro desde la ficha, con la reserva tal como se veía al abrir
   * la confirmación (`mutate(seen)`): solo si su cobro sigue siendo ése.
   */
  const undo = useMutation({
    mutationFn: (seen: BookingPaymentSeen) => bookingUndoRequest(bookingId, seen),
    onSuccess: () => {
      toast.success("Cobro deshecho");
      onChanged();
    },
    onError: (err: unknown) => {
      if (!onConflict(err)) toast.error(backMessage(err, "No se pudo deshacer el cobro"));
    },
  });

  /**
   * El «Deshacer» del aviso tras cobrarla entera: deshace ese cobro (`paid`, lo
   * que devolvió el back al cobrar) y no otro. Recarga lo mismo que al cobrar,
   * también si ya había cambiado (409). No avisa: el aviso es `toast.undo`, que
   * dice «Cobro deshecho» o, si rechaza, el mensaje del back.
   */
  const undoCollected = (paid: BookingPaymentSeen) => (): Promise<void> =>
    bookingUndoRequest(bookingId, paid).then(
      () => collected(),
      (err: unknown) => {
        if (isPaymentConflict(err)) collected();
        throw err;
      },
    );

  /**
   * Cobrarla entera desde la ventana de cobro de A (`PaymentForm`): la misma
   * petición que `collect` y la misma recarga, sin su aviso «Cobrado» (en A lo
   * da `notifyPaid`), y con el «Deshacer» de ese cobro. Si falla, rechaza y la
   * ventana enseña el error; un 409 de la guarda, además, recarga y avisa.
   */
  const collectWithUndo = (v: BookingCollect): Promise<{ undo: () => Promise<void> }> =>
    bookingCollectRequest(bookingId, v).then(
      (paid) => {
        collected();
        return { undo: undoCollected(paid) };
      },
      (err: unknown) => {
        onConflict(err);
        throw err;
      },
    );

  const payWithVoucher = useMutation({
    mutationFn: (voucherId: string) => clubVouchersService.booking.use(clubId!, bookingId, voucherId),
    onSuccess: () => {
      toast.success("Reserva cobrada con bono");
      voucherChanged();
    },
    onError: (err: unknown) => toast.error(backMessage(err, "Error")),
  });

  /**
   * Pagarla con un bono desde la ventana de cobro de A (`PaymentForm`): la
   * misma petición y la misma recarga que `payWithVoucher`, sin su aviso (en A
   * lo da `notifyPaid`) y sin «Deshacer»: el bono no es dinero y se quita con
   * «Quitar el bono» (tabla de deshacer de R2a). Si falla, rechaza y la ventana
   * enseña el error (el back ya dice si la reserva está pagada).
   */
  const payWithVoucherInForm = (voucherId: string): Promise<Record<string, never>> =>
    clubVouchersService.booking.use(clubId!, bookingId, voucherId).then(() => {
      voucherChanged();
      return {};
    });

  const removeVoucher = useMutation({
    mutationFn: () => clubVouchersService.booking.remove(clubId!, bookingId),
    onSuccess: () => {
      toast.success("Bono quitado: la sesión vuelve al bono y la reserva queda sin cobrar");
      voucherChanged();
    },
    onError: (err: unknown) => toast.error(backMessage(err, "Error al quitar el bono")),
  });

  return { collect, collected, undo, payWithVoucher, removeVoucher, collectWithUndo, payWithVoucherInForm, onConflict };
}
