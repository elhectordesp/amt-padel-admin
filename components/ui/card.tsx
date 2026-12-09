import { cn } from "@/lib/utils"

const PADDING = {
  md: "p-4 xl:p-5",
  lg: "p-5 xl:p-6",
} as const

/**
 * Tarjeta (spec §4.11): blanca, con borde y sin sombra. Con `title`, una
 * cabecera con el título (h3) y sus acciones a la derecha; `footer`, debajo.
 */
export function Card({
  title,
  actions,
  footer,
  padding = "md",
  className,
  children,
}: {
  title?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  padding?: keyof typeof PADDING
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div
      data-slot="card"
      className={cn("rounded-lg border border-border bg-card text-card-foreground", PADDING[padding], className)}
    >
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="text-base font-semibold">{title}</h3>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
      {footer && <div className="mt-4 border-t border-border pt-3">{footer}</div>}
    </div>
  )
}
