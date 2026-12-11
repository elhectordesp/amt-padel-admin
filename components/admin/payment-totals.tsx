"use client";

import { formatEuros, paymentTotals } from "@/lib/utils/registration-amounts";
import type { PairRegistration } from "@/lib/utils/registration-pairs";

/**
 * Los cobros del torneo para la mesa: lo cobrado, lo pendiente y el total
 * de las parejas no canceladas, con la regla de precio por pareja y pago por
 * jugador (registration-amounts.ts). En una rueda (`perPlayer`), un suelto
 * debe solo la mitad. `cancelledCollected` (euros): lo cobrado en inscripciones
 * anuladas, que sigue en la caja: se suma a «Cobrado» y no cambia lo pendiente
 * ni el total, porque ya no deben nada.
 */
export function PaymentTotals({
  pairs,
  perPlayer = false,
  cancelledCollected = 0,
}: {
  pairs: Pick<PairRegistration, "status" | "primary">[];
  perPlayer?: boolean;
  cancelledCollected?: number;
}) {
  const { collected, pending, total } = paymentTotals(pairs, { perPlayer });
  return (
    <div
      role="group"
      aria-label={perPlayer ? "Cobros de la rueda" : "Cobros del torneo"}
      title={cancelledCollected > 0 ? "«Cobrado» incluye lo cobrado en inscripciones anuladas" : "Sin las parejas canceladas"}
      className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground"
    >
      <span>
        Cobrado <strong className="font-semibold text-green-400">{formatEuros(collected + cancelledCollected)}</strong>
        {cancelledCollected > 0 && <> (con {formatEuros(cancelledCollected)} de anuladas)</>}
      </span>
      <span>Sin cobrar <strong className="font-semibold text-yellow-400">{formatEuros(pending)}</strong></span>
      <span>Total <strong className="font-semibold text-foreground">{formatEuros(total)}</strong></span>
    </div>
  );
}
