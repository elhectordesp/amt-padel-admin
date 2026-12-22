"use client"

import { Banner } from "@/components/ui/banner"
import { Button } from "@/components/ui/button"
import { ChoiceCards } from "@/components/ui/choice-cards"
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker"
import { isPayerSelectable, PayerLines } from "@/components/admin/payment/payer-lines"
import { PaymentMethodPicker } from "@/components/admin/payment/payment-method-picker"
import { usePaymentForm, type PaymentFormOptions, type PaymentFormState } from "@/components/admin/payment/use-payment-form"
import { formatAmountCents } from "@/lib/format"

/** Un aviso del contexto, dicho antes de cobrar («Está en lista de espera: …»). */
export interface PaymentNotice {
  tone: NonNullable<React.ComponentProps<typeof Banner>["tone"]>
  text: React.ReactNode
}

/**
 * Los campos de la ventana de cobro (spec §4.18), de arriba abajo: el aviso del
 * contexto, «A quién y cuánto» (solo si hay algo que decidir: varios pagadores,
 * una casilla o un importe que se puede cambiar), «Total a cobrar», que se
 * anuncia al cambiar, el método y, en la misma ventana, el receptor del Bizum o
 * el bono. Intro en un importe cobra, como el pie. Lo usan `PaymentForm` (en
 * línea) y `PaymentDialog` (en ventana), que ponen el botón principal.
 */
export function PaymentFields({
  form,
  notice,
  children,
}: {
  form: PaymentFormState
  notice?: PaymentNotice
  /** El botón principal, cuando va dentro del formulario. */
  children?: React.ReactNode
}) {
  const { payers, vouchers } = form
  const showLines = payers.length > 1 || form.amountsEditable || payers.some((p) => isPayerSelectable(p, payers.length))
  return (
    <form
      id={form.formId}
      noValidate
      aria-busy={form.busy || undefined}
      onSubmit={(e) => {
        e.preventDefault()
        form.submit()
      }}
      className="space-y-4"
    >
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      {showLines && (
        <PayerLines
          payers={payers}
          isIncluded={form.isIncluded}
          onIncludedChange={form.setIncluded}
          amountText={form.amountText}
          onAmountChange={form.setAmountText}
          amountInputId={form.amountInputId}
          amountErrors={form.errors.amounts}
          editable={form.amountsEditable}
          disabled={form.busy}
          error={form.errors.payers}
        />
      )}
      <p aria-live="polite" aria-atomic="true" className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">Total a cobrar</span>
        <span className="text-xl font-semibold tabular-nums">
          {form.totalCents === null ? "—" : formatAmountCents(form.totalCents)}
        </span>
      </p>
      <PaymentMethodPicker
        id={form.ids.method}
        methods={form.methods}
        value={form.method}
        onValueChange={form.setMethod}
        onActivate={form.activateMethod}
        hint={form.quick ? "Al tocar el método se cobra." : undefined}
        error={form.errors.method}
        disabled={form.busy}
      />
      {form.method === "BIZUM" && form.bizumPartners && (
        <BizumReceiverPicker
          id={form.ids.receiver}
          partners={form.bizumPartners}
          value={form.receiver}
          onValueChange={form.chooseReceiver}
          onActivate={form.activateReceiver}
          hint={form.quick ? "Al elegir el móvil se cobra." : undefined}
          error={form.errors.receiver}
          disabled={form.busy}
        />
      )}
      {form.method === "VOUCHER" && vouchers && vouchers.length > 1 && (
        <ChoiceCards
          id={form.ids.voucher}
          label="¿Qué bono?"
          value={form.voucherId}
          onValueChange={form.chooseVoucher}
          options={vouchers.map((v) => ({ value: v.id, label: v.label, hint: v.hint }))}
          error={form.errors.voucher}
          disabled={form.busy}
        />
      )}
      {form.submitError && <Banner tone="danger">{form.submitError}</Banner>}
      {children}
    </form>
  )
}

/**
 * La ventana de cobro en línea (spec §4.18): dentro de la hoja de la reserva y
 * de la ficha, con «Cobrar 20,00 €» al final. Es de presentación: cobra con
 * `onSubmit`, que construye la petición, y al terminar da a `onPaid` el texto
 * del aviso y, si el back sabe deshacer, el «Deshacer» (tabla de deshacer).
 */
export function PaymentForm({ notice, className, ...options }: PaymentFormOptions & { notice?: PaymentNotice; className?: string }) {
  const form = usePaymentForm(options)
  return (
    <div data-slot="payment-form" className={className}>
      <PaymentFields form={form} notice={notice}>
        <Button type="submit" size="lg" loading={form.busy} loadingLabel="Cobrando…" className="w-full">
          {form.submitLabel}
        </Button>
      </PaymentFields>
    </div>
  )
}
