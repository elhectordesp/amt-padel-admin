"use client"

import { CircleAlert } from "lucide-react"

import { PersonPicker } from "@/components/admin/person-picker"
import type { SalePerson } from "@/components/admin/sale/sale-model"
import { customerQuickCreate, searchClubCustomers, type CustomerOption } from "@/lib/customer-search"

/**
 * Lo que falta por elegir, dicho junto al campo (la misma caja de error que
 * `Field`): una zona `aria-live` que está siempre, para que se anuncie al
 * aparecer.
 */
export function SaleFieldError({ id, children }: { id?: string; children?: React.ReactNode }) {
  return (
    <p id={id} aria-live="polite" className="flex items-start gap-1.5 text-sm text-danger [&:not(:empty)]:mt-1.5">
      {children && (
        <>
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{children}</span>
        </>
      )}
    </p>
  )
}

/**
 * Quién compra, con el selector de persona de A: busca en los clientes del
 * club, da de alta a uno nuevo con su teléfono y, en los productos, admite un
 * nombre sin ficha (`allowFreeText`). Los bonos no: un bono es de un cliente.
 */
export function SalePersonPicker({
  clubId,
  label,
  value,
  onChange,
  required = false,
  allowFreeText = false,
  id,
  hint,
  error,
}: {
  clubId: string
  label: string
  value: SalePerson
  onChange: (value: SalePerson) => void
  required?: boolean
  allowFreeText?: boolean
  /** El del campo de búsqueda, para llevarle el foco si falta elegir. */
  id: string
  /** Lo que pasa si no se elige a nadie; solo se dice mientras no hay nadie. */
  hint?: React.ReactNode
  error?: string | null
}) {
  return (
    <div data-slot="sale-person">
      <PersonPicker<CustomerOption>
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        required={required}
        allowFreeText={allowFreeText}
        search={(q) => searchClubCustomers(clubId, q)}
        quickCreate={customerQuickCreate(clubId)}
      />
      {hint && !value && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      <SaleFieldError>{error}</SaleFieldError>
    </div>
  )
}
