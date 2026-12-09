"use client"

import { CircleCheck, CircleX, Info, TriangleAlert, X, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { IconButton } from "@/components/ui/button"

type BannerTone = "info" | "success" | "warning" | "danger" | "neutral"

const TONE: Record<BannerTone, { box: string; icon: string; Icon: LucideIcon }> = {
  info: { box: "bg-info-soft", icon: "text-info", Icon: Info },
  success: { box: "bg-success-soft", icon: "text-success", Icon: CircleCheck },
  warning: { box: "bg-warning-soft", icon: "text-warning", Icon: TriangleAlert },
  danger: { box: "bg-danger-soft", icon: "text-danger", Icon: CircleX },
  neutral: { box: "bg-muted", icon: "text-muted-foreground", Icon: Info },
}

/**
 * Aviso que afecta a la página o a una sección (spec §4.12): caja cerrada, stock
 * bajo, torneo bloqueado… Se anuncia como `status`; como `alert` si es de error
 * o si es un aviso que bloquea una tarea (`blocking`).
 */
export function Banner({
  tone = "info",
  title,
  action,
  onDismiss,
  blocking = false,
  className,
  children,
}: {
  tone?: BannerTone
  title?: React.ReactNode
  /** Un botón `sm` `secondary`, a la derecha. */
  action?: React.ReactNode
  /** Si se puede descartar: pinta «Cerrar aviso». */
  onDismiss?: () => void
  /** Solo para `warning`: el aviso impide seguir con la tarea, así que se anuncia ya. */
  blocking?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const { box, icon, Icon } = TONE[tone]
  const role = tone === "danger" || (tone === "warning" && blocking) ? "alert" : "status"
  return (
    <div
      role={role}
      data-slot="banner"
      data-tone={tone}
      className={cn("flex w-full flex-wrap items-start gap-3 rounded-lg p-3 text-sm text-foreground sm:flex-nowrap", box, className)}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", icon)} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && "mt-0.5")}>{children}</div>}
      </div>
      {(action || onDismiss) && (
        <div className="ml-8 flex shrink-0 items-center gap-2 sm:ml-0">
          {action}
          {onDismiss && <IconButton label="Cerrar aviso" icon={X} size="sm" onClick={onDismiss} />}
        </div>
      )}
    </div>
  )
}
