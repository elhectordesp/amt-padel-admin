import { cn } from "@/lib/utils"

/** Late cada 1,6 s (spec §2.6); con movimiento reducido, quieto. */
const PULSE = "animate-pulse motion-reduce:animate-none rounded bg-muted"
const PULSE_STYLE = { animationDuration: "1.6s" }

function Bar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block h-4", PULSE, className)} style={PULSE_STYLE} />
}

function Row() {
  return (
    <span className="flex min-h-(--row-h) items-center gap-3 border-b border-border px-3 last:border-0">
      <Bar className="w-1/4" />
      <Bar className="flex-1" />
      <Bar className="w-16" />
    </span>
  )
}

/**
 * Lo que tarda en llegar se enseña con su forma (spec §4.16): `line`, `block`,
 * una fila o una tabla de `rows` filas (5 por defecto). El spinner queda solo
 * para dentro de los botones.
 */
export function Skeleton({
  variant = "line",
  rows = 5,
  className,
}: {
  variant?: "line" | "block" | "row" | "table"
  rows?: number
  className?: string
}) {
  return (
    <div role="status" aria-busy="true" data-slot="skeleton" className={cn("block w-full", className)}>
      <span className="sr-only">Cargando…</span>
      {variant === "line" && <Bar className="w-full" />}
      {variant === "block" && <Bar className="h-24 w-full rounded-lg" />}
      {variant === "row" && <Row />}
      {variant === "table" && (
        <span className="block overflow-hidden rounded-lg border border-border">
          {Array.from({ length: rows }, (_, i) => (
            <Row key={i} />
          ))}
        </span>
      )}
    </div>
  )
}
