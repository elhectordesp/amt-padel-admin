"use client";

/**
 * Catálogo de bonos del club: lo que vende («Bono 10 reservas», 120 €, vale
 * 90 días). Un bono es de reservas de pista o de clases privadas de la
 * escuela. Cada bono vendido copia su nombre, tipo, sesiones y precio: cambiar
 * o borrar un tipo no toca los ya vendidos. Un tipo dado de baja deja de
 * ofrecerse al vender.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { errorText } from "@/components/admin/price-seasons-panel";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import {
  clubVouchersQK,
  clubVouchersService,
  type ClubVoucherType,
  type VoucherKind,
} from "@/lib/services/club-vouchers";
import { useClubAccess } from "@/lib/use-club-access";
import { formatCents } from "@/lib/utils/booking-price";
import {
  EMPTY_TYPE_FORM,
  VOUCHER_KIND_LABEL,
  VOUCHER_KIND_SESSION,
  VOUCHER_MAX_SESSIONS,
  VOUCHER_MAX_VALID_DAYS,
  checkTypeForm,
  typeFormOf,
  validityLabel,
  type TypeFormValues,
} from "@/lib/utils/voucher";

export function VoucherTypesSection({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const canEdit = can("settings", "write");

  const types = useQuery({
    queryKey: clubVouchersQK.types(clubId),
    queryFn: () => clubVouchersService.types.list(clubId),
  });
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<TypeFormValues>(EMPTY_TYPE_FORM);
  // Lo que había al abrir: con otra cosa escrita, cerrar la ventana pregunta antes
  const [initial, setInitial] = useState<TypeFormValues>(EMPTY_TYPE_FORM);
  const [toDelete, setToDelete] = useState<ClubVoucherType | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: clubVouchersQK.types(clubId) });

  const save = useMutation({
    mutationFn: () => {
      const checked = checkTypeForm(form);
      if (!checked.ok) throw new Error(checked.message);
      return editing === "new"
        ? clubVouchersService.types.create(clubId, checked.value)
        : clubVouchersService.types.update(clubId, editing!, checked.value);
    },
    onSuccess: () => {
      toast.success(editing === "new" ? "Bono creado" : "Bono guardado");
      setEditing(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const setActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      clubVouchersService.types.update(clubId, id, { active }),
    onSuccess: (_t, { active }) => {
      toast.success(active ? "Bono reactivado" : "Bono dado de baja");
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => clubVouchersService.types.remove(clubId, id),
    onSuccess: () => {
      toast.success("Bono borrado del catálogo");
      setToDelete(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const open = (id: string | "new", values: TypeFormValues) => {
    setForm(values);
    setInitial(values);
    setEditing(id);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const checked = checkTypeForm(form);
    if (!checked.ok) {
      toast.error(checked.message);
      return;
    }
    save.mutate();
  };

  const list = types.data ?? [];
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <section aria-labelledby="bonos-titulo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="bonos-titulo" className="text-base font-semibold">
          Bonos
        </h2>
        {canEdit && (
          <Button variant="secondary" size="sm" iconStart={Plus} onClick={() => open("new", EMPTY_TYPE_FORM)}>
            Nuevo bono
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Un bono de N sesiones: de reservas de pista (cada sesión es una reserva entera) o de clases privadas de la
        escuela (cada sesión es una clase). Se vende desde la ficha del cliente, se cobra a mano y se descuenta al
        cobrar sus reservas o sus clases privadas. Cambiar o borrar un bono de aquí no toca los ya vendidos.
      </p>

      {types.isLoading ? (
        <Skeleton variant="table" rows={3} />
      ) : types.isError ? (
        <ErrorState message="No se han podido cargar los bonos." onRetry={() => void types.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState kind="first-use" icon={Ticket} title="Aún no hay bonos en el catálogo" />
        </Card>
      ) : (
        <Table label="Bonos del catálogo">
          <Table.Head>
            <Table.Col primary>Bono</Table.Col>
            <Table.Col>Para</Table.Col>
            <Table.Col>Sesiones</Table.Col>
            <Table.Col numeric>Precio</Table.Col>
            <Table.Col>Validez</Table.Col>
            {canEdit && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {list.map((t) => (
            <Table.Row key={t.id}>
              <Table.Cell>
                <span className="font-medium">{t.name}</span>
                {!t.active && (
                  <>
                    {" "}
                    <StatusChip tone="neutral" icon={null}>
                      De baja
                    </StatusChip>
                  </>
                )}
              </Table.Cell>
              <Table.Cell>{VOUCHER_KIND_LABEL[t.kind]}</Table.Cell>
              <Table.Cell>
                {t.sessions} {t.sessions === 1 ? "sesión" : "sesiones"}
              </Table.Cell>
              <Table.Cell>{formatCents(t.priceCents)}</Table.Cell>
              <Table.Cell>{validityLabel(t.validDays)}</Table.Cell>
              {canEdit && (
                <Table.Cell>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={setActive.isPending}
                    onClick={() => setActive.mutate({ id: t.id, active: !t.active })}
                  >
                    {t.active ? "Dar de baja" : "Reactivar"}
                  </Button>
                  <IconButton label={`Editar ${t.name}`} icon={Pencil} size="sm" onClick={() => open(t.id, typeFormOf(t))} />
                  <IconButton label={`Borrar ${t.name}`} icon={Trash2} size="sm" onClick={() => setToDelete(t)} />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}

      {editing && (
        <Modal
          open
          onOpenChange={(next) => {
            if (!next) setEditing(null);
          }}
          title={editing === "new" ? "Nuevo bono" : "Editar bono"}
          busy={save.isPending}
          dirty={dirty}
          footer={
            <ModalFooter
              secondary={
                <Button variant="secondary" size="md" disabled={save.isPending} onClick={() => setEditing(null)}>
                  Cancelar
                </Button>
              }
              primary={
                <Button type="submit" form="voucher-type-form" size="md" loading={save.isPending} loadingLabel="Guardando…">
                  Guardar bono
                </Button>
              }
            />
          }
        >
          <form id="voucher-type-form" noValidate className="space-y-4" onSubmit={onSubmit}>
            <Field label="Nombre">
              <Input
                type="text"
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Bono 10 reservas"
                autoComplete="off"
              />
            </Field>

            <Field label="Tipo de bono">
              <Select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as VoucherKind })}
                options={(Object.keys(VOUCHER_KIND_LABEL) as VoucherKind[]).map((k) => ({
                  value: k,
                  label: VOUCHER_KIND_LABEL[k],
                }))}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Sesiones (${form.kind === "COURT" ? "reservas" : "clases"})`}>
                <Input
                  type="number"
                  min={1}
                  max={VOUCHER_MAX_SESSIONS}
                  inputMode="numeric"
                  value={form.sessions}
                  onChange={(e) => setForm({ ...form, sessions: e.target.value })}
                />
              </Field>
              <Field label="Precio del bono (€)">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="120"
                />
              </Field>
            </div>

            <Field
              label="Días de validez desde la venta"
              optional
              hint={`Vacío: no caduca. Caduca al final del día que toque, en la hora del club. Una sesión se puede gastar en una ${VOUCHER_KIND_SESSION[form.kind]} que sea hasta ese día.`}
            >
              <Input
                type="number"
                min={1}
                max={VOUCHER_MAX_VALID_DAYS}
                inputMode="numeric"
                value={form.validDays}
                onChange={(e) => setForm({ ...form, validDays: e.target.value })}
              />
            </Field>
          </form>
        </Modal>
      )}

      <ConfirmModal
        open={!!toDelete}
        danger
        title={`Borrar «${toDelete?.name ?? ""}» del catálogo`}
        description="Dejará de ofrecerse al vender. Los bonos ya vendidos conservan su nombre, sesiones, precio y saldo."
        confirmLabel="Borrar bono"
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setToDelete(null);
        }}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </section>
  );
}
