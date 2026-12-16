import { fmt, fmtOrDash, type RevenueRow } from "@/components/admin/amt-a/finanzas-model";
import { Table } from "@/components/ui/table";
import type { VatSplit } from "@/lib/utils/finance";
import type { FinanceStats } from "@/types";

/** El balance de beneficios: ingresos por concepto, su total, los gastos y el beneficio neto, con y sin IVA. */
export function FinanzasBalance({
  period, vatPct, rows, rowVat, income, costs, profit,
}: {
  period: "month" | "year";
  vatPct: number;
  rows: readonly RevenueRow[];
  rowVat: (amount: number) => VatSplit;
  income: VatSplit;
  costs: VatSplit;
  profit: VatSplit;
}) {
  return (
    <Table label="Balance de beneficios" title={`Balance de beneficios (${period === "month" ? "Mensual" : "Anual"})`}>
      <Table.Head>
        <Table.Col>Concepto</Table.Col>
        <Table.Col numeric>Con IVA</Table.Col>
        {/* Solo «Con IVA» va junto al concepto en la tarjeta del móvil; las otras llevan su rótulo */}
        <Table.Col label="Sin IVA"><span className="block text-right">Sin IVA</span></Table.Col>
        <Table.Col label={`IVA (${vatPct}%)`}><span className="block text-right">{`IVA (${vatPct}%)`}</span></Table.Col>
      </Table.Head>
      {rows.map((row) => {
        const { withoutVat, vat } = rowVat(row.withVat);
        return (
          <Table.Row key={row.concept}>
            <Table.Cell className="text-muted-foreground">{row.concept}</Table.Cell>
            <Table.Cell>{fmt(row.withVat)} €</Table.Cell>
            <Table.Cell className="text-right tabular-nums">{fmt(withoutVat)} €</Table.Cell>
            <Table.Cell className="text-right text-muted-foreground tabular-nums">{fmt(vat)} €</Table.Cell>
          </Table.Row>
        );
      })}
      <Table.Row className="bg-surface-muted">
        <Table.Cell className="font-bold">Total ingresos</Table.Cell>
        <Table.Cell>{fmt(income.withVat)} €</Table.Cell>
        <Table.Cell className="text-right font-bold tabular-nums">{fmt(income.withoutVat)} €</Table.Cell>
        <Table.Cell className="text-right font-bold tabular-nums">{fmt(income.vat)} €</Table.Cell>
      </Table.Row>
      <Table.Row>
        <Table.Cell className="text-muted-foreground">Gastos operativos</Table.Cell>
        <Table.Cell className="text-danger">-{fmt(costs.withVat)} €</Table.Cell>
        <Table.Cell className="text-right text-danger tabular-nums">-{fmt(costs.withoutVat)} €</Table.Cell>
        <Table.Cell className="text-right text-muted-foreground tabular-nums">-{fmt(costs.vat)} €</Table.Cell>
      </Table.Row>
      <Table.Row className="bg-surface-muted">
        <Table.Cell className="font-bold">Beneficio neto</Table.Cell>
        <Table.Cell>{fmt(profit.withVat)} €</Table.Cell>
        <Table.Cell className="text-right font-bold tabular-nums">{fmt(profit.withoutVat)} €</Table.Cell>
        <Table.Cell className="text-right font-bold tabular-nums">{fmt(profit.vat)} €</Table.Cell>
      </Table.Row>
    </Table>
  );
}

/** Lo cobrado, lo que falta por cobrar y lo devengado de cada torneo. */
export function FinanzasByTournament({
  tournaments, periodText,
}: {
  tournaments: NonNullable<FinanceStats["byTournament"]>;
  periodText: string;
}) {
  return (
    <Table
      label="Desglose por torneo"
      title={
        <>
          Desglose por torneo
          <span className="block text-sm font-normal text-muted-foreground">Parejas confirmadas inscritas {periodText}</span>
        </>
      }
    >
      <Table.Head>
        <Table.Col>Torneo</Table.Col>
        {/* Devengado va junto al nombre en la tarjeta del móvil; las demás cifras llevan su rótulo */}
        <Table.Col label="Parejas"><span className="block text-right">Parejas</span></Table.Col>
        <Table.Col label="Cobrado"><span className="block text-right">Cobrado</span></Table.Col>
        <Table.Col label="Sin cobrar"><span className="block text-right">Sin cobrar</span></Table.Col>
        <Table.Col numeric>Devengado</Table.Col>
      </Table.Head>
      {tournaments.map((t) => (
        <Table.Row key={t.id}>
          <Table.Cell className="font-semibold">{t.name}</Table.Cell>
          <Table.Cell className="text-right text-muted-foreground tabular-nums">{t.registrations}</Table.Cell>
          <Table.Cell className="text-right whitespace-nowrap tabular-nums">{fmtOrDash(t.collected)}</Table.Cell>
          <Table.Cell className="text-right whitespace-nowrap tabular-nums">{fmtOrDash(t.outstanding)}</Table.Cell>
          <Table.Cell className="whitespace-nowrap">{fmt(t.revenue)} €</Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}
