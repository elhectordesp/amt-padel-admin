"use client"

import { useId, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { ErrorState } from "@/components/admin/error-state"
import type { Payer } from "@/components/admin/payment/payer-lines"
import { PaymentFields } from "@/components/admin/payment/payment-form"
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker"
import { usePaymentForm, type PaymentValues } from "@/components/admin/payment/use-payment-form"
import { counterMethods } from "@/components/admin/reservas-a/booking-money"
import { SaleInputError, type SaleField, type SalePerson } from "@/components/admin/sale/sale-model"
import { SalePersonPicker } from "@/components/admin/sale/sale-person"
import { Banner } from "@/components/ui/banner"
import { ChoiceCards, focusChoiceCards } from "@/components/ui/choice-cards"
import { EmptyState } from "@/components/ui/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { customerOption, type CustomerOption } from "@/lib/customer-search"
import { formatAmountCents } from "@/lib/format"
import type { ClubCustomer } from "@/lib/services/club-customers"
import { clubVouchersQK, clubVouchersService, type ClubVoucherType } from "@/lib/services/club-vouchers"
import { toast } from "@/lib/toast"
import { useClubAccounts } from "@/lib/use-accounts-enabled"
import { useBizumReceivers } from "@/lib/use-bizum-receivers"
import { useClubAccess } from "@/lib/use-club-access"
import { useVoucherPayment } from "@/lib/use-voucher-payment"
import { accountsErrorText } from "@/lib/utils/booking-parts"
import { assertChargedTotal } from "@/lib/utils/club-money-actions"
import { VOUCHER_KIND_LABEL, validityLabel } from "@/lib/utils/voucher"

/** Cuándo se cobra un bono: ahora, o más tarde (el bono ya se puede usar). */
type When = "now" | "later"

const WHEN_OPTIONS = [
  { value: "now", label: "Cobrar ahora" },
  { value: "later", label: "Cobrar más tarde", hint: "El bono se puede usar ya y queda pendiente de cobro" },
] as const

/** «10 sesiones · 30 días»; los bonos de clases lo dicen al final. */
function typeHint(t: ClubVoucherType): string {
  const base = `${t.sessions} ${t.sessions === 1 ? "sesión" : "sesiones"} · ${validityLabel(t.validDays)}`
  return t.kind === "COURT" ? base : `${base} · ${VOUCHER_KIND_LABEL[t.kind].toLowerCase()}`
}

/**
 * El estado de la pestaña «Bonos» de la ventana de venta: el tipo, el cliente
 * (obligatorio: un bono es de un cliente) y si se cobra ahora o más tarde. El
 * cobro es la ventana de cobro de R2a; «Cobrar más tarde» vende el bono sin
 * cobrar (ya se puede gastar y se cobra después desde la ficha o la Caja).
 *
 * Las reglas del dinero son las de hoy (`SellVoucherDialog`): un bono vendido no
 * se deshace desde un aviso (se cancela, con su confirmación), y sin cliente o
 * sin tipo no se manda nada.
 */
export function useVoucherSale({
  clubId,
  defaultCustomer,
  enabled,
  onSold,
  onClose,
}: {
  clubId: string
  defaultCustomer?: ClubCustomer | null
  /** Solo se piden los tipos si la pestaña existe para quien mira. */
  enabled: boolean
  /** Tras vender, cuando el aviso ya está puesto: recargar lo que corresponda además de los bonos y la caja. */
  onSold?: () => void
  onClose: () => void
}) {
  const vouchers = useVoucherPayment(clubId)
  const receivers = useBizumReceivers(clubId)
  const { on: accountsOn, known } = useClubAccounts(clubId)
  const baseId = useId()
  const ids = { person: `${baseId}-cliente`, types: `${baseId}-tipos` }

  const query = useQuery({
    queryKey: clubVouchersQK.types(clubId),
    queryFn: () => clubVouchersService.types.list(clubId),
    enabled,
  })
  const types = (query.data ?? []).filter((t) => t.active)

  const [typeId, setTypeId] = useState<string | null>(null)
  const [person, setPerson] = useState<SalePerson>(() => (defaultCustomer ? customerOption(defaultCustomer) : null))
  const [when, setWhen] = useState<When>("now")
  const [inputError, setInputError] = useState<{ field: SaleField; text: string } | null>(null)
  const [laterBusy, setLaterBusy] = useState(false)
  const [laterError, setLaterError] = useState<string | null>(null)
  const laterRef = useRef(false)

  const type = types.find((t) => t.id === typeId) ?? null
  const customer: CustomerOption | null = person?.kind === "customer" ? person : null

  const fail = (field: SaleField, text: string) => {
    setInputError({ field, text })
    if (field === "voucher") focusChoiceCards(ids.types)
    else document.getElementById(ids.person)?.focus()
  }

  /** El tipo y el cliente, o lo que falta por elegir. */
  const checked = (): SaleInputError | { type: ClubVoucherType; customer: CustomerOption } =>
    !type
      ? new SaleInputError("voucher", "Elige el bono")
      : !customer
        ? new SaleInputError("person", "Elige el cliente")
        : { type, customer }

  // Una sola línea, el precio del bono, que no se cambia: el back cobra el precio del bono
  const payers: Payer[] = [{ id: "voucher", name: type?.name ?? "Bono", amountCents: type?.priceCents ?? 0, selectable: false }]
  // Sin Cuentas el Bizum no pregunta a qué móvil llegó; con Cuentas, hasta saberlo, no se ofrece
  const methods: PaymentMethod[] = counterMethods(!known || accountsOn, receivers)

  const form = usePaymentForm({
    payers,
    methods,
    bizumPartners: accountsOn ? receivers : undefined,
    subject: type?.name ?? "Bono",
    onSubmit: async (values: PaymentValues) => {
      setInputError(null)
      const request = checked()
      if (request instanceof SaleInputError) throw request
      assertChargedTotal(values, request.type.priceCents)
      try {
        await vouchers.sell(request.customer.id, request.type.id, values)
      } catch (err) {
        throw new Error(accountsErrorText(err))
      }
      toast.success("Bono vendido y cobrado")
      onSold?.()
      return {}
    },
    onSubmitError: (err) => {
      if (!(err instanceof SaleInputError)) return false
      fail(err.field, err.message)
      return true
    },
    // El aviso y el refresco ya los ha hecho `onSubmit`: aquí solo se cierra
    onPaid: onClose,
  })

  /** Vender el bono sin cobrarlo. */
  const sellLater = async (request: { type: ClubVoucherType; customer: CustomerOption }) => {
    if (laterRef.current) return
    laterRef.current = true
    setLaterBusy(true)
    setLaterError(null)
    try {
      await vouchers.sell(request.customer.id, request.type.id, null)
      toast.success("Bono vendido, sin cobrar")
      onSold?.()
      onClose()
    } catch (err) {
      setLaterError(accountsErrorText(err))
    } finally {
      laterRef.current = false
      setLaterBusy(false)
    }
  }

  /** El botón principal del pie. Siempre responde: si falta algo, lo dice y lleva el foco ahí. */
  const submit = () => {
    setInputError(null)
    const request = checked()
    if (request instanceof SaleInputError) fail(request.field, request.message)
    else if (when === "later") void sellLater(request)
    else form.submit()
  }

  const label = !type ? "Vender bono" : when === "later" ? "Vender sin cobrar" : form.submitLabel

  return {
    tab: "vouchers" as const,
    clubId,
    ids,
    query,
    types,
    type,
    typeId,
    chooseType: (id: string) => {
      setTypeId(id)
      setInputError((e) => (e?.field === "voucher" ? null : e))
    },
    person,
    changePerson: (next: SalePerson) => {
      setPerson(next)
      setInputError((e) => (e?.field === "person" ? null : e))
    },
    personError: inputError?.field === "person" ? inputError.text : null,
    typeError: inputError?.field === "voucher" ? inputError.text : null,
    when,
    setWhen,
    form,
    laterError,
    busy: form.busy || laterBusy,
    label,
    submit,
  }
}

export type VoucherSale = ReturnType<typeof useVoucherSale>

/**
 * La pestaña «Bonos» (spec §4.19): los tipos del catálogo a un lado y, al otro,
 * el cliente y el cobro («Cobrar ahora» o «Cobrar más tarde»). Es de
 * presentación: lo decide `useVoucherSale`.
 */
export function SaleVouchers({ sale }: { sale: VoucherSale }) {
  const { query, types, type } = sale
  const { can } = useClubAccess()

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <section aria-label="Tipos de bono" className="min-w-0">
        {query.isError ? (
          <ErrorState title="No se pudieron cargar los bonos" onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <div className="space-y-2">
            <Skeleton variant="block" />
            <div aria-hidden>
              <Skeleton variant="block" />
            </div>
          </div>
        ) : types.length === 0 ? (
          <EmptyState
            kind="first-use"
            title="No hay tipos de bono"
            description={can("settings", "write") ? "Se crean en Mi club › Reservas › Precios" : undefined}
          />
        ) : (
          <ChoiceCards<string>
            id={sale.ids.types}
            label="Bono"
            value={sale.typeId}
            onValueChange={sale.chooseType}
            options={types.map((t) => ({ value: t.id, label: `${t.name} · ${formatAmountCents(t.priceCents)}`, hint: typeHint(t) }))}
            wrapHints
            error={sale.typeError}
            disabled={sale.busy}
          />
        )}
      </section>

      {types.length > 0 && (
        <div className="min-w-0 space-y-4">
          <SalePersonPicker
            clubId={sale.clubId}
            id={sale.ids.person}
            label="Cliente"
            required
            value={sale.person}
            onChange={sale.changePerson}
            error={sale.personError}
          />
          {!type ? (
            <p className="text-sm text-muted-foreground">Elige el bono que se vende.</p>
          ) : (
            <>
              <ChoiceCards<When>
                label="¿Cuándo se cobra?"
                value={sale.when}
                onValueChange={sale.setWhen}
                options={WHEN_OPTIONS}
                wrapHints
                disabled={sale.busy}
              />
              {sale.when === "later" ? (
                sale.laterError && <Banner tone="danger">{sale.laterError}</Banner>
              ) : (
                <PaymentFields form={sale.form} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
