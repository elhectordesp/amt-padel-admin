"use client"

import { useId, useRef, useSyncExternalStore } from "react"
import { CalendarDays } from "lucide-react"

import { cn } from "@/lib/utils"
import { addDaysToKey } from "@/lib/utils/time-zone"
import { Button, IconButton } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const noSubscription = () => () => {}

/**
 * Si el navegador abre su calendario desde un botón (`input.showPicker()`: Chrome
 * 99, Safari 16 y Firefox 101). En el servidor se supone que sí; si no lo abre,
 * el botón no sale y queda el campo, que ya lo abre al tocarlo.
 */
export function useCanShowPicker(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => typeof HTMLInputElement.prototype.showPicker === "function",
    () => true
  )
}

export type DatePreset = "hoy" | "mañana"

const PRESETS: Record<DatePreset, { label: string; offset: number }> = {
  hoy: { label: "Hoy", offset: 0 },
  mañana: { label: "Mañana", offset: 1 },
}

type DateFieldProps = Omit<React.ComponentProps<"input">, "type" | "value" | "onChange" | "min" | "max" | "ref"> & {
  label: string
  /** `AAAA-MM-DD`, o vacío. */
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
} & (
    | { presets?: undefined; today?: string }
    | {
        /** Accesos rápidos: chips «Hoy» y «Mañana». */
        presets: readonly DatePreset[]
        /** El día de hoy en la zona del club (`AAAA-MM-DD`), para los accesos rápidos. */
        today: string
      }
  )

/**
 * Campo de fecha (spec §4.4): el `type="date"` del navegador, que en el móvil
 * abre el selector del sistema y en el PC se maneja con las flechas, más un
 * botón «Elegir fecha» que abre el calendario. Etiqueta siempre visible.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  presets,
  today,
  id,
  className,
  disabled,
  readOnly,
  ...props
}: DateFieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const inputRef = useRef<HTMLInputElement>(null)
  const canPick = useCanShowPicker() && !readOnly

  return (
    <div data-slot="date-field" className={cn("space-y-1.5", className)}>
      <label htmlFor={inputId} className="block text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          type="date"
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          // El icono propio de Chrome sobra junto al botón
          className={cn("tabular-nums", canPick && "[&::-webkit-calendar-picker-indicator]:hidden")}
          {...props}
        />
        {canPick && (
          <IconButton
            label="Elegir fecha"
            icon={CalendarDays}
            variant="secondary"
            disabled={disabled}
            onClick={() => inputRef.current?.showPicker()}
          />
        )}
      </div>
      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const day = addDaysToKey(today, PRESETS[preset].offset)
            const outside = (!!min && day < min) || (!!max && day > max)
            return (
              <Button
                key={preset}
                type="button"
                variant="secondary"
                size="xs"
                aria-pressed={value === day}
                disabled={disabled || outside}
                onClick={() => onChange(day)}
              >
                {PRESETS[preset].label}
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}
