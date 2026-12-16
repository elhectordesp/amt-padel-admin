"use client"

import { useId } from "react"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Check, CircleAlert, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { joinDescribedBy } from "@/components/ui/field"

export interface ChoiceOption<V extends string = string> {
  value: V
  label: string
  icon?: LucideIcon
  /** Una línea debajo del texto («Lo apunta como deuda»): es su descripción, no su nombre. */
  hint?: string
  disabled?: boolean
}

/**
 * Lleva el foco al grupo con ese `id` cuando falta elegir («Elige cómo paga»):
 * a la tarjeta elegida o, si no hay, a la primera que se puede elegir.
 */
export function focusChoiceCards(id: string): void {
  const radios = [...(document.getElementById(id)?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])]
  const target =
    radios.find((r) => r.getAttribute("aria-checked") === "true") ??
    radios.find((r) => r.getAttribute("aria-disabled") !== "true")
  target?.focus()
}

const COLUMNS = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3" } as const

const CARD = {
  /** 56 px, icono de 20 y texto 14/600 (spec §4.5). */
  md: "min-h-14 gap-2.5 px-3 py-2 text-sm font-semibold [&_svg]:size-5",
  /** La fila de una parte: el alto de un control (36 px con ratón y 44 con el dedo en A). */
  sm: "h-(--control-h) gap-2 px-3 text-sm font-medium [&_svg]:size-4",
} as const

/**
 * Tarjetas de opción (spec §4.5) sobre `@base-ui/react/radio-group`: una sola
 * parada del tabulador y las flechas mueven la elección. La elegida lleva borde
 * de 2 px en `primary`, fondo `primary-soft` y un ✓ en la esquina, para no
 * depender solo del color.
 *
 * `onOptionActivate` es para el camino rápido del cobro (§4.18): avisa cuando se
 * pulsa una tarjeta (toque, clic, Espacio o Intro), pero no cuando la elección
 * cambia con las flechas, que solo eligen.
 */
export function ChoiceCards<V extends string>({
  label,
  labelHidden = false,
  hint,
  value,
  onValueChange,
  onOptionActivate,
  options,
  columns = 2,
  wrapHints = false,
  size = "md",
  error,
  disabled = false,
  id: groupId,
  className,
}: {
  label: string
  /** La etiqueta solo para lectores de pantalla (la fila de una parte, donde el contexto ya lo dice). */
  labelHidden?: boolean
  hint?: React.ReactNode
  value: V | null
  onValueChange: (value: V) => void
  onOptionActivate?: (value: V) => void
  options: readonly ChoiceOption<V>[]
  columns?: keyof typeof COLUMNS
  /** La ayuda de cada tarjeta se parte en varias líneas en vez de cortarse a una (para explicaciones largas). */
  wrapHints?: boolean
  /** `sm`: en fila y del alto de un control, para la fila de una parte. */
  size?: keyof typeof CARD
  error?: React.ReactNode
  disabled?: boolean
  /** El del contenedor, para `focusChoiceCards`. */
  id?: string
  className?: string
}) {
  const id = useId()
  const labelId = `${id}-etiqueta`
  const hintId = `${id}-ayuda`
  const errorId = `${id}-error`

  return (
    // El id va en el contenedor: RadioGroup se queda el suyo para uso interno y no lo pinta
    <div data-slot="choice-cards" id={groupId} className={className}>
      <div id={labelId} className={labelHidden ? "sr-only" : "mb-1.5 text-sm font-medium text-foreground"}>
        {label}
      </div>
      {hint && (
        <p id={hintId} className="-mt-0.5 mb-2 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <RadioGroup<V | null>
        value={value}
        onValueChange={(next) => {
          if (next !== null) onValueChange(next)
        }}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={joinDescribedBy(hint ? hintId : undefined, error ? errorId : undefined)}
        aria-invalid={error ? true : undefined}
        className={cn(size === "md" ? cn("grid gap-2", COLUMNS[columns]) : "flex flex-wrap gap-2")}
      >
        {options.map((o) => {
          const Icon = o.icon
          // El nombre es solo el texto; la ayuda (que solo se pinta en `md`) es la descripción
          const optionLabel = `${id}-${o.value}`
          const optionHint = o.hint && size === "md" ? `${id}-${o.value}-ayuda` : undefined
          return (
            <Radio.Root
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              aria-labelledby={optionLabel}
              aria-describedby={optionHint}
              onClick={() => onOptionActivate?.(o.value)}
              className={cn(
                "group/choice relative flex min-w-0 cursor-pointer items-center rounded-lg border border-control bg-surface text-left text-foreground transition-colors select-none pointer-fine:hover:bg-surface-muted",
                "data-checked:border-primary data-checked:bg-primary-soft data-checked:inset-ring data-checked:inset-ring-primary",
                "data-disabled:cursor-not-allowed data-disabled:border-disabled-border data-disabled:bg-disabled data-disabled:text-disabled-foreground",
                CARD[size]
              )}
            >
              {Icon && <Icon aria-hidden className="shrink-0" />}
              <span className="min-w-0 flex-1">
                <span id={optionLabel} className="block truncate">
                  {o.label}
                </span>
                {optionHint && (
                  <span id={optionHint} className={cn("block text-xs font-normal text-muted-foreground", !wrapHints && "truncate")}>
                    {o.hint}
                  </span>
                )}
              </span>
              {size === "md" && (
                <Check
                  aria-hidden
                  className="absolute top-1.5 right-1.5 hidden size-3.5! text-primary-strong group-data-checked/choice:block"
                  strokeWidth={3}
                />
              )}
            </Radio.Root>
          )
        })}
      </RadioGroup>
      {/* Vacía sigue en el árbol: así el error se anuncia al aparecer */}
      <p id={errorId} aria-live="polite" className="flex items-start gap-1.5 text-sm text-danger [&:not(:empty)]:mt-1.5">
        {error && (
          <>
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </>
        )}
      </p>
    </div>
  )
}
