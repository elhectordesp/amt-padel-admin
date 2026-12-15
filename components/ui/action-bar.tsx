import { cn } from "@/lib/utils"

/*
 * Pegado abajo, dentro de lo que se desplaza (`sticky`): como ocupa su sitio al
 * final del contenido, nada queda tapado por él y no hace falta reservar el hueco
 * a mano. En el móvil se apoya encima de la barra inferior del armazón (3,5 rem
 * más el margen del iPhone, que ya cuida ella); en pantallas anchas lleva el
 * margen de abajo (`safe-area-inset-bottom`) en su propio relleno.
 */
const BAR =
  "sticky bottom-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-1px_3px_rgb(var(--a-ink-rgb)/0.1)] animate-in fade-in slide-in-from-bottom-4 duration-(--motion-base) max-sm:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-sm:pb-3"

/**
 * Pie de acciones fijo (spec §4.20): el estado a la izquierda («3 cambios sin
 * guardar», «5 presentes · 1 ausente»), la acción secundaria («Descartar») y la
 * principal («Guardar cambios», de tamaño `lg`) a la derecha, siempre a la vista.
 *
 * Va como **último hijo del contenido** de la pantalla. `visible` lo enseña con
 * un deslizamiento de `--motion-base`: en fichas y ajustes, al haber cambios; en
 * pantallas de tarea (pasar lista), siempre. Mientras no se ve, sigue en la
 * página solo con su zona de aviso vacía, para que `status` se anuncie
 * (`aria-live="polite"`) también cuando el pie aparece, y sin botones a los que
 * llegar. Con cambios sin guardar, se acompaña de `useLeaveGuard`.
 */
export function ActionBar({
  visible,
  status,
  secondary,
  primary,
  className,
}: {
  visible: boolean
  /** Lo que pasa («3 cambios sin guardar»): se lee en voz alta al cambiar. */
  status?: React.ReactNode
  /** «Descartar» u otra acción menor: un `Button variant="secondary"`. */
  secondary?: React.ReactNode
  /** La acción de la tarea: un `Button size="lg"`. */
  primary: React.ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="action-bar"
      data-visible={visible ? "true" : "false"}
      className={cn(visible ? BAR : "sr-only", className)}
    >
      <p role="status" aria-live="polite" className="min-w-0 flex-1 basis-40 text-sm font-medium text-foreground">
        {visible ? status : null}
      </p>
      {visible && (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {secondary}
          {primary}
        </div>
      )}
    </div>
  )
}
