"use client"

import { useState } from "react"
import { ShoppingBag } from "lucide-react"

import { SaleDialog, type SaleDialogProps } from "@/components/admin/sale/sale-dialog"
import { useSaleTabs } from "@/components/admin/sale/use-sale-access"
import { Button } from "@/components/ui/button"

/**
 * El botón «Vender» (spec §4.19) y su ventana: el calendario, la Caja, la ficha
 * del cliente y la ficha de una reserva lo ponen donde toca. No sale si a quien
 * mira no le queda nada que vender: sin escritura en la caja, nada; sin el
 * módulo Cuentas, solo bonos (`useSaleTabs`).
 */
export function SellButton({
  clubId,
  variant = "secondary",
  size = "md",
  label = "Vender",
  className,
  ...dialog
}: Omit<SaleDialogProps, "open" | "onClose"> & {
  variant?: React.ComponentProps<typeof Button>["variant"]
  size?: React.ComponentProps<typeof Button>["size"]
  /** El texto del botón; el nombre de la ventana no cambia. */
  label?: string
  className?: string
}) {
  const { tabs } = useSaleTabs(clubId, dialog.bookingId !== undefined)
  const [open, setOpen] = useState(false)
  if (tabs.length === 0) return null
  return (
    <>
      <Button variant={variant} size={size} className={className} iconStart={ShoppingBag} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <SaleDialog {...dialog} clubId={clubId} open={open} onClose={() => setOpen(false)} />
    </>
  )
}
