"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { useDebtWarnings } from "@/lib/use-today-notices";
import { formatCents } from "@/lib/utils/booking-price";
import { debtPill } from "@/lib/utils/club-debts";

/** «Día 5 de 10», «Último día» (resaltada) o «Largo plazo». */
function DebtPill({ dayNumber, expiryDays, lastDay, longTerm }: {
  dayNumber:  number;
  expiryDays: number | null;
  lastDay:    boolean;
  longTerm:   boolean;
}) {
  const pill = debtPill({ dayNumber, expiryDays, lastDay, longTerm });
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
        pill.urgent
          ? "border-red-500/40 bg-red-500/15 text-red-500"
          : "border-border bg-secondary text-muted-foreground"
      }`}
    >
      {pill.label}
    </span>
  );
}

/**
 * «Deudas que avisan hoy» de la portada (F8, M2): las deudas abiertas que
 * están en un día de aviso o en su último día, con enlace a «Pendiente de
 * cobro» de la caja. Solo con el módulo «Cuentas» y para quien lee la caja;
 * sin avisos, no sale (`useDebtWarnings`).
 */
export function DebtWarningsNotice({ clubId }: { clubId: string }) {
  const { failed, visible, warnings, retry } = useDebtWarnings(clubId);

  // Un fallo no se pinta como «no hay avisos»
  if (failed) return <ErrorState title="No se pudieron cargar los avisos de deudas" onRetry={retry} />;
  if (!visible) return null;
  return (
    <section aria-label="Deudas que avisan hoy" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
        <AlertTriangle size={14} className="text-amber-500" /> Deudas que avisan hoy
      </h4>
      <ul className="divide-y divide-border">
        {warnings.map((w) => (
          <li key={w.id}>
            <Link href="/caja" className="-mx-2 flex flex-wrap items-center gap-3 rounded px-2 py-2 text-sm hover:bg-secondary/40">
              <span className="min-w-0 flex-1 truncate text-foreground">
                {w.name} <span className="text-muted-foreground">· {w.concept}</span>
              </span>
              <DebtPill dayNumber={w.dayNumber} expiryDays={null} lastDay={w.lastDay} longTerm={false} />
              <span className="text-xs text-muted-foreground">{formatCents(w.amountCents)}</span>
              <span className="text-xs text-muted-foreground">Cobrar ›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
