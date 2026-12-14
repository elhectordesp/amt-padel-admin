"use client"

import { useId, useRef } from "react"
import { Search, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { eurosToCents } from "@/lib/utils/booking-price"
import { IconButton } from "@/components/ui/button"
import { joinDescribedBy, useFieldControl } from "@/components/ui/field"

/**
 * El control de los campos (spec §4.2): alto `--control-h`, borde de control y
 * letra `--field-font` (16 px con el dedo, para que Safari no haga zoom).
 * El error lo marca quien lo usa con `aria-invalid`, o el `Field` que lo
 * contiene; la etiqueta, el `Field`, un `<label>` o `aria-label`.
 */
export const INPUT_CLASS =
  "h-(--control-h) w-full min-w-0 rounded-lg border border-control bg-surface px-3 text-(length:--field-font) text-foreground placeholder:text-subtle-foreground transition-colors pointer-fine:hover:border-muted-foreground aria-invalid:border-danger disabled:cursor-not-allowed disabled:border-disabled-border disabled:bg-surface-muted [&[readonly]]:border-transparent [&[readonly]]:px-0"

/**
 * Dentro de un `Field`: su `id` (el de la etiqueta: otro se elige en el `Field`),
 * su ayuda y su error. La descripción se suma a la que pase quien usa la
 * entrada, y su `aria-invalid` manda sobre el del `Field`.
 */
export function useFieldControlProps(props: {
  id?: string
  "aria-describedby"?: string
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
}) {
  const field = useFieldControl()
  return {
    id: field?.id ?? props.id,
    "aria-describedby": joinDescribedBy(props["aria-describedby"], field?.describedBy),
    "aria-invalid": props["aria-invalid"] ?? (field?.invalid ? true : undefined),
  }
}

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  const fieldProps = useFieldControlProps(props)
  return <input data-slot="input" className={cn(INPUT_CLASS, className)} {...props} {...fieldProps} />
}

/**
 * Buscador: lupa, etiqueta oculta a la vista pero presente para los lectores de
 * pantalla y «Borrar búsqueda» cuando hay algo escrito. Es controlado.
 */
export function SearchInput({
  label,
  value,
  onValueChange,
  className,
  id,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  /** Nombre del campo («Buscar clientes»): no se ve, pero se lee. */
  label: string
  value: string
  onValueChange: (value: string) => void
}) {
  const autoId = useId()
  const inputId = id ?? autoId
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div data-slot="search-input" className={cn("relative w-full", className)}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn(INPUT_CLASS, "pl-9 [&::-webkit-search-cancel-button]:appearance-none", value && "pr-11")}
        {...props}
      />
      {value && (
        <IconButton
          label="Borrar búsqueda"
          icon={X}
          size="sm"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          onClick={() => {
            onValueChange("")
            inputRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}

/**
 * Importe en euros (spec §4.2): teclado decimal, «€» al final y la conversión
 * a céntimos de `eurosToCents` («12,50» → 1250; `null` si no es un importe).
 * Es controlado por el texto, para no pelear con lo que se está escribiendo
 * («12,»): quien lo usa guarda el texto y recibe también los céntimos.
 */
export function MoneyInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type" | "inputMode"> & {
  value: string
  onValueChange: (text: string, cents: number | null) => void
}) {
  const fieldProps = useFieldControlProps(props)
  return (
    <div data-slot="money-input" className={cn("relative w-full", className)}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onValueChange(e.target.value, eurosToCents(e.target.value))}
        className={cn(INPUT_CLASS, "pr-8 text-right tabular-nums")}
        {...props}
        {...fieldProps}
      />
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-(length:--field-font) text-muted-foreground">
        €
      </span>
    </div>
  )
}
