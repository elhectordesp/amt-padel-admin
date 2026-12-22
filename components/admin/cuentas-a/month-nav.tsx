"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { monthLabel, shiftMonth } from "@/lib/utils/school-billing";

/** «‹ Noviembre de 2026 ›»: el mes que se mira en Gastos e ingresos y en Entrenadores. */
export function MonthNav({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <div role="group" aria-label="Mes" className="flex items-center gap-1">
      <IconButton label="Mes anterior" icon={ChevronLeft} variant="secondary" onClick={() => onChange(shiftMonth(month, -1))} />
      <span aria-live="polite" className="min-w-40 text-center text-sm font-semibold">{monthLabel(month)}</span>
      <IconButton label="Mes siguiente" icon={ChevronRight} variant="secondary" onClick={() => onChange(shiftMonth(month, 1))} />
    </div>
  );
}
