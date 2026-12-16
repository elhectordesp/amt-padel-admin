"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Menu as MenuPrimitive } from "@base-ui/react/menu"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { uiAContainerOf, type PortalContainer } from "@/components/ui/ui-portal"

export interface MenuItem {
  label: string
  icon?: LucideIcon
  /** Una acción; para navegar, `href`. */
  onSelect?: () => void
  href?: string
  /** Destructiva: va al final, tras un separador, en `danger`, y abre una confirmación. */
  danger?: boolean
  disabled?: boolean
}

const ITEM_CLASS =
  "flex h-(--control-h) cursor-default items-center gap-2 rounded-md px-3 text-sm font-medium outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0"
const DANGER_CLASS = "text-danger data-highlighted:bg-danger-soft data-highlighted:text-danger"

function Item({ item }: { item: MenuItem }) {
  const { label, icon: Icon, onSelect, href, danger, disabled } = item
  const className = cn(ITEM_CLASS, danger && DANGER_CLASS)
  const content = (
    <>
      {Icon && <Icon aria-hidden />}
      <span className="truncate">{label}</span>
    </>
  )
  if (href && !disabled) {
    return (
      <MenuPrimitive.LinkItem render={<Link href={href} />} label={label} className={className}>
        {content}
      </MenuPrimitive.LinkItem>
    )
  }
  return (
    <MenuPrimitive.Item onClick={onSelect} disabled={disabled} label={label} className={className}>
      {content}
    </MenuPrimitive.Item>
  )
}

/**
 * Devuelve el foco al botón cuando el menú acaba de cerrarse, pero solo si el foco no tiene
 * otro sitio: lo perdió al desaparecer el elemento elegido, o al cerrar con Escape o pulsando
 * en un hueco. Si lo tiene una ventana que ese elemento acaba de abrir, o el campo en el que
 * se pulsó fuera, ahí se queda.
 *
 * base-ui devuelve el foco al botón por su cuenta, pero decide en el momento de cerrar, antes
 * de que la ventana abierta por el elemento tome el foco, y se lo quita después (el foco acaba
 * por encima del diálogo, fuera de él). Por eso el `Popup` lleva `finalFocus={false}` y esto
 * decide cuando el menú ya se ha desmontado, con el foco donde de verdad ha quedado.
 */
function ReturnFocus({ to }: { to: React.RefObject<HTMLElement | null> }) {
  useEffect(
    () => () => {
      const active = document.activeElement
      const trigger = to.current
      if ((!active || active === document.body) && trigger?.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    },
    [to],
  )
  return null
}

/**
 * Menú «⋯» y menús desplegables (spec §4.8). Se abre con Intro, Espacio o ↓; las
 * flechas, Inicio y Fin lo recorren y la inicial salta; Escape lo cierra y el
 * foco vuelve al botón, salvo que el elemento elegido abra una ventana: el foco
 * se queda en ella. Las acciones destructivas se ordenan solas al final.
 */
export function Menu({
  trigger,
  items,
  align = "end",
}: {
  /** El botón que lo abre, con su nombre («Más acciones de Sergio Mora»): normalmente un `IconButton`. */
  trigger: React.ReactElement
  items: readonly MenuItem[]
  align?: "start" | "center" | "end"
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [container, setContainer] = useState<PortalContainer>(null)
  const safe = items.filter((item) => !item.danger)
  const destructive = items.filter((item) => item.danger)

  return (
    <MenuPrimitive.Root
      onOpenChange={(open) => {
        // Se decide al abrir, junto al propio cambio: nunca se pinta fuera de su tema
        if (open) setContainer(uiAContainerOf(triggerRef.current))
      }}
    >
      <MenuPrimitive.Trigger ref={triggerRef} render={trigger} />
      <MenuPrimitive.Portal container={container}>
        <MenuPrimitive.Positioner align={align} sideOffset={4} className="z-60 outline-none">
          <MenuPrimitive.Popup
            finalFocus={false}
            className={cn(
              "max-h-(--available-height) max-w-80 min-w-50 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-e2 outline-none",
              "origin-(--transform-origin) transition-[opacity,scale] duration-(--motion-base) data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0"
            )}
          >
            {safe.map((item) => (
              <Item key={item.label} item={item} />
            ))}
            {safe.length > 0 && destructive.length > 0 && (
              <MenuPrimitive.Separator className="-mx-1 my-1 h-px bg-border" />
            )}
            {destructive.map((item) => (
              <Item key={item.label} item={item} />
            ))}
            <ReturnFocus to={triggerRef} />
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  )
}
