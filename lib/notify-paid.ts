import { toast } from "@/lib/toast";

/**
 * El aviso de un cobro hecho desde las pantallas A (R2a): con «Deshacer»
 * durante 10 s si el cobro se puede deshacer (`undo`), y si no, un aviso de
 * éxito normal. `href` es la reserva, para el aviso de error si deshacer falla
 * o llega tarde. Lo usan la hoja de la reserva, la ficha y el calendario, con el
 * `outcome` que da `PaymentForm`/`PaymentDialog` en `onPaid`.
 */
export function notifyPaid({
  message,
  undo,
  href,
}: {
  message: string;
  undo?: () => Promise<unknown>;
  href: string;
}): void {
  if (undo) toast.undo({ message, onUndo: undo, href });
  else toast.success(message);
}
