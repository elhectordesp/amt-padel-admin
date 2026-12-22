"use client";

import { Card } from "@/components/ui/card";
import { PersonName } from "@/components/ui/person-name";
import { formatAmountCents } from "@/lib/format";
import type { CashOfDay } from "@/lib/services/cash";
import { bizumReceiverTotals } from "@/lib/utils/print-cash";

/**
 * «Bizum por receptor» (solo con el módulo Cuentas): lo cobrado por Bizum según
 * a qué móvil llegó, el del club primero y luego cada socio por nombre. Un socio
 * que ya está de baja lo dice («De baja»): sus movimientos del día son suyos
 * aunque ya no pueda recibir. Sin desglose, no se pinta.
 */
export function CajaBizum({ cash }: { cash: Pick<CashOfDay, "bizumByReceiver" | "movements"> }) {
  const receivers = bizumReceiverTotals(cash);
  if (receivers.length === 0) return null;
  const inactive = new Set(cash.movements.filter((m) => m.bizumReceiverInactive).map((m) => m.bizumReceiver));
  return (
    <section aria-label="Bizum por receptor">
      <Card title="Bizum por receptor">
        <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          {receivers.map(([name, cents]) => (
            <li key={name} className="flex items-center gap-2">
              <PersonName person={{ name, inactive: inactive.has(name) }} />
              <span className="font-semibold tabular-nums">{formatAmountCents(cents)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
