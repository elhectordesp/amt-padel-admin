"use client"

import { CircleAlert } from "lucide-react"

import { Checkbox } from "@/components/ui/checkbox"
import { MoneyInput } from "@/components/ui/input"
import { formatAmountCents } from "@/lib/format"

/** Quien paga una parte del cobro (una parte de la reserva, el titular, un jugador de la pareja…). */
export interface Payer {
  id: string
  /** Para los nombres accesibles («Importe de Pedro García») y el aviso. */
  name: string
  /** Lo que se pinta (la etiqueta de persona); sin ello, `name`. */
  display?: React.ReactNode
  /** El reparto por defecto. */
  amountCents: number
  /** Con casilla para quitarlo del cobro. Por defecto, sí si hay más de un pagador. */
  selectable?: boolean
}

export function isPayerSelectable(payer: Payer, count: number): boolean {
  return payer.selectable ?? count > 1
}

/**
 * Las líneas de «A quién y cuánto» (spec §4.18, punto 2): una por pagador, con
 * su casilla para incluirlo (desmarcar a uno es cobrarle solo al otro) y su
 * importe, que se cambia con `MoneyInput` si `editable`. Es controlado: el
 * estado lo lleva la ventana de cobro.
 */
export function PayerLines({
  payers,
  isIncluded,
  onIncludedChange,
  amountText,
  onAmountChange,
  amountInputId,
  amountErrors = {},
  editable,
  disabled = false,
  error,
}: {
  payers: readonly Payer[]
  isIncluded: (id: string) => boolean
  onIncludedChange: (id: string, included: boolean) => void
  amountText: (id: string) => string
  onAmountChange: (id: string, text: string) => void
  /** El `id` del campo de importe de cada pagador, para llevar ahí el foco si está mal. */
  amountInputId: (id: string) => string
  amountErrors?: Readonly<Record<string, string>>
  editable: boolean
  disabled?: boolean
  /** Ninguno marcado. */
  error?: string
}) {
  return (
    <div data-slot="payer-lines">
      <ul aria-label="A quién se cobra" className="divide-y divide-border rounded-lg border border-border">
        {payers.map((p) => {
          const label = p.display ?? p.name
          const amountError = amountErrors[p.id]
          return (
            <li key={p.id} className="px-3 py-1.5">
              <div className="flex min-h-(--row-h) items-center gap-3">
                <div className="min-w-0 flex-1 text-sm font-medium">
                  {isPayerSelectable(p, payers.length) ? (
                    <Checkbox
                      label={label}
                      checked={isIncluded(p.id)}
                      onCheckedChange={(checked) => onIncludedChange(p.id, checked)}
                      disabled={disabled}
                    />
                  ) : (
                    label
                  )}
                </div>
                {editable ? (
                  <MoneyInput
                    id={amountInputId(p.id)}
                    aria-label={`Importe de ${p.name}`}
                    aria-invalid={amountError ? true : undefined}
                    aria-describedby={amountError ? `${amountInputId(p.id)}-error` : undefined}
                    value={amountText(p.id)}
                    onValueChange={(text) => onAmountChange(p.id, text)}
                    disabled={disabled || !isIncluded(p.id)}
                    className="w-28 shrink-0"
                  />
                ) : (
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatAmountCents(p.amountCents)}</span>
                )}
              </div>
              {amountError && (
                <p id={`${amountInputId(p.id)}-error`} className="flex items-start gap-1.5 pb-1 text-sm text-danger">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {amountError}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      <p aria-live="polite" className="flex items-start gap-1.5 text-sm text-danger [&:not(:empty)]:mt-1.5">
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
