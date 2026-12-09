import { cn } from "@/lib/utils"

/** Las iniciales de un nombre: la primera letra de las dos primeras palabras, en mayúscula. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase("es"))
    .join("")
}

/**
 * Círculo de 32 px con las iniciales (spec §4.23). Es decorativo: el nombre ya
 * está escrito al lado, así que no se lee dos veces.
 */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      data-slot="avatar"
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground",
        className
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
