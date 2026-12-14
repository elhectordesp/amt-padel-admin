"use client"

import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useVisualViewport } from "@/lib/use-visual-viewport"
import { Button } from "@/components/ui/button"
import { useUiPortal } from "@/components/ui/ui-portal"

type ModalSize = "sm" | "md" | "lg" | "xl"
type ModalVariant = "dialog" | "panel" | "search"

interface ModalStyles {
  viewport: string
  popup: string
  header: string
  body: string
  footer: string
}

/*
 * `dialog` es lo que ya se ve en el tema actual (el marco de SchoolDialog en
 * e371b1e): sus clases sin prefijo no cambian y lo de A va con `ui-a:`. `panel`
 * y `search` son nuevas y solo salen en A; por debajo de 640 px, en A, `dialog`
 * y `panel` son hoja inferior (SHEET) y `search` ocupa la pantalla entera
 * (spec §4.14).
 */
const STYLES: Record<ModalVariant, ModalStyles> = {
  dialog: {
    viewport: "fixed inset-0 z-50 flex items-center justify-center p-4",
    popup: cn(
      "relative max-h-[90vh] w-full space-y-4 overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-2xl outline-none sm:p-6",
      "ui-a:flex ui-a:max-h-[calc(100dvh-2rem)] ui-a:flex-col ui-a:space-y-0 ui-a:overflow-hidden ui-a:bg-surface ui-a:p-0 ui-a:shadow-e3",
      "ui-a:transition-[opacity,translate] ui-a:duration-(--motion-slow) ui-a:ease-(--ease-standard) ui-a:data-starting-style:translate-y-2 ui-a:data-starting-style:opacity-0 ui-a:data-ending-style:opacity-0 ui-a:data-ending-style:duration-180 ui-a:data-ending-style:ease-(--ease-exit)"
    ),
    header: "flex items-center justify-between gap-3 ui-a:items-start ui-a:px-5 ui-a:pt-4 ui-a:pb-2",
    body: "space-y-4 ui-a:min-h-0 ui-a:flex-1 ui-a:overflow-y-auto ui-a:px-5 ui-a:pt-1 ui-a:pb-5",
    footer: "ui-a:border-t ui-a:border-border ui-a:px-5 ui-a:py-3",
  },
  panel: {
    viewport: "fixed inset-0 z-50 flex justify-end",
    popup:
      "relative flex h-dvh w-full flex-col overflow-hidden border-l border-border bg-surface shadow-e3 outline-none transition-[opacity,translate] duration-(--motion-slow) ease-(--ease-standard) data-starting-style:translate-x-4 data-starting-style:opacity-0 data-ending-style:opacity-0 max-sm:border-l-0",
    header: "flex items-start justify-between gap-3 border-b border-border px-5 py-3",
    body: "min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4",
    footer: "border-t border-border px-5 py-3",
  },
  search: {
    viewport: "fixed inset-0 z-50 flex items-start justify-center p-4 pt-[15vh] max-sm:p-0",
    popup:
      "relative flex max-h-[70vh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-e3 outline-none transition-[opacity,translate] duration-(--motion-slow) ease-(--ease-standard) data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none max-sm:border-0",
    header: "flex items-start justify-between gap-3 border-b border-border px-4 py-2",
    body: "min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3",
    footer: "border-t border-border px-4 py-3",
  },
}

/**
 * La hoja inferior del móvil, solo en A (spec §4.14): todo el ancho, arriba
 * redondeada, y como mucho el 90 % de lo que se ve (`panel`, siempre ese alto).
 * El cuerpo se desplaza y el pie con la acción principal queda a la vista. Con el
 * teclado abierto, se apoya encima de él y su alto sigue a lo que se ve
 * (`--vv-bottom` y `--vv-height`, de useVisualViewport; sin ellos, el 100dvh).
 * Abajo, el margen del iPhone sin botón de inicio, salvo con el teclado encima.
 */
const SHEET_STYLES: ModalStyles = {
  viewport: "fixed inset-x-0 top-0 bottom-[var(--vv-bottom,0px)] z-50 flex items-end",
  popup:
    "relative flex w-full flex-col overflow-hidden rounded-t-xl border-t border-border bg-surface shadow-e3 outline-none transition-[translate] duration-(--motion-slow) ease-(--ease-standard) data-starting-style:translate-y-full data-ending-style:translate-y-full",
  header: "flex items-start justify-between gap-3 px-5 pt-4 pb-2",
  body: "min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-1 pb-5",
  footer:
    "border-t border-border px-5 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)_-_var(--vv-bottom,0px)))]",
}

const SHEET_HEIGHT: Record<Exclude<ModalVariant, "search">, string> = {
  dialog: "max-h-[calc(var(--vv-height,100dvh)*0.9)]",
  panel: "h-[calc(var(--vv-height,100dvh)*0.9)]",
}

/** Por debajo de 640 px, como `max-sm:` (spec §3.6). */
const NARROW_QUERY = "(max-width: 639px)"

/**
 * Si la pantalla es de móvil. Solo se pregunta con `enabled` (en A): en el tema
 * actual las ventanas no cambian. Sin `matchMedia` no se sabe: ventana centrada,
 * como hasta ahora.
 */
function useNarrowScreen(enabled: boolean) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled || typeof window.matchMedia !== "function") return () => {}
      const mql = window.matchMedia(NARROW_QUERY)
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    [enabled]
  )
  const getSnapshot = () =>
    enabled && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

/** Anchura de `dialog` (las de hoy: ConfirmModal `max-w-sm`, SchoolDialog `max-w-md` o `max-w-2xl`) y de `panel`. */
const WIDTH: Record<ModalVariant, Record<ModalSize, string>> = {
  dialog: { sm: "max-w-sm", md: "max-w-md", lg: "max-w-2xl", xl: "max-w-4xl" },
  panel: { sm: "sm:max-w-[480px]", md: "sm:max-w-[480px]", lg: "sm:max-w-[640px]", xl: "sm:max-w-[640px]" },
  search: { sm: "", md: "", lg: "", xl: "" },
}

const BACKDROP =
  "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm ui-a:bg-backdrop ui-a:backdrop-blur-none ui-a:transition-opacity ui-a:duration-(--motion-slow) ui-a:data-starting-style:opacity-0 ui-a:data-ending-style:opacity-0"

const TITLE_CLASS = "font-heading text-base ui-a:text-lg ui-a:leading-7 ui-a:font-semibold"
const DESCRIPTION_CLASS = "mt-1 text-sm text-muted-foreground"
const CLOSE_CLASS =
  "rounded-md p-1.5 text-muted-foreground hover:bg-secondary ui-a:-mt-1 ui-a:-mr-2 ui-a:inline-flex ui-a:size-11 ui-a:shrink-0 ui-a:items-center ui-a:justify-center ui-a:rounded-lg ui-a:p-0 ui-a:text-foreground ui-a:hover:bg-muted ui-a:disabled:text-disabled-foreground"
const CLOSE_ICON_CLASS = "ui-a:size-5"

/** Las partes de una ventana que pueden llevar su aspecto de antes en el tema actual. */
type ModalPart = "popup" | "header" | "title" | "description" | "close" | "closeIcon" | "body" | "footer"

/**
 * El aspecto que tenía en el tema actual una ventana hecha a mano antes de pasar
 * a `Modal`, para que ahí se vea igual que hoy (spec §4.0, «Pantallas
 * antiguas»). Cada clase sustituye a la de esa parte (la anchura sigue siendo
 * la de `size`), y `icon` va delante del título. En A no se usa: ahí todas las
 * ventanas son iguales.
 */
export interface ModalCurrentTheme {
  classNames?: Partial<Record<ModalPart, string>>
  icon?: React.ReactNode
}

const FIELD_SELECTOR =
  'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'

function isInToaster(target: EventTarget | null) {
  return target instanceof Element && target.closest("[data-sonner-toaster]") !== null
}

/**
 * Con ratón o trackpad. Con el dedo, el foco en un campo saca el teclado y tapa
 * media pantalla. Sin matchMedia no se sabe: se trata como táctil (lo seguro).
 */
function hasFinePointer() {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches
}

/**
 * Pone el foco al montarse la ventana, en el mismo ciclo (antes de pintar): así
 * Intro nunca llega a un botón que no toca. base-ui lo haría un fotograma después.
 */
export function FocusOnOpen({ pick }: { pick: () => HTMLElement | null | undefined }) {
  const pickRef = useRef(pick)
  useLayoutEffect(() => {
    pickRef.current()?.focus()
  }, [])
  return null
}

interface ModalProps {
  open: boolean
  /** Se llama con `false` al cerrar con Escape, «Cerrar» o pulsando fuera. */
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  size?: ModalSize
  variant?: ModalVariant
  /** Ocupada: ni Escape, ni «Cerrar», ni pulsar fuera la cierran. */
  busy?: boolean
  /** Con cambios sin guardar: pulsar fuera no la cierra, y Escape o «Cerrar» preguntan antes. */
  dirty?: boolean
  /**
   * Dónde va el foco al abrir en el tema A con ratón; sin él, al primer campo y,
   * si no hay, a la propia ventana. En el tema actual y con el dedo, el foco va
   * siempre a la propia ventana. La búsqueda (`search`) es la excepción: se abre
   * para escribir, así que va siempre a su campo, también con el dedo.
   */
  initialFocus?: React.RefObject<HTMLElement | null>
  /** Dónde va el foco al cerrar si lo que la abrió ya no existe. */
  finalFocus?: React.RefObject<HTMLElement | null>
  /** Solo para las ventanas que se pasan a `Modal` sin cambiar de aspecto en el tema actual. */
  currentTheme?: ModalCurrentTheme
  footer?: React.ReactNode
  children?: React.ReactNode
}

/**
 * Ventana base sobre `@base-ui/react/dialog`: foco atrapado, fondo inerte, sin
 * desplazamiento detrás y portal dentro del tema de la pantalla (spec §4.14).
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  variant = "dialog",
  busy = false,
  dirty = false,
  initialFocus,
  finalFocus,
  currentTheme,
  footer,
  children,
}: ModalProps) {
  const { mark, container, inA, openerRef } = useUiPortal(open)
  const [askingDiscard, setAskingDiscard] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const keepEditingRef = useRef<HTMLButtonElement>(null)
  /** Lo que tenía el foco al preguntar «¿Descartar los cambios?»: vuelve ahí con «Volver». */
  const beforeDiscardRef = useRef<HTMLElement | null>(null)
  const sheetable = inA && variant !== "search"
  const narrow = useNarrowScreen(sheetable)
  const sheet = sheetable && narrow
  useVisualViewport(open && sheet)
  const styles = sheet ? SHEET_STYLES : STYLES[variant]
  // El aspecto de antes, solo en el tema actual
  const current = inA ? undefined : currentTheme
  const cls = (part: ModalPart, standard: string) => current?.classNames?.[part] ?? standard
  const popupClass =
    variant !== "search" && sheet
      ? cn(styles.popup, SHEET_HEIGHT[variant])
      : cn(cls("popup", styles.popup), WIDTH[variant][size])
  const heading = (
    <>
      <Dialog.Title className={cls("title", TITLE_CLASS)}>{title}</Dialog.Title>
      {description && <Dialog.Description className={cls("description", DESCRIPTION_CLASS)}>{description}</Dialog.Description>}
    </>
  )

  const requestClose = () => {
    if (busy) return
    if (!dirty) {
      onOpenChange(false)
      return
    }
    const focused = document.activeElement
    beforeDiscardRef.current = focused instanceof HTMLElement ? focused : null
    setAskingDiscard(true)
  }

  return (
    <>
      {mark}
      <Dialog.Root
        open={open}
        disablePointerDismissal={busy || dirty}
        onOpenChange={(next, details) => {
          if (next) return
          // Los avisos de sonner van por encima de la ventana: cerrar uno no es «pulsar fuera»
          if (details.reason === "outside-press" && isInToaster(details.event.target)) return
          requestClose()
        }}
      >
        <Dialog.Portal container={container}>
          <Dialog.Backdrop className={BACKDROP} />
          <Dialog.Viewport className={styles.viewport}>
            <Dialog.Popup
              aria-modal="true"
              data-variant={variant}
              data-sheet={sheet ? "" : undefined}
              initialFocus={false}
              finalFocus={() => {
                const opener = openerRef.current
                if (opener?.isConnected) return opener
                return finalFocus?.current ?? true
              }}
              className={popupClass}
            >
              <div className={cls("header", styles.header)}>
                {current?.icon ? (
                  <div className="flex items-center gap-2">
                    {current.icon}
                    <div>{heading}</div>
                  </div>
                ) : (
                  <div className="ui-a:min-w-0">{heading}</div>
                )}
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={busy}
                  aria-label="Cerrar"
                  className={cls("close", CLOSE_CLASS)}
                >
                  <X size={15} className={cls("closeIcon", CLOSE_ICON_CLASS)} />
                </button>
              </div>
              <div ref={bodyRef} className={cls("body", styles.body)}>
                {children}
              </div>
              {footer && <div className={cls("footer", styles.footer)}>{footer}</div>}

              <AlertDialog.Root
                open={askingDiscard}
                onOpenChange={(next) => {
                  if (!next) setAskingDiscard(false)
                }}
              >
                <AlertDialog.Portal container={container}>
                  <AlertDialog.Backdrop forceRender className="fixed inset-0 z-50 bg-backdrop" />
                  <AlertDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <AlertDialog.Popup
                      aria-modal="true"
                      initialFocus={false}
                      finalFocus={() => {
                        const before = beforeDiscardRef.current
                        return before?.isConnected ? before : true
                      }}
                      className="relative w-full max-w-sm space-y-4 rounded-xl border border-border bg-surface p-5 shadow-e3 outline-none"
                    >
                      <div>
                        <AlertDialog.Title className="text-lg font-semibold">
                          ¿Descartar los cambios?
                        </AlertDialog.Title>
                        <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
                          Lo que has escrito no se ha guardado y se perderá.
                        </AlertDialog.Description>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          ref={keepEditingRef}
                          variant="secondary"
                          size="md"
                          onClick={() => setAskingDiscard(false)}
                        >
                          Volver
                        </Button>
                        <Button
                          variant="danger"
                          size="md"
                          onClick={() => {
                            setAskingDiscard(false)
                            onOpenChange(false)
                          }}
                        >
                          Descartar cambios
                        </Button>
                      </div>
                      <FocusOnOpen pick={() => keepEditingRef.current} />
                    </AlertDialog.Popup>
                  </AlertDialog.Viewport>
                </AlertDialog.Portal>
              </AlertDialog.Root>

              <FocusOnOpen
                pick={() => {
                  const body = bodyRef.current
                  // La ref de la propia ventana aún no está puesta: se llega a ella desde el cuerpo
                  const popup = body?.parentElement
                  const field = () => initialFocus?.current ?? body?.querySelector<HTMLElement>(FIELD_SELECTOR)
                  // La búsqueda se abre para escribir: a su campo, también con el dedo
                  if (variant === "search") return field() ?? popup
                  // En el móvil, el aparato principal de los socios, un campo con el foco saca el
                  // teclado nada más abrir: al primer campo solo en A y con ratón
                  if (!inA || !hasFinePointer()) return popup
                  return field() ?? popup
                }}
              />
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

/** Pie de una ventana: «Cancelar» y luego la acción principal, a la derecha. */
export function ModalFooter({ secondary, primary }: { secondary?: React.ReactNode; primary?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {secondary}
      {primary}
    </div>
  )
}
