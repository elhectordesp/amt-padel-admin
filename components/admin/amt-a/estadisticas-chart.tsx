"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { GrowthStats } from "@/types";

type Week = GrowthStats["weeklyRegistrations"][number];

/** «3 dic»: el lunes de la semana, a mediodía para no cambiar de día por la zona horaria. */
const weekDate = (week: string) => new Date(`${week}T12:00:00`);
const shortWeek = (week: string) => weekDate(week).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/** La serie dicha con palabras, para quien no ve el gráfico. */
export function weeklyDescription(weeks: readonly Week[]): string {
  if (weeks.length === 0) return "Sin inscripciones en las últimas 12 semanas";
  return weeks.map((w) => `semana del ${shortWeek(w.week)}: ${w.count}`).join("; ");
}

/**
 * Inscripciones por semana (últimas 12): barras en tinta, con la de la semana más activa
 * destacada. Los datos van también en `aria-label` y en el tooltip.
 */
export function EstadisticasChart({ weeks, peak }: { weeks: readonly Week[]; peak: number }) {
  return (
    <div role="img" aria-label={`Inscripciones por semana. ${weeklyDescription(weeks)}`} className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...weeks]} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="week" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickFormatter={shortWeek} />
          <YAxis tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} allowDecimals={false} width={32} />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 13,
              color: "var(--foreground)",
            }}
            labelFormatter={(v) => `Semana del ${weekDate(String(v)).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}`}
            formatter={(v) => [v ?? 0, "inscripciones"]}
          />
          <Bar dataKey="count" radius={[3, 3, 0, 0]}>
            {weeks.map((entry) => (
              <Cell key={entry.week} fill={entry.count === peak ? "var(--primary)" : "var(--control)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
