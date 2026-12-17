"use client";

import { Stat } from "@/components/ui/stat";
import { formatAmountCents } from "@/lib/format";
import type { CashOfDay } from "@/lib/services/cash";
import { methodLabel } from "@/lib/utils/payment-methods";
import { methodsWithTotals } from "@/lib/utils/print-cash";

/** Lo cobrado en el día: una cifra por método (los que han cobrado algo) y el total del día, destacado. */
export function CajaKpis({ cash }: { cash: Pick<CashOfDay, "totalsByMethod" | "totalCents"> }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {methodsWithTotals(cash.totalsByMethod).map((m) => (
        <Stat key={m} label={methodLabel(m)} value={formatAmountCents(cash.totalsByMethod[m])} />
      ))}
      <Stat label="Total del día" value={formatAmountCents(cash.totalCents)} tone="primary" />
    </div>
  );
}
