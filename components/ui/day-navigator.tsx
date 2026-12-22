"use client"

import { useRef } from "react"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"

import { formatDateShort } from "@/lib/format"
import { addDaysToKey } from "@/lib/utils/time-zone"
import { Button, IconButton } from "@/components/ui/button"
import { useCanShowPicker } from "@/components/ui/date-field"
import { Input } from "@/components/ui/input"

/**
 * «jue 3 dic» («3 ene 2027» si es de otro año). Los días van sin hora: se
 * pintan a mediodía en UTC, que es el mismo día en cualquier zona.
 */
function shortDay(day: string, today: string): string {
  return formatDateShort(`${day}T12:00:00Z`, "UTC", new Date(`${today}T12:00:00Z`))
}

/**
 * Navegador de días (spec §4.4): «‹ Hoy ›», la fecha corta y el selector. Es el
 * control de fecha de Calendario, Caja y Reservas. Borrar la fecha en el
 * selector no lleva a ningún día: se queda la que había.
 */
export function DayNavigator({
  value,
  onChange,
  today,
  label,
}: {
  /** El día que se ve, `AAAA-MM-DD`. */
  value: string
  onChange: (day: string) => void
  /** El día de hoy en la zona del club, `AAAA-MM-DD`. */
  today: string
  /** Nombre del grupo para los lectores de pantalla («Día del calendario»). */
  label: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const canPick = useCanShowPicker()
  const go = (day: string) => {
    if (day && day !== value) onChange(day)
  }

  return (
    <div role="group" aria-label={label} data-slot="day-navigator" className="flex flex-wrap items-center gap-2">
      <IconButton label="Día anterior" icon={ChevronLeft} variant="secondary" onClick={() => go(addDaysToKey(value, -1))} />
      <Button variant="secondary" onClick={() => go(today)}>
        Hoy
      </Button>
      <IconButton label="Día siguiente" icon={ChevronRight} variant="secondary" onClick={() => go(addDaysToKey(value, 1))} />
      <span aria-live="polite" className="min-w-24 text-sm font-semibold tabular-nums">
        {shortDay(value, today)}
      </span>
      {canPick ? (
        // El campo, invisible bajo el botón: el calendario del sistema se abre junto a él
        <span className="relative inline-flex">
          <input
            ref={inputRef}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={value}
            onChange={(e) => go(e.target.value)}
            className="pointer-events-none absolute inset-0 size-full opacity-0"
          />
          <IconButton
            label="Elegir fecha"
            icon={CalendarDays}
            variant="secondary"
            onClick={() => inputRef.current?.showPicker()}
          />
        </span>
      ) : (
        <Input
          type="date"
          aria-label="Elegir fecha"
          value={value}
          onChange={(e) => go(e.target.value)}
          className="w-auto tabular-nums"
        />
      )}
    </div>
  )
}
