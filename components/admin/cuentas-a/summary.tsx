"use client";

/**
 * «Cuentas» → «Resumen» (F8-C4, en A): lo que ha entrado, lo que ha salido y lo
 * que queda en una semana, un mes, un trimestre o un año; las barras de los 6
 * periodos; los ingresos por fuente, los gastos, los márgenes por actividad y
 * cómo se ha cobrado; y arriba «Requiere atención». Se descarga como Excel (mes,
 * trimestre o año) y como ZIP con los justificantes del mes. Solo propietario y
 * gestor.
 */

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, FileArchive } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { SummaryAttention } from "@/components/admin/cuentas-a/summary-attention";
import { SummaryBody } from "@/components/admin/cuentas-a/summary-body";
import { Button, IconButton } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { reportsQK, reportsService, type ReportPeriod } from "@/lib/services/club-reports";
import { toast } from "@/lib/toast";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { PERIOD_OPTIONS, hasNextPeriod, saveDownload, shiftPeriodDate } from "@/lib/utils/club-reports";
import { zonedDayKey } from "@/lib/utils/time-zone";

export function Summary({ clubId }: { clubId: string }) {
  const { timeZone, isError, refetch } = useClubTimeZone(clubId);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!timeZone) return <Skeleton variant="block" />;
  return <SummaryView clubId={clubId} today={zonedDayKey(new Date(), timeZone)} />;
}

function SummaryView({ clubId, today }: { clubId: string; today: string }) {
  const [period, setPeriod] = useState<ReportPeriod>("month");
  const [date, setDate] = useState(today);
  const query = useQuery({
    queryKey: reportsQK.summary(clubId, period, date),
    queryFn: () => reportsService.summary(clubId, period, date),
    placeholderData: (previous) => previous,
  });
  const data = query.data;

  const excel = useMutation({
    mutationFn: () => reportsService.excel(clubId, period as Exclude<ReportPeriod, "week">, date),
    onSuccess: (file) => saveDownload(file),
    onError: (err) => toast.error(accountsErrorText(err)),
  });
  const receiptsMonth = date.slice(0, 7);
  const receipts = useMutation({
    mutationFn: () => reportsService.receipts(clubId, receiptsMonth),
    onSuccess: (file) => saveDownload(file),
    onError: (err) => toast.error(accountsErrorText(err)),
  });

  const changePeriod = (next: ReportPeriod) => {
    setPeriod(next);
    setDate(today);
  };

  return (
    <section aria-label="Resumen" className="space-y-4">
      <SummaryAttention clubId={clubId} />

      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Periodo" value={period} onValueChange={changePeriod} items={PERIOD_OPTIONS} />
        <div className="flex items-center gap-1">
          <IconButton
            label="Periodo anterior"
            icon={ChevronLeft}
            variant="secondary"
            onClick={() => setDate(shiftPeriodDate(period, date, -1))}
          />
          <span aria-live="polite" className="min-w-32 text-center text-sm font-semibold">
            {data?.label ?? "…"}
          </span>
          <IconButton
            label="Periodo siguiente"
            icon={ChevronRight}
            variant="secondary"
            disabled={!hasNextPeriod(period, date, today)}
            onClick={() => setDate(shiftPeriodDate(period, date, 1))}
          />
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="secondary"
            iconStart={Download}
            loading={excel.isPending}
            loadingLabel="Preparando el Excel…"
            disabled={period === "week"}
            onClick={() => excel.mutate()}
          >
            Descargar Excel
          </Button>
          <Button
            variant="secondary"
            iconStart={FileArchive}
            loading={receipts.isPending}
            loadingLabel="Preparando el ZIP…"
            onClick={() => receipts.mutate()}
          >
            Justificantes del mes (ZIP)
          </Button>
        </div>
      </div>
      {period === "week" && (
        <p className="text-sm text-muted-foreground">El Excel es de un mes, un trimestre o un año.</p>
      )}

      {query.isError && !data && (
        <ErrorState
          title="No se pudo cargar el resumen"
          // Un periodo fuera del plazo de conservación es un 400 con su motivo
          message={query.error instanceof ApiError && query.error.status === 400 ? query.error.message : undefined}
          onRetry={() => void query.refetch()}
        />
      )}
      {query.isPending && <Skeleton variant="block" />}

      {data && <SummaryBody data={data} />}
    </section>
  );
}
