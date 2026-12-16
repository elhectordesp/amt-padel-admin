/**
 * Lo puro de la ventana de venta de A (R2b E3): las pestañas, cómo se pasa
 * lo que dice la ventana de cobro a lo que pide el back, los textos de los
 * avisos y el error de lo que falta por elegir. Sin React ni red: lo usan la
 * ventana, la lista de ventas y sus tests.
 */
import type { PersonPickerValue } from "@/components/admin/person-picker"
import { paymentMethodPhrase, type PaymentValues } from "@/components/admin/payment/use-payment-form"
import type { CustomerOption } from "@/lib/customer-search"
import type { ClubPartner } from "@/lib/services/accounts"
import type { SalePayment, ShopSale } from "@/lib/services/shop"
import { counterPaymentOf } from "@/lib/utils/club-money-actions"
import { isMoneyConflict } from "@/lib/utils/money-conflict"
import { saleTitle, shopErrorText } from "@/lib/utils/shop"

/** Las dos pestañas de la ventana: lo que se vende. */
export type SaleTab = "products" | "vouchers"

export const SALE_TAB_LABEL: Record<SaleTab, string> = { products: "Productos", vouchers: "Bonos" }

/** Lo máximo que admite el back en el nombre de quien compra (`SALE_LABEL_MAX`). */
export const SALE_LABEL_MAX = 80

/** Quién compra: un cliente del club, un nombre sin ficha o nadie. */
export type SalePerson = PersonPickerValue<CustomerOption>

/** Lo que falta por elegir en la ventana, y dónde se dice. */
export type SaleField = "product" | "voucher" | "person"

/**
 * Lo que falta o está mal en lo elegido, dicho con las palabras de la ventana.
 * Lo lanza quien construye la petición antes de mandarla; la ventana lo pinta
 * junto al campo y lleva el foco ahí, en vez de enseñarlo como un fallo del
 * cobro. Con él no sale ninguna petición.
 */
export class SaleInputError extends Error {
  constructor(
    readonly field: SaleField,
    message: string,
  ) {
    super(message)
    this.name = "SaleInputError"
  }
}

/**
 * Lo que la ventana de cobro dice, en lo que pide el back de una venta: «Queda
 * a deber» es la deuda y los demás son un método del mostrador (con su
 * receptor, si se preguntó). «Bono» no es un cobro de venta: se dice, no se
 * cobra por otro método (`counterPaymentOf`).
 */
export function salePaymentOf(values: Pick<PaymentValues, "method" | "receiverId">): SalePayment {
  return values.method === "DEBT" ? { debt: true } : counterPaymentOf(values)
}

/** Si la venta mueve dinero ahora: cobrada con un método. A deber y con la reserva no. */
export const chargesNow = (payment: SalePayment): boolean => "method" in payment

/** A quién se apunta lo vendido: el cliente, o el nombre sin ficha. Sin nadie, ni uno ni otro. */
export function personFields(person: SalePerson): { clubCustomerId?: string; label?: string } {
  if (!person) return {}
  return person.kind === "free" ? { label: person.name.trim() } : { clubCustomerId: person.id }
}

/** El error de un nombre sin ficha que el back no admitiría (más de 80 letras); `null` si vale o no hay. */
export function personNameError(person: SalePerson): string | null {
  return person?.kind === "free" && person.name.trim().length > SALE_LABEL_MAX
    ? `El nombre admite hasta ${SALE_LABEL_MAX} letras`
    : null
}

/**
 * El nombre del socio al que llegó un Bizum, para el aviso: `undefined` si no se
 * preguntó (sin Cuentas) o no se encuentra, `null` si llegó al móvil del club.
 */
export function receiverNameOf(
  values: Pick<PaymentValues, "receiverId">,
  partners: readonly Pick<ClubPartner, "id" | "name">[] | undefined,
): string | null | undefined {
  if (values.receiverId === undefined) return undefined
  if (values.receiverId === null) return null
  return partners?.find((p) => p.id === values.receiverId)?.name
}

/**
 * El aviso de una venta hecha: «Vendido: 2 × Bolas Head · 12,00 € en efectivo»
 * si se cobró; a deber o con la reserva, «Vendido: 1 × Bolas · 3,00 €», sin
 * cómo, porque no se ha cobrado. El importe es el que devolvió el back.
 */
export function soldMessage(sale: Pick<ShopSale, "quantity" | "productName" | "amountCents">, payment: SalePayment, receiverName?: string | null): string {
  const base = `Vendido: ${saleTitle(sale)}`
  return "method" in payment ? `${base} ${paymentMethodPhrase(payment.method, receiverName)}` : base
}

/**
 * Una escritura de venta desde una ventana: si el back dice que no, la ventana
 * lo enseña con el texto en llano de Cuentas. El 409 de las guardas del dinero
 * (la venta ya está anulada o cobrada) pasa tal cual, con su código: lo atiende
 * `onSubmitError`, que recarga, avisa y cierra, y la ventana no lo pinta.
 */
export async function withSaleFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request
  } catch (err) {
    if (isMoneyConflict(err)) throw err
    throw new Error(shopErrorText(err))
  }
}
