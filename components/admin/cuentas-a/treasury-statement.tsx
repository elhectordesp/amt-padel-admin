"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { StatusChip } from "@/components/ui/status-chip";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { treasuryQK, treasuryService, type TreasurySummary } from "@/lib/services/treasury";
import { formatDayKey } from "@/lib/utils/time-zone";
import {
  defaultStatementRange, parsePlaceKey, placeKey, signedCents, sourceLabel, statementRangeProblem, withRunningBalance,
} from "@/lib/utils/treasury";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

/**
 * Extracto de un sitio del club (Tesorería): qué lo ha movido entre dos días,
 * con el saldo tras cada fila. Hasta 93 días; al abrir, los últimos 30. Una fila
 * «Cuadre» es lo que corrigió un cuadre. El saldo es el que dice el back: el
 * front solo lo va sumando fila a fila desde lo que había al abrir.
 */
export function TreasuryStatement({ clubId, summary, placeKeyValue, onPlaceChange }: {
  clubId:        string;
  summary:       TreasurySummary;
  placeKeyValue: string;
  onPlaceChange: (key: string) => void;
}) {
  const initial = defaultStatementRange(summary.today, summary.startDate);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const problem = statementRangeProblem(from, to, summary.startDate, summary.today);
  const query = { ...parsePlaceKey(placeKeyValue), from, to };
  const statement = useQuery({
    queryKey: treasuryQK.statement(clubId, query),
    queryFn: () => treasuryService.statement(clubId, query),
    enabled: problem === null,
  });
  const data = statement.data?.started ? statement.data : null;
  const rows = data ? withRunningBalance(data.openingCents, data.rows) : [];

  return (
    <section aria-label="Extracto" className="space-y-3">
      <h3 className="text-base font-semibold">Extracto</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Sitio">
          <Select
            value={placeKeyValue}
            onChange={(e) => onPlaceChange(e.target.value)}
            options={summary.places.map((p) => ({ value: placeKey(p), label: p.label }))}
          />
        </Field>
        <DateField label="Extracto desde" value={from} onChange={setFrom} min={summary.startDate} max={summary.today} />
        <DateField label="Extracto hasta" value={to} onChange={setTo} min={summary.startDate} max={summary.today} />
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-danger">{problem}</p>
      ) : statement.isError ? (
        <ErrorState title="No se pudo cargar el extracto" onRetry={() => void statement.refetch()} />
      ) : !data ? (
        <Skeleton variant="table" rows={4} />
      ) : (
        <>
          <p className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-muted-foreground">
            <span>Saldo al empezar <strong className="tabular-nums text-foreground">{formatAmountCents(data.openingCents)}</strong></span>
            <span>Saldo al acabar <strong className="tabular-nums text-foreground">{formatAmountCents(data.closingCents)}</strong></span>
          </p>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay movimientos en esos días.</p>
          ) : (
            <Table label="Movimientos del extracto">
              <Table.Head>
                <Table.Col>Día</Table.Col>
                <Table.Col primary>Concepto</Table.Col>
                <Table.Col numeric>Importe</Table.Col>
                <Table.Col numeric>Saldo</Table.Col>
              </Table.Head>
              {rows.map((r, i) => (
                // Una misma referencia puede dar varias filas (p. ej. el cobro y su comisión): el orden las distingue
                <Table.Row key={`${i}-${r.source}-${r.refId}`}>
                  <Table.Cell>{formatDayKey(r.day, DAY)}</Table.Cell>
                  <Table.Cell>
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusChip tone="neutral" icon={null}>{sourceLabel(r.source)}</StatusChip>
                      <span className="font-normal">{r.concept}</span>
                    </span>
                  </Table.Cell>
                  <Table.Cell>{signedCents(r.amountCents)}</Table.Cell>
                  <Table.Cell>{formatAmountCents(r.balanceCents)}</Table.Cell>
                </Table.Row>
              ))}
            </Table>
          )}
        </>
      )}
    </section>
  );
}
