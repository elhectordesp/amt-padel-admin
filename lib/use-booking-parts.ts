"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import {
  bookingPartsQK, bookingPartsService,
  type BookingPart, type BookingPartsView, type PayPartsPayload, type UndoPartPayment, type UpdatePartPayload,
} from "@/lib/services/booking-parts";
import { daysText } from "@/lib/utils/accounts-config";
import { accountsErrorText, paidPartsExpected, partUndoExpected, pendingPartIds } from "@/lib/utils/booking-parts";
import { isPaymentConflict } from "@/lib/utils/booking-payment";

/** Una parte cobrada cuyos datos de cobro se borraron (6 años): sin ellos no hay guarda con la que pedírselo al back. */
const NO_PAYMENT_DATA = "Esta parte ya no tiene los datos de su cobro: no se puede deshacer.";

/** Una escritura de la hoja. `quiet`: su error lo enseña quien llama (la ventana de cobro de A). */
interface Write {
  request: () => Promise<BookingPartsView>;
  quiet?:  boolean;
}

/**
 * La hoja de partes de una reserva (módulo Cuentas), en los dos temas: la
 * vista y cada escritura (repartir, volver a entera, cambiar una parte,
 * cobrar, invitar, apuntar a deber, deshacer y devolver). Durante la ventana
 * de R2a, los arreglos van aquí y llegan a los dos temas (spec §2.9).
 *
 * Toda escritura devuelve la vista completa: se queda como la de la pantalla,
 * sin pedirla otra vez. Después, `onChanged` recarga lo demás (en la ficha,
 * `refreshBookingMoney`). Una sola escritura a la vez: `isPending`.
 *
 * Guarda de cobro (R2a): cobrar manda siempre los `partIds` de la hoja que se
 * ve. Un 409 (PAYMENT_CHANGED o BOOKING_PARTS_LOCKED: otro aparato ha tocado
 * alguna parte) recarga la hoja y la reserva y enseña el mensaje del back.
 */
export function useBookingParts(clubId: string, bookingId: string, onChanged: () => void) {
  const qc = useQueryClient();

  const view = useQuery({
    queryKey: bookingPartsQK.view(clubId, bookingId),
    queryFn: () => bookingPartsService.view(clubId, bookingId),
  });

  /** Tras un 409 de la guarda: la hoja y la reserva, como están ahora en el back. */
  const reload = () => {
    qc.invalidateQueries({ queryKey: bookingPartsQK.view(clubId, bookingId) });
    onChanged();
  };

  const write = useMutation({
    mutationFn: ({ request }: Write) => request(),
    onSuccess: (next) => {
      qc.setQueryData(bookingPartsQK.view(clubId, bookingId), next);
      // Una deuda que nace vencida se apunta de largo plazo: se dice por qué
      if (next.debtNotice)
        toast.info(`Se apunta como de largo plazo porque ya ha pasado el plazo de ${daysText(next.debtNotice.expiryDays)}`);
      onChanged();
    },
    onError: (err: unknown, { quiet }) => {
      if (isPaymentConflict(err)) {
        reload();
        toast.error((err as Error).message);
      } else if (!quiet) toast.error(accountsErrorText(err));
    },
  });
  const run = (request: () => Promise<BookingPartsView>) => write.mutate({ request });

  /** Lo que se cobra: las partes indicadas o, sin ellas, las pendientes de la hoja que se ve (nunca «las que queden en el back»). */
  const withSeenParts = (payload: PayPartsPayload): PayPartsPayload & { partIds: string[] } => {
    if (payload.partIds) return { ...payload, partIds: payload.partIds };
    if (!view.data) throw new Error("La hoja de cobro aún no se ha cargado. Vuelve a intentarlo.");
    return { ...payload, partIds: pendingPartIds(view.data) };
  };

  /**
   * El «Deshacer» del aviso tras cobrar partes: deshace esos cobros, todos o
   * ninguno, solo si siguen como quedaron. Recarga como una escritura, y la
   * hoja y la reserva también si ya habían cambiado (409). No avisa: el aviso
   * es `toast.undo`, que dice «Cobro deshecho» o, si rechaza, el mensaje del back.
   */
  const undoPaid = (parts: UndoPartPayment[]) => (): Promise<void> =>
    bookingPartsService.undoPayments(clubId, bookingId, parts).then(
      (next) => {
        qc.setQueryData(bookingPartsQK.view(clubId, bookingId), next);
        onChanged();
      },
      (err: unknown) => {
        if (isPaymentConflict(err)) reload();
        throw err;
      },
    );

  return {
    view,
    isPending: write.isPending,
    split: (count: number) => run(() => bookingPartsService.split(clubId, bookingId, count)),
    /** Vuelve a cobrar entera (solo con todas las partes pendientes). */
    removeAll: () => run(() => bookingPartsService.removeAll(clubId, bookingId)),
    update: (partId: string, data: UpdatePartPayload) =>
      run(() => bookingPartsService.update(clubId, bookingId, partId, data)),
    /** Sin `partIds`, las partes pendientes de la hoja que se ve. */
    pay: (payload: PayPartsPayload) => run(() => bookingPartsService.pay(clubId, bookingId, withSeenParts(payload))),
    /**
     * Cobrar partes desde la ventana de cobro de A (`PaymentForm`): lo mismo
     * que `pay` (la misma escritura, con su `isPending`), sin aviso de error
     * (lo enseña la ventana, salvo el 409 de la guarda, que recarga y avisa), y
     * con el «Deshacer» de esos cobros si el back sabe deshacerlos.
     */
    payWithUndo: async (payload: PayPartsPayload): Promise<{ undo?: () => Promise<void> }> => {
      const sent = withSeenParts(payload);
      const next = await write.mutateAsync({
        request: () => bookingPartsService.pay(clubId, bookingId, sent),
        quiet: true,
      });
      const paid = paidPartsExpected(next, sent.partIds);
      return paid ? { undo: undoPaid(paid) } : {};
    },
    invite: (partId: string, reason: string) =>
      run(() => bookingPartsService.invite(clubId, bookingId, partId, reason)),
    debt: (partId: string, who: { clubCustomerId?: string; personName?: string }) =>
      run(() => bookingPartsService.debt(clubId, bookingId, partId, who)),
    /**
     * Quitar la deuda o la invitación de una parte (o deshacer su cobro sin la
     * guarda de importe), tal como se ve (`part`): solo si sigue en ese estado y,
     * si es un cobro, con ese método y esa fecha. Si otro aparato ya la ha
     * deshecho o cambiado, 409: recarga y avisa como cualquier escritura. El
     * cobro de una parte, en A, va por `undoPayment`.
     */
    undo: (part: BookingPart) =>
      run(() => {
        if (part.status === "PENDING") throw new Error("La parte ya está sin cobrar: no hay nada que deshacer.");
        const expected = partUndoExpected(part);
        if (!expected) throw new Error(NO_PAYMENT_DATA);
        return bookingPartsService.undo(clubId, bookingId, part.id, expected);
      }),
    /**
     * Deshacer el cobro de una parte cobrada, tal como se ve (`part`), desde
     * «⋯ Deshacer» de la ficha de A con su confirmación: solo si sigue siendo
     * ese cobro (la misma guarda que el «Deshacer» del aviso). Un 409 recarga
     * y avisa como cualquier escritura. Una parte a deber o invitada no es un
     * cobro: se deshace con `undo`.
     */
    undoPayment: (part: BookingPart) =>
      run(() => {
        const seen = paidPartsExpected({ parts: [part] }, [part.id]);
        // Sin método (datos borrados a los 6 años) no hay cobro que comparar, y sin guarda no se deshace
        if (!seen) throw new Error(NO_PAYMENT_DATA);
        return bookingPartsService.undoPayments(clubId, bookingId, seen);
      }),
    refund: (partId: string, amountCents: number, reason: string) =>
      run(() => bookingPartsService.refund(clubId, bookingId, partId, amountCents, reason)),
  };
}
