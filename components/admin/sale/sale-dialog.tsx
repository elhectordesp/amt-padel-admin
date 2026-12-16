"use client"

import { useState } from "react"

import type { SaleTab } from "@/components/admin/sale/sale-model"
import { SaleProducts, useProductSale } from "@/components/admin/sale/sale-products"
import { SaleVouchers, useVoucherSale } from "@/components/admin/sale/sale-vouchers"
import { useSaleTabs } from "@/components/admin/sale/use-sale-access"
import { Button } from "@/components/ui/button"
import { Modal, ModalFooter } from "@/components/ui/modal"
import { Tabs } from "@/components/ui/tabs"
import type { ClubCustomer } from "@/lib/services/club-customers"

export interface SaleDialogProps {
  open: boolean
  onClose: () => void
  clubId: string
  /** La pestaña con la que se abre; si no está para quien mira, la primera. */
  defaultTab?: SaleTab
  /** Quién compra, ya elegido (la ficha del cliente). */
  defaultCustomer?: ClubCustomer | null
  /** Vender dentro de una reserva: solo productos, y se ve en su ficha. */
  bookingId?: string
  /** La reserva tiene cliente del club: si no se elige a nadie, «Queda a deber» lo apunta a él. */
  bookingHasCustomer?: boolean
  /** Tras vender, cuando el aviso ya está puesto: recargar lo que corresponda además de la tienda, los bonos y la caja. */
  onSold?: () => void
}

/**
 * La ventana de venta (spec §4.19), `Modal` de tamaño `xl` (hoja inferior en el
 * móvil): un único «Vender» con dos pestañas, **Productos** y **Bonos**, desde el
 * calendario, la ficha de una reserva, la Caja y la ficha del cliente. Dentro de
 * una reserva, solo productos; si a quien mira solo le queda una pestaña, sin
 * pestañas (`useSaleTabs`).
 *
 * El cobro es la ventana de cobro de R2a y el pie lo comparten las dos
 * pestañas: «Cancelar» y el botón principal, que siempre responde (si falta algo,
 * lo dice y lleva el foco ahí). Mientras vende, todo se apaga.
 *
 * **Montarla es abrirla:** con `open` se monta de cero, y al cerrar no guarda
 * nada de lo elegido.
 */
export function SaleDialog(props: SaleDialogProps) {
  return props.open ? <SaleDialogBody {...props} /> : null
}

function SaleDialogBody({ onClose, clubId, defaultTab, defaultCustomer, bookingId, bookingHasCustomer, onSold }: SaleDialogProps) {
  const access = useSaleTabs(clubId, bookingId !== undefined)
  const products = useProductSale({
    clubId, bookingId, bookingHasCustomer, defaultCustomer, enabled: access.products, onSold, onClose,
  })
  const vouchers = useVoucherSale({ clubId, defaultCustomer, enabled: access.vouchers, onSold, onClose })
  const [picked, setPicked] = useState<SaleTab>(defaultTab ?? "products")
  const tab = access.tabs.includes(picked) ? picked : access.tabs[0]
  // Sin nada que vender (sin permiso) no hay ventana
  if (!tab) return null
  const active = tab === "vouchers" ? vouchers : products

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={bookingId ? "Vender en esta reserva" : "Vender"}
      size="xl"
      busy={active.busy}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={active.busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={active.busy} loadingLabel="Vendiendo…" onClick={active.submit}>
              {active.label}
            </Button>
          }
        />
      }
    >
      {access.items.length > 1 ? (
        <Tabs label="Qué se vende" value={tab} onValueChange={setPicked} items={access.items}>
          <Tabs.Panel value="products">
            <SaleProducts sale={products} />
          </Tabs.Panel>
          <Tabs.Panel value="vouchers">
            <SaleVouchers sale={vouchers} />
          </Tabs.Panel>
        </Tabs>
      ) : tab === "vouchers" ? (
        <SaleVouchers sale={vouchers} />
      ) : (
        <SaleProducts sale={products} />
      )}
    </Modal>
  )
}
