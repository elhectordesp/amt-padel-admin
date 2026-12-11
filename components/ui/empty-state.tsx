import { Inbox, SearchX, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

const DEFAULT_ICON: Record<"first-use" | "no-results", LucideIcon> = {
  "first-use": Inbox,
  "no-results": SearchX,
}

/**
 * Lo que se ve cuando no hay nada que enseñar (spec §4.16). `first-use`: para qué
 * sirve la pantalla y la acción para empezar («Nueva reserva fija»);
 * `no-results`: qué no ha coincidido y «Quitar filtros».
 */
export function EmptyState({
  kind,
  icon,
  title,
  description,
  action,
  className,
}: {
  kind: "first-use" | "no-results"
  icon?: LucideIcon
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  const Icon = icon ?? DEFAULT_ICON[kind]
  return (
    <div
      data-slot="empty-state"
      data-kind={kind}
      className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center", className)}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-muted">
        <Icon aria-hidden className="size-6 text-muted-foreground" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="text-base font-semibold text-foreground">{title}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}
