"use client"

import { ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"
import { INPUT_CLASS, useFieldControlProps } from "@/components/ui/input"

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

/**
 * Desplegable (spec §4.3): un `<select>` nativo, para que en el iPhone y en
 * Android se abra el selector del sistema, con el alto, el borde y la letra de
 * los campos y un `ChevronDown` encima. Va dentro de un `Field`, que le da la
 * etiqueta. Sin valor por defecto, la primera opción es `placeholder`
 * («Elige…»), deshabilitada.
 */
export function Select({
  options,
  placeholder,
  className,
  children,
  ...props
}: React.ComponentProps<"select"> & {
  /** Por comodidad: las opciones como datos. Se pintan detrás de `children`. */
  options?: readonly SelectOption[]
  /** La primera opción, sin valor y deshabilitada: para cuando no hay valor por defecto. */
  placeholder?: string
}) {
  const fieldProps = useFieldControlProps(props)
  return (
    <div data-slot="select" className={cn("relative w-full", className)}>
      <select className={cn(INPUT_CLASS, "appearance-none pr-9")} {...props} {...fieldProps}>
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {children}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
}
