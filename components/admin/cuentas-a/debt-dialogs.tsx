"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookingCustomerPicker } from "@/components/admin/booking-customer-picker";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { formatAmountCents } from "@/lib/format";
import type { ClubCustomer } from "@/lib/services/club-customers";
import { clubDebtsService, invalidateClubDebts, type ClubDebt } from "@/lib/services/club-debts";
import { toast } from "@/lib/toast";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { daysText } from "@/lib/utils/accounts-config";
import { eurosToCents } from "@/lib/utils/payment-methods";
import { zonedDayKey } from "@/lib/utils/time-zone";

const REASON_MIN = 3;

/** Cancelar y la acción principal del pie (la principal envía el formulario `formId`). */
function FormFooter({ formId, busy, submit, onCancel }: { formId: string; busy: boolean; submit: string; onCancel: () => void }) {
  return (
    <ModalFooter
      secondary={<Button variant="secondary" size="md" onClick={onCancel} disabled={busy}>Cancelar</Button>}
      primary={
        <Button type="submit" form={formId} size="md" loading={busy} loadingLabel="Guardando…">
          {submit}
        </Button>
      }
    />
  );
}

// ── Nueva deuda ──────────────────────────────────────────────────────────────

type Who = "customer" | "name";

/**
 * «Nueva deuda»: de un cliente del club o de un nombre libre, con su concepto,
 * su importe, el día (hasta hoy, en la zona del club), una nota y, si se quiere,
 * de largo plazo. Si la deuda nace ya vencida, el back la apunta de largo plazo
 * y se dice por qué.
 */
export function NewDebtDialog({ clubId, timeZone, onClose }: { clubId: string; timeZone: string; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const today = zonedDayKey(new Date(), timeZone);
  const [kind, setKind] = useState<Who>("customer");
  const [customer, setCustomer] = useState<ClubCustomer | null>(null);
  const [name, setName] = useState("");
  const [concept, setConcept] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const [notes, setNotes] = useState("");
  const [longTerm, setLongTerm] = useState(false);
  const [touched, setTouched] = useState(false);

  const cents = eurosToCents(amount);
  const errors = {
    who:
      kind === "customer"
        ? customer === null ? "Elige el cliente" : undefined
        : name.trim() === "" ? "Escribe el nombre" : undefined,
    concept: concept.trim() === "" ? "Escribe el concepto" : undefined,
    amount: cents !== null && cents > 0 ? undefined : "Escribe un importe válido (por ejemplo 12,50)",
    day: day !== "" && day <= today ? undefined : "Elige un día que no sea futuro",
  };
  const invalid = Object.values(errors).some(Boolean);

  const create = useMutation({
    mutationFn: () =>
      clubDebtsService.create(clubId, {
        ...(kind === "customer" ? { clubCustomerId: (customer as ClubCustomer).id } : { personName: name.trim() }),
        amountCents: cents as number,
        concept: concept.trim(),
        debtDate: day,
        ...(notes.trim() !== "" ? { notes: notes.trim() } : {}),
        ...(longTerm ? { longTerm: true } : {}),
      }),
    onSuccess: (created) => {
      toast.success("Deuda apuntada");
      // Ya vencida al nacer: el back la apunta de largo plazo para que no se pierda sola
      if (created.longTermAuto)
        toast.info(
          created.expiryDays !== null
            ? `Se apunta como de largo plazo porque ya ha pasado el plazo de ${daysText(created.expiryDays)}`
            : "Se apunta como de largo plazo porque ya ha pasado su plazo",
        );
      invalidateClubDebts(qc, clubId);
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nueva deuda"
      size="md"
      busy={create.isPending}
      dirty={customer !== null || name !== "" || concept !== "" || amount !== "" || notes !== ""}
      footer={<FormFooter formId={formId} busy={create.isPending} submit="Apuntar deuda" onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!invalid && !create.isPending) create.mutate();
        }}
      >
        <Segmented<Who>
          label="Quién debe"
          value={kind}
          onValueChange={setKind}
          items={[
            { value: "customer", label: "Cliente del club" },
            { value: "name", label: "Otra persona" },
          ]}
        />
        {kind === "customer" ? (
          <div className="space-y-1.5">
            <BookingCustomerPicker clubId={clubId} value={customer} onChange={setCustomer} />
            {touched && errors.who && <p role="alert" className="text-sm text-danger">{errors.who}</p>}
          </div>
        ) : (
          <Field label="Nombre" error={touched ? errors.who : undefined}>
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="Concepto" error={touched ? errors.concept : undefined}>
          <Input value={concept} maxLength={120} onChange={(e) => setConcept(e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Importe" error={touched ? errors.amount : undefined}>
            <MoneyInput value={amount} onValueChange={setAmount} />
          </Field>
          <DateField label="Día de la deuda" value={day} onChange={setDay} max={today} />
        </div>
        {touched && errors.day && <p role="alert" className="text-sm text-danger">{errors.day}</p>}
        <Field label="Nota" optional>
          <Textarea value={notes} maxLength={500} rows={2} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Checkbox label="Largo plazo (ni caduca ni avisa)" checked={longTerm} onCheckedChange={setLongTerm} />
      </form>
    </Modal>
  );
}

// ── Concepto y nota ──────────────────────────────────────────────────────────

/** El concepto y la nota de una deuda abierta: solo manda lo que cambia. */
export function EditDebtDialog({ clubId, debt, onClose }: { clubId: string; debt: ClubDebt; onClose: () => void }) {
  const qc = useQueryClient();
  const payment = useDebtPayment(clubId);
  const formId = useId();
  const [concept, setConcept] = useState(debt.concept);
  const [notes, setNotes] = useState(debt.notes ?? "");
  const [touched, setTouched] = useState(false);
  const error = concept.trim() === "" ? "Escribe el concepto" : undefined;

  const save = useMutation({
    mutationFn: () =>
      clubDebtsService.update(clubId, debt.id, {
        ...(concept.trim() !== debt.concept ? { concept: concept.trim() } : {}),
        notes: notes.trim() === "" ? null : notes.trim(),
      }),
    onSuccess: () => {
      toast.success("Deuda actualizada");
      invalidateClubDebts(qc, clubId);
      onClose();
    },
    onError: (err: unknown) => {
      // Si la deuda ya no está abierta (409), no hay nada que editar: se recarga, se avisa y se cierra
      if (payment.onConflict(err)) onClose();
      else toast.error(accountsErrorText(err));
    },
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Concepto y nota de la deuda"
      size="md"
      busy={save.isPending}
      dirty={concept !== debt.concept || notes !== (debt.notes ?? "")}
      footer={<FormFooter formId={formId} busy={save.isPending} submit="Guardar" onCancel={onClose} />}
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!error && !save.isPending) save.mutate();
        }}
      >
        <Field label="Concepto" error={touched ? error : undefined}>
          <Input value={concept} maxLength={120} onChange={(e) => setConcept(e.target.value)} />
        </Field>
        <Field label="Nota" optional>
          <Textarea value={notes} maxLength={500} rows={3} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

// ── Perdonar ─────────────────────────────────────────────────────────────────

/** Perdonar: primero el motivo y, después, otra confirmación con el importe. */
export function ForgiveFlow({ clubId, person, debt, onClose }: {
  clubId: string;
  person: string;
  debt: ClubDebt;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const payment = useDebtPayment(clubId);
  const [step, setStep] = useState<"reason" | "confirm">("reason");
  const [reason, setReason] = useState("");
  const clean = reason.trim();

  const forgive = useMutation({
    mutationFn: () => clubDebtsService.forgive(clubId, debt.id, clean),
    onSuccess: () => {
      toast.success("Deuda perdonada");
      invalidateClubDebts(qc, clubId);
      onClose();
    },
    onError: (err: unknown) => {
      // Si la deuda ya no está abierta (409), se recarga, se avisa y se cierra; otro error deja el motivo escrito
      if (payment.onConflict(err)) onClose();
      else toast.error(accountsErrorText(err));
    },
  });

  return step === "reason" ? (
    <ConfirmModal
      open
      title="Perdonar deuda"
      description={`${person} · ${debt.concept} · ${formatAmountCents(debt.amountCents)}. Quedará en el historial con su motivo.`}
      confirmLabel="Continuar"
      confirmDisabled={clean.length < REASON_MIN}
      onClose={onClose}
      onConfirm={() => setStep("confirm")}
    >
      <Field label="Motivo" hint={`Al menos ${REASON_MIN} letras.`}>
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmModal>
  ) : (
    <ConfirmModal
      open
      danger
      title="¿Perdonar de verdad?"
      description={`Se dejan de cobrar ${formatAmountCents(debt.amountCents)} a ${person}. Solo propietario y gestor pueden reabrirla.`}
      confirmLabel="Perdonar la deuda"
      loading={forgive.isPending}
      onClose={() => {
        if (!forgive.isPending) onClose();
      }}
      onConfirm={() => forgive.mutate()}
    />
  );
}
