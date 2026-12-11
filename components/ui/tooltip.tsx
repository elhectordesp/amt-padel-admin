"use client"

import { useRef, useState } from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

import { cn } from "@/lib/utils"
import { uiAContainerOf, type PortalContainer } from "@/components/ui/ui-portal"

/** Espera antes de enseñarlo al pasar el ratón (spec §4.23). */
const TOOLTIP_DELAY_MS = 400

/**
 * Ayuda corta sobre un control. Sale al pasar el ratón (base-ui no lo abre con el
 * dedo) y al llegar con el teclado; nunca es el único nombre de algo: el control
 * lleva el suyo (`aria-label` o texto).
 */
export function Tooltip({
  label,
  side = "top",
  children,
}: {
  label: string
  side?: "top" | "bottom" | "left" | "right"
  /** Un único elemento que reenvíe props y ref (un `Button`, un enlace…). */
  children: React.ReactElement
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [container, setContainer] = useState<PortalContainer>(null)

  return (
    <TooltipPrimitive.Root
      onOpenChange={(open) => {
        // Se decide al abrir, junto al propio cambio: nunca se pinta fuera de su tema
        if (open) setContainer(uiAContainerOf(triggerRef.current))
      }}
    >
      <TooltipPrimitive.Trigger ref={triggerRef} delay={TOOLTIP_DELAY_MS} render={children} />
      <TooltipPrimitive.Portal container={container}>
        <TooltipPrimitive.Positioner side={side} sideOffset={6} className="z-60">
          <TooltipPrimitive.Popup
            className={cn(
              "max-w-xs rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-e2",
              "transition-opacity duration-(--motion-fast) data-starting-style:opacity-0 data-ending-style:opacity-0"
            )}
          >
            {label}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
