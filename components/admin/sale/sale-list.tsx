"use client"

import { useState } from "react"
import { useQuery, type UseQueryResult } from "@tanstack/react-query"

import { ConfirmModal } from "@/components/admin/confirm-modal"
import { ErrorState } from "@/components/admin/error-state"
import type { Payer } from "@/components/admin/payment/payer-lines"
import { PaymentDialog } from "@/components/admin/payment/payment-dialog"
import { counterMethods } from "@/components/admin/reservas-a/booking-money"
import { withSaleFormError } from "@/components/admin/sale/sale-model"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { MenuItem } from "@/components/ui/menu"
import { PersonName } from "@/components/ui/person-name"
import { RowActions } from "@/components/ui/row-actions"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusChip } from "@/components/ui/status-chip"
import { Table } from "@/components/ui/table"
import { formatAmountCents } from "@/lib/format"
import { shopQK, shopService, type ShopSale } from "@/lib/services/shop"
import type { StatusTone } from "@/lib/status"
import { toast } from "@/lib/toast"
import { useClubAccounts } from "@/lib/use-accounts-enabled"
import { useBizumReceivers } from "@/lib/use-bizum-receivers"
import { useClubAccess } from "@/lib/use-club-access"
import { useClubTimeZone } from "@/lib/use-club-time-zone"
import { useSale } from "@/lib/use-sale"
import {
  SALE_REASON_MAX, SALE_REASON_MIN, cancelNeedsAccounts, cancelSaleText, saleActions, saleNeedsReason,
  saleStatusInfo, saleTitle,
} from "@/lib/utils/shop"
import { zonedTime } from "@/lib/utils/time-zone"

/** Qué ventas se enseñan: las creadas un día del club o las de una reserva. */
export type SaleScope = { date: string } | { bookingId: string }

const TONE: Record<ReturnType<typeof saleStatusInfo>["tone"], StatusTone> = {
  paid: "success",
  debt: "warning",
  pending: "warning",
  cancelled: "neutral",
}

/** Las ventas de ese día o de esa reserva. La clave es la de siempre (`day:` / `booking:`), la que recarga `refreshSaleMoney`. */
export function useSaleList(clubId: string, scope: SaleScope, enabled = true) {
  const scopeKey = "date" in scope ? `day:${scope.date}` : `booking:${scope.bookingId}`
  return useQuery({
    queryKey: shopQK.sales(clubId, scopeKey),
    queryFn: () => shopService.sales.list(clubId, scope),
    enabled,
  })
}

/**
 * Cobrar una venta pendiente (R2b E3): la ventana de cobro de A con una sola
 * línea, el importe de la venta, que no se cambia (el back cobra el de la
 * venta). Cobrar no se deshace desde un aviso: no hay «quitar el cobro», solo
 * anular (con su confirmación en la lista). Si otra persona ya la había cobrado
 * o anulado (409), se recarga, se avisa con el mensaje del back y se cierra.
 *
 * **Montarla es abrirla.**
 */
function SaleCollectDialog({
  clubId, sale: s, onClose, onDone,
}: { clubId: string; sale: ShopSale; onClose: () => void; onDone?: () => void }) {
  const sale = useSale(clubId)
  const { on, known } = useClubAccounts(clubId)
  const receivers = useBizumReceivers(clubId)
  const payers: Payer[] = [
    {
      id: s.id,
      name: s.personName ?? s.productName,
      display: s.personName ? <PersonName person={{ name: s.personName }} /> : undefined,
      amountCents: s.amountCents,
      selectable: false,
    },
  ]
  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar la venta"
      concept={s.personName ? `${s.quantity} × ${s.productName} · ${s.personName}` : `${s.quantity} × ${s.productName}`}
      payers={payers}
      // Hasta saber si el club tiene Cuentas no se ofrece el Bizum: se cobraría sin preguntar a qué móvil llegó
      methods={counterMethods(!known || on, receivers)}
      bizumPartners={on ? receivers : undefined}
      subject={`Venta de ${s.productName}`}
      onSubmit={(values) => withSaleFormError(sale.collect(s, values))}
      onSubmitError={(err) => {
        if (!sale.onConflict(err)) return false
        onClose()
        return true
      }}
      onPaid={() => {
        toast.success("Cobrado")
        onDone?.()
      }}
    />
  )
}

/**
 * Las ventas de la tienda (spec §5.3 y §5.4), una fila por venta con su estado
 * y, si se puede, «Cobrar» y «Anular»:
 * - «Cobrar» (una pendiente) abre la ventana de cobro; no se deshace desde el aviso.
 * - «Anular» pide confirmación diciendo qué pasa con el dinero y, si estaba
 *   cobrada, el motivo (3-200 letras, queda en el historial). Una cobrada otro
 *   día se anula con el área «accounts» (como el back); la de hoy, con la caja;
 *   una a deber, solo con su deuda abierta. Con una sola acción, «Anular» es el
 *   botón de la fila; con «Cobrar», va en «⋯».
 *
 * Quien solo lee no cobra ni anula (`canWrite`).
 */
export function SaleRows({
  clubId, sales, canWrite, onChanged,
}: {
  clubId: string
  sales: readonly ShopSale[]
  /** Quien solo lee no cobra ni anula. */
  canWrite: boolean
  /** Tras cobrar o anular: recargar lo que corresponda además de la tienda y la caja. */
  onChanged?: () => void
}) {
  const sale = useSale(clubId)
  const canAccounts = useClubAccess().can("accounts", "write")
  const { timeZone } = useClubTimeZone(clubId)
  const [paying, setPaying] = useState<ShopSale | null>(null)
  const [cancelling, setCancelling] = useState<ShopSale | null>(null)
  const [reason, setReason] = useState("")
  const [cancelBusy, setCancelBusy] = useState(false)

  const confirmCancel = async () => {
    if (!cancelling || cancelBusy) return
    setCancelBusy(true)
    try {
      await sale.cancel(cancelling, reason)
      toast.success("Venta anulada")
      setCancelling(null)
      onChanged?.()
    } catch (err) {
      setCancelling(null)
      sale.onError(err)
    } finally {
      setCancelBusy(false)
    }
  }

  const rows = sales.map((s) => {
    const actions = saleActions(s)
    // Una cobrada otro día se anula con el área «accounts»; la de hoy, con la caja
    const needsAccounts = cancelNeedsAccounts(s, timeZone)
    return {
      sale: s,
      pay: canWrite && actions.pay,
      cancel: canWrite && actions.cancel && (canAccounts || !needsAccounts),
      locked: canWrite && actions.cancel && needsAccounts && !canAccounts && s.status === "PAID",
    }
  })
  const anyActions = rows.some((r) => r.pay || r.cancel)

  return (
    <>
      <Table label="Ventas">
        <Table.Head>
          <Table.Col primary>Venta</Table.Col>
          <Table.Col>Cliente</Table.Col>
          <Table.Col numeric>Importe</Table.Col>
          <Table.Col status>Estado</Table.Col>
          {anyActions && <Table.Col actions>Acciones</Table.Col>}
        </Table.Head>
        {rows.map(({ sale: s, pay, cancel, locked }) => {
          const info = saleStatusInfo(s)
          const title = saleTitle(s)
          const items: MenuItem[] =
            pay && cancel ? [{ label: "Anular", danger: true, onSelect: () => { setReason(""); setCancelling(s) } }] : []
          return (
            <Table.Row key={s.id}>
              <Table.Cell>
                <span className={`block truncate text-sm font-semibold ${info.tone === "cancelled" ? "text-muted-foreground line-through" : ""}`}>
                  {s.quantity} × {s.productName}
                </span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  {timeZone ? `${zonedTime(s.createdAt, timeZone)} · ` : ""}vendió {s.soldByName}
                </span>
              </Table.Cell>
              <Table.Cell>
                {s.personName ? <PersonName person={{ name: s.personName }} /> : <span className="text-sm text-muted-foreground">—</span>}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(s.amountCents)}</Table.Cell>
              <Table.Cell>
                <span className="flex flex-col items-start gap-1">
                  <StatusChip tone={TONE[info.tone]}>{info.label}</StatusChip>
                  {s.refundAmountCents ? (
                    <span className="text-xs text-muted-foreground">Devueltos {formatAmountCents(s.refundAmountCents)}</span>
                  ) : null}
                  {locked && (
                    <span className="text-xs text-muted-foreground">
                      Se cobró otro día: anularla es del propietario o el gestor.
                    </span>
                  )}
                </span>
              </Table.Cell>
              {anyActions && (
                <Table.Cell>
                  {(pay || cancel) && (
                    <RowActions
                      menuLabel={`Más acciones de la venta ${title}`}
                      primary={
                        pay ? (
                          <Button variant="secondary" size="sm" aria-label={`Cobrar ${title}`} onClick={() => setPaying(s)}>
                            Cobrar
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Anular ${title}`}
                            onClick={() => {
                              setReason("")
                              setCancelling(s)
                            }}
                          >
                            Anular
                          </Button>
                        )
                      }
                      items={items}
                    />
                  )}
                </Table.Cell>
              )}
            </Table.Row>
          )
        })}
      </Table>

      {paying && <SaleCollectDialog clubId={clubId} sale={paying} onClose={() => setPaying(null)} onDone={onChanged} />}
      <ConfirmModal
        open={cancelling !== null}
        title="¿Anular la venta?"
        description={cancelling ? `${saleTitle(cancelling)}. ${cancelSaleText(cancelling)}` : ""}
        confirmLabel="Anular venta"
        danger
        loading={cancelBusy}
        confirmDisabled={cancelling !== null && saleNeedsReason(cancelling) && reason.trim().length < SALE_REASON_MIN}
        onClose={() => {
          if (!cancelBusy) setCancelling(null)
        }}
        onConfirm={() => void confirmCancel()}
      >
        {cancelling && saleNeedsReason(cancelling) && (
          <Field label="Motivo de la anulación" hint={`Queda en el historial. De ${SALE_REASON_MIN} a ${SALE_REASON_MAX} letras.`}>
            <Input value={reason} maxLength={SALE_REASON_MAX} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </ConfirmModal>
    </>
  )
}

/**
 * La lista con sus estados: cargando (una tabla de esqueleto), error con
 * «Reintentar», sin ventas (`emptyText`) y las filas.
 */
export function SaleListView({
  query, clubId, canWrite, onChanged, emptyText,
}: {
  query: UseQueryResult<ShopSale[]>
  clubId: string
  canWrite: boolean
  onChanged?: () => void
  emptyText: string
}) {
  if (query.isError) return <ErrorState title="No se pudieron cargar las ventas" onRetry={() => void query.refetch()} />
  if (!query.data) return <Skeleton variant="table" rows={3} />
  if (query.data.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>
  return <SaleRows clubId={clubId} sales={query.data} canWrite={canWrite} onChanged={onChanged} />
}

/** Las ventas de un día o de una reserva, con su consulta y sus estados. */
export function SaleList({
  clubId, scope, canWrite, onChanged, emptyText = "Nada vendido.", enabled = true,
}: {
  clubId: string
  scope: SaleScope
  canWrite: boolean
  onChanged?: () => void
  emptyText?: string
  enabled?: boolean
}) {
  const query = useSaleList(clubId, scope, enabled)
  return <SaleListView query={query} clubId={clubId} canWrite={canWrite} onChanged={onChanged} emptyText={emptyText} />
}
