"use client";

import { Button } from "@/components/ui/button";
import { ALL_DAYS, DAY_SHORT } from "@/lib/utils/price-grid";

/**
 * Los siete días de la semana como interruptores (lunes a domingo): los de la franja de un
 * precio y los de una oferta. `label` da nombre al grupo para los lectores de pantalla, porque
 * cada franja repite los mismos siete.
 */
export function DayToggles({
  label,
  days,
  onToggle,
  disabled = false,
}: {
  label: string;
  days: readonly number[];
  onToggle: (day: number) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {ALL_DAYS.map((d) => (
        <Button
          key={d}
          type="button"
          variant="secondary"
          size="xs"
          aria-pressed={days.includes(d)}
          disabled={disabled}
          className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          onClick={() => onToggle(d)}
        >
          {DAY_SHORT[d]}
        </Button>
      ))}
    </div>
  );
}
