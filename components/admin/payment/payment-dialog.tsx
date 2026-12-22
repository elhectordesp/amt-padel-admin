"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalFooter } from "@/components/ui/modal"
import { PaymentFields, type PaymentNotice } from "@/components/admin/payment/payment-form"
import { usePaymentForm, type PaymentFormOptions } from "@/components/admin/payment/use-payment-form"

/**
 * La ventana de cobro (spec §4.18), `Modal` de tamaño `md`, para donde el
 * formulario no cabe en línea: título («Cobrar reserva»), el concepto debajo
 * («Pista 2 · jue 3 dic, 10:00–11:30»), los campos y el pie con «Cancelar» y
 * «Cobrar 20,00 €», que siempre se ve. Mientras cobra, la ventana está `busy`.
 * Al terminar se cierra y `onPaid` recibe el texto del aviso y el «Deshacer».
 */
export function PaymentDialog({
  open,
  onClose,
  title,
  concept,
  notice,
  onPaid,
  ...options
}: PaymentFormOptions & {
  open: boolean
  onClose: () => void
  title: string
  concept?: React.ReactNode
  notice?: PaymentNotice
}) {
  const form = usePaymentForm({
    ...options,
    onPaid: (outcome) => {
      onClose()
      onPaid?.(outcome)
    },
  })

  // Cada vez que se abre empieza de cero (método, receptor e importes)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) form.reset()
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={title}
      description={concept}
      size="md"
      busy={form.busy}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={form.busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={form.formId} size="md" loading={form.busy} loadingLabel="Cobrando…">
              {form.submitLabel}
            </Button>
          }
        />
      }
    >
      <PaymentFields form={form} notice={notice} />
    </Modal>
  )
}
