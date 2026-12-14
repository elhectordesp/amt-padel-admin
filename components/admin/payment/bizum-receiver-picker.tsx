"use client"

import { ChoiceCards } from "@/components/ui/choice-cards"
import type { BizumReceiver } from "@/components/admin/bizum-receiver"
import type { ClubPartner } from "@/lib/services/accounts"

/** El valor de «Móvil del club» en las tarjetas (el receptor es `null`). */
const CLUB = "__club__"

/**
 * A qué móvil llegó un Bizum (spec §4.18, punto 4), en la misma ventana y en
 * línea: «Móvil del club» y los socios activos. Nunca ofrece un socio de baja,
 * aunque se lo pasen. El valor es el id del socio, `null` para el club y
 * `undefined` mientras no se ha elegido. `onActivate` avisa al pulsar uno,
 * para el camino rápido (elegir el receptor cobra).
 */
export function BizumReceiverPicker({
  partners,
  value,
  onValueChange,
  onActivate,
  who,
  hint,
  error,
  disabled = false,
  id,
}: {
  partners: readonly ClubPartner[]
  value: BizumReceiver
  onValueChange: (receiver: string | null) => void
  onActivate?: (receiver: string | null) => void
  /** De quién es el Bizum, cuando un mismo cobro lleva más de uno. */
  who?: string
  hint?: React.ReactNode
  error?: React.ReactNode
  disabled?: boolean
  /** El del grupo, para llevarle el foco (`focusChoiceCards`). */
  id?: string
}) {
  const toReceiver = (v: string) => (v === CLUB ? null : v)
  const options = [
    { value: CLUB, label: "Móvil del club" },
    ...partners.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name })),
  ]
  return (
    <ChoiceCards<string>
      id={id}
      label={who ? `¿A qué móvil llegó el Bizum de ${who}?` : "¿A qué móvil llegó?"}
      hint={hint}
      value={value === undefined ? null : (value ?? CLUB)}
      onValueChange={(v) => onValueChange(toReceiver(v))}
      onOptionActivate={onActivate ? (v) => onActivate(toReceiver(v)) : undefined}
      options={options}
      columns={2}
      error={error}
      disabled={disabled}
    />
  )
}
