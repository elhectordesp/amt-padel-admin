"use client"

import { MoreHorizontal } from "lucide-react"

import { IconButton } from "@/components/ui/button"
import { Menu, type MenuItem } from "@/components/ui/menu"

/**
 * Las acciones de una fila (spec §4.7): la principal, como botón `sm`, y «⋯» con
 * las demás (las destructivas, al final y en `danger`). Como mucho 3 paradas del
 * tabulador por fila: el enlace de la celda principal, la principal y «⋯».
 *
 * Va en la celda de la columna `actions` de `Table`. En la tarjeta del móvil
 * reparte sus dos botones por el pie: la principal a la izquierda y «⋯» a la
 * derecha, los dos de 44 px con el dedo.
 */
export function RowActions({
  primary,
  menuLabel,
  items,
}: {
  /** La acción más probable según el estado de la fila: «Cobrar a Pedro García». */
  primary?: React.ReactNode
  /** El nombre de «⋯», con el sujeto: «Más acciones de Sergio Mora». */
  menuLabel: string
  /** Las demás acciones; sin ninguna, no hay «⋯». */
  items: readonly MenuItem[]
}) {
  return (
    <div data-slot="row-actions-group" className="inline-flex items-center justify-end gap-2 max-sm:contents">
      {primary}
      {items.length > 0 && (
        <Menu
          trigger={<IconButton label={menuLabel} icon={MoreHorizontal} size="sm" className="max-sm:ml-auto" />}
          items={items}
        />
      )}
    </div>
  )
}
