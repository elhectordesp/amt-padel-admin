"use client";

/**
 * «Nuevo gasto» / «Nuevo ingreso» (y editarlos): lo que NO nace en el panel. Lo
 * que cobra el panel (reservas, cuotas, bonos, tienda, deudas) ya cuenta solo y
 * las compras de «Tienda → Compra de cajas» también: no se repiten aquí. Las
 * fotos de los justificantes se reducen en el navegador antes de subirlas.
 */

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Paperclip } from "lucide-react";
import { InlineError, PartnerField, PaymentChoice } from "@/components/admin/cuentas-a/ledger-form-parts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { cashQK } from "@/lib/services/cash";
import { closureQK } from "@/lib/services/cash-closure";
import {
  ledgerQK, ledgerService,
  type LedgerCategory, type LedgerEntry, type LedgerKind, type LedgerPayment,
} from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import {
  COACHES_CATEGORY_KEY, LEDGER_RETENTION_YEARS, PAYMENT_LABEL, RECEIPT_MAX_BYTES, RECEIPT_MAX_PER_ENTRY, isDayKey,
  isReceiptFile, ledgerRetentionMinDay, paymentOptions, prepareReceipt,
} from "@/lib/utils/ledger";
import { centsToEurosInput, eurosToCents } from "@/lib/utils/payment-methods";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const SHOP_CATEGORY_KEY = "SHOP_PURCHASES";

interface Form {
  categoryId: string;
  date: string;
  amount: string;
  concept: string;
  payment: LedgerPayment;
  partnerId: string;
  note: string;
  otherMonth: boolean;
  imputedMonth: string;
  noReceipt: boolean;
}

export function LedgerEntryDialog({
  clubId, kind, entry, categories, today, onClose,
}: {
  clubId: string;
  kind: LedgerKind;
  /** Con apunte, se edita. */
  entry: LedgerEntry | null;
  categories: LedgerCategory[];
  /** Hoy en el calendario del club («AAAA-MM-DD»). */
  today: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const baseId = useId();
  const ids = {
    category: `${baseId}-categoria`,
    amount: `${baseId}-importe`,
    concept: `${baseId}-concepto`,
    partner: `${baseId}-socio`,
    month: `${baseId}-mes`,
    date: `${baseId}-fecha`,
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const options = categories.filter(
    (c) => c.kind === kind && (c.active || c.id === entry?.categoryId)
      && (c.systemKey !== COACHES_CATEGORY_KEY || c.id === entry?.categoryId),
  );
  const minDay = ledgerRetentionMinDay(today);

  const [initial] = useState<Form>(() => ({
    categoryId: entry?.categoryId ?? options[0]?.id ?? "",
    date: entry?.date ?? today,
    amount: entry ? centsToEurosInput(entry.amountCents) : "",
    concept: entry?.concept ?? "",
    payment: entry?.payment ?? "CASH",
    partnerId: entry?.partnerId ?? "",
    note: entry?.note ?? "",
    otherMonth: !!entry?.imputedMonth,
    imputedMonth: entry?.imputedMonth ?? today.slice(0, 7),
    noReceipt: entry?.noReceipt ?? false,
  }));
  const [form, setForm] = useState<Form>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const category = categories.find((c) => c.id === form.categoryId);
  const cents = eurosToCents(form.amount);
  // El back rechaza lo anterior: la limpieza de esa noche borraría el apunte y sus justificantes
  const tooOld = `Las cuentas se conservan ${LEDGER_RETENTION_YEARS} años: elige una fecha desde el 1 de enero de ${minDay.slice(0, 4)}.`;
  const errors = {
    category: category ? undefined : "Elige una categoría",
    date: !isDayKey(form.date) ? "Elige un día válido" : form.date < minDay ? tooOld : undefined,
    amount: cents !== null && cents >= 1 ? undefined : "Escribe un importe válido (por ejemplo 12,50)",
    concept: form.concept.trim() ? undefined : "Escribe el concepto",
    partner: form.payment === "PARTNER" && !form.partnerId ? "Elige el socio" : undefined,
    month: !form.otherMonth
      ? undefined
      : !MONTH_RE.test(form.imputedMonth)
        ? "Elige un mes válido"
        : form.imputedMonth < minDay.slice(0, 7)
          ? tooOld
          : undefined,
  };
  const attached = (entry?.attachments.length ?? 0) + files.length;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial) || files.length > 0;

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next: File[] = [];
    let problem: string | null = null;
    for (const f of Array.from(list)) {
      if (!isReceiptFile(f)) problem = `«${f.name}» no vale: solo fotos (JPEG, PNG o WEBP) o PDF.`;
      else if (f.type === "application/pdf" && f.size > RECEIPT_MAX_BYTES) problem = `«${f.name}» pesa más de 10 MB.`;
      else if (attached + next.length >= RECEIPT_MAX_PER_ENTRY) problem = "Un apunte admite como mucho 10 justificantes.";
      else next.push(f);
    }
    setFileError(problem);
    setFiles((prev) => [...prev, ...next]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        categoryId: form.categoryId,
        date: form.date,
        imputedMonth: form.otherMonth ? form.imputedMonth : null,
        amountCents: cents as number,
        payment: form.payment,
        partnerId: form.payment === "PARTNER" ? form.partnerId : null,
        concept: form.concept.trim(),
        note: form.note.trim() || null,
        noReceipt: form.noReceipt,
      };
      const saved = entry
        ? await ledgerService.entries.update(clubId, entry.id, body)
        : await ledgerService.entries.create(clubId, body);
      // El apunte ya está guardado: un justificante que falla se dice aparte
      const failed: string[] = [];
      for (const f of files) {
        try {
          const prepared = await prepareReceipt(f);
          await ledgerService.attachments.upload(clubId, saved.id, prepared.blob, prepared.name);
        } catch (err) {
          failed.push(`${f.name}: ${accountsErrorText(err)}`);
        }
      }
      return failed;
    },
    onSuccess: (failed) => {
      qc.invalidateQueries({ queryKey: ledgerQK.all(clubId) });
      // Un apunte en efectivo mueve la caja y lo esperado de su cierre
      qc.invalidateQueries({ queryKey: cashQK.all(clubId) });
      qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
      toast.success(entry ? "Apunte guardado" : kind === "EXPENSE" ? "Gasto apuntado" : "Ingreso apuntado");
      if (failed.length > 0)
        toast.error(`El apunte está guardado, pero no se han subido estos justificantes: ${failed.join(" · ")}`);
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    if (save.isPending) return;
    setTouched(true);
    const order = [
      ["category", errors.category], ["date", errors.date], ["amount", errors.amount], ["concept", errors.concept],
      ["partner", errors.partner], ["month", errors.month],
    ] as const;
    const first = order.find(([, error]) => error);
    if (first) {
      document.getElementById(ids[first[0]])?.focus();
      return;
    }
    save.mutate();
  };

  const word = kind === "EXPENSE" ? "gasto" : "ingreso";
  const shown = touched ? errors : ({} as Partial<typeof errors>);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${entry ? "Editar" : "Nuevo"} ${word}`}
      description={
        kind === "INCOME"
          ? "Lo que se cobra en el panel ya cuenta solo: apunta aquí solo lo que no pasa por él."
          : "Apunta aquí lo que no pasa por el panel."
      }
      size="lg"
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
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <DateField
              id={ids.date}
              label="Fecha"
              min={minDay}
              value={form.date}
              onChange={(v) => set("date", v)}
              aria-describedby={shown.date ? `${ids.date}-error` : undefined}
            />
            {shown.date && <InlineError id={`${ids.date}-error`}>{shown.date}</InlineError>}
          </div>
          <Field label="Importe" id={ids.amount} error={shown.amount}>
            <MoneyInput value={form.amount} onValueChange={(text) => set("amount", text)} />
          </Field>
        </div>

        <Field label="Categoría" id={ids.category} error={shown.category}>
          <Select
            value={form.categoryId}
            onChange={(e) => set("categoryId", e.target.value)}
            options={options.map((c) => ({ value: c.id, label: c.active ? c.name : `${c.name} (desactivada)` }))}
          />
        </Field>
        {category?.systemKey === SHOP_CATEGORY_KEY && (
          <Banner tone="warning">Las compras de Tienda → Compra de cajas ya cuentan: no las repitas aquí.</Banner>
        )}

        <Field label="Concepto" id={ids.concept} error={shown.concept}>
          <Input value={form.concept} onChange={(e) => set("concept", e.target.value)} maxLength={120} autoComplete="off" />
        </Field>

        <PaymentChoice
          label={kind === "EXPENSE" ? "Cómo se pagó" : "Cómo se cobró"}
          value={form.payment}
          onChange={(p) => set("payment", p)}
          payments={paymentOptions(kind, { allowPending: !entry?.coachStaffId }).map((o) => o.value)}
          hint={
            form.payment === "CASH"
              ? `Entra en la caja de ese día: ${kind === "EXPENSE" ? "baja" : "sube"} el efectivo que debe haber.`
              : form.payment === "PENDING" && kind === "EXPENSE"
                ? `Quedará pendiente: la forma de pago se pone al pagarlo (${PAYMENT_LABEL.CASH}, banco...).`
                : undefined
          }
        />
        {form.payment === "PARTNER" && (
          <PartnerField
            id={ids.partner}
            clubId={clubId}
            label={kind === "EXPENSE" ? "¿Qué socio lo pagó?" : "¿Qué socio lo cobró?"}
            value={form.partnerId}
            onChange={(v) => set("partnerId", v)}
            keepId={entry?.partnerId}
            error={shown.partner}
            explainEmpty
          />
        )}

        <Checkbox label="Cuenta en otro mes" checked={form.otherMonth} onCheckedChange={(v) => set("otherMonth", v)} />
        {form.otherMonth && (
          <Field label="Mes al que cuenta" id={ids.month} error={shown.month}>
            <Input
              type="month"
              min={minDay.slice(0, 7)}
              value={form.imputedMonth}
              onChange={(e) => set("imputedMonth", e.target.value)}
            />
          </Field>
        )}

        <Field label="Nota" optional>
          <Textarea rows={2} maxLength={500} value={form.note} onChange={(e) => set("note", e.target.value)} />
        </Field>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-foreground">Justificantes</span>
          {files.length > 0 && (
            <ul className="space-y-1">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-1 text-sm">
                  <span className="min-w-0 truncate">{f.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Quitar ${f.name}`}
                    onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                  >
                    Quitar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            aria-label="Añadir justificantes"
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button type="button" variant="secondary" iconStart={Paperclip} onClick={() => fileInput.current?.click()}>
            Añadir foto o PDF
          </Button>
          {fileError && <InlineError id={`${baseId}-archivo`}>{fileError}</InlineError>}
          {kind === "EXPENSE" && (
            <Checkbox label="No hay ticket" checked={form.noReceipt} onCheckedChange={(v) => set("noReceipt", v)} />
          )}
        </div>
      </form>
    </Modal>
  );
}
