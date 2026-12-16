"use client"

import { useCallback, useId, useRef, useState } from "react"

import { focusChoiceCards } from "@/components/ui/choice-cards"
import type { BizumReceiver } from "@/components/admin/bizum-receiver"
import { isPayerSelectable, type Payer } from "@/components/admin/payment/payer-lines"
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker"
import { formatAmountCents } from "@/lib/format"
import type { ClubPartner } from "@/lib/services/accounts"
import { eurosToCents } from "@/lib/utils/booking-price"
import { centsToEurosInput } from "@/lib/utils/payment-methods"

/** Un bono que sirve para este cobro. */
export interface VoucherOption {
  id: string
  label: string
  hint?: string
}

/** Lo que se cobra: lo construye en una petición quien abre la ventana. */
export interface PaymentValues {
  method: PaymentMethod
  /** Solo con Bizum y Cuentas: el socio al que llegó, o `null` si llegó al móvil del club. */
  receiverId?: string | null
  /** Solo con «Bono». */
  voucherId?: string
  /** Los pagadores marcados, con su importe. `edited`: no es el reparto por defecto. */
  lines: { payerId: string; amountCents: number; edited: boolean }[]
  totalCents: number
}

/** Lo que devuelve el cobro: cómo deshacerlo, si el back sabe (tabla de deshacer, §5.4). */
export interface PaymentResult {
  undo?: () => Promise<void>
}

/** Tras cobrar: el texto del aviso y, si lo hay, el «Deshacer». Lo pinta quien abrió la ventana. */
export interface PaymentOutcome {
  message: string
  undo?: () => Promise<void>
}

export interface PaymentFormOptions {
  payers: readonly Payer[]
  /** Los métodos que admite el contexto. «Bono» solo sale si hay `vouchers`. */
  methods: readonly PaymentMethod[]
  /** El importe de cada pagador se puede cambiar («otro importe»). */
  amountsEditable?: boolean
  /** Con Cuentas, los socios del club: el Bizum pregunta a qué móvil llegó. Sin Cuentas, `undefined`. */
  bizumPartners?: readonly ClubPartner[]
  vouchers?: readonly VoucherOption[]
  /** De qué es el cobro, para el aviso: «Reserva de Carlos Fernández». */
  subject: string
  onSubmit: (values: PaymentValues) => Promise<PaymentResult>
  /**
   * Un cobro rechazado que quien abre la ventana atiende por su cuenta (un 409
   * de la guarda del dinero que ya ha recargado y avisado, o el cobro en una
   * inscripción anulada, que abre otro diálogo): con `true`, la ventana no
   * pinta el error. Recibe lo que se intentó cobrar. Es el mismo contrato que
   * `CollectModal`. Con `false` o sin él, la ventana enseña el mensaje del error.
   */
  onSubmitError?: (err: Error, values: PaymentValues) => boolean
  onPaid?: (outcome: PaymentOutcome) => void
  /** Al empezar y al terminar de cobrar: la ventana que lo contiene se pone `busy`. */
  onBusyChange?: (busy: boolean) => void
}

interface Errors {
  payers?: string
  amounts?: Record<string, string>
  method?: string
  receiver?: string
  voucher?: string
}

const ERROR = {
  payers: "Marca al menos a quién cobras",
  amount: "Escribe un importe válido (por ejemplo 12,50)",
  method: "Elige cómo paga",
  receiver: "Elige a qué móvil llegó",
  voucher: "Elige el bono",
  submit: "No se ha podido cobrar. Vuelve a intentarlo y, si sigue sin funcionar, avisa a AMT.",
}

const PHRASE: Record<Exclude<PaymentMethod, "DEBT" | "VOUCHER" | "BIZUM">, string> = {
  CASH: "en efectivo",
  CARD: "con tarjeta",
  TRANSFER: "por transferencia",
  OTHER: "con otro método",
}

/**
 * Cómo se pagó, en una frase para el aviso: «en efectivo», «con tarjeta», «por
 * Bizum a Miguel». `receiverName`: como en `paymentDoneMessage`. Lo comparten
 * ese aviso y el de las ventas («Vendido: 2 × Bolas · 12,00 € en efectivo»).
 */
export function paymentMethodPhrase(
  method: Exclude<PaymentMethod, "DEBT" | "VOUCHER">,
  receiverName?: string | null
): string {
  if (method === "BIZUM") {
    const to = receiverName === undefined ? "" : receiverName === null ? " al móvil del club" : ` a ${receiverName}`
    return `por Bizum${to}`
  }
  return PHRASE[method]
}

/**
 * El texto del aviso al terminar (spec §4.18): «Cobrado: 20,00 € en efectivo ·
 * Reserva de Carlos Fernández», «… por Bizum a Miguel», «Apuntado a deber: …».
 * `receiverName`: el socio al que llegó el Bizum, `null` si llegó al móvil del
 * club y `undefined` si no se preguntó (sin Cuentas).
 */
export function paymentDoneMessage({
  method,
  totalCents,
  receiverName,
  subject,
}: {
  method: PaymentMethod
  totalCents: number
  receiverName?: string | null
  subject: string
}): string {
  const amount = formatAmountCents(totalCents)
  if (method === "DEBT") return `Apuntado a deber: ${amount} · ${subject}`
  if (method === "VOUCHER") return `Cobrado con bono · ${subject}`
  return `Cobrado: ${amount} ${paymentMethodPhrase(method, receiverName)} · ${subject}`
}

/**
 * El estado y la lógica de la ventana de cobro (spec §4.18), para el cuerpo en
 * línea (`PaymentForm`) y para la ventana (`PaymentDialog`).
 *
 * **Camino rápido:** si es una sola operación con los importes por defecto
 * (todos los pagadores marcados y ningún importe cambiado) y el método no pide
 * nada más (Efectivo, Tarjeta, Transferencia, Otro; Bizum sin Cuentas), pulsar
 * la tarjeta cobra. Con Cuentas, en Bizum cobra elegir el receptor. «Queda a
 * deber», «Bono», otro importe o un pagador desmarcado piden «Cobrar».
 *
 * **El principal siempre está activo:** si falta algo, al pulsarlo sale el
 * error y el foco va ahí. **Mientras cobra,** todo se apaga y un segundo toque
 * no llama otra vez (`submittingRef`, antes de que React vuelva a pintar).
 * **Si el cobro falla,** la ventana enseña el mensaje del error, salvo que
 * `onSubmitError` lo atienda.
 */
export function usePaymentForm({
  payers,
  methods,
  amountsEditable = false,
  bizumPartners,
  vouchers,
  subject,
  onSubmit,
  onSubmitError,
  onPaid,
  onBusyChange,
}: PaymentFormOptions) {
  const formId = useId()
  const [method, setMethodState] = useState<PaymentMethod | null>(null)
  const [receiver, setReceiver] = useState<BizumReceiver>(undefined)
  const [voucherId, setVoucherId] = useState<string | null>(null)
  // Solo lo que el usuario ha tocado: lo demás sigue a los datos si se refrescan
  const [excluded, setExcluded] = useState<Readonly<Record<string, true>>>({})
  const [amountTexts, setAmountTexts] = useState<Readonly<Record<string, string>>>({})
  const [errors, setErrors] = useState<Errors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submittingRef = useRef(false)
  // El foco va por id (no por refs): así lo que devuelve el hook se lee al pintar
  const ids = { method: `${formId}-metodo`, receiver: `${formId}-receptor`, voucher: `${formId}-bono` }

  const offeredMethods = methods.filter((m) => m !== "VOUCHER" || (vouchers?.length ?? 0) > 0)
  const asksReceiver = bizumPartners !== undefined
  const chosenVoucher = voucherId ?? (vouchers?.length === 1 ? vouchers[0].id : null)

  const isIncluded = (id: string) => {
    const payer = payers.find((p) => p.id === id)
    return !payer || !isPayerSelectable(payer, payers.length) || !excluded[id]
  }
  const amountText = (id: string) => {
    const payer = payers.find((p) => p.id === id)
    return amountTexts[id] ?? (payer ? centsToEurosInput(payer.amountCents) : "")
  }
  const amountCents = (payer: Payer) => (amountTexts[payer.id] === undefined ? payer.amountCents : eurosToCents(amountTexts[payer.id]))

  const included = payers.filter((p) => isIncluded(p.id))
  const lineCents = included.map((p) => amountCents(p))
  const totalCents = lineCents.every((c): c is number => c !== null) ? lineCents.reduce((a, c) => a + c, 0) : null
  const quick = payers.length > 0 && included.length === payers.length && payers.every((p) => amountCents(p) === p.amountCents)

  const reset = useCallback(() => {
    setMethodState(null)
    setReceiver(undefined)
    setVoucherId(null)
    setExcluded({})
    setAmountTexts({})
    setErrors({})
    setSubmitError(null)
  }, [])

  const run = async (values: PaymentValues) => {
    if (submittingRef.current) return
    submittingRef.current = true
    setBusy(true)
    onBusyChange?.(true)
    setSubmitError(null)
    try {
      const result = await onSubmit(values)
      const receiverName =
        values.receiverId === undefined
          ? undefined
          : values.receiverId === null
            ? null
            : bizumPartners?.find((p) => p.id === values.receiverId)?.name
      reset()
      onPaid?.({
        message: paymentDoneMessage({ method: values.method, totalCents: values.totalCents, receiverName, subject }),
        undo: result.undo,
      })
    } catch (err) {
      const failure = err instanceof Error ? err : new Error(String(err))
      // Si quien abrió la ventana lo atiende, no se pinta aquí: no se dice dos veces
      if (!onSubmitError?.(failure, values)) setSubmitError(err instanceof Error && err.message ? err.message : ERROR.submit)
    } finally {
      submittingRef.current = false
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  /** Los valores del camino rápido: todos los pagadores con su importe por defecto. */
  const quickValues = (m: PaymentMethod, receiverId?: string | null): PaymentValues => ({
    method: m,
    ...(receiverId !== undefined ? { receiverId } : {}),
    lines: payers.map((p) => ({ payerId: p.id, amountCents: p.amountCents, edited: false })),
    totalCents: payers.reduce((a, p) => a + p.amountCents, 0),
  })

  const setMethod = (m: PaymentMethod) => {
    setMethodState(m)
    setErrors((e) => ({ ...e, method: undefined }))
  }

  /** Pulsar una tarjeta de método: elige y, en el camino rápido, cobra. */
  const activateMethod = (m: PaymentMethod) => {
    if (submittingRef.current) return
    setMethod(m)
    const needsMore = m === "DEBT" || m === "VOUCHER" || (m === "BIZUM" && asksReceiver)
    if (quick && !needsMore) void run(quickValues(m))
  }

  const chooseReceiver = (r: string | null) => {
    setReceiver(r)
    setErrors((e) => ({ ...e, receiver: undefined }))
  }

  /** Pulsar un receptor del Bizum: elige y, en el camino rápido, cobra. */
  const activateReceiver = (r: string | null) => {
    if (submittingRef.current) return
    chooseReceiver(r)
    if (quick && method === "BIZUM") void run(quickValues("BIZUM", r))
  }

  const chooseVoucher = (id: string) => {
    setVoucherId(id)
    setErrors((e) => ({ ...e, voucher: undefined }))
  }

  const setIncluded = (id: string, on: boolean) => {
    setExcluded((prev) => {
      const next = { ...prev }
      if (on) delete next[id]
      else next[id] = true
      return next
    })
    setErrors((e) => ({ ...e, payers: undefined }))
  }

  const setAmountText = (id: string, text: string) => {
    setAmountTexts((prev) => ({ ...prev, [id]: text }))
    setErrors((e) => {
      if (!e.amounts?.[id]) return e
      const amounts = { ...e.amounts }
      delete amounts[id]
      return { ...e, amounts }
    })
  }

  const amountInputId = (id: string) => `${formId}-importe-${id}`

  /** «Cobrar 20,00 €» (o lo que diga el pie): valida y cobra; si falta algo, el error y el foco ahí. */
  const submit = () => {
    if (submittingRef.current) return
    const next: Errors = {}
    if (included.length === 0) next.payers = ERROR.payers
    const badAmounts = included.filter((p) => amountCents(p) === null)
    if (badAmounts.length > 0) next.amounts = Object.fromEntries(badAmounts.map((p) => [p.id, ERROR.amount]))
    if (!method) next.method = ERROR.method
    else if (method === "BIZUM" && asksReceiver && receiver === undefined) next.receiver = ERROR.receiver
    else if (method === "VOUCHER" && !chosenVoucher) next.voucher = ERROR.voucher
    setErrors(next)

    if (next.payers || next.amounts) {
      const first = badAmounts[0]
      if (first) document.getElementById(amountInputId(first.id))?.focus()
      return
    }
    if (next.method) return focusChoiceCards(ids.method)
    if (next.receiver) return focusChoiceCards(ids.receiver)
    if (next.voucher) return focusChoiceCards(ids.voucher)
    if (!method || totalCents === null) return

    void run({
      method,
      ...(method === "BIZUM" && asksReceiver ? { receiverId: receiver as string | null } : {}),
      ...(method === "VOUCHER" && chosenVoucher ? { voucherId: chosenVoucher } : {}),
      lines: included.map((p) => {
        const cents = amountCents(p) as number
        return { payerId: p.id, amountCents: cents, edited: cents !== p.amountCents }
      }),
      totalCents,
    })
  }

  const totalText = totalCents === null ? null : formatAmountCents(totalCents)
  const submitLabel =
    method === "DEBT"
      ? totalText
        ? `Apuntar deuda de ${totalText}`
        : "Apuntar deuda"
      : method === "VOUCHER"
        ? "Cobrar con bono"
        : totalText
          ? `Cobrar ${totalText}`
          : "Cobrar"

  return {
    formId,
    payers,
    amountsEditable,
    methods: offeredMethods,
    bizumPartners,
    vouchers,
    method,
    setMethod,
    activateMethod,
    receiver,
    chooseReceiver,
    activateReceiver,
    voucherId: chosenVoucher,
    chooseVoucher,
    isIncluded,
    setIncluded,
    amountText,
    setAmountText,
    amountInputId,
    totalCents,
    quick,
    errors,
    submitError,
    busy,
    submit,
    submitLabel,
    reset,
    ids,
  }
}

export type PaymentFormState = ReturnType<typeof usePaymentForm>
