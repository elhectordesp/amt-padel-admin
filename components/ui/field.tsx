"use client"

import { createContext, useContext, useId } from "react"
import { CircleAlert } from "lucide-react"

/** Lo que el `Field` reparte a la entrada que contiene. */
interface FieldControl {
  id: string
  /** La ayuda y el error, para `aria-describedby`. */
  describedBy: string | undefined
  invalid: boolean
}

const FieldContext = createContext<FieldControl | null>(null)

/**
 * Para las entradas (`Input`, `MoneyInput`, `Select`…): el `id`, la ayuda y el
 * error del `Field` que las contiene. Fuera de un `Field`, `null`.
 */
export function useFieldControl(): FieldControl | null {
  return useContext(FieldContext)
}

/** Une los `aria-describedby` de quien usa la entrada y los del `Field`. */
export function joinDescribedBy(...ids: (string | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(" ")
  return joined || undefined
}

/**
 * Campo con su etiqueta siempre visible (spec §4.2): etiqueta en 14/500, la
 * marca «(opcional)» en los que no son obligatorios, la ayuda en 12 y el error
 * en 14 con su icono. La entrada de dentro recibe por contexto el `id` de la
 * etiqueta y los `aria-describedby` de la ayuda y del error. El error se
 * anuncia al aparecer (la zona `aria-live` existe desde el principio) y lo
 * quita quien lo pone, no el campo al escribir.
 */
export function Field({
  label,
  hint,
  error,
  optional = false,
  id,
  className,
  children,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  error?: React.ReactNode
  /** Señala el campo como opcional: en el mostrador casi todo es obligatorio. */
  optional?: boolean
  /** El de la entrada (dentro de un `Field`, el `id` es siempre el suyo); sin él, uno propio. */
  id?: string
  className?: string
  children: React.ReactNode
}) {
  const autoId = useId()
  const controlId = id ?? autoId
  const hintId = `${controlId}-ayuda`
  const errorId = `${controlId}-error`
  const control: FieldControl = {
    id: controlId,
    describedBy: joinDescribedBy(hint ? hintId : undefined, error ? errorId : undefined),
    invalid: Boolean(error),
  }

  return (
    <div data-slot="field" className={className}>
      <label htmlFor={controlId} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
        {/* El espacio, fuera del span: dentro, el nombre accesible lo pierde («Nota(opcional)») */}
        {optional && (
          <>
            {" "}
            <span className="font-normal text-muted-foreground">(opcional)</span>
          </>
        )}
      </label>
      <FieldContext.Provider value={control}>{children}</FieldContext.Provider>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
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
