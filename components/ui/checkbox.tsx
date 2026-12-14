"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { Check, Minus } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Casilla (spec §4.5) sobre `@base-ui/react/checkbox`: caja de 20 px con borde
 * de control; marcada, en `primary` con ✓ blanco; indeterminada, con un guion
 * y `aria-checked="mixed"` («Seleccionar todo»). Se pulsa en toda la etiqueta,
 * de `--target-min` de alto (44 px con el dedo y 32 con ratón en A).
 */
export function Checkbox({
  label,
  checked,
  onCheckedChange,
  indeterminate = false,
  disabled = false,
  className,
}: {
  label: React.ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  indeterminate?: boolean
  disabled?: boolean
  className?: string
}) {
  return (
    <label
      data-slot="checkbox"
      className={cn(
        "inline-flex min-h-(--target-min) min-w-0 cursor-pointer items-center gap-2.5 text-sm text-foreground has-data-disabled:cursor-not-allowed has-data-disabled:text-disabled-foreground",
        className
      )}
    >
      <CheckboxPrimitive.Root
        checked={checked}
        indeterminate={indeterminate}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next)}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] border border-control bg-surface text-primary-foreground transition-colors data-checked:border-primary data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary data-disabled:border-disabled-border data-disabled:bg-disabled data-disabled:text-disabled-foreground"
      >
        <CheckboxPrimitive.Indicator className="flex">
          {indeterminate ? <Minus aria-hidden className="size-3.5" strokeWidth={3} /> : <Check aria-hidden className="size-3.5" strokeWidth={3} />}
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span className="min-w-0">{label}</span>
    </label>
  )
}
