"use client"

import { Children, createContext, isValidElement, useContext } from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"

/*
 * Tabla solo de presentación (spec §4.7). Por debajo de 640 px la misma tabla se
 * lee como tarjetas, sin un segundo marcado: arriba la celda principal y, a su
 * derecha, el importe; debajo, las demás celdas de prioridad 1 con su rótulo
 * (`data-label`); al pie, las acciones. Al cambiar el `display`, Safari quita los
 * papeles de tabla, así que van escritos a mano.
 */

interface ColProps {
  children?: React.ReactNode
  /** 1 siempre se ve; 2 se oculta por debajo de 1024 px; 3, por debajo de 1280 px. */
  priority?: 1 | 2 | 3
  /** Importe o cifra: a la derecha, en 600 y tabular; en la tarjeta, junto a la celda principal. */
  numeric?: boolean
  /** La cabecera de la fila (`rowheader`): el nombre con el enlace a la ficha. Sin ninguna marcada, la primera. */
  primary?: boolean
  /** Chips de estado: en la tarjeta van sin rótulo, porque ya dicen lo que son. */
  status?: boolean
  /** Las acciones de la fila: cabecera solo para lectores de pantalla y, en la tarjeta, al pie. */
  actions?: boolean
  /**
   * La columna de selección, con la casilla de cada fila (p. ej. para «Cancelar
   * varias»): cabecera solo para lectores de pantalla, por encima del enlace
   * estirado y, en la tarjeta, arriba a la izquierda. Nunca es la principal.
   */
  select?: boolean
  /** Cabecera visible solo para los lectores de pantalla. */
  hidden?: boolean
  /** Rótulo de la tarjeta si la cabecera no es un texto. */
  label?: string
}

interface ColumnMeta {
  label?: string
  priority: 1 | 2 | 3
  numeric: boolean
  primary: boolean
  status: boolean
  actions: boolean
  select: boolean
}

const ColumnsContext = createContext<readonly ColumnMeta[]>([])
const CellIndexContext = createContext(0)

const PRIORITY_CLASS = { 1: "", 2: "max-lg:hidden", 3: "max-xl:hidden" } as const

function TableCol({ children, priority = 1, numeric = false, actions = false, select = false, hidden = false }: ColProps) {
  return (
    <th
      role="columnheader"
      scope="col"
      className={cn(
        "h-10 px-3 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground",
        numeric && "text-right",
        select && "w-10",
        PRIORITY_CLASS[priority]
      )}
    >
      {hidden || actions || select ? <span className="sr-only">{children}</span> : children}
    </th>
  )
}

function TableHead({ children, sticky = false }: { children: React.ReactNode; sticky?: boolean }) {
  return (
    <thead role="rowgroup" className={cn("bg-surface-muted max-sm:sr-only", sticky && "sticky top-0 z-10")}>
      <tr role="row" className="border-b border-border">
        {children}
      </tr>
    </thead>
  )
}

function columnsOf(head: React.ReactElement<{ children?: React.ReactNode }>): ColumnMeta[] {
  const cols = Children.toArray(head.props.children).filter(
    (child): child is React.ReactElement<ColProps> => isValidElement(child) && child.type === TableCol
  )
  const marked = cols.findIndex((col) => col.props.primary)
  // Sin ninguna marcada, la primera que no es la de las casillas
  const primaryIndex = marked === -1 ? cols.findIndex((col) => !col.props.select) : marked
  return cols.map((col, i) => {
    const { children, label, priority = 1, numeric = false, status = false, actions = false, select = false } = col.props
    return {
      label: label ?? (typeof children === "string" ? children : undefined),
      priority,
      numeric,
      primary: i === primaryIndex,
      status,
      actions,
      select,
    }
  })
}

function TableRoot({
  label,
  title,
  actions,
  className,
  children,
}: {
  /** Nombre de la tabla para los lectores de pantalla («Próximas reservas»). */
  label: string
  /** Barra de arriba, opcional: título (16/600) y una acción. */
  title?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const all = Children.toArray(children)
  const head = all.find(
    (child): child is React.ReactElement<{ children?: React.ReactNode }> =>
      isValidElement(child) && child.type === TableHead
  )
  const rows = all.filter((child) => child !== head)
  const columns = head ? columnsOf(head) : []

  return (
    <div
      data-slot="table"
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card max-sm:overflow-visible max-sm:border-0 max-sm:bg-transparent",
        className
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 max-sm:border-0 max-sm:px-0 max-sm:pt-0">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="overflow-x-auto max-sm:overflow-visible">
        <ColumnsContext.Provider value={columns}>
          <table role="table" aria-label={label} className="w-full border-collapse text-sm max-sm:block">
            {head}
            <tbody role="rowgroup" className="max-sm:flex max-sm:flex-col max-sm:gap-3">
              {rows}
            </tbody>
          </table>
        </ColumnsContext.Provider>
      </div>
    </div>
  )
}

/**
 * Una fila. Nunca lleva `onClick`: para abrir la ficha, `Table.Link` en la celda
 * principal estira su zona pulsable a toda la fila. Seleccionada (su casilla
 * marcada), fondo `primary-soft`, también en la tarjeta.
 */
function TableRow({
  selected = false,
  className,
  children,
}: {
  selected?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <tr
      role="row"
      data-selected={selected ? "" : undefined}
      className={cn(
        "relative h-(--row-h) border-b border-border last:border-b-0",
        "max-sm:flex max-sm:h-auto max-sm:flex-wrap max-sm:items-start max-sm:gap-x-4 max-sm:gap-y-1.5 max-sm:rounded-lg max-sm:border max-sm:last:border-b max-sm:bg-card max-sm:p-4",
        // Salto de línea tras la celda principal y el importe: lo demás va debajo
        "max-sm:after:-order-1 max-sm:after:basis-full max-sm:after:content-['']",
        selected ? "bg-primary-soft max-sm:bg-primary-soft" : "pointer-fine:hover:bg-surface-muted",
        className
      )}
    >
      {Children.toArray(children).map((child, i) => (
        <CellIndexContext.Provider key={isValidElement(child) ? (child.key ?? i) : i} value={i}>
          {child}
        </CellIndexContext.Provider>
      ))}
    </tr>
  )
}

function TableCell({ className, children }: { className?: string; children?: React.ReactNode }) {
  const column = useContext(ColumnsContext)[useContext(CellIndexContext)]
  const priority = column?.priority ?? 1
  const base = cn("px-3 py-2 align-middle max-sm:p-0", PRIORITY_CLASS[priority])

  if (column?.primary) {
    return (
      <th role="rowheader" scope="row" className={cn(base, "text-left font-normal max-sm:-order-2 max-sm:min-w-0 max-sm:flex-1", className)}>
        {children}
      </th>
    )
  }
  if (column?.select) {
    return (
      <td
        role="cell"
        data-slot="row-select"
        className={cn(base, "relative z-[1] w-10 max-sm:-order-3 max-sm:flex-none", className)}
      >
        {children}
      </td>
    )
  }
  if (column?.actions) {
    return (
      <td
        role="cell"
        data-slot="row-actions"
        className={cn(
          base,
          "relative z-[1] text-right whitespace-nowrap max-sm:order-1 max-sm:flex max-sm:basis-full max-sm:items-center max-sm:justify-between max-sm:gap-2 max-sm:pt-2",
          className
        )}
      >
        {children}
      </td>
    )
  }
  const labelled = !column?.status && !column?.numeric && column?.label
  return (
    <td
      role="cell"
      data-label={labelled ? column.label : undefined}
      className={cn(
        base,
        column?.numeric && "text-right font-semibold tabular-nums max-sm:-order-1 max-sm:ml-auto max-sm:flex-none",
        labelled &&
          "max-sm:before:block max-sm:before:text-xs max-sm:before:font-medium max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]",
        className
      )}
    >
      {children}
    </td>
  )
}

/** El enlace a la ficha en la celda principal: estira su zona pulsable a toda la fila, con ratón y con el dedo. */
function TableLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "font-semibold text-foreground after:absolute after:inset-0 after:content-[''] pointer-fine:hover:underline",
        className
      )}
    >
      {children}
    </Link>
  )
}

export const Table = Object.assign(TableRoot, {
  Head: TableHead,
  Col: TableCol,
  Row: TableRow,
  Cell: TableCell,
  Link: TableLink,
})
