"use client"

import { Banknote, CreditCard, Ellipsis, Landmark, NotebookPen, Smartphone, Ticket, type LucideIcon } from "lucide-react"

import { ChoiceCards } from "@/components/ui/choice-cards"
import { methodLabel, type CounterPaymentMethod } from "@/lib/utils/payment-methods"

/**
 * Cómo se cobra en la ventana de cobro (spec §4.18): los cinco métodos con los
 * que el club cobra en mano, más «Queda a deber» (solo en las partes: el back
 * no tiene deuda de una reserva entera) y «Bono» (si hay uno que sirva).
 */
export type PaymentMethod = CounterPaymentMethod | "DEBT" | "VOUCHER"

const LABEL: Record<"DEBT" | "VOUCHER", string> = { DEBT: "Queda a deber", VOUCHER: "Bono" }

const ICON: Record<PaymentMethod, LucideIcon> = {
  CASH: Banknote,
  CARD: CreditCard,
  BIZUM: Smartphone,
  TRANSFER: Landmark,
  OTHER: Ellipsis,
  DEBT: NotebookPen,
  VOUCHER: Ticket,
}

/** El nombre de un método de la ventana: «Efectivo», «Queda a deber», «Bono»… */
export function paymentMethodLabel(method: PaymentMethod): string {
  return method === "DEBT" || method === "VOUCHER" ? LABEL[method] : methodLabel(method)
}

/**
 * El método de cobro (spec §4.18), sobre `ChoiceCards`: tarjetas de 56 px o,
 * en la fila de una parte, la variante compacta (`size="sm"`, del alto de un
 * control). `onActivate` avisa cuando se pulsa una tarjeta, para el camino
 * rápido; las flechas solo eligen.
 */
export function PaymentMethodPicker({
  methods,
  value,
  onValueChange,
  onActivate,
  size = "md",
  label = "¿Cómo paga?",
  labelHidden = false,
  hint,
  error,
  disabled = false,
  id,
}: {
  methods: readonly PaymentMethod[]
  value: PaymentMethod | null
  onValueChange: (method: PaymentMethod) => void
  onActivate?: (method: PaymentMethod) => void
  size?: "md" | "sm"
  label?: string
  labelHidden?: boolean
  hint?: React.ReactNode
  error?: React.ReactNode
  disabled?: boolean
  /** El del grupo, para llevarle el foco (`focusChoiceCards`). */
  id?: string
}) {
  return (
    <ChoiceCards<PaymentMethod>
      id={id}
      label={label}
      labelHidden={labelHidden}
      hint={hint}
      value={value}
      onValueChange={onValueChange}
      onOptionActivate={onActivate}
      options={methods.map((m) => ({ value: m, label: paymentMethodLabel(m), icon: ICON[m] }))}
      columns={3}
      size={size}
      error={error}
      disabled={disabled}
    />
  )
}
