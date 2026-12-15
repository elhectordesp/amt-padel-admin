"use client"

import { useId } from "react"
import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"
import { joinDescribedBy } from "@/components/ui/field"

/**
 * Interruptor (spec §4.5) sobre `@base-ui/react/switch`: pista de 36×20 (apagada
 * en `control`, encendida en `primary`) con la bola blanca, y la etiqueta a la
 * izquierda. Es `role="switch"`: Espacio lo cambia y se pulsa en toda la fila,
 * que mide `--target-min` (44 px con el dedo); la pista suma su zona de 44 px
 * (`data-touch="expand"`).
 *
 * Solo para ajustes que **se aplican al momento**. En un formulario con
 * «Guardar», va una casilla (`Checkbox`).
 *
 * `disabledReason` apaga el interruptor y escribe por qué debajo, enlazado con
 * `aria-describedby`. `stateText` añade «Sí» o «No» junto a la pista, para
 * cuando la etiqueta no deja claro qué significa estar encendido (no forma
 * parte del nombre: el estado ya lo da `aria-checked`).
 */
export function Switch({
  label,
  description,
  checked,
  onCheckedChange,
  stateText = false,
  disabled = false,
  disabledReason,
  className,
}: {
  label: React.ReactNode
  /** Una línea de ayuda debajo de la etiqueta, en 12: es su descripción, no su nombre. */
  description?: React.ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** Escribe «Sí» o «No» a la derecha de la etiqueta. */
  stateText?: boolean
  disabled?: boolean
  /** Por qué no se puede cambiar: lo deja desactivado y lo escribe debajo. */
  disabledReason?: string
  className?: string
}) {
  const id = useId()
  const labelId = `${id}-etiqueta`
  const descriptionId = description ? `${id}-descripcion` : undefined
  const reasonId = disabledReason ? `${id}-motivo` : undefined
  const isDisabled = disabled || Boolean(disabledReason)

  return (
    <label
      data-slot="switch"
      className={cn(
        "flex min-h-(--target-min) w-full min-w-0 cursor-pointer items-center justify-between gap-3 text-sm text-foreground has-data-disabled:cursor-not-allowed has-data-disabled:text-disabled-foreground",
        className
      )}
    >
      <span className="min-w-0">
        <span id={labelId} className="block font-medium">
          {label}
        </span>
        {description && (
          <span id={descriptionId} className="block text-xs text-muted-foreground">
            {description}
          </span>
        )}
        {disabledReason && (
          <span id={reasonId} className="block text-xs text-muted-foreground">
            {disabledReason}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {stateText && (
          <span aria-hidden className="w-6 text-right text-sm text-muted-foreground">
            {checked ? "Sí" : "No"}
          </span>
        )}
        <SwitchPrimitive.Root
          checked={checked}
          disabled={isDisabled}
          onCheckedChange={(next) => onCheckedChange(next)}
          aria-labelledby={labelId}
          aria-describedby={joinDescribedBy(descriptionId, reasonId)}
          data-touch="expand"
          className="inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-control p-0.5 transition-colors duration-(--motion-base) data-checked:bg-primary data-disabled:bg-disabled-border"
        >
          <SwitchPrimitive.Thumb className="block size-4 rounded-full bg-white shadow-e1 transition-transform duration-(--motion-base) data-checked:translate-x-4 data-disabled:bg-disabled" />
        </SwitchPrimitive.Root>
      </span>
    </label>
  )
}
