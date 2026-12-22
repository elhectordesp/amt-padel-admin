"use client"

import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"

import { cn } from "@/lib/utils"

export interface TabItem<V extends string = string> {
  value: V
  label: string
  /** Se escribe tras la etiqueta y forma parte del nombre: «Sin cobrar · 3». */
  count?: number
  disabled?: boolean
}

/** Lo que mide la fade del borde por el lado en que queda contenido oculto. */
const FADE = 20

interface Edges {
  start: boolean
  end: boolean
}

/**
 * Si queda pestaña oculta por cada lado de la fila, para difuminar ese borde
 * (el de «Sin cobrar · 3» cortado a medias). `ref` va a la caja que se desplaza.
 */
function useScrollEdges() {
  const [edges, setEdges] = useState<Edges>({ start: false, end: false })
  const measure = useCallback((el: HTMLElement) => {
    const next = {
      start: el.scrollLeft > 1,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    }
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next))
  }, [])
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return
      measure(el)
      const onResize = () => measure(el)
      window.addEventListener("resize", onResize)
      return () => window.removeEventListener("resize", onResize)
    },
    [measure]
  )
  return { edges, ref, measure, onScroll: (e: React.UIEvent<HTMLElement>) => measure(e.currentTarget) }
}

function edgeMask({ start, end }: Edges): React.CSSProperties | undefined {
  if (!start && !end) return undefined
  const gradient = `linear-gradient(to right, ${start ? `transparent 0, black ${FADE}px` : "black 0"}, ${
    end ? `black calc(100% - ${FADE}px), transparent 100%` : "black 100%"
  })`
  return { WebkitMaskImage: gradient, maskImage: gradient }
}

/**
 * Lleva la pestaña activa a la vista dentro de la fila que se desplaza (solo en
 * horizontal: no mueve la página).
 */
function revealActive(box: HTMLElement) {
  const active = box.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
  if (!active) return
  const left = active.offsetLeft
  const right = left + active.offsetWidth
  if (left < box.scrollLeft) box.scrollLeft = left - FADE
  else if (right > box.scrollLeft + box.clientWidth) box.scrollLeft = right - box.clientWidth + FADE
}

/**
 * Pestañas de contenido dentro de una página (spec §4.6), sobre
 * `@base-ui/react/tabs`: `role="tablist"`, `tab` y `tabpanel`; una sola parada
 * del tabulador, y ← → mueven **y activan** (Inicio y Fin, a los extremos).
 * Para pestañas que son enlaces a rutas, `TabNav` (`components/shell`).
 *
 * Aspecto de `TabNav`: la activa en `foreground` y 600 con el subrayado en
 * `primary` (peso más subrayado, no solo color). La fila no se parte: se
 * desplaza en horizontal, con el borde difuminado por el lado que oculta
 * pestañas, y la activa se lleva a la vista; con el dedo, sin barra.
 *
 * Es controlada (`value`, `onValueChange`); el contenido de cada pestaña va en
 * `Tabs.Panel`, que solo pinta el de la activa (`keepMounted` conserva el resto
 * en la página, para no perder lo escrito).
 *
 * ```tsx
 * <Tabs label="Caja" value={tab} onValueChange={setTab} items={[{ value: "dia", label: "Caja del día" }, { value: "deudas", label: "Sin cobrar", count: 3 }]}>
 *   <Tabs.Panel value="dia">…</Tabs.Panel>
 *   <Tabs.Panel value="deudas">…</Tabs.Panel>
 * </Tabs>
 * ```
 */
function TabsRoot<V extends string>({
  label,
  value,
  onValueChange,
  items,
  className,
  children,
}: {
  /** El nombre de la lista de pestañas («Secciones del torneo»): lo lee el lector de pantalla. */
  label: string
  value: V
  onValueChange: (value: V) => void
  items: readonly TabItem<V>[]
  className?: string
  /** Los `Tabs.Panel`. */
  children?: React.ReactNode
}) {
  const { edges, ref, measure, onScroll } = useScrollEdges()
  const boxRef = useRef<HTMLDivElement | null>(null)
  const setBox = useCallback(
    (el: HTMLDivElement | null) => {
      boxRef.current = el
      return ref(el)
    },
    [ref]
  )
  // Al montar y cada vez que cambia `value` (también desde fuera), la activa nueva se lleva a la vista
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    revealActive(box)
    measure(box)
  }, [value, measure])

  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      value={value}
      onValueChange={(next) => onValueChange(next as V)}
      className={className}
    >
      <div
        ref={setBox}
        onScroll={onScroll}
        data-fade-start={edges.start ? "" : undefined}
        data-fade-end={edges.end ? "" : undefined}
        style={edgeMask(edges)}
        className="relative -mx-1 overflow-x-auto pointer-coarse:[scrollbar-width:none] pointer-coarse:[&::-webkit-scrollbar]:hidden"
      >
        <TabsPrimitive.List
          aria-label={label}
          activateOnFocus
          className="flex min-w-max gap-1 border-b border-border px-1"
        >
          {items.map((item) => (
            <TabsPrimitive.Tab
              key={item.value}
              value={item.value}
              disabled={item.disabled}
              className="relative -mb-px flex h-(--tab-h) items-center border-b-2 border-transparent px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-(--motion-fast) pointer-fine:hover:text-foreground data-active:border-primary data-active:font-semibold data-active:text-foreground data-disabled:text-disabled-foreground"
            >
              {item.label}
              {item.count !== undefined && (
                <>
                  {" · "}
                  <span className="tabular-nums">{item.count}</span>
                </>
              )}
            </TabsPrimitive.Tab>
          ))}
        </TabsPrimitive.List>
      </div>
      {children}
    </TabsPrimitive.Root>
  )
}

/** El contenido de una pestaña. Solo se pinta el de la activa, salvo con `keepMounted`. */
function TabsPanel({
  value,
  keepMounted = false,
  className,
  children,
}: {
  value: string
  keepMounted?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <TabsPrimitive.Panel
      value={value}
      keepMounted={keepMounted}
      className={cn("pt-4", className)}
    >
      {children}
    </TabsPrimitive.Panel>
  )
}

export const Tabs = Object.assign(TabsRoot, { Panel: TabsPanel })
