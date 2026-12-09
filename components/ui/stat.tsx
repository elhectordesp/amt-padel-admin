import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Cifra con su contexto (spec §4.11): la etiqueta dice qué cuenta y la pista, el
 * alcance. Con `href` la tarjeta entera es el enlace (su nombre es lo que se lee
 * dentro); `tone="primary"` destaca el total; `loading` pinta un esqueleto.
 */
export function Stat({
  label,
  value,
  hint,
  href,
  tone,
  loading = false,
  className,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  href?: string
  tone?: "primary"
  loading?: boolean
  className?: string
}) {
  const classes = cn(
    "relative flex flex-col gap-1 rounded-lg border border-border bg-card p-4 text-card-foreground xl:p-5",
    tone === "primary" && "border-primary bg-primary-soft text-primary-strong",
    href && "pr-10 transition-colors pointer-fine:hover:border-control",
    className
  )
  const content = (
    <>
      <span className={cn("text-sm font-medium", tone === "primary" ? "text-primary-strong" : "text-muted-foreground")}>
        {label}
      </span>
      {loading ? (
        <Skeleton className="h-8 w-16" />
      ) : (
        <span className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{value}</span>
      )}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {href && (
        <ChevronRight aria-hidden className="absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground" />
      )}
    </>
  )

  return href ? (
    <Link href={href} data-slot="stat" aria-busy={loading || undefined} className={classes}>
      {content}
    </Link>
  ) : (
    <div data-slot="stat" aria-busy={loading || undefined} className={classes}>
      {content}
    </div>
  )
}
