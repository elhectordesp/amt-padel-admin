"use client";

/**
 * Ofertas de precio del club: «-20 % las mañanas de agosto». Lista y diálogo de
 * alta/edición. Si varias ofertas (o el descuento de socios) coinciden en un
 * hueco, se aplica el mayor: no se suman.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { DayToggles } from "@/components/admin/mi-club-a/day-toggles";
import { errorText } from "@/components/admin/price-seasons-panel";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { ALL_DAYS, daysLabel } from "@/lib/utils/price-grid";
import { dateOnlyKey, formatDayKey } from "@/lib/utils/time-zone";
import type { Court } from "@/types";
import type { ClubPriceOffer } from "@/types/bookings";

interface OfferForm {
  name: string;
  startDate: string;
  endDate: string;
  days: number[];
  startTime: string;
  endTime: string;
  allCourts: boolean;
  courtIds: string[];
  discountPercent: string;
  membersOnly: boolean;
}

const EMPTY_FORM: OfferForm = {
  name: "",
  startDate: "",
  endDate: "",
  days: [...ALL_DAYS],
  startTime: "09:00",
  endTime: "14:00",
  allCourts: true,
  courtIds: [],
  discountPercent: "",
  membersOnly: false,
};

const DATE_FMT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

function formOf(o: ClubPriceOffer): OfferForm {
  return {
    name: o.name,
    startDate: dateOnlyKey(o.startDate),
    endDate: dateOnlyKey(o.endDate),
    days: o.daysOfWeek,
    startTime: o.startTime,
    endTime: o.endTime,
    allCourts: o.courtIds.length === 0,
    courtIds: o.courtIds,
    discountPercent: String(o.discountPercent),
    membersOnly: o.membersOnly,
  };
}

export function PriceOffersSection({ clubId, courts }: { clubId: string; courts: Court[] }) {
  const qc = useQueryClient();
  const canWrite = useClubAccess().can("settings", "write");
  const offers = useQuery({
    queryKey: bookingsQK.priceOffers(clubId),
    queryFn: () => bookingsService.priceOffers.list(clubId),
  });
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<OfferForm>(EMPTY_FORM);
  // Lo que había al abrir: con otra cosa escrita, cerrar la ventana pregunta antes
  const [initial, setInitial] = useState<OfferForm>(EMPTY_FORM);
  const [toDelete, setToDelete] = useState<ClubPriceOffer | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: bookingsQK.priceOffers(clubId) });

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        startDate: form.startDate,
        endDate: form.endDate,
        daysOfWeek: form.days,
        startTime: form.startTime,
        endTime: form.endTime,
        courtIds: form.allCourts ? [] : form.courtIds,
        discountPercent: Number(form.discountPercent),
        membersOnly: form.membersOnly,
      };
      return editing === "new"
        ? bookingsService.priceOffers.create(clubId, payload)
        : bookingsService.priceOffers.update(clubId, editing!, payload);
    },
    onSuccess: () => {
      toast.success(editing === "new" ? "Oferta creada" : "Oferta guardada");
      setEditing(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => bookingsService.priceOffers.remove(clubId, id),
    onSuccess: () => {
      toast.success("Oferta borrada");
      setToDelete(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorText(err)),
  });

  const open = (id: string | "new", values: OfferForm) => {
    setForm(values);
    setInitial(values);
    setEditing(id);
  };

  const validate = (): string | null => {
    const percent = Number(form.discountPercent);
    if (!form.name.trim()) return "Pon un nombre a la oferta";
    if (!form.startDate || !form.endDate) return "Pon la fecha de inicio y la de fin";
    if (form.startDate > form.endDate) return "La fecha de inicio no puede ser posterior a la de fin";
    if (form.days.length === 0) return "Elige al menos un día de la semana";
    if (!form.startTime || !form.endTime || form.startTime >= form.endTime)
      return "La hora de inicio debe ser anterior a la de fin";
    if (!Number.isInteger(percent) || percent < 1 || percent > 100)
      return "El descuento debe ser un número entero entre 1 y 100";
    if (!form.allCourts && form.courtIds.length === 0) return "Elige al menos una pista";
    return null;
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const problem = validate();
    if (problem) {
      toast.error(problem);
      return;
    }
    save.mutate();
  };

  const toggleDay = (d: number) =>
    setForm((f) => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort((a, b) => a - b),
    }));
  const toggleCourt = (id: string) =>
    setForm((f) => ({
      ...f,
      courtIds: f.courtIds.includes(id) ? f.courtIds.filter((x) => x !== id) : [...f.courtIds, id],
    }));

  const courtsText = (o: ClubPriceOffer) =>
    o.courtIds.length === 0
      ? "Todas las pistas"
      : o.courtIds.map((id) => courts.find((c) => c.id === id)?.name ?? "Pista borrada").join(", ");

  const list = offers.data ?? [];
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <section aria-labelledby="ofertas-titulo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ofertas-titulo" className="text-base font-semibold">
          Ofertas
        </h2>
        {canWrite && (
          <Button variant="secondary" size="sm" iconStart={Plus} onClick={() => open("new", EMPTY_FORM)}>
            Nueva oferta
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Un descuento por fechas, días y horas (p. ej. «-20 % las mañanas de agosto»). El jugador ve directamente el
        precio final. Si coinciden varias ofertas, o una oferta y el descuento de socios, se aplica el mayor: no se
        suman.
      </p>

      {offers.isLoading ? (
        <Skeleton variant="table" rows={2} />
      ) : offers.isError ? (
        <ErrorState message="No se pudieron cargar las ofertas." onRetry={() => void offers.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState kind="first-use" icon={Tag} title="Aún no hay ofertas" />
        </Card>
      ) : (
        <Table label="Ofertas">
          <Table.Head>
            <Table.Col primary>Oferta</Table.Col>
            <Table.Col>Fechas</Table.Col>
            <Table.Col>Días y horas</Table.Col>
            <Table.Col>Pistas</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {list.map((o) => (
            <Table.Row key={o.id}>
              <Table.Cell>
                <span className="font-medium">{o.name}</span>{" "}
                <StatusChip tone="primary" icon={null}>
                  -{o.discountPercent} %
                </StatusChip>
                {o.membersOnly && (
                  <>
                    {" "}
                    <StatusChip tone="neutral" icon={null}>
                      Solo socios
                    </StatusChip>
                  </>
                )}
              </Table.Cell>
              <Table.Cell>
                {formatDayKey(dateOnlyKey(o.startDate), DATE_FMT)} – {formatDayKey(dateOnlyKey(o.endDate), DATE_FMT)}
              </Table.Cell>
              <Table.Cell>
                {daysLabel(o.daysOfWeek)} · {o.startTime}–{o.endTime}
              </Table.Cell>
              <Table.Cell>{courtsText(o)}</Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Editar ${o.name}`}
                    icon={Pencil}
                    size="sm"
                    onClick={() => open(o.id, formOf(o))}
                  />
                  <IconButton label={`Borrar ${o.name}`} icon={Trash2} size="sm" onClick={() => setToDelete(o)} />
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
          title={editing === "new" ? "Nueva oferta" : "Editar oferta"}
          size="lg"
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
                <Button type="submit" form="offer-form" size="md" loading={save.isPending} loadingLabel="Guardando…">
                  Guardar oferta
                </Button>
              }
            />
          }
        >
          <form id="offer-form" noValidate className="space-y-4" onSubmit={onSubmit}>
            <Field label="Nombre">
              <Input
                type="text"
                maxLength={60}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Mañanas de agosto"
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

            <div>
              <span className="mb-1.5 block text-sm font-medium">Días de la semana</span>
              <DayToggles label="Días de la semana" days={form.days} onToggle={toggleDay} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Empieza a las">
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </Field>
              <Field label="Hasta las">
                <Input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </Field>
            </div>
            <p className="-mt-2 text-sm text-muted-foreground">
              Cuenta la hora a la que EMPIEZA la reserva: de 09:00 a 14:00 entra la de las 13:30, no la de las 14:00.
            </p>

            <div>
              <Checkbox
                label="Todas las pistas"
                checked={form.allCourts}
                onCheckedChange={(allCourts) => setForm({ ...form, allCourts })}
              />
              {!form.allCourts && (
                <div className="mt-1 flex flex-wrap gap-x-4">
                  {courts.map((c) => (
                    <Checkbox
                      key={c.id}
                      label={c.name}
                      checked={form.courtIds.includes(c.id)}
                      onCheckedChange={() => toggleCourt(c.id)}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <Field label="Descuento (%)" className="w-32">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  inputMode="numeric"
                  value={form.discountPercent}
                  onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                />
              </Field>
              <Checkbox
                label="Solo para socios"
                checked={form.membersOnly}
                onCheckedChange={(membersOnly) => setForm({ ...form, membersOnly })}
              />
            </div>
          </form>
        </Modal>
      )}

      <ConfirmModal
        open={!!toDelete}
        danger
        title={`Borrar la oferta «${toDelete?.name ?? ""}»`}
        description="Dejará de aplicarse a las reservas nuevas. Las reservas ya hechas conservan su precio."
        confirmLabel="Borrar oferta"
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setToDelete(null);
        }}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </section>
  );
}
