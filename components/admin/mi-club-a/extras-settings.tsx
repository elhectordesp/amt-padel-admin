"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Pencil, Plus, Sparkles } from "lucide-react";
import { toast } from "@/lib/toast";
import { ErrorState } from "@/components/admin/error-state";
import { ClubOnlyPage, SettingsLoading } from "@/components/admin/mi-club-a/settings-states";
import { SettingsPage } from "@/components/shell/settings-nav";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { useClubAccess } from "@/lib/use-club-access";
import { useRole, isClub } from "@/lib/use-role";
import { eurosToCents, formatCents } from "@/lib/utils/booking-price";
import type { BookingExtra } from "@/types/bookings";

const TITLE = "Extras";

type ExtraForm = {
  name: string;
  description: string;
  priceEur: string;
  mandatory: boolean;
  autoApplyAfterSunset: boolean;
  active: boolean;
};

const EMPTY_FORM: ExtraForm = {
  name: "",
  description: "",
  priceEur: "3",
  mandatory: false,
  autoApplyAfterSunset: false,
  active: true,
};

const formOf = (extra: BookingExtra): ExtraForm => ({
  name: extra.name,
  description: extra.description ?? "",
  priceEur: (extra.priceCents / 100).toString(),
  mandatory: extra.mandatory,
  autoApplyAfterSunset: extra.autoApplyAfterSunset,
  active: extra.active,
});

function errorMessage(err: unknown): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
    (err as Error)?.message ??
    "Error"
  );
}

/**
 * /mi-club/reservas/extras en el diseño nuevo (R5 E1, T4): los extras que el club ofrece con cada
 * reserva (luz, palas, climatización), en una tabla; el alta y la edición, en una ventana. Borrar
 * es desactivar (el extra queda en la lista como «Inactivo» y se reactiva al editarlo). Las mismas
 * peticiones que antes (`extras.create/update/deactivate`).
 */
export function ExtrasSettings() {
  const qc = useQueryClient();
  const { role, clubId } = useRole();
  // Quien solo lee la configuración ve los extras, sin crearlos, editarlos ni desactivarlos
  const canWrite = useClubAccess().can("settings", "write");
  const enabled = !!clubId && isClub(role);

  const query = useQuery({
    queryKey: bookingsQK.extras(clubId ?? "", false),
    queryFn: () => bookingsService.extras.list(clubId!, false),
    enabled,
  });

  // "new" = alta; un id = edición de ese extra; null = ventana cerrada
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<ExtraForm>(EMPTY_FORM);
  // Lo que había al abrir: con otra cosa escrita, cerrar la ventana pregunta antes
  const [initial, setInitial] = useState<ExtraForm>(EMPTY_FORM);
  const [nameError, setNameError] = useState<string | undefined>();
  const [priceError, setPriceError] = useState<string | undefined>();

  const refresh = () => qc.invalidateQueries({ queryKey: ["bookings", "extras", clubId] });
  const payload = (priceCents: number) => ({
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    priceCents,
    mandatory: form.mandatory,
    autoApplyAfterSunset: form.autoApplyAfterSunset,
  });

  const save = useMutation({
    mutationFn: (priceCents: number) =>
      editing === "new"
        ? bookingsService.extras.create(clubId!, { ...payload(priceCents), displayOrder: 0 })
        : bookingsService.extras.update(clubId!, editing!, { ...payload(priceCents), active: form.active }),
    onSuccess: () => {
      toast.success(editing === "new" ? "Extra creado" : "Extra actualizado");
      setEditing(null);
      refresh();
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  const deactivate = useMutation({
    mutationFn: (id: string) => bookingsService.extras.deactivate(clubId!, id),
    onSuccess: () => {
      toast.success("Extra desactivado");
      refresh();
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  const open = (id: string | "new", values: ExtraForm) => {
    setForm(values);
    setInitial(values);
    setNameError(undefined);
    setPriceError(undefined);
    setEditing(id);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const nameMissing = !form.name.trim();
    const priceCents = eurosToCents(form.priceEur);
    if (nameMissing || priceCents === null) {
      if (nameMissing) setNameError("El nombre es obligatorio");
      // Un precio vacío no es 0 €: el extra gratis se escribe como 0
      if (priceCents === null) setPriceError("Pon el precio del extra (0 si es gratis).");
      document.getElementById(nameMissing ? "extra-nombre" : "extra-precio")?.focus();
      return;
    }
    save.mutate(priceCents);
  };

  if (role === null) return <SettingsLoading title={TITLE} />;
  if (!enabled) return <ClubOnlyPage title={TITLE} />;

  const extras = query.data ?? [];
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <SettingsPage
      title={TITLE}
      subtitle="Extras que el club ofrece con cada reserva (luz, alquiler de palas, climatización). Pueden ser opcionales, obligatorios, o aplicarse solos en pistas descubiertas cuando ya ha anochecido."
    >
      <div className="space-y-4">
        {!canWrite && <Banner tone="info">Puedes ver los extras, pero tu rol no permite cambiarlos.</Banner>}

        {query.isLoading ? (
          <Skeleton variant="table" rows={3} />
        ) : query.isError ? (
          <ErrorState message="No se pudieron cargar los extras." onRetry={() => void query.refetch()} />
        ) : extras.length === 0 ? (
          <Card>
            <EmptyState
              kind="first-use"
              icon={Sparkles}
              title="Sin extras todavía"
              description={canWrite ? "Añade el primero con el botón «Nuevo extra»." : undefined}
              action={
                canWrite ? (
                  <Button iconStart={Plus} onClick={() => open("new", EMPTY_FORM)}>
                    Nuevo extra
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <Table
            label="Extras del club"
            title={`${extras.length} extra${extras.length === 1 ? "" : "s"} configurado${extras.length === 1 ? "" : "s"}`}
            actions={
              canWrite ? (
                <Button variant="secondary" size="sm" iconStart={Plus} onClick={() => open("new", EMPTY_FORM)}>
                  Nuevo extra
                </Button>
              ) : undefined
            }
          >
            <Table.Head>
              <Table.Col primary>Extra</Table.Col>
              <Table.Col numeric>Precio</Table.Col>
              <Table.Col>Descripción</Table.Col>
              {canWrite && <Table.Col actions>Acciones</Table.Col>}
            </Table.Head>
            {extras.map((x) => (
              <Table.Row key={x.id}>
                <Table.Cell>
                  <span className="font-medium">{x.name}</span>
                  {x.mandatory && (
                    <>
                      {" "}
                      <StatusChip tone="primary" icon={null}>
                        Obligatorio
                      </StatusChip>
                    </>
                  )}
                  {x.autoApplyAfterSunset && (
                    <>
                      {" "}
                      <StatusChip tone="warning" icon={null}>
                        Al anochecer
                      </StatusChip>
                    </>
                  )}
                  {!x.active && (
                    <>
                      {" "}
                      <StatusChip tone="neutral" icon={null}>
                        Inactivo
                      </StatusChip>
                    </>
                  )}
                </Table.Cell>
                <Table.Cell>{formatCents(x.priceCents)}</Table.Cell>
                <Table.Cell>
                  <span className="text-muted-foreground">{x.description ?? "—"}</span>
                </Table.Cell>
                {canWrite && (
                  <Table.Cell>
                    <IconButton label={`Editar ${x.name}`} icon={Pencil} size="sm" onClick={() => open(x.id, formOf(x))} />
                    {x.active && (
                      <IconButton
                        label={`Desactivar ${x.name}`}
                        icon={Ban}
                        size="sm"
                        disabled={deactivate.isPending}
                        onClick={() => deactivate.mutate(x.id)}
                      />
                    )}
                  </Table.Cell>
                )}
              </Table.Row>
            ))}
          </Table>
        )}
      </div>

      {canWrite && editing && (
        <Modal
          open
          onOpenChange={(next) => {
            if (!next) setEditing(null);
          }}
          title={editing === "new" ? "Nuevo extra" : "Editar extra"}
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
                <Button type="submit" form="extra-form" size="md" loading={save.isPending} loadingLabel="Guardando…">
                  Guardar
                </Button>
              }
            />
          }
        >
          <form id="extra-form" noValidate className="space-y-4" onSubmit={onSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" id="extra-nombre" error={nameError}>
                <Input
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setNameError(undefined);
                  }}
                  placeholder="Luz, Palas, Climatización…"
                  autoComplete="off"
                />
              </Field>
              <Field label="Precio (€)" id="extra-precio" error={priceError}>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  inputMode="decimal"
                  value={form.priceEur}
                  onChange={(e) => {
                    setForm({ ...form, priceEur: e.target.value });
                    setPriceError(undefined);
                  }}
                />
              </Field>
            </div>
            <Field label="Descripción" optional>
              <Input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Iluminación de la pista"
                autoComplete="off"
              />
            </Field>
            <div className="space-y-1">
              <Checkbox
                label="Obligatorio"
                checked={form.mandatory}
                onCheckedChange={(mandatory) => setForm({ ...form, mandatory })}
              />
              <Checkbox
                label="Añadir solo al anochecer (solo pistas descubiertas)"
                checked={form.autoApplyAfterSunset}
                onCheckedChange={(autoApplyAfterSunset) => setForm({ ...form, autoApplyAfterSunset })}
              />
              {editing !== "new" && (
                <Checkbox label="Activo" checked={form.active} onCheckedChange={(active) => setForm({ ...form, active })} />
              )}
            </div>
          </form>
        </Modal>
      )}
    </SettingsPage>
  );
}
