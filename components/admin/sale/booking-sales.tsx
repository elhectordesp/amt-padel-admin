"use client"

import { SaleListView, useSaleList } from "@/components/admin/sale/sale-list"
import { SellButton } from "@/components/admin/sale/sell-button"
import { Card } from "@/components/ui/card"
import { useAccountsEnabled } from "@/lib/use-accounts-enabled"
import { useClubAccess } from "@/lib/use-club-access"
import { useShopAccess } from "@/lib/use-shop-access"
import type { BookingStatus } from "@/types/bookings"

/**
 * «Tienda» en la ficha de una reserva (spec §4.19): lo vendido dentro de ella
 * (bolas, grips…), que se puede cobrar o anular, y «Vender en esta reserva».
 * Solo con el módulo Cuentas encendido y para quien lee la caja (las ventas son
 * suyas: sin ella el back da 403 y ni se piden); en una reserva cancelada solo
 * se ve lo que hubo, y sin permiso para vender y sin nada vendido, la sección sobra.
 */
export function BookingSales({
  clubId,
  bookingId,
  status,
  hasCustomer = false,
  onChanged,
}: {
  clubId: string
  bookingId: string
  status: BookingStatus
  /** La reserva tiene cliente del club (a quien se apunta «Queda a deber» si no se elige a nadie). */
  hasCustomer?: boolean
  /** Tras vender, cobrar o anular: recargar la reserva y la caja. */
  onChanged: () => void
}) {
  const accountsOn = useAccountsEnabled(clubId)
  const canSell = useShopAccess(clubId)
  // Sin saber aún los roles `can` lo concede todo: el entrenador recibiría un 403 de las ventas
  const { can, known } = useClubAccess()
  const canReadCash = known && can("cash", "read")
  const query = useSaleList(clubId, { bookingId }, accountsOn && canReadCash)
  if (!accountsOn || !canReadCash) return null
  // Sin permiso y sin nada vendido, la sección sobra
  if (!canSell && query.isSuccess && query.data.length === 0) return null

  return (
    <Card
      title="Tienda"
      actions={
        canSell && status !== "CANCELLED" ? (
          <SellButton
            clubId={clubId}
            bookingId={bookingId}
            bookingHasCustomer={hasCustomer}
            label="Vender en esta reserva"
            onSold={onChanged}
          />
        ) : undefined
      }
    >
      <SaleListView
        query={query}
        clubId={clubId}
        canWrite={canSell}
        onChanged={onChanged}
        emptyText="Nada vendido en esta reserva."
      />
    </Card>
  )
}
