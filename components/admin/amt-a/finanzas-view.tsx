"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { FinanzasBreakdown } from "@/components/admin/amt-a/finanzas-breakdown";
import { FinanzasChart } from "@/components/admin/amt-a/finanzas-chart";
import { financeCsvRows, financeFigures, fmt, fmtOrDash } from "@/components/admin/amt-a/finanzas-model";
import { FinanzasBalance, FinanzasByTournament } from "@/components/admin/amt-a/finanzas-tables";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Stat } from "@/components/ui/stat";
import { adminService } from "@/lib/services/admin";
import { downloadCsv } from "@/lib/utils/csv";

type Period = "month" | "year";

/**
 * /finanzas en A (T6, R5 E2): las cifras de las inscripciones del periodo (cobrado, sin cobrar y
 * devengado), el IVA de un solo cálculo en tarjetas, tablas y CSV, la evolución mensual, el
 * desglose y el balance. Mismos datos y reglas que siempre (`adminService.finance.stats`).
 */
export function FinanzasView() {
  const [period, setPeriod] = useState<Period>("month");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["finance", period],
    queryFn: () => adminService.finance.stats(period),
  });

  const periodText = period === "month" ? "este mes" : "este año";
  const figures = financeFigures(data);
  const { vatPct, accrued, collected, outstanding, confirmedPairs, income, costs, profit, rowVat, revenueRows, breakdown } = figures;
  const pairs = `${confirmedPairs} pareja${confirmedPairs === 1 ? "" : "s"} confirmada${confirmedPairs === 1 ? "" : "s"} × precio`;

  return (
    <PageContainer width="full">
      <PageHeader
        title="Finanzas"
        actions={[{ label: "Exportar P&L", icon: Download, disabled: !data, onSelect: () => downloadCsv(`finanzas-${period}`, financeCsvRows(figures)) }]}
      />

      <div className="mb-4">
        <Segmented
          label="Periodo"
          value={period}
          onValueChange={setPeriod}
          items={[
            { value: "month", label: "Este mes" },
            { value: "year", label: "Este año" },
          ]}
        />
      </div>

      {isError ? (
        <Card>
          <ErrorState message="No se pudieron cargar las finanzas." onRetry={() => void refetch()} />
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Cobrado, sin cobrar y devengado; luego el P&L */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <Stat
                label="Cobrado"
                loading={isLoading}
                value={fmtOrDash(collected)}
                hint={data && `De ${fmt(accrued)} € devengados`}
              />
              <Stat
                label="Sin cobrar"
                loading={isLoading}
                value={fmtOrDash(outstanding)}
                hint={data && "De las parejas confirmadas"}
              />
              <Stat
                label="Devengado"
                loading={isLoading}
                value={`${fmt(accrued)} €`}
                hint={data && pairs}
              />
              <Stat
                label="Ingresos (sin IVA)"
                loading={isLoading}
                value={`${fmt(income.withoutVat)} €`}
                hint={data && `IVA: ${fmt(income.vat)} €`}
              />
              <Stat label="Beneficio bruto" loading={isLoading} value={`${fmt(profit.withVat)} €`} />
              <Stat
                label="Beneficio neto"
                loading={isLoading}
                value={`${fmt(profit.withoutVat)} €`}
                hint={data && "Sin IVA"}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Cifras de las inscripciones dadas de alta {periodText} (por su fecha de inscripción): lo cobrado y lo que está sin cobrar son de esas parejas, no lo que ha entrado en caja {periodText}. Importes con IVA incluido.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <FinanzasChart points={data?.chart ?? []} loading={isLoading} />
            <FinanzasBreakdown items={breakdown} income={income} costs={costs} profit={profit} loading={isLoading} />
          </div>

          <FinanzasBalance
            period={period}
            vatPct={vatPct}
            rows={revenueRows}
            rowVat={rowVat}
            income={income}
            costs={costs}
            profit={profit}
          />

          {data?.byTournament && data.byTournament.length > 0 && (
            <FinanzasByTournament tournaments={data.byTournament} periodText={periodText} />
          )}
        </div>
      )}
    </PageContainer>
  );
}
