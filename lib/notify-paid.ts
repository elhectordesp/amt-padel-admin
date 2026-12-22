import { toast, type UndoToastOptions } from "@/lib/toast";

/**
 * El aviso de un cobro hecho desde las pantallas A: con «Deshacer» durante
 * 10 s si el cobro se puede deshacer (`undo`), y si no, un aviso de éxito
 * normal. Lo usan la hoja de la reserva, la ficha y el calendario (R2a), y la
 * ficha del cliente, la venta y la Caja (R2b), con el `outcome` que da
 * `PaymentForm`/`PaymentDialog` en `onPaid`.
 *
 * `href`, `hrefLabel`, `place` y `doneText` pasan tal cual a `toast.undo`: la
 * ficha donde se deshace a mano si el aviso falla o llega tarde y lo que dice.
 * Sin ellos, es el de las reservas (R2a): «Abrir la reserva», «hazlo desde la
 * reserva» y «Cobro deshecho». Sin `href`, el aviso de error no lleva enlace.
 */
export function notifyPaid({
  message,
  undo,
  ...where
}: {
  message: string;
  undo?: () => Promise<unknown>;
} & Pick<UndoToastOptions, "href" | "hrefLabel" | "place" | "doneText">): void {
  if (undo) toast.undo({ message, onUndo: undo, ...where });
  else toast.success(message);
}
