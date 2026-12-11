"use client"

import { useCallback, useRef, useState } from "react"

/** El contenedor del tema A: lo lleva el armazón de las pantallas migradas (spec §2.1). */
const UI_A_SELECTOR = '[data-ui="a"]'

/**
 * Dónde se monta el portal de una ventana, un menú o un tooltip. `null`: todavía
 * no se sabe, y el portal de base-ui espera sin pintar nada; `undefined`: en
 * `<body>`, como en el tema actual; un elemento: dentro del tema A, para que la
 * ventana herede sus tokens.
 */
export type PortalContainer = HTMLElement | null | undefined

/** El contenedor del tema A que envuelve a `node`, o `undefined` si está en el tema actual. */
export function uiAContainerOf(node: Element | null | undefined): HTMLElement | undefined {
  return node?.closest<HTMLElement>(UI_A_SELECTOR) ?? undefined
}

/**
 * Para las ventanas, que se abren desde fuera (prop `open`) y no tienen disparador
 * propio. Mientras están abiertas pintan una marca invisible en su sitio del árbol:
 * por ella se sabe si están dentro del tema A y cuál tenía el foco al abrirse.
 *
 * La marca guarda lo último que vio: al cerrar desaparece, pero la ventana sigue en
 * el mismo contenedor hasta que acaba su animación de salida.
 */
export function useUiPortal(active: boolean) {
  const [container, setContainer] = useState<PortalContainer>(null)
  const openerRef = useRef<HTMLElement | null>(null)

  const markRef = useCallback((node: HTMLSpanElement | null) => {
    if (!node) return
    // La marca se monta antes que la ventana, así que aquí el foco aún está en lo que la abrió
    const focused = node.ownerDocument.activeElement
    openerRef.current =
      focused instanceof HTMLElement && focused !== node.ownerDocument.body ? focused : null
    setContainer(uiAContainerOf(node))
  }, [])

  return {
    mark: active ? <span ref={markRef} hidden /> : null,
    container,
    inA: container != null,
    openerRef,
  }
}
