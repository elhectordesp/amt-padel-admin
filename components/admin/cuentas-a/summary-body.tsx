"use client";

import { Fragment } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { INCOME_SOURCES, type Summary } from "@/lib/services/club-reports";
import type { LedgerActivity, LedgerPayment } from "@/lib/services/ledger";
import { bizumReceiverTotals } from "@/lib/utils/print-cash";
import {
  INCOME_SOURCE_LABEL, METHOD_LABEL, formatMargin, seriesDescription,
} from "@/lib/utils/club-reports";
import { ACTIVITY_LABEL, PAYMENT_LABEL } from "@/lib/utils/ledger";
import { formatDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const ACTIVITIES: LedgerActivity[] = ["COURTS", "ACADEMY", "TEAMS", "TOURNAMENTS", "SHOP", "OTHER"];

/** El resultado con su signo, para que no dependa solo del color. */
const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatAmountCents(cents)}`;
const resultTone = (cents: number) => (cents < 0 ? "text-danger" : cents > 0 ? "text-success" : "text-foreground");

/** El móvil que recibió un Bizum: el del club ya viene con su nombre («Móvil del club»); el de un socio, con el suyo. */
const receiverLabel = (name: string) => (name.startsWith("Móvil") ? name : `Móvil de ${name}`);

function Row({ label, children, sub = false }: { label: string; children: React.ReactNode; sub?: boolean }) {
  return (
    <li className={`flex items-baseline justify-between gap-3 py-1.5 text-sm ${sub ? "pl-4 text-muted-foreground" : "text-foreground"}`}>
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 tabular-nums">{children}</span>
    </li>
  );
}

function Total({ label, cents }: { label: string; cents: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3 pt-2 text-sm font-semibold text-foreground">
      <span>{label}</span>
      <span className="tabular-nums">{formatAmountCents(cents)}</span>
    </li>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <Card title={title} className="h-full">
        {children}
        {note && <p className="mt-3 text-xs text-muted-foreground">{note}</p>}
      </Card>
    </section>
  );
}

export function SummaryBody({ data }: { data: Summary }) {
  const ledgerMethods = Object.entries(data.byMethod.ledgerIncomeByPayment);
  const bizum = bizumReceiverTotals(data.byMethod);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {formatDayKey(data.from, DAY)} – {formatDayKey(data.to, DAY)}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ingresos" value={formatAmountCents(data.income.totalCents)} />
        <Stat label="Gastos" value={formatAmountCents(data.expenses.totalCents)} />
        <Stat
          label="Resultado"
          value={<span className={resultTone(data.result)}>{signed(data.result)}</span>}
        />
        <Stat label="Margen" value={formatMargin(data.marginPct)} hint="Resultado entre ingresos" />
      </div>

      {(data.fund.inCents > 0 || data.fund.outCents > 0) && (
        <div role="group" aria-label="Fondo">
          <Banner tone="info" title="Fondo">
            Entran {formatAmountCents(data.fund.inCents)} · salen {formatAmountCents(data.fund.outCents)}. Aparte del
            resultado: no cuenta como ingreso ni como gasto.
          </Banner>
        </div>
      )}

      {data.warnings.length > 0 && (
        <ul aria-label="Avisos del resumen" className="space-y-2">
          {data.warnings.map((w) => (
            <li key={w}>
              <Banner tone="warning">{w}</Banner>
            </li>
          ))}
        </ul>
      )}

      <Block title="Ingresos y gastos de los últimos 6 periodos">
        <div role="img" aria-label={seriesDescription(data.series)} className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.series} barCategoryGap="25%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
              <YAxis
                width={64}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickFormatter={(v: number) => `${Math.round(v / 100).toLocaleString("es-ES")} €`}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                  color: "var(--foreground)",
                }}
                formatter={(v) => formatAmountCents(Number(v))}
              />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Bar dataKey="incomeCents" name="Ingresos" fill="var(--success)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="expenseCents" name="Gastos" fill="var(--danger)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Ingresos por fuente">
          <ul className="divide-y divide-border">
            {INCOME_SOURCES.filter((s) => data.income.bySource[s] !== 0 && s !== "LEDGER").map((s) => (
              <Row key={s} label={INCOME_SOURCE_LABEL[s]}>{formatAmountCents(data.income.bySource[s])}</Row>
            ))}
            {data.income.contractCents > 0 && (
              <Row label="De ellas, contrato de pistas" sub>{formatAmountCents(data.income.contractCents)}</Row>
            )}
            {data.income.ledgerByCategory.map((c) => (
              <Row key={c.categoryId} label={`${INCOME_SOURCE_LABEL.LEDGER}: ${c.name}`}>{formatAmountCents(c.cents)}</Row>
            ))}
            <Total label="Total" cents={data.income.totalCents} />
          </ul>
        </Block>

        <Block
          title="Gastos"
          note="Los pagos a entrenadores no son gasto: lo es lo que han devengado por sus horas. Las compras de cajas de la tienda ya cuentan solas."
        >
          <ul className="divide-y divide-border">
            {data.expenses.byCategory.map((c) => (
              <Row key={c.categoryId} label={c.name}>{formatAmountCents(c.cents)}</Row>
            ))}
            {data.expenses.coaches.accruedCents > 0 && (
              <Row label="Entrenadores (horas dadas)">{formatAmountCents(data.expenses.coaches.accruedCents)}</Row>
            )}
            {data.expenses.shopPurchasesCents > 0 && (
              <Row label="Compras de la tienda">{formatAmountCents(data.expenses.shopPurchasesCents)}</Row>
            )}
            {data.expenses.cardFeesCents > 0 && (
              <Row label="Comisión del datáfono">{formatAmountCents(data.expenses.cardFeesCents)}</Row>
            )}
            <Total label="Total" cents={data.expenses.totalCents} />
          </ul>
        </Block>
      </div>

      <section aria-label="Márgenes por actividad">
        <Table label="Márgenes por actividad" title="Márgenes por actividad">
          <Table.Head>
            <Table.Col primary>Actividad</Table.Col>
            <Table.Col>Ingresos</Table.Col>
            <Table.Col>Gastos</Table.Col>
            <Table.Col numeric>Resultado</Table.Col>
          </Table.Head>
          {ACTIVITIES.map((a) => {
            const m = data.byActivity[a];
            return (
              <Table.Row key={a}>
                <Table.Cell>{ACTIVITY_LABEL[a]}</Table.Cell>
                <Table.Cell>{formatAmountCents(m.incomeCents)}</Table.Cell>
                <Table.Cell>{formatAmountCents(m.expenseCents)}</Table.Cell>
                <Table.Cell>
                  <span className={resultTone(m.resultCents)}>{signed(m.resultCents)}</span>
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table>
        <p className="mt-2 text-xs text-muted-foreground">
          En la tienda, el gasto es el coste de lo vendido ({formatAmountCents(data.shop.costOfSoldCents)}); en el total de
          gastos de arriba cuentan las compras de cajas.
        </p>
      </section>

      <Block
        title="Cómo se ha cobrado"
        note="Lo cobrado en el periodo por su fecha real, aunque la cuota o el bono cuenten en otro mes."
      >
        {Object.keys(data.byMethod.totalsByMethod).length === 0 ? (
          <p className="text-sm text-muted-foreground">No se ha cobrado nada en este periodo.</p>
        ) : (
          <ul className="divide-y divide-border">
            {Object.entries(data.byMethod.totalsByMethod).map(([method, cents]) => (
              <Fragment key={method}>
                <Row label={METHOD_LABEL[method] ?? method}>{formatAmountCents(cents)}</Row>
                {method === "BIZUM" &&
                  bizum.map(([receiver, c]) => (
                    <Row key={receiver} label={receiverLabel(receiver)} sub>
                      {formatAmountCents(c)}
                    </Row>
                  ))}
              </Fragment>
            ))}
          </ul>
        )}
        {ledgerMethods.length > 0 && (
          <div className="mt-3">
            <p className="text-sm font-medium text-muted-foreground">Ingresos apuntados a mano, por forma de cobro</p>
            <ul className="divide-y divide-border">
              {ledgerMethods.map(([payment, cents]) => (
                <Row key={payment} label={PAYMENT_LABEL[payment as LedgerPayment] ?? payment}>
                  {formatAmountCents(cents)}
                </Row>
              ))}
            </ul>
          </div>
        )}
      </Block>
    </div>
  );
}
