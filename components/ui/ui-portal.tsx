"use client"

import { useCallback, useRef, useState } from "react"

/** El contenedor del tema: lo llevan el armazón del panel y el de las pantallas de acceso (spec §2.1). */
const THEME_SELECTOR = '[data-ui="a"]'

/**
 * Dónde se monta el portal de una ventana, un menú o un tooltip. `null`: todavía
 * no se sabe, y el portal de base-ui espera sin pintar nada; `undefined`: en
 * `<body>`, porque no hay armazón alrededor; un elemento: dentro del tema, para
 * que la ventana herede sus tokens.
 */
export type PortalContainer = HTMLElement | null | undefined

/** El contenedor del tema que envuelve a `node`, o `undefined` si no hay ninguno. */
export function uiAContainerOf(node: Element | null | undefined): HTMLElement | undefined {
  return node?.closest<HTMLElement>(THEME_SELECTOR) ?? undefined
}

/**
 * Para las ventanas, que se abren desde fuera (prop `open`) y no tienen disparador
 * propio. Mientras están abiertas pintan una marca invisible en su sitio del árbol:
 * por ella se sabe en qué contenedor del tema van y cuál tenía el foco al abrirse.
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
    openerRef,
  }
}
