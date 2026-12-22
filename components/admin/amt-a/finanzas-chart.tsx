"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fmt } from "@/components/admin/amt-a/finanzas-model";
import type { FinanceStats } from "@/types";

type Point = FinanceStats["chart"][number];

/** La serie dicha con palabras, para quien no ve el gráfico. */
export function chartDescription(points: readonly Point[]): string {
  if (points.length === 0) return "Sin datos en el periodo";
  return points.map((p) => `${p.month}: devengado ${fmt(p.revenue)} €, beneficio ${fmt(p.profit)} €`).join("; ");
}

/** Evolución mensual del devengado y del beneficio: dos líneas, la del devengado en tinta y la del beneficio en verde. */
export function FinanzasChart({ points, loading }: { points: readonly Point[]; loading: boolean }) {
  return (
    <Card title="Evolución mensual" className="xl:col-span-2">
      {loading ? (
        <Skeleton variant="block" className="h-56" />
      ) : (
        <div role="img" aria-label={`Evolución mensual. ${chartDescription(points)}`} className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={[...points]} margin={{ top: 5, right: 5, bottom: 0, left: -10 }}>
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--success)" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="var(--success)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={20}
              />
              <YAxis
                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}€`}
                width={60}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                  color: "var(--foreground)",
                }}
                formatter={(v, name) => [`${fmt(Number(v))} €`, name === "revenue" ? "Devengado" : "Beneficio"]}
              />
              <Area type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2} fill="url(#revGrad)" />
              <Area type="monotone" dataKey="profit" stroke="var(--success)" strokeWidth={2} fill="url(#profGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="mt-3 flex items-center gap-5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-0.5 w-3 rounded bg-primary" /> Devengado
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-0.5 w-3 rounded bg-success" /> Beneficio
        </span>
      </div>
    </Card>
  );
}
