"use client"

import { useId, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Minus, Plus } from "lucide-react"

import { ErrorState } from "@/components/admin/error-state"
import { PaymentFields } from "@/components/admin/payment/payment-form"
import type { Payer } from "@/components/admin/payment/payer-lines"
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker"
import { usePaymentForm, type PaymentValues } from "@/components/admin/payment/use-payment-form"
import { counterMethods } from "@/components/admin/reservas-a/booking-money"
import { bookingHref } from "@/components/admin/reservas-a/calendar-model"
import {
  SaleInputError,
  chargesNow,
  personFields,
  personNameError,
  receiverNameOf,
  salePaymentOf,
  soldMessage,
  withSaleFormError,
  type SaleField,
  type SalePerson,
} from "@/components/admin/sale/sale-model"
import { SaleFieldError, SalePersonPicker } from "@/components/admin/sale/sale-person"
import { Banner } from "@/components/ui/banner"
import { ChoiceCards } from "@/components/ui/choice-cards"
import { EmptyState } from "@/components/ui/empty-state"
import { IconButton } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { customerOption } from "@/lib/customer-search"
import { formatAmountCents } from "@/lib/format"
import { notifyPaid } from "@/lib/notify-paid"
import type { ClubCustomer } from "@/lib/services/club-customers"
import { shopQK, shopService, type SellPayload, type ShopProduct } from "@/lib/services/shop"
import { useBizumReceivers } from "@/lib/use-bizum-receivers"
import { useClubAccess } from "@/lib/use-club-access"
import { useSale, type SoldSale } from "@/lib/use-sale"
import { SALE_MAX_QUANTITY, lowStockThreshold, saleStockWarning, shopErrorText } from "@/lib/utils/shop"
import { toast } from "@/lib/toast"

/** Cuándo se cobra lo vendido dentro de una reserva: ahora, o con la reserva. */
type When = "now" | "booking"

const WHEN_OPTIONS = [
  { value: "now", label: "Cobrar ahora" },
  { value: "booking", label: "Con la reserva", hint: "Se cobra junto con la reserva" },
] as const

/** A dónde lleva el aviso de una venta cobrada si «Deshacer» falla: la reserva, o la Caja. */
function undoPlace(bookingId: string | undefined) {
  return bookingId
    ? { href: bookingHref(bookingId) }
    : { href: "/caja", hrefLabel: "Abrir la caja", place: "la caja" }
}

/** El aviso de una venta hecha: con «Deshacer» solo si se ha cobrado ahora; a deber o con la reserva no mueve dinero y no se deshace desde aquí. */
export function notifySold(sold: SoldSale, message: string, bookingId: string | undefined, charged: boolean) {
  if (!charged) {
    toast.success(message)
    return
  }
  notifyPaid({ message, undo: sold.undo, doneText: "Venta anulada", ...undoPlace(bookingId) })
}

/**
 * El estado de la pestaña «Productos» de la ventana de venta: el producto, la
 * cantidad, quién compra y cómo se cobra. Un producto por venta. El cobro es la
 * ventana de cobro de R2a (`usePaymentForm`, con su camino rápido: con producto
 * y nada más que decidir, tocar «Efectivo» cobra); dentro de una reserva, antes
 * se elige si se cobra ahora o con la reserva.
 *
 * Las reglas del dinero son las de la venta de antes (`ShopSellDialog`, ya borrada):
 * - «Queda a deber» sin persona no se manda y lo dice, salvo en una reserva con
 *   cliente, donde la deuda cae en él;
 * - una venta es un solo cuerpo: o el cliente (`clubCustomerId`) o un nombre
 *   (`label`), nunca los dos;
 * - el stock avisa, pero deja vender.
 */
export function useProductSale({
  clubId,
  bookingId,
  bookingHasCustomer = false,
  defaultCustomer,
  enabled,
  onSold,
  onClose,
}: {
  clubId: string
  /** Vender dentro de una reserva: se ve en su ficha y admite «Con la reserva». */
  bookingId?: string
  /** La reserva tiene cliente del club: si no se elige a nadie, «Queda a deber» lo apunta a él. */
  bookingHasCustomer?: boolean
  defaultCustomer?: ClubCustomer | null
  /** Solo se piden los productos si la pestaña existe para quien mira. */
  enabled: boolean
  /** Tras vender, cuando el aviso ya está puesto: recargar lo que corresponda además de la tienda y la caja. */
  onSold?: () => void
  onClose: () => void
}) {
  const sale = useSale(clubId)
  const receivers = useBizumReceivers(clubId)
  const baseId = useId()
  const ids = { person: `${baseId}-persona`, products: `${baseId}-productos`, when: `${baseId}-cuando` }

  const query = useQuery({
    queryKey: shopQK.products(clubId),
    queryFn: () => shopService.products.list(clubId),
    enabled,
  })
  const products = (query.data ?? []).filter((p) => p.active)

  const [productId, setProductId] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [person, setPerson] = useState<SalePerson>(() => (defaultCustomer ? customerOption(defaultCustomer) : null))
  const [when, setWhen] = useState<When>("now")
  const [inputError, setInputError] = useState<{ field: SaleField; text: string } | null>(null)
  const [pendingBusy, setPendingBusy] = useState(false)
  const [pendingError, setPendingError] = useState<string | null>(null)
  const pendingRef = useRef(false)

  const product = products.find((p) => p.id === productId) ?? null
  const total = product ? product.priceCents * quantity : 0
  const warning = product ? saleStockWarning(product, quantity) : null
  const debtFallsOnBooking = bookingId !== undefined && bookingHasCustomer

  const fail = (field: SaleField, text: string) => {
    setInputError({ field, text })
    if (field === "product") document.getElementById(ids.products)?.querySelector<HTMLElement>("button")?.focus()
    else document.getElementById(ids.person)?.focus()
  }

  /**
   * Lo que se manda, o el error de lo que falta. «Queda a deber» sin persona no
   * sale: el back lo rechazaría o lo apuntaría a quien no es.
   */
  const requestOf = (payment: SellPayload["payment"]): { payload: SellPayload; product: ShopProduct } => {
    if (!product) throw new SaleInputError("product", "Elige un producto")
    const nameError = personNameError(person)
    if (nameError) throw new SaleInputError("person", nameError)
    if ("debt" in payment && !debtFallsOnBooking && !person) throw new SaleInputError("person", "Elige a quién se le apunta")
    return {
      product,
      payload: {
        productId: product.id,
        quantity,
        ...(bookingId ? { bookingId } : {}),
        ...personFields(person),
        payment,
      },
    }
  }

  /** Vende y avisa; solo una venta cobrada lleva «Deshacer». */
  const sellAndNotify = async (
    { payload, product: sold }: { payload: SellPayload; product: ShopProduct },
    receiverName?: string | null,
  ): Promise<SoldSale> => {
    const result = await sale.sell(payload, sold)
    notifySold(result, soldMessage(result.sale, payload.payment, receiverName), bookingId, chargesNow(payload.payment))
    onSold?.()
    return result
  }

  // Una sola línea, el total de la venta, que no se cambia: el back cobra el importe de la venta
  const payers: Payer[] = [{ id: "sale", name: product?.name ?? "Venta", amountCents: total, selectable: false }]
  // Los productos son de Cuentas: el Bizum pregunta a qué móvil llegó y, hasta saberlo, no se ofrece
  const methods: PaymentMethod[] = [...counterMethods(true, receivers), "DEBT"]

  const form = usePaymentForm({
    payers,
    methods,
    bizumPartners: receivers,
    subject: product?.name ?? "Venta",
    onSubmit: async (values: PaymentValues) => {
      setInputError(null)
      const payment = salePaymentOf(values)
      const request = requestOf(payment)
      await withSaleFormError(sellAndNotify(request, receiverNameOf(values, receivers)))
      // El aviso (con su «Deshacer», si se cobró) ya está puesto
      return {}
    },
    onSubmitError: (err) => {
      if (!(err instanceof SaleInputError)) return false
      fail(err.field, err.message)
      return true
    },
    // El aviso y el refresco ya los ha hecho `sellAndNotify`: aquí solo se cierra
    onPaid: onClose,
  })

  /** Dejar la venta con la reserva: sin cobrar ahora. */
  const sellWithBooking = async () => {
    if (pendingRef.current) return
    setInputError(null)
    setPendingError(null)
    let request: ReturnType<typeof requestOf>
    try {
      request = requestOf({ pending: true })
    } catch (err) {
      if (!(err instanceof SaleInputError)) throw err
      fail(err.field, err.message)
      return
    }
    pendingRef.current = true
    setPendingBusy(true)
    try {
      await sellAndNotify(request)
      onClose()
    } catch (err) {
      setPendingError(shopErrorText(err))
    } finally {
      pendingRef.current = false
      setPendingBusy(false)
    }
  }

  /** El botón principal del pie. Siempre responde: si falta algo, lo dice y lleva el foco ahí. */
  const submit = () => {
    if (!product) fail("product", "Elige un producto")
    else if (bookingId && when === "booking") void sellWithBooking()
    else form.submit()
  }

  const label = !product ? "Cobrar" : bookingId && when === "booking" ? "Vender sin cobrar" : form.submitLabel

  return {
    tab: "products" as const,
    clubId,
    bookingId,
    ids,
    query,
    products,
    product,
    productId,
    chooseProduct: (id: string) => {
      setProductId(id)
      setInputError((e) => (e?.field === "product" ? null : e))
    },
    quantity,
    setQuantity,
    total,
    warning,
    person,
    changePerson: (next: SalePerson) => {
      setPerson(next)
      setInputError((e) => (e?.field === "person" ? null : e))
    },
    personError: inputError?.field === "person" ? inputError.text : null,
    productError: inputError?.field === "product" ? inputError.text : null,
    debtFallsOnBooking,
    when,
    setWhen,
    form,
    pendingError,
    busy: form.busy || pendingBusy,
    label,
    submit,
  }
}

export type ProductSale = ReturnType<typeof useProductSale>

/** Lo que se dice de quién compra, según cómo se cobra. */
function personHint(sale: ProductSale): string {
  if (sale.form.method === "DEBT")
    return sale.debtFallsOnBooking
      ? "Si no eliges a nadie, la deuda es de quien reservó."
      : "Elige a quién se le apunta la deuda."
  return sale.bookingId ? "Sin cliente, la venta queda en la reserva." : "Sin cliente, queda como «Venta de mostrador»."
}

/** «Quedan 3» (en aviso si está por debajo de su mínimo) o «Sin stock»; nada si el club no controla el stock. */
function StockLabel({ product }: { product: ShopProduct }) {
  if (!product.stockTracked || product.stock === null) return null
  const low = product.stock < lowStockThreshold(product)
  return (
    <span className={cn("block text-xs font-medium", low ? "text-warning" : "text-muted-foreground")}>
      {product.stock <= 0 ? "Sin stock" : `Quedan ${product.stock}`}
    </span>
  )
}

function ProductGrid({ sale }: { sale: ProductSale }) {
  return (
    <div id={sale.ids.products} role="group" aria-label="Producto" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
      {sale.products.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={sale.productId === p.id}
          disabled={sale.busy}
          onClick={() => sale.chooseProduct(p.id)}
          className="flex min-h-16 min-w-0 flex-col items-start justify-center rounded-lg border border-control bg-surface px-3 py-2 text-left text-foreground transition-colors select-none pointer-fine:hover:bg-surface-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:inset-ring aria-pressed:inset-ring-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="block w-full truncate text-sm font-semibold">{p.name}</span>
          <span className="block text-sm tabular-nums">{formatAmountCents(p.priceCents)}</span>
          <StockLabel product={p} />
        </button>
      ))}
    </div>
  )
}

/** Mientras llegan los productos: tarjetas con su forma. Un solo «Cargando…» para el lector de pantalla. */
function ProductsLoading() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
      <Skeleton variant="block" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} aria-hidden>
          <Skeleton variant="block" />
        </div>
      ))}
    </div>
  )
}

function Quantity({ sale }: { sale: ProductSale }) {
  const { quantity, busy } = sale
  return (
    <div className="flex items-center gap-3">
      <div role="group" aria-label="Cantidad" className="flex items-center gap-2">
        <IconButton
          label="Una menos"
          icon={Minus}
          size="lg"
          variant="secondary"
          disabled={quantity <= 1 || busy}
          onClick={() => sale.setQuantity((q) => Math.max(1, q - 1))}
        />
        <span aria-live="polite" className="w-10 text-center text-lg font-semibold tabular-nums">
          {quantity}
        </span>
        <IconButton
          label="Una más"
          icon={Plus}
          size="lg"
          variant="secondary"
          disabled={quantity >= SALE_MAX_QUANTITY || busy}
          onClick={() => sale.setQuantity((q) => Math.min(SALE_MAX_QUANTITY, q + 1))}
        />
      </div>
      <p className="ml-auto flex items-baseline gap-2">
        <span className="text-sm text-muted-foreground">Total</span>
        <span className="text-xl font-semibold tabular-nums">{formatAmountCents(sale.total)}</span>
      </p>
    </div>
  )
}

/**
 * La pestaña «Productos» (spec §4.19): la rejilla de productos a un lado y, al
 * elegir uno, la cantidad, quién compra y el cobro al otro (debajo en pantallas
 * estrechas). Es de presentación: lo decide `useProductSale`.
 */
export function SaleProducts({ sale }: { sale: ProductSale }) {
  const { query, products, product } = sale
  const { can } = useClubAccess()

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <section aria-label="Productos" className="min-w-0">
        {query.isError ? (
          <ErrorState title="No se pudieron cargar los productos" onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <ProductsLoading />
        ) : products.length === 0 ? (
          <EmptyState
            kind="first-use"
            title="No hay productos a la venta"
            description={can("accounts", "write") ? "Se dan de alta en Cuentas › Tienda" : undefined}
          />
        ) : (
          <>
            <ProductGrid sale={sale} />
            <SaleFieldError>{sale.productError}</SaleFieldError>
          </>
        )}
      </section>

      {products.length > 0 && (
        <div className="min-w-0 space-y-4">
          {!product ? (
            <p className="text-sm text-muted-foreground">Elige el producto que se vende.</p>
          ) : (
            <>
              <Quantity sale={sale} />
              {sale.warning && <Banner tone="warning">{sale.warning.text}</Banner>}
              <SalePersonPicker
                clubId={sale.clubId}
                id={sale.ids.person}
                label="Cliente"
                allowFreeText
                value={sale.person}
                onChange={sale.changePerson}
                hint={personHint(sale)}
                error={sale.personError}
              />
              {sale.bookingId && (
                <ChoiceCards<When>
                  id={sale.ids.when}
                  label="¿Cuándo se cobra?"
                  value={sale.when}
                  onValueChange={sale.setWhen}
                  options={WHEN_OPTIONS}
                  disabled={sale.busy}
                />
              )}
              {sale.bookingId && sale.when === "booking" ? (
                <>
                  <p className="text-sm text-muted-foreground">Se cobra junto con la reserva, desde su ficha.</p>
                  {sale.pendingError && <Banner tone="danger">{sale.pendingError}</Banner>}
                </>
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
