"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import type { MenuItem } from "@/components/ui/menu";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { RowActions } from "@/components/ui/row-actions";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import {
  PART_PRICE_KINDS, accountsQK, accountsService,
  type PartPrice, type PartPriceKind,
} from "@/lib/services/accounts";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import {
  PART_PRICE_KIND_LABEL, WEEK_DAYS, describeSlot, draftsFromPrice, draftsToSlots, emptySlotDraft,
  validateSlotDrafts, type SlotDraft,
} from "@/lib/utils/part-prices";

const NAME_MAX = 60;

/** Lo que el formulario edita de un precio. */
interface Form {
  /** null: precio nuevo. */
  id:       string | null;
  name:     string;
  kind:     PartPriceKind;
  perCourt: boolean;
  slots:    SlotDraft[];
}

const newForm = (): Form => ({ id: null, name: "", kind: "SPECIAL", perCourt: false, slots: [emptySlotDraft()] });

const formOf = (p: PartPrice): Form => ({
  id: p.id, name: p.name, kind: p.kind, perCourt: p.perCourt, slots: draftsFromPrice(p),
});

/**
 * «Precios especiales»: los precios con nombre que el club aplica a mano a una
 * parte de la reserva («Alumno», «Amigo del club»...), con su importe por
 * franja de día y hora. Uno es el de alumno (el único que avisa al abrir una
 * parte de un alumno). Se pueden desactivar; borrar, solo los que no se han
 * usado: si ya se usó, se propone desactivarlo.
 */
export function PartPrices({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [toDelete, setToDelete] = useState<PartPrice | null>(null);
  // El que no se pudo borrar por estar usado: se ofrece desactivarlo
  const [inUse, setInUse] = useState<PartPrice | null>(null);

  const query = useQuery({
    queryKey: accountsQK.partPrices(clubId),
    queryFn: () => accountsService.partPrices.list(clubId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: accountsQK.partPrices(clubId) });

  const save = useMutation({
    mutationFn: (f: Form) => {
      const slots = draftsToSlots(f.slots);
      const current = f.id ? query.data?.find((p) => p.id === f.id) : undefined;
      return f.id && current
        ? accountsService.partPrices.update(clubId, f.id, {
            name: f.name.trim(), kind: f.kind, perCourt: f.perCourt, slots,
            active: current.active, displayOrder: current.displayOrder,
          })
        : accountsService.partPrices.create(clubId, { name: f.name.trim(), kind: f.kind, perCourt: f.perCourt, slots });
    },
    onSuccess: () => {
      setForm(null);
      toast.success("Precio guardado");
      return refresh();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const setActive = useMutation({
    mutationFn: (v: { price: PartPrice; active: boolean }) =>
      accountsService.partPrices.update(clubId, v.price.id, {
        name: v.price.name, kind: v.price.kind, perCourt: v.price.perCourt, slots: v.price.slots,
        active: v.active, displayOrder: v.price.displayOrder,
      }),
    onSuccess: () => {
      setInUse(null);
      return refresh();
    },
    onError: (err: unknown) => {
      setInUse(null);
      toast.error(accountsErrorText(err));
    },
  });

  const remove = useMutation({
    mutationFn: (p: PartPrice) => accountsService.partPrices.remove(clubId, p.id),
    onSuccess: () => {
      setToDelete(null);
      toast.success("Precio borrado");
      return refresh();
    },
    onError: (err: unknown, p) => {
      setToDelete(null);
      // Ya se usó en alguna reserva: no se puede borrar, pero sí desactivar
      if ((err as { code?: string }).code === "ACCOUNTS_IN_USE") setInUse(p);
      else toast.error(accountsErrorText(err));
    },
  });
  const busy = setActive.isPending || remove.isPending;

  const rowItems = (p: PartPrice): MenuItem[] => [
    { label: p.active ? "Desactivar" : "Activar", disabled: busy, onSelect: () => setActive.mutate({ price: p, active: !p.active }) },
    { label: "Borrar el precio", danger: true, disabled: busy, onSelect: () => setToDelete(p) },
  ];

  return (
    <section aria-label="Precios especiales" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-base font-semibold">Precios especiales</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Precios con nombre que aplicas a mano al cobrar una parte de la reserva: el de alumno, «Amigo del club»…
            Cada uno tiene su importe según el día y la hora de la reserva.
          </p>
        </div>
        <Button variant="primary" size="md" iconStart={Plus} onClick={() => setForm(newForm())}>
          Nuevo precio
        </Button>
      </div>

      {query.isError ? (
        <ErrorState title="No se pudieron cargar los precios" onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Skeleton variant="table" rows={3} />
      ) : query.data.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay precios especiales"
          description="Crea el primero para poder aplicarlo al cobrar una parte."
        />
      ) : (
        <Table label="Precios especiales">
          <Table.Head>
            <Table.Col primary>Precio</Table.Col>
            <Table.Col>Franjas</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {query.data.map((p) => (
            <Table.Row key={p.id} className={p.active ? undefined : "opacity-60"}>
              <Table.Cell>
                <span className="block text-sm font-semibold">{p.name}</span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <StatusChip tone="neutral" icon={null}>{PART_PRICE_KIND_LABEL[p.kind]}</StatusChip>
                  <StatusChip tone="neutral" icon={null}>{p.perCourt ? "Pista entera" : "Por jugador"}</StatusChip>
                  {!p.active && <StatusChip tone="neutral" icon={null}>Desactivado</StatusChip>}
                </span>
              </Table.Cell>
              <Table.Cell>
                <ul className="space-y-0.5 text-sm text-muted-foreground">
                  {p.slots.map((s, i) => <li key={i}>{describeSlot(s)}</li>)}
                </ul>
              </Table.Cell>
              <Table.Cell>
                <RowActions
                  menuLabel={`Más acciones de ${p.name}`}
                  primary={
                    <Button variant="secondary" size="sm" aria-label={`Editar ${p.name}`} disabled={busy} onClick={() => setForm(formOf(p))}>
                      Editar
                    </Button>
                  }
                  items={rowItems(p)}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}

      {form && <PriceDialog form={form} setForm={setForm} saving={save.isPending} onSave={() => save.mutate(form)} />}

      <ConfirmModal
        open={toDelete !== null}
        danger
        title={`¿Borrar «${toDelete?.name ?? ""}»?`}
        description="Se borra el precio y sus franjas. Si ya se ha usado en alguna reserva no se puede borrar, y te propondremos desactivarlo."
        confirmLabel="Sí, borrar"
        cancelLabel="No, volver"
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setToDelete(null);
        }}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
      <ConfirmModal
        open={inUse !== null}
        title="Este precio ya se ha usado"
        description={`«${inUse?.name ?? ""}» está en reservas ya cobradas y no se puede borrar. Si lo desactivas, dejará de ofrecerse al cobrar y lo cobrado se queda como está.`}
        confirmLabel="Desactivarlo"
        cancelLabel="Dejarlo como está"
        loading={setActive.isPending}
        onClose={() => {
          if (!setActive.isPending) setInUse(null);
        }}
        onConfirm={() => inUse && setActive.mutate({ price: inUse, active: false })}
      />
    </section>
  );
}

/** El formulario de un precio: nombre, tipo, a quién se aplica y sus franjas (días, desde, hasta y precio). */
function PriceDialog({ form, setForm, saving, onSave }: {
  form:    Form;
  setForm: (f: Form | null) => void;
  saving:  boolean;
  onSave:  () => void;
}) {
  const formId = useId();
  const [touched, setTouched] = useState(false);
  // Cómo estaba al abrir: con algo distinto, cerrar pregunta antes de descartar
  const [initial] = useState(form);
  const slotError = validateSlotDrafts(form.slots);
  const nameError = form.name.trim() === "" ? "Escribe el nombre" : undefined;

  const patchSlot = (i: number, patch: Partial<SlotDraft>) =>
    setForm({ ...form, slots: form.slots.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const toggleDay = (i: number, day: number) =>
    patchSlot(i, { days: form.slots[i].days.includes(day) ? form.slots[i].days.filter((d) => d !== day) : [...form.slots[i].days, day] });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) setForm(null);
      }}
      title={form.id ? "Editar precio" : "Nuevo precio"}
      size="lg"
      busy={saving}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      footer={
        <ModalFooter
          secondary={<Button variant="secondary" size="md" onClick={() => setForm(null)} disabled={saving}>Cancelar</Button>}
          primary={<Button type="submit" form={formId} size="md" loading={saving} loadingLabel="Guardando…">Guardar</Button>}
        />
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!nameError && !slotError && !saving) onSave();
        }}
      >
        <Field label="Nombre" error={touched ? nameError : undefined}>
          <Input
            placeholder="Alumno, Amigo del club…"
            value={form.name}
            maxLength={NAME_MAX}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tipo">
            <Select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as PartPriceKind })}
              options={PART_PRICE_KINDS.map((k) => ({
                value: k,
                label: k === "STUDENT" ? "Alumno (el panel avisa de los alumnos)" : "Especial",
              }))}
            />
          </Field>
          <Field label="Se aplica">
            <Select
              value={form.perCourt ? "court" : "player"}
              onChange={(e) => setForm({ ...form, perCourt: e.target.value === "court" })}
              options={[
                { value: "player", label: "Por jugador" },
                { value: "court", label: "A la pista entera (se reparte entre las partes)" },
              ]}
            />
          </Field>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium">Franjas</p>
          {form.slots.map((s, i) => (
            <fieldset key={i} className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs text-muted-foreground">Franja {i + 1}</legend>
              <div role="group" aria-label={`Días de la franja ${i + 1}`} className="flex flex-wrap gap-x-4">
                {WEEK_DAYS.map((d) => (
                  <Checkbox key={d.value} label={d.name} checked={s.days.includes(d.value)} onCheckedChange={() => toggleDay(i, d.value)} />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <Field label="Desde">
                  <Input type="time" aria-label={`Desde de la franja ${i + 1}`} value={s.start} onChange={(e) => patchSlot(i, { start: e.target.value })} />
                </Field>
                <Field label="Hasta">
                  <Input type="time" aria-label={`Hasta de la franja ${i + 1}`} value={s.end} onChange={(e) => patchSlot(i, { end: e.target.value })} />
                </Field>
                <Field label="Precio">
                  <MoneyInput aria-label={`Precio de la franja ${i + 1}`} placeholder="5,50" value={s.price} onValueChange={(text) => patchSlot(i, { price: text })} />
                </Field>
                <IconButton
                  label={`Quitar la franja ${i + 1}`}
                  icon={Trash2}
                  size="md"
                  variant="secondary"
                  disabled={form.slots.length === 1}
                  onClick={() => setForm({ ...form, slots: form.slots.filter((_, k) => k !== i) })}
                />
              </div>
            </fieldset>
          ))}
          <Button variant="secondary" size="md" iconStart={Plus} onClick={() => setForm({ ...form, slots: [...form.slots, emptySlotDraft()] })}>
            Añadir franja
          </Button>
          {touched && slotError && <p role="alert" className="text-sm text-danger">{slotError}</p>}
        </div>
      </form>
    </Modal>
  );
}
