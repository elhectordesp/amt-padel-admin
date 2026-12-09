import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { STATUS_TONE_ICON, type StatusTone } from "@/lib/status"

/** Texto `{tono}` sobre fondo `{tono}-soft`; neutro, secundario sobre gris (spec §4.9). */
const TONE_CLASS: Record<StatusTone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  event: "bg-event-soft text-event",
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-primary-soft text-primary-strong",
}

const SIZE_CLASS = {
  sm: "h-[22px] gap-1 px-2 text-xs font-semibold [&_svg]:size-3",
  md: "h-[26px] gap-1.5 px-2.5 text-sm font-medium [&_svg]:size-3.5",
} as const

/**
 * Chip de estado: el texto es obligatorio y va con el icono de su tono, para no
 * depender del color. `icon={null}` lo quita; otro icono lo sustituye.
 */
export function StatusChip({
  tone,
  icon,
  size = "sm",
  className,
  children,
}: {
  tone: StatusTone
  icon?: LucideIcon | null
  size?: keyof typeof SIZE_CLASS
  className?: string
  children: React.ReactNode
}) {
  const Icon = icon === undefined ? STATUS_TONE_ICON[tone] : icon
  return (
    <span
      data-slot="status-chip"
      data-tone={tone}
      className={cn(
        "inline-flex max-w-full shrink-0 items-center rounded-full whitespace-nowrap",
        TONE_CLASS[tone],
        SIZE_CLASS[size],
        className
      )}
    >
      {Icon && <Icon aria-hidden className="shrink-0" />}
      <span className="truncate">{children}</span>
    </span>
  )
}
