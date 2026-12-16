"use client"

import { useClubAccess } from "@/lib/use-club-access"
import { useShopAccess } from "@/lib/use-shop-access"
import { SALE_TAB_LABEL, type SaleTab } from "@/components/admin/sale/sale-model"

/**
 * Qué se puede vender, según quién mira y dónde: las pestañas de la ventana de
 * venta. Es lo único que decide si sale el botón «Vender».
 *
 * - **Productos:** el módulo Cuentas encendido y escritura en la caja
 *   (`useShopAccess`).
 * - **Bonos:** escritura en la caja; no piden Cuentas. Dentro de una reserva no
 *   se venden: allí solo se vende lo de la tienda, que va con la reserva.
 *
 * `tabs` va en el orden de la ventana; vacío, no hay nada que vender y no se
 * pinta ni el botón.
 */
export function useSaleTabs(clubId: string | null, inBooking = false) {
  const products = useShopAccess(clubId)
  const { can } = useClubAccess()
  const vouchers = !inBooking && can("cash", "write")
  const tabs: SaleTab[] = [...(products ? (["products"] as const) : []), ...(vouchers ? (["vouchers"] as const) : [])]
  return {
    products,
    vouchers,
    tabs,
    items: tabs.map((value) => ({ value, label: SALE_TAB_LABEL[value] })),
  }
}
