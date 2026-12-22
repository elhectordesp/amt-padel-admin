"use client";

import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import {
  LEDGER_ACTIVITIES, ledgerService,
  type LedgerActivity, type LedgerCategory, type LedgerKind,
} from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { ACTIVITY_LABEL } from "@/lib/utils/ledger";

interface Form {
  name: string;
  kind: LedgerKind;
  activity: LedgerActivity;
  vat: string;
  isFund: boolean;
}

/** Una categoría nueva o editada: su nombre, su actividad, el IVA informativo y si es un fondo. */
export function LedgerCategoryDialog({
  clubId, category, onClose, onDone,
}: { clubId: string; category: LedgerCategory | null; onClose: () => void; onDone: () => void }) {
  const baseId = useId();
  const [initial] = useState<Form>(() => ({
    name: category?.name ?? "",
    kind: category?.kind ?? "EXPENSE",
    activity: category?.activity ?? "OTHER",
    vat: category?.vatPercent !== null && category?.vatPercent !== undefined ? String(category.vatPercent) : "",
    isFund: category?.isFund ?? false,
  }));
  const [form, setForm] = useState<Form>(initial);
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const name = form.name.trim();
  const vatN = form.vat.trim() === "" ? null : /^\d{1,2}$/.test(form.vat.trim()) ? Number(form.vat) : NaN;
  const vatValid = vatN === null || (Number.isInteger(vatN) && vatN >= 0 && vatN <= 21);
  const errors = {
    name: name.length === 0 ? "Escribe el nombre" : name.length > 60 ? "El nombre no puede pasar de 60 letras" : undefined,
    vat: vatValid ? undefined : "Un número entero de 0 a 21",
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const save = useMutation({
    mutationFn: () =>
      category
        // Si no se toca, el fondo no se manda: cambiarlo en una categoría con apuntes da 409
        ? ledgerService.categories.update(clubId, category.id, {
            name, activity: form.activity, vatPercent: vatN, ...(form.isFund !== category.isFund ? { isFund: form.isFund } : {}),
          })
        : ledgerService.categories.create(clubId, { name, kind: form.kind, activity: form.activity, vatPercent: vatN, isFund: form.isFund }),
    onSuccess: () => {
      toast.success("Categoría guardada");
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const submit = () => {
    if (save.isPending) return;
    setTouched(true);
    if (errors.name) return document.getElementById(`${baseId}-nombre`)?.focus();
    if (errors.vat) return document.getElementById(`${baseId}-iva`)?.focus();
    save.mutate();
  };
  const shown = touched ? errors : ({} as Partial<typeof errors>);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={category ? "Editar categoría" : "Nueva categoría"}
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
        <Field label="Nombre" id={`${baseId}-nombre`} error={shown.name}>
          <Input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={60} autoComplete="off" />
        </Field>
        {!category && (
          <Field label="Tipo">
            <Select
              value={form.kind}
              onChange={(e) => set("kind", e.target.value as LedgerKind)}
              options={[{ value: "EXPENSE", label: "Gasto" }, { value: "INCOME", label: "Ingreso" }]}
            />
          </Field>
        )}
        <Field label="Actividad">
          <Select
            value={form.activity}
            onChange={(e) => set("activity", e.target.value as LedgerActivity)}
            options={LEDGER_ACTIVITIES.map((a) => ({ value: a, label: ACTIVITY_LABEL[a] }))}
          />
        </Field>
        <Field
          label="IVA informativo"
          id={`${baseId}-iva`}
          hint="De 0 a 21 %. Vacío, sin IVA."
          error={shown.vat}
        >
          <Input inputMode="numeric" value={form.vat} onChange={(e) => set("vat", e.target.value)} />
        </Field>
        <div className="space-y-1.5">
          <Checkbox label="Es un fondo (no cuenta en el resultado)" checked={form.isFund} onCheckedChange={(v) => set("isFund", v)} />
          <p className="text-xs text-muted-foreground">
            Para dinero que se aparta con un fin, como un fondo de pistas. Sus apuntes mueven la caja o el banco, pero
            no son ingreso ni gasto del resultado, y su saldo no se reparte entre los socios.
          </p>
          <p className="text-xs text-muted-foreground">
            Solo en categorías sin apuntes: si ya tiene apuntes o fijos, no se puede cambiar. Créala nueva para el fondo.
          </p>
        </div>
      </form>
    </Modal>
  );
}
