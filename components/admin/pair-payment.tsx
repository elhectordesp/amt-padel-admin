"use client";

import { formatEuros, isFreeRegistration, pairAmount } from "@/lib/utils/registration-amounts";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

/**
 * El pago de cada jugador de la pareja (se cobra por jugador): uno debajo
 * del otro, en el orden de la columna de la pareja, y debajo lo pagado de la
 * pareja sobre su total. Con `withNames`, cada uno con su nombre (para las
 * tarjetas del móvil, sin esa columna al lado). Con `readOnly` (sin permiso
 * de caja, que es quien cobra) el estado se ve pero no se abre el pago. En una
 * rueda (`perPlayer`), un suelto debe solo su mitad. A 0 € y sin ningún cobro,
 * no se debe nada: «Gratis», en tono apagado, en lugar de «Sin cobrar».
 */
export function PairPayment({
  registration,
  onEdit,
  withNames = false,
  readOnly = false,
  perPlayer = false,
}: {
  registration: AdminRegistration;
  onEdit:       (player: PaymentPlayer) => void;
  withNames?:   boolean;
  readOnly?:    boolean;
  perPlayer?:   boolean;
}) {
  const amount = pairAmount(registration, { perPlayer });
  // Un suelto de una rueda es un solo jugador: lo suyo no es «de la pareja»
  const totalOf = perPlayer && !registration.partnerId ? "del jugador" : "de la pareja";
  const free = isFreeRegistration(registration);
  return (
    // min-w-0: dentro de una fila flex, sin él no se recorta el nombre y empuja lo de al lado
    <div className="flex flex-col items-start gap-0.5 min-w-0">
      {pairPlayers(registration).map(({ player, name, payment }) => {
        const tone = payment.paid ? "text-green-400" : free ? "text-muted-foreground" : "text-yellow-400";
        const status = payment.paid ? "Cobrado" : free ? "Gratis" : "Sin cobrar";
        // El nombre entero (dos compañeros pueden llamarse igual), cortado si no cabe
        const label = (
          <>
            {withNames && <span className="truncate text-muted-foreground font-normal">{name.trim()}:&nbsp;</span>}
            <span className="shrink-0">{status}</span>
          </>
        );
        return readOnly ? (
          <span key={player} className={`flex max-w-full text-xs font-medium ${tone}`}>{label}</span>
        ) : (
          <button
            key={player}
            onClick={() => onEdit(player)}
            aria-label={`Pago de ${name.trim()}: ${status}`}
            title={`Pago de ${name}: ver / editar`}
            className={`flex max-w-full text-xs font-medium underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-70 ${tone}`}
          >
            {label}
          </button>
        );
      })}
      <span className="text-[10px] text-muted-foreground whitespace-nowrap" title={`Cobrado / total ${totalOf}`}>
        {formatEuros(amount.paid)} / {formatEuros(amount.total)}
      </span>
    </div>
  );
}
