"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { clubVouchersService, type ClubVoucher } from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import type { useVoucherPayment } from "@/lib/use-voucher-payment";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import { zonedDayKey } from "@/lib/utils/time-zone";

/**
 * «Apuntar una clase» (R2b, E6): apunta a mano una clase de un bono de la
 * escuela que no se pasó por lista, con su día (hasta hoy, en la zona del club;
 * hoy por defecto) y una nota opcional. La clase se descuenta del bono.
 *
 * **Montarla es abrirla**: se monta con el bono y se desmonta en `onClose`.
 * Si el bono ya no admite apuntes (otro aparato lo canceló: 409), recarga,
 * avisa con el mensaje del back y se cierra.
 */
export function VoucherClassDialog({
  clubId,
  voucher,
  timeZone,
  payment,
  onClose,
}: {
  clubId: string;
  voucher: ClubVoucher;
  /** Zona horaria del club: «hoy» se lee en ella. */
  timeZone: string;
  /** El hook de dinero de bonos de quien la abre: su recarga y su manera de avisar. */
  payment: Pick<ReturnType<typeof useVoucherPayment>, "refresh" | "onError">;
  onClose: () => void;
}) {
  const formId = useId();
  const today = zonedDayKey(new Date(), timeZone);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");

  const add = useMutation({
    mutationFn: () =>
      clubVouchersService.manualUse.add(clubId, voucher.id, { date, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: () => {
      toast.success("Clase apuntada: se descuenta del bono");
      payment.refresh();
      onClose();
    },
    onError: (err: unknown) => {
      payment.onError(err);
      if (isMoneyConflict(err)) onClose();
    },
  });

  const invalid = !date || date > today;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Apuntar una clase"
      description={`${voucher.name} · quedan ${voucher.remainingSessions}`}
      size="md"
      busy={add.isPending}
      dirty={date !== today || note !== ""}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={add.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={formId} size="md" disabled={invalid} loading={add.isPending} loadingLabel="Guardando…">
              Apuntar clase
            </Button>
          }
        />
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && !add.isPending) add.mutate();
        }}
      >
        <DateField label="Día de la clase" value={date} onChange={setDate} max={today} disabled={add.isPending} />
        <Field label="Nota" optional>
          <Input value={note} maxLength={200} disabled={add.isPending} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
