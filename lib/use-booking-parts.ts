"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import {
  bookingPartsQK, bookingPartsService,
  type BookingPartsView, type PayPartsPayload, type UpdatePartPayload,
} from "@/lib/services/booking-parts";
import { daysText } from "@/lib/utils/accounts-config";
import { accountsErrorText } from "@/lib/utils/booking-parts";

/**
 * La hoja de partes de una reserva (módulo Cuentas), en los dos temas: la
 * vista y cada escritura (repartir, volver a entera, cambiar una parte,
 * cobrar, invitar, apuntar a deber, deshacer y devolver). Durante la ventana
 * de R2a, los arreglos van aquí y llegan a los dos temas (spec §2.9).
 *
 * Toda escritura devuelve la vista completa: se queda como la de la pantalla,
 * sin pedirla otra vez. Después, `onChanged` recarga lo demás (en la ficha,
 * `refreshBookingMoney`). Una sola escritura a la vez: `isPending`.
 */
export function useBookingParts(clubId: string, bookingId: string, onChanged: () => void) {
  const qc = useQueryClient();

  const view = useQuery({
    queryKey: bookingPartsQK.view(clubId, bookingId),
    queryFn: () => bookingPartsService.view(clubId, bookingId),
  });

  const write = useMutation({
    mutationFn: (run: () => Promise<BookingPartsView>) => run(),
    onSuccess: (next) => {
      qc.setQueryData(bookingPartsQK.view(clubId, bookingId), next);
      // Una deuda que nace vencida se apunta de largo plazo: se dice por qué
      if (next.debtNotice)
        toast.info(`Se apunta como de largo plazo porque ya ha pasado el plazo de ${daysText(next.debtNotice.expiryDays)}`);
      onChanged();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const run = (request: () => Promise<BookingPartsView>) => write.mutate(request);

  return {
    view,
    isPending: write.isPending,
    split: (count: number) => run(() => bookingPartsService.split(clubId, bookingId, count)),
    /** Vuelve a cobrar entera (solo con todas las partes pendientes). */
    removeAll: () => run(() => bookingPartsService.removeAll(clubId, bookingId)),
    update: (partId: string, data: UpdatePartPayload) =>
      run(() => bookingPartsService.update(clubId, bookingId, partId, data)),
    /** Sin `partIds`, cobra todas las partes pendientes. */
    pay: (payload: PayPartsPayload) => run(() => bookingPartsService.pay(clubId, bookingId, payload)),
    invite: (partId: string, reason: string) =>
      run(() => bookingPartsService.invite(clubId, bookingId, partId, reason)),
    debt: (partId: string, who: { clubCustomerId?: string; personName?: string }) =>
      run(() => bookingPartsService.debt(clubId, bookingId, partId, who)),
    undo: (partId: string) => run(() => bookingPartsService.undo(clubId, bookingId, partId)),
    refund: (partId: string, amountCents: number, reason: string) =>
      run(() => bookingPartsService.refund(clubId, bookingId, partId, amountCents, reason)),
  };
}
