import { cn } from "@/lib/utils"
import { formatPhone } from "@/lib/format"
import { StatusChip } from "@/components/ui/status-chip"

/**
 * Lo que se sabe de una persona para nombrarla: lo que traen una reserva (su
 * titular) y una parte (quien paga). `hasApp: false` es un cliente del club sin
 * cuenta en la app; sin el dato, no se dice nada.
 */
export interface PersonNameData {
  name: string
  phone?: string | null
  hasApp?: boolean
}

/**
 * Etiqueta de persona (spec §4.10): el nombre en 14/600, la etiqueta «Sin app»
 * y, con `secondary="phone"`, el teléfono debajo en 12 («612 345 678»). «De
 * baja», «Menor» y «Socio» esperan a que el back dé esos datos (R2b).
 */
export function PersonName({
  person,
  secondary,
  className,
}: {
  person: PersonNameData
  /** La segunda línea: el teléfono, si lo hay. */
  secondary?: "phone"
  className?: string
}) {
  const phone = secondary === "phone" && person.phone ? formatPhone(person.phone) : null
  return (
    <span data-slot="person-name" className={cn("inline-flex min-w-0 flex-col", className)}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-sm font-semibold">{person.name}</span>
        {person.hasApp === false && <StatusChip tone="neutral">Sin app</StatusChip>}
      </span>
      {phone && <span className="text-xs text-muted-foreground tabular-nums">{phone}</span>}
    </span>
  )
}
