"use client";

/**
 * Temporadas de precios del club (verano, invierno…): selector «Precios base /
 * <temporada>» para la cuadrícula y gestión (crear, editar, borrar). Una
 * temporada no puede solaparse con otra; al borrarla se borran sus precios.
 */

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button, IconButton } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Table } from "@/components/ui/table";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { dateOnlyKey, formatDayKey } from "@/lib/utils/time-zone";
import type { ClubSeason } from "@/types/bookings";

export function errorText(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

const DATE_FMT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

export function seasonRange(s: Pick<ClubSeason, "startDate" | "endDate">): string {
  return `${formatDayKey(dateOnlyKey(s.startDate), DATE_FMT)} – ${formatDayKey(dateOnlyKey(s.endDate), DATE_FMT)}`;
}

/** El valor del selector para «Precios base» (ninguna temporada). */
const BASE = "__base__";
const EMPTY_FORM = { name: "", startDate: "", endDate: "" };

export function PriceSeasonsPanel({
  clubId,
  seasons,
  selectedId,
  onSelect,
}: {
  clubId: string;
  seasons: ClubSeason[];
  /** null = precios base. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const qc = useQueryClient();
  // Quien solo lee la configuración elige la temporada que mira, sin crearla, editarla ni borrarla
  const canWrite = useClubAccess().can("settings", "write");
  // "new" = alta; un id = edición de esa temporada; null = formulario cerrado
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  // Lo que había al abrir: con otra cosa escrita, cerrar la ventana pregunta antes
  const [initial, setInitial] = useState(EMPTY_FORM);
  const [toDelete, setToDelete] = useState<ClubSeason | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: bookingsQK.seasons(clubId) });
    qc.invalidateQueries({ queryKey: ["bookings", "courtPricing", clubId] });
  };

  const save = useMutation({
    mutationFn: () =>
      editing === "new"
        ? bookingsService.seasons.create(clubId, form)
        : bookingsService.seasons.update(clubId, editing!, form),
    onSuccess: (season) => {
      toast.success(editing === "new" ? "Temporada creada" : "Temporada guardada");
      if (editing === "new") onSelect(season.id);
      setEditing(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => bookingsService.seasons.remove(clubId, id),
    onSuccess: (_data, id) => {
      toast.success("Temporada borrada");
      if (selectedId === id) onSelect(null);
      setToDelete(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const open = (id: string | "new", values: typeof EMPTY_FORM) => {
    setForm(values);
    setInitial(values);
    setEditing(id);
  };
  const openNew = () => open("new", EMPTY_FORM);
  const openEdit = (s: ClubSeason) =>
    open(s.id, { name: s.name, startDate: dateOnlyKey(s.startDate), endDate: dateOnlyKey(s.endDate) });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    if (!form.name.trim() || !form.startDate || !form.endDate) {
      toast.error("Pon nombre, fecha de inicio y fecha de fin");
      return;
    }
    if (form.startDate > form.endDate) {
      toast.error("La fecha de inicio no puede ser posterior a la de fin");
      return;
    }
    save.mutate();
  };

  const dirty = form.name !== initial.name || form.startDate !== initial.startDate || form.endDate !== initial.endDate;

  return (
    <section aria-label="Temporadas de precios" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Precios de"
          value={selectedId ?? BASE}
          onValueChange={(value) => onSelect(value === BASE ? null : value)}
          items={[{ value: BASE, label: "Precios base" }, ...seasons.map((s) => ({ value: s.id, label: s.name }))]}
        />
        {canWrite && (
          <Button variant="secondary" size="sm" iconStart={Plus} onClick={openNew}>
            Nueva temporada
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Los precios base valen todo el año. Una temporada (verano, invierno…) tiene los suyos para sus fechas; si una
        pista no tiene precios en la temporada, esos días usa los base.
      </p>

      {seasons.length > 0 && (
        <Table label="Temporadas">
          <Table.Head>
            <Table.Col primary>Temporada</Table.Col>
            <Table.Col>Fechas</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {seasons.map((s) => (
            <Table.Row key={s.id}>
              <Table.Cell>
                <span className="font-medium">{s.name}</span>
              </Table.Cell>
              <Table.Cell>
                <span className="text-muted-foreground">{seasonRange(s)}</span>
              </Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton label={`Editar ${s.name}`} icon={Pencil} size="sm" onClick={() => openEdit(s)} />
                  <IconButton label={`Borrar ${s.name}`} icon={Trash2} size="sm" onClick={() => setToDelete(s)} />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}

      {canWrite && editing && (
        <Modal
          open
          onOpenChange={(next) => {
            if (!next) setEditing(null);
          }}
          title={editing === "new" ? "Nueva temporada" : "Editar temporada"}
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
                <Button type="submit" form="season-form" size="md" loading={save.isPending} loadingLabel="Guardando…">
                  Guardar temporada
                </Button>
              }
            />
          }
        >
          <form id="season-form" noValidate className="space-y-4" onSubmit={onSubmit}>
            <Field label="Nombre">
              <Input
                type="text"
                maxLength={60}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Verano, Invierno…"
                autoComplete="off"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField label="Desde" value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} />
              <DateField
                label="Hasta (incluido)"
                value={form.endDate}
                min={form.startDate || undefined}
                onChange={(endDate) => setForm({ ...form, endDate })}
              />
            </div>
          </form>
        </Modal>
      )}

      <ConfirmModal
        open={!!toDelete}
        danger
        title={`Borrar la temporada «${toDelete?.name ?? ""}»`}
        description="Se borrarán también todos los precios de esa temporada, de todas las pistas. En sus fechas se volverán a cobrar los precios base. Las reservas ya hechas no cambian."
        confirmLabel="Borrar temporada"
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setToDelete(null);
        }}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </section>
  );
}
