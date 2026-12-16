import { DEFAULT_VAT_RATE, splitVat, vatSplitOf, type VatSplit } from "@/lib/utils/finance";
import type { FinanceStats } from "@/types";

const EUR = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmt(n: number) {
  return EUR.format(n);
}

/** Un importe, o «—» si el back todavía no lo manda. */
export function fmtOrDash(n: number | null | undefined) {
  return n == null ? "—" : `${fmt(n)} €`;
}

export interface RevenueRow {
  concept: string;
  withVat: number;
}

export interface BreakdownItem {
  label: string;
  value: number;
  total: number;
  /** La clase de fondo de su barra (los tokens de A, no colores sueltos). */
  bar: string;
}

/**
 * Las cifras de Finanzas a partir de lo que manda el back, con las mismas reglas de siempre: el
 * IVA va incluido en los precios (sin IVA = importe ÷ (1 + IVA)); la base y la cuota, las que
 * manda el back, y `splitVat` solo si no vienen. Devengado: el precio de cada pareja confirmada,
 * haya pagado o no; cobrado: lo que han pagado esas parejas; sin cobrar: lo que falta.
 */
export function financeFigures(data: FinanceStats | undefined) {
  const vatRate = data?.vatRate ?? DEFAULT_VAT_RATE;
  const vatPct = Math.round(vatRate * 100);
  const accrued = data?.revenue.registrations ?? 0;
  const collected = data?.revenue.collected;
  const outstanding = data?.revenue.outstanding;
  const confirmedPairs = (data?.byTournament ?? []).reduce((s, t) => s + t.registrations, 0);
  // Total de ingresos (inscripciones + patrocinios + otros), gastos y beneficio
  const income = vatSplitOf(data?.revenue.total ?? 0, data?.revenue, vatRate);
  const costsTotal = Math.abs(data?.costs.total ?? 0);
  const costs = vatSplitOf(
    costsTotal,
    data?.costs.withoutVat != null && data.costs.vatAmount != null
      ? { withoutVat: Math.abs(data.costs.withoutVat), vatAmount: Math.abs(data.costs.vatAmount) }
      : undefined,
    vatRate,
  );
  const profit = vatSplitOf(
    data?.profit.gross ?? 0,
    data ? { withoutVat: data.profit.net, vatAmount: data.profit.vatAmount } : undefined,
    vatRate,
  );
  // Una fila igual al total (lo normal: solo hay inscripciones) usa la misma base y cuota
  const rowVat = (amount: number): VatSplit => (amount === income.withVat ? income : splitVat(amount, vatRate));

  const revenueRows: RevenueRow[] = [
    { concept: "Inscripciones (devengado)", withVat: data?.revenue.registrations ?? 0 },
    { concept: "Patrocinios",               withVat: data?.revenue.sponsorships  ?? 0 },
    { concept: "Merchandising / Otros",     withVat: data?.revenue.merchandise   ?? 0 },
  ];

  const breakdown: BreakdownItem[] = [
    { label: "Inscripciones (devengado)", value: data?.revenue.registrations ?? 0, total: income.withVat, bar: "bg-primary" },
    { label: "Patrocinios",               value: data?.revenue.sponsorships  ?? 0, total: income.withVat, bar: "bg-muted-foreground" },
    { label: "Merchandising / Otros",     value: data?.revenue.merchandise   ?? 0, total: income.withVat, bar: "bg-control" },
    { label: "Gastos operativos",         value: costs.withVat,                     total: income.withVat, bar: "bg-danger" },
  ].filter((i) => i.value > 0);

  return { vatRate, vatPct, accrued, collected, outstanding, confirmedPairs, income, costs, profit, rowVat, revenueRows, breakdown };
}

/** El P&L a CSV: números (a céntimos), no texto formateado, para que Excel los sume. */
export function financeCsvRows(figures: ReturnType<typeof financeFigures>) {
  const { vatRate, collected, outstanding, income, costs, profit, rowVat, revenueRows } = figures;
  // Un negativo en texto empezaba por «-» y salía neutralizado como si fuera una fórmula
  const cents = (n: number) => Math.round(n * 100) / 100;
  const line = (concept: string, v: VatSplit, sign = 1) => ({
    Concepto:      concept,
    "Con IVA (€)": cents(sign * v.withVat),
    "Sin IVA (€)": cents(sign * v.withoutVat),
    "IVA (€)":     cents(sign * v.vat),
  });
  return [
    ...revenueRows.map((r) => line(r.concept, rowVat(r.withVat))),
    line("TOTAL INGRESOS", income),
    line("Gastos operativos", costs, -1),
    line("BENEFICIO NETO", profit),
    ...(collected   != null ? [line("Cobrado (inscripciones del periodo)", splitVat(collected, vatRate))] : []),
    ...(outstanding != null ? [line("Sin cobrar (inscripciones del periodo)", splitVat(outstanding, vatRate))] : []),
  ];
}
