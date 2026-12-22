"use client"

import { useEffect, useId, useImperativeHandle, useRef, useState } from "react"
import { Search, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { eurosToCents } from "@/lib/utils/booking-price"
import { charCount } from "@/lib/utils/char-count"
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
 * Teléfono (spec §4.2): `type="tel"`, `inputMode="tel"` y `autoComplete="tel"`
 * (teclado numérico y el teléfono propio sugerido; con `autoComplete="off"` se
 * evita al apuntar el de otra persona). **No formatea**: el back compara por
 * cifras (`common/utils/phone-key.ts`), así que se guarda lo que se escribe.
 */
export function PhoneInput({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "inputMode">) {
  const fieldProps = useFieldControlProps(props)
  return (
    <input
      data-slot="phone-input"
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      className={cn(INPUT_CLASS, className)}
      {...props}
      {...fieldProps}
    />
  )
}

/**
 * Texto de varias líneas (spec §4.2): el aspecto del campo con alto libre (3
 * líneas, se estira desde la esquina). Con `maxLength`, debajo a la derecha el
 * contador «120/500», contado como el back (`charCount`: un emoji es un
 * carácter) y enlazado como descripción del campo.
 *
 * Controlado (`value`) o no (`defaultValue`, y `ref` + `{...register()}` de
 * react-hook-form): sin `value`, el contador parte de lo que hay en el campo al
 * montarse (el valor por defecto de react-hook-form incluido) y sigue lo que
 * se escribe. Un cambio por código sin `value` (`reset`, `setValue`) no lo
 * actualiza: ahí, el campo controlado.
 */
export function Textarea({
  className,
  maxLength,
  value,
  defaultValue,
  rows = 3,
  ref,
  ...props
}: React.ComponentProps<"textarea">) {
  const fieldProps = useFieldControlProps(props)
  const counterId = useId()
  const inner = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement)
  // Sin `value`, lo que hay escrito en el campo
  const [typed, setTyped] = useState(() => charCount(String(defaultValue ?? "")))
  useEffect(() => {
    if (maxLength !== undefined && value === undefined) setTyped(charCount(inner.current?.value ?? ""))
  }, [maxLength, value])
  const length = value === undefined ? typed : charCount(String(value))
  const counter = maxLength === undefined ? null : `${length}/${maxLength}`

  return (
    <div data-slot="textarea" className="w-full">
      <textarea
        ref={inner}
        rows={rows}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        className={cn(INPUT_CLASS, "h-auto min-h-20 resize-y py-2", className)}
        {...props}
        {...fieldProps}
        aria-describedby={joinDescribedBy(counter ? counterId : undefined, fieldProps["aria-describedby"])}
        onChange={(e) => {
          if (value === undefined) setTyped(charCount(e.target.value))
          props.onChange?.(e)
        }}
      />
      {counter && (
        <p id={counterId} className="mt-1 text-right text-xs text-muted-foreground tabular-nums">
          {counter}
        </p>
      )}
    </div>
  )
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
