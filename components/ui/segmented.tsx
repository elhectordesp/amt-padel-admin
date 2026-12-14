"use client"

import { useId } from "react"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"

import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/lib/use-media-query"
import { Select } from "@/components/ui/select"

export interface SegmentedItem<V extends string = string> {
  value: V
  label: string
  /** Forma parte del nombre accesible («Sin cobrar 11»). */
  count?: number
}

/** Más opciones que estas, o una pantalla más estrecha, y el filtro pasa a desplegable. */
const MAX_SEGMENTS = 5
const NARROW = "(max-width: 639px)"

/**
 * Filtro segmentado (spec §4.6) sobre `@base-ui/react/toggle-group`, de una
 * sola opción: botones con `aria-pressed` dentro de un `role="group"` con
 * nombre. La pista es gris con 3 px de relleno; el segmento activo, blanco,
 * con borde de control, sombra `e1` y texto en 600. Con el dedo, cada segmento
 * alcanza los 44 px con su `::after` (`data-touch="expand"`). Si no cabe (más
 * de 5 opciones o por debajo de 640 px) es un `Select` con la misma etiqueta.
 */
export function Segmented<V extends string>({
  label,
  value,
  onValueChange,
  items,
  className,
}: {
  /** El nombre del grupo («Filtrar reservas»): no se ve, pero se lee. */
  label: string
  value: V
  onValueChange: (value: V) => void
  items: readonly SegmentedItem<V>[]
  className?: string
}) {
  const selectId = useId()
  const narrow = useMediaQuery(NARROW)

  if (narrow || items.length > MAX_SEGMENTS) {
    return (
      <div data-slot="segmented" className={className}>
        <label htmlFor={selectId} className="sr-only">
          {label}
        </label>
        <Select
          id={selectId}
          value={value}
          onChange={(e) => {
            const next = items.find((i) => i.value === e.target.value)
            if (next) onValueChange(next.value)
          }}
          options={items.map((i) => ({
            value: i.value,
            label: i.count === undefined ? i.label : `${i.label} (${i.count})`,
          }))}
        />
      </div>
    )
  }

  return (
    <ToggleGroup<V>
      data-slot="segmented"
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        // De una sola opción: pulsar la que ya está elegida no la quita
        if (next[0] !== undefined) onValueChange(next[0])
      }}
      className={cn("inline-flex max-w-full items-center gap-0.5 rounded-lg bg-muted p-[3px]", className)}
    >
      {items.map((item) => (
        <Toggle<V>
          key={item.value}
          value={item.value}
          data-touch="expand"
          className="inline-flex h-[calc(var(--control-h-sm)-6px)] min-w-0 items-center gap-1.5 rounded-md border border-transparent px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors pointer-fine:hover:text-foreground data-pressed:border-control data-pressed:bg-surface data-pressed:font-semibold data-pressed:text-foreground data-pressed:shadow-e1"
        >
          {item.label}
          {/* El espacio, para que el nombre sea «Histórico 11» y no «Histórico11» */}
          {item.count !== undefined && (
            <>
              {" "}
              <span className="text-xs tabular-nums">{item.count}</span>
            </>
          )}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
