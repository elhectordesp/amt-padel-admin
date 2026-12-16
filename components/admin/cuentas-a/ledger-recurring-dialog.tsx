"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { PartnerField, PaymentChoice } from "@/components/admin/cuentas-a/ledger-form-parts";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ledgerService, type LedgerCategory, type LedgerPayment, type LedgerRecurring } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { COACHES_CATEGORY_KEY, paymentOptions } from "@/lib/utils/ledger";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

interface Form {
  categoryId: string;
  concept: string;
  amount: string;
  day: string;
  payment: LedgerPayment;
  partnerId: string;
  startMonth: string;
}

/** Un fijo nuevo o editado: lo que se apunta, el día de cada mes y desde cuándo. */
export function LedgerRecurringDialog({
  clubId, categories, today, recurring, onClose, onDone,
}: {
  clubId: string;
  categories: LedgerCategory[];
  today: string;
  recurring: LedgerRecurring | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const baseId = useId();
  const ids = {
    category: `${baseId}-categoria`,
    concept: `${baseId}-concepto`,
    amount: `${baseId}-importe`,
    day: `${baseId}-dia`,
    partner: `${baseId}-socio`,
    month: `${baseId}-mes`,
  };
  // Los pagos a entrenadores se apuntan desde Entrenadores: un fijo en su categoría contaría el gasto dos veces
  const options = categories.filter(
    (c) => (c.active && c.systemKey !== COACHES_CATEGORY_KEY) || c.id === recurring?.categoryId,
  );
  const [initial] = useState<Form>(() => ({
    categoryId: recurring?.categoryId ?? options[0]?.id ?? "",
    concept: recurring?.concept ?? "",
    amount: recurring ? centsToEurosInput(recurring.amountCents) : "",
    day: String(recurring?.dayOfMonth ?? 1),
    payment: recurring?.payment ?? "BANK",
    partnerId: recurring?.partnerId ?? "",
    startMonth: recurring?.startMonth ?? today.slice(0, 7),
  }));
  const [form, setForm] = useState<Form>(initial);
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const kind = categories.find((c) => c.id === form.categoryId)?.kind ?? "EXPENSE";
  const cents = eurosToCents(form.amount);
  const dayN = /^\d{1,2}$/.test(form.day) ? Number(form.day) : null;
  // Un ingreso no puede estar pendiente
  const payment: LedgerPayment = kind === "INCOME" && form.payment === "PENDING" ? "BANK" : form.payment;
  const errors = {
    category: form.categoryId ? undefined : "Elige una categoría",
    concept: form.concept.trim() ? undefined : "Escribe el concepto",
    amount: cents !== null && cents >= 1 ? undefined : "Escribe un importe válido (por ejemplo 12,50)",
    day: dayN !== null && dayN >= 1 && dayN <= 31 ? undefined : "Un día del 1 al 31",
    partner: payment === "PARTNER" && !form.partnerId ? "Elige el socio" : undefined,
    month: MONTH_RE.test(form.startMonth) ? undefined : "Elige un mes válido",
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const ways = paymentOptions(kind)
    .map((o) => o.value)
    .filter((p) => p !== "UNKNOWN" || payment === "UNKNOWN");

  const save = useMutation({
    mutationFn: () => {
      const body = {
        categoryId: form.categoryId,
        concept: form.concept.trim(),
        amountCents: cents as number,
        dayOfMonth: dayN as number,
        payment,
        partnerId: payment === "PARTNER" ? form.partnerId : null,
        startMonth: form.startMonth,
      };
      return recurring
        ? ledgerService.recurring.update(clubId, recurring.id, body)
        : ledgerService.recurring.create(clubId, body);
    },
    onSuccess: () => {
      toast.success("Fijo guardado");
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    if (save.isPending) return;
    setTouched(true);
    const first = (["category", "concept", "amount", "day", "partner", "month"] as const).find((k) => errors[k]);
    if (first) {
      document.getElementById(ids[first])?.focus();
      return;
    }
    save.mutate();
  };
  const shown = touched ? errors : ({} as Partial<typeof errors>);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={recurring ? "Editar fijo" : "Nuevo fijo"}
      busy={save.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={`${baseId}-form`} size="md" loading={save.isPending} loadingLabel="Guardando…">
              Guardar
            </Button>
          }
        />
      }
    >
      <form
        id={`${baseId}-form`}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Categoría" id={ids.category} error={shown.category}>
          <Select
            value={form.categoryId}
            onChange={(e) => set("categoryId", e.target.value)}
            options={options.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field label="Concepto" id={ids.concept} error={shown.concept}>
          <Input value={form.concept} onChange={(e) => set("concept", e.target.value)} maxLength={120} autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Importe" id={ids.amount} error={shown.amount}>
            <MoneyInput value={form.amount} onValueChange={(text) => set("amount", text)} />
          </Field>
          <Field label="Día del mes" id={ids.day} error={shown.day} hint="El 31 es el último día de cada mes.">
            <Input inputMode="numeric" value={form.day} onChange={(e) => set("day", e.target.value)} />
          </Field>
        </div>
        <PaymentChoice
          label={kind === "EXPENSE" ? "Cómo se paga" : "Cómo se cobra"}
          value={payment}
          onChange={(p) => set("payment", p)}
          payments={ways}
        />
        {payment === "PARTNER" && (
          <PartnerField
            id={ids.partner}
            clubId={clubId}
            label="Socio"
            value={form.partnerId}
            onChange={(v) => set("partnerId", v)}
            keepId={recurring?.partnerId}
            error={shown.partner}
          />
        )}
        <Field label="Desde el mes" id={ids.month} error={shown.month}>
          <Input type="month" value={form.startMonth} onChange={(e) => set("startMonth", e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
