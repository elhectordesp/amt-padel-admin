import { UserX } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatPhone } from "@/lib/format"
import { StatusChip } from "@/components/ui/status-chip"

/**
 * Lo que se sabe de una persona para nombrarla. Todo salvo el nombre es
 * opcional: sin el dato, no se dice nada.
 * - `hasApp: false`: cliente del club sin cuenta en la app («Sin app»).
 * - `email`: para el aviso de «sin contacto» (quien tiene email no lo lleva aunque
 *   no tenga teléfono) y, con `secondary="contact"`, como segunda línea si no hay teléfono.
 * - `inactive`: de baja (socio o receptor de Bizum desactivado, cliente archivado).
 * - `minor`: menor de edad.
 * - `guardianConsentMissing`: menor de 14 sin el consentimiento del tutor apuntado
 *   (no se le puede dar de alta como jugador): el chip dice «Menor de 14» en vez de «Menor».
 * - `member`: socio del club.
 */
export interface PersonNameData {
  name: string
  phone?: string | null
  email?: string | null
  hasApp?: boolean
  inactive?: boolean
  minor?: boolean
  guardianConsentMissing?: boolean
  member?: boolean
}

/** Las etiquetas que puede llevar una persona, por el dato que las provoca. */
export type PersonTag = "inactive" | "hasApp" | "minor" | "member"

const ALL_TAGS: readonly PersonTag[] = ["inactive", "hasApp", "minor", "member"]

/**
 * Etiqueta de persona (spec §4.10): el nombre en 14/600, sus etiquetas («De
 * baja», «Sin app», «Menor» o «Menor de 14», «Socio», en chips `sm`; solo «De baja» lleva
 * icono) y, con `secondary="phone"`, el teléfono debajo en 12 («612 345 678»).
 * Con `secondary="contact"`, el teléfono y, si no lo hay, el email: dos homónimos
 * sin teléfono se distinguen por el correo (los selectores de persona).
 *
 * `show` elige qué etiquetas se pintan (por defecto, todas las que apliquen):
 * en una lista de socios, `["inactive"]`; en un selector, `["inactive", "hasApp",
 * "minor"]`. Para texto plano (`aria-label`, tablas, avisos), `personLabel`.
 */
export function PersonName({
  person,
  show = ALL_TAGS,
  secondary,
  className,
}: {
  person: PersonNameData
  show?: readonly PersonTag[]
  /** La segunda línea: el teléfono, si lo hay (`"phone"`), o el teléfono y, sin él, el email (`"contact"`). */
  secondary?: "phone" | "contact"
  className?: string
}) {
  const phone = secondary && person.phone ? formatPhone(person.phone) : null
  const email = secondary === "contact" && !phone && person.email?.trim() ? person.email.trim() : null
  return (
    <span data-slot="person-name" className={cn("inline-flex min-w-0 flex-col", className)}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-sm font-semibold">{person.name}</span>
        <PersonTags person={person} show={show} />
      </span>
      {phone && <span className="text-xs text-muted-foreground tabular-nums">{phone}</span>}
      {email && <span className="truncate text-xs text-muted-foreground">{email}</span>}
    </span>
  )
}

/**
 * Solo las etiquetas de `PersonName` («De baja», «Sin app», «Menor», «Socio»),
 * con el mismo aspecto, para una pantalla que ya pone el nombre en su propio
 * título (la cabecera de la ficha del cliente). Sin etiquetas que aplicar, no
 * pinta nada.
 */
export function PersonTags({
  person,
  show = ALL_TAGS,
}: {
  person: Omit<PersonNameData, "name"> & { name?: string }
  show?: readonly PersonTag[]
}) {
  return (
    <>
      {show.includes("inactive") && person.inactive && (
        <StatusChip tone="neutral" icon={UserX}>
          De baja
        </StatusChip>
      )}
      {show.includes("hasApp") && person.hasApp === false && <StatusChip tone="neutral">Sin app</StatusChip>}
      {show.includes("minor") && person.minor && (
        <StatusChip tone="info" icon={null}>
          {person.guardianConsentMissing ? "Menor de 14" : "Menor"}
        </StatusChip>
      )}
      {show.includes("member") && person.member && <StatusChip tone="primary">Socio</StatusChip>}
    </>
  )
}

/**
 * El nombre en texto plano, con las etiquetas detrás entre paréntesis: «Rodri
 * (de baja)», «Sergio Mora (sin app, menor)». Para `aria-label`, las opciones de
 * un `<select>`, los avisos, los conceptos de caja y las exportaciones. Por
 * defecto, solo lo que cambia cómo se trata a la persona («de baja» y «menor»);
 * «sin app» se pide con `show` (los selectores). «Socio» no se escribe nunca.
 */
export function personLabel(
  person: PersonNameData,
  show: readonly PersonTag[] = ["inactive", "minor"],
): string {
  const tags: string[] = []
  if (show.includes("inactive") && person.inactive) tags.push("de baja")
  if (show.includes("hasApp") && person.hasApp === false) tags.push("sin app")
  if (show.includes("minor") && person.minor) tags.push(person.guardianConsentMissing ? "menor de 14" : "menor")
  return tags.length ? `${person.name} (${tags.join(", ")})` : person.name
}
