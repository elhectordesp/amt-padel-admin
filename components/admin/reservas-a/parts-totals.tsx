import { cn } from "@/lib/utils";
import { formatAmountCents } from "@/lib/format";
import type { BookingPartsView } from "@/lib/services/booking-parts";

/** Con su signo («+0,50 €», «−0,50 €»); sin diferencia, «0,00 €». */
function signedCents(cents: number): string {
  return cents > 0 ? `+${formatAmountCents(cents)}` : formatAmountCents(cents);
}

/**
 * Los totales de las partes en la ficha A, los mismos que la hoja de partes de
 * hoy, para que cuadren a la vista: precio de la pista = total a cobrar +
 * invitaciones − otros precios, y lo a cobrar es lo cobrado + lo que queda «Por
 * cobrar» + lo que queda a deber.
 */
export function PartsTotals({ view }: { view: Pick<BookingPartsView, "priceCents" | "totals"> }) {
  const t = view.totals;
  const toCollect = t.partsCents - t.invitedCents;
  const cells: { label: string; value: string; strong?: boolean; tone?: string }[] = [
    { label: "Precio de la pista", value: formatAmountCents(view.priceCents) },
    { label: "Invitaciones", value: formatAmountCents(t.invitedCents) },
    { label: "Otros precios", value: signedCents(t.adjustmentCents) },
    { label: "Total a cobrar", value: formatAmountCents(toCollect), strong: true },
    { label: "Cobrado", value: formatAmountCents(t.collectedCents), tone: t.collectedCents > 0 ? "text-success" : undefined },
    { label: "A deber", value: formatAmountCents(t.debtCents), tone: t.debtCents > 0 ? "text-warning" : undefined },
    { label: "Por cobrar", value: formatAmountCents(t.pendingCents), strong: true, tone: t.pendingCents > 0 ? "text-warning" : undefined },
  ];
  return (
    <div className="space-y-2">
      <dl aria-label="Totales de la reserva" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.label} className="rounded-lg border border-border px-3 py-2">
            <dt className="text-xs text-muted-foreground">{c.label}</dt>
            <dd className={cn("tabular-nums", c.strong ? "text-lg font-semibold" : "text-sm font-medium", c.tone ?? "text-foreground")}>
              {c.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground tabular-nums">
        Precio {formatAmountCents(view.priceCents)} = total a cobrar {formatAmountCents(toCollect)} + invitaciones{" "}
        {formatAmountCents(t.invitedCents)} {t.adjustmentCents > 0 ? "−" : "+"} otros precios{" "}
        {formatAmountCents(Math.abs(t.adjustmentCents))}
      </p>
    </div>
  );
}
