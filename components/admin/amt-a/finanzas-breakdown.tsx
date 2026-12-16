import { fmt, type BreakdownItem } from "@/components/admin/amt-a/finanzas-model";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { VatSplit } from "@/lib/utils/finance";

/** De dónde viene el dinero (y cuánto se va en gastos), con el porcentaje escrito: el color no lo dice solo. */
export function FinanzasBreakdown({
  items, income, costs, profit, loading,
}: {
  items: readonly BreakdownItem[];
  income: VatSplit;
  costs: VatSplit;
  profit: VatSplit;
  loading: boolean;
}) {
  return (
    <Card title="Desglose">
      {loading ? (
        <div className="space-y-3">
          <Skeleton variant="row" />
          <Skeleton variant="row" />
          <Skeleton variant="row" />
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const pct = item.total > 0 ? Math.round((item.value / item.total) * 100) : 0;
            return (
              <li key={item.label}>
                <div className="mb-1 flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-medium tabular-nums">{pct}% · {fmt(item.value)} €</span>
                </div>
                <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${item.bar}`} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <dl className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Ingresos totales</dt>
          <dd className="font-medium tabular-nums">{fmt(income.withVat)} €</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Gastos operativos</dt>
          <dd className="font-medium text-danger tabular-nums">-{fmt(costs.withVat)} €</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-border pt-1.5">
          <dt className="font-semibold">Beneficio neto</dt>
          <dd className="font-bold tabular-nums">{fmt(profit.withoutVat)} €</dd>
        </div>
      </dl>
    </Card>
  );
}
