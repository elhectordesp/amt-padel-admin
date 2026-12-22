"use client"

import { Repeat } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatAmountCents, formatCount } from "@/lib/format"
import { StatusChip } from "@/components/ui/status-chip"

/** Qué ocupa la pista (spec §4.22, tabla de fondos). */
export type BookingBlockKind = "booking" | "class" | "event" | "blocked"

/** El cobro de una reserva, que da la barra, la hora y el chip. */
export type BookingBlockPayment =
  | { state: "paid" }
  | { state: "voucher" }
  | { state: "unpaid"; amountCents: number }
  /**
   * Con partes y algo sin resolver. Sin `pendingCents`, lo que falta no se sabe
   * sin la hoja de partes (el listado solo trae cuántas hay en cada estado), y
   * el chip dice «Por cobrar» en vez de un importe que no consta.
   */
  | { state: "partial"; pendingCents?: number }

/** Los jugadores de la reserva: «4 jugadores» o, si es abierta, «Abierta · 2/4». */
export interface BookingBlockPlayers {
  count: number
  open?: boolean
  capacity?: number
}

const isPending = (p?: BookingBlockPayment) => p?.state === "unpaid" || p?.state === "partial"

/** Fondo y borde por tipo (spec §4.22). */
function surfaceClass(kind: BookingBlockKind, payment?: BookingBlockPayment): string {
  if (kind === "class") return "border-info-soft bg-info-soft"
  if (kind === "event") return "border-event-soft bg-event-soft"
  if (kind === "blocked")
    return "border-border bg-muted bg-[repeating-linear-gradient(135deg,var(--border)_0_6px,transparent_6px_12px)]"
  return isPending(payment) ? "border-booking-pending-border bg-booking-pending" : "border-booking-border bg-booking"
}

/**
 * La barra izquierda de 4 px: en la reserva, el cobro (§4.22, 09/12). Va aparte
 * y al final: «pasada» cambia el borde entero y no debe quitarla (una pasada sin
 * cobrar se sigue viendo).
 */
function barClass(kind: BookingBlockKind, payment?: BookingBlockPayment): string | null {
  if (kind === "class") return "border-l-info"
  if (kind === "event") return "border-l-event"
  if (kind === "blocked") return null
  return isPending(payment) ? "border-l-warning" : "border-l-success"
}

function paymentChip(payment: BookingBlockPayment) {
  switch (payment.state) {
    case "paid":
      return <StatusChip tone="success">Cobrada</StatusChip>
    case "voucher":
      return <StatusChip tone="success">Bono</StatusChip>
    case "unpaid":
      return <StatusChip tone="warning">{formatAmountCents(payment.amountCents)}</StatusChip>
    case "partial":
      return (
        <StatusChip tone="warning">
          {payment.pendingCents === undefined ? "Por cobrar" : formatAmountCents(payment.pendingCents)}
        </StatusChip>
      )
  }
}

function paymentName(payment: BookingBlockPayment): string {
  switch (payment.state) {
    case "paid":
      return "cobrada"
    case "voucher":
      return "con bono"
    case "unpaid":
      return `sin cobrar, ${formatAmountCents(payment.amountCents)}`
    case "partial":
      return payment.pendingCents === undefined
        ? "con partes por cobrar"
        : `cobrada en parte, ${formatAmountCents(payment.pendingCents)} por cobrar`
  }
}

/** «4 jugadores», «Abierta · 2/4»; nunca «0 jug.» (R0-3): sin jugadores, nada. */
export function bookingPlayersText(players?: BookingBlockPlayers): string | null {
  if (!players) return null
  if (players.open) return `Abierta · ${players.count}/${players.capacity ?? players.count}`
  return players.count > 0 ? formatCount(players.count, "jugador", "jugadores") : null
}

/**
 * El nombre del bloque (spec §4.22): «Pista 1, 08:00 a 09:30, Carlos Fernández
 * Ruiz, sin cobrar, 20,00 €». El chip y la hora se leen dentro de él.
 */
export function bookingBlockName({
  court,
  start,
  end,
  title,
  payment,
  fixed,
  cancelled,
}: Pick<BookingBlockProps, "court" | "start" | "end" | "title" | "payment" | "fixed" | "cancelled">): string {
  return [
    court,
    `${start} a ${end}`,
    title,
    payment && paymentName(payment),
    fixed && "fija",
    cancelled && "cancelada",
  ]
    .filter(Boolean)
    .join(", ")
}

interface BookingBlockProps extends Omit<React.ComponentProps<"button">, "children" | "title"> {
  kind?: BookingBlockKind
  /** La pista, para el nombre accesible. */
  court: string
  /** «08:00» y «09:30»: se pintan «08:00–09:30» y se leen «08:00 a 09:30». */
  start: string
  end: string
  /** El titular, o «Clase · Iniciación adultos», «Rueda · Americana del sábado», «Bloqueada · Mantenimiento». */
  title: string
  /** Solo en las reservas. */
  payment?: BookingBlockPayment
  /** De dónde viene («Por teléfono», «App»). Va en la línea secundaria con los jugadores. */
  origin?: string
  players?: BookingBlockPlayers
  /**
   * La línea secundaria solo cabe en bloques de 60 min o más con ratón: quien
   * pinta la rejilla, que sabe la duración y el puntero, la pide.
   */
  showDetail?: boolean
  fixed?: boolean
  /** Ya pasada: fondo blanco y borde, con el texto y el chip iguales. */
  past?: boolean
  /** Solo con su filtro: tachada en neutro. */
  cancelled?: boolean
  /** Su ventana está abierta: borde de 2 px en `primary`. */
  selected?: boolean
}

/**
 * Bloque de reserva de la rejilla del calendario (spec §4.22): barra izquierda
 * de 4 px con el cobro (`success` cobrada o con bono, `warning` sin cobrar o en
 * parte), fondo por tipo, la hora en 12/600 (`warning` si falta cobrar), el
 * chip y el titular en 14/600. En una columna estrecha (el móvil) hora,
 * titular y chip van cada uno en su línea; desde 9,5 rem, hora y chip juntos.
 * El foco va por fuera (`data-focus="raise"`), para no pisar la barra.
 *
 * Llena su celda (`absolute inset-0.5`): dentro de una celda con `rowSpan`,
 * `h-full` no se resuelve; la celda va `relative`.
 */
export function BookingBlock({
  kind = "booking",
  court,
  start,
  end,
  title,
  payment,
  origin,
  players,
  showDetail = false,
  fixed = false,
  past = false,
  cancelled = false,
  selected = false,
  className,
  ...props
}: BookingBlockProps) {
  const detail = [origin, bookingPlayersText(players)].filter(Boolean).join(" · ")
  const hasChips = (kind === "booking" && payment) || fixed
  return (
    <button
      type="button"
      data-slot="booking-block"
      data-focus="raise"
      data-kind={kind}
      aria-label={bookingBlockName({ court, start, end, title, payment, fixed, cancelled })}
      // Abierta su ventana, la rejilla queda inerte detrás: el estado es solo visual
      data-selected={selected || undefined}
      className={cn(
        // flex-col y arriba: un botón centra su contenido en vertical
        "@container absolute inset-0.5 flex flex-col items-stretch justify-start overflow-hidden rounded-md border border-l-4 px-1.5 py-1 text-left transition-colors pointer-fine:hover:border-control",
        surfaceClass(kind, payment),
        past && "border-border bg-surface bg-none",
        cancelled ? "border-l-border text-muted-foreground line-through" : barClass(kind, payment),
        selected && "inset-ring-2 inset-ring-primary",
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className="grid grid-cols-1 gap-x-1 gap-y-0.5 [grid-template-areas:'time'_'title'_'chips'_'detail'] @min-[9.5rem]:grid-cols-[minmax(0,1fr)_auto] @min-[9.5rem]:[grid-template-areas:'time_chips'_'title_title'_'detail_detail']"
      >
        <span
          className={cn(
            "truncate text-xs leading-[22px] font-semibold tabular-nums [grid-area:time]",
            isPending(payment) ? "text-warning" : "text-primary-strong"
          )}
        >
          {start}–{end}
        </span>
        {hasChips && (
          <span className="flex min-w-0 flex-wrap items-center gap-1 [grid-area:chips] @min-[9.5rem]:justify-end">
            {kind === "booking" && payment && paymentChip(payment)}
            {fixed && (
              <StatusChip tone="neutral" icon={Repeat}>
                Fija
              </StatusChip>
            )}
          </span>
        )}
        <span className="truncate text-sm font-semibold text-foreground [grid-area:title]">{title}</span>
        {showDetail && detail && (
          <span className="truncate text-xs text-muted-foreground [grid-area:detail]">{detail}</span>
        )}
      </span>
    </button>
  )
}

/**
 * Hueco libre (spec §4.22): con ratón no se pinta nada en reposo y al pasar o
 * al enfocarlo sale «+ Reservar»; con el dedo, un «+» en gris (3,58:1) y todo
 * el hueco se pulsa (`--slot-h` de 44 px). Se llama «Pista 2, jueves 3 de
 * diciembre, 10:30, libre».
 */
export function FreeSlot({
  court,
  dayLabel,
  time,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children"> & {
  court: string
  /** «jueves 3 de diciembre». */
  dayLabel: string
  time: string
}) {
  return (
    <button
      type="button"
      data-slot="free-slot"
      data-focus="inset"
      aria-label={`${court}, ${dayLabel}, ${time}, libre`}
      className={cn(
        "group/slot flex h-(--slot-h) w-full items-center justify-center rounded-sm text-xs font-medium text-muted-foreground transition-colors pointer-fine:hover:bg-surface-muted",
        className
      )}
      {...props}
    >
      <span aria-hidden className="hidden opacity-0 pointer-fine:inline group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100">
        + Reservar
      </span>
      <span aria-hidden className="text-base text-control pointer-fine:hidden">
        +
      </span>
    </button>
  )
}
