"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { adminService } from "@/lib/services/admin";
import { invalidateSchool, schoolQK, schoolService } from "@/lib/services/school";
import { toast } from "@/lib/toast";
import {
  ACTIVITY_LABEL,
  SCHOOL_MAX_SLOTS,
  WEEKDAYS,
  checkGroupForm,
  emptyGroupForm,
  generateSummaryText,
  groupFormOf,
  newSlotForm,
  scheduleChanged,
  type GroupFormValues,
  type SlotFormValues,
} from "@/lib/utils/school";
import type { GenerateSessionsResult, SchoolActivity, SchoolGroupDetail } from "@/types/school";

const ACTIVITIES = Object.keys(ACTIVITY_LABEL) as SchoolActivity[];

/**
 * Alta y edición de un grupo de la escuela en A (R4 E1): nombre, nivel, entrenador
 * (del equipo con rol de entrenador), actividad, plazas, cuota mensual, temporada y
 * horario semanal con la pista preferida de cada franja. Al guardar puede generar
 * (o regenerar) las clases de la temporada: el sistema reserva la pista de cada
 * una. Las reglas son las de `checkGroupForm` (las mismas que el back, que manda).
 *
 * Es una hoja (panel a la derecha; hoja inferior en el móvil): **montarla es
 * abrirla**. Con `group`, edita; sin él, crea. Si el grupo se guarda pero las
 * clases no se pueden generar, el aviso lo dice sin perder el grupo.
 */
export function GroupSheet({
  clubId,
  group,
  onClose,
  onSaved,
}: {
  clubId: string;
  /** El grupo que se edita; sin él, uno nuevo. */
  group?: SchoolGroupDetail | null;
  onClose: () => void;
  onSaved: (groupId: string) => void;
}) {
  const qc = useQueryClient();
  const editing = !!group;
  const [initial] = useState<GroupFormValues>(() => (group ? groupFormOf(group) : emptyGroupForm()));
  const [form, setForm] = useState<GroupFormValues>(initial);
  const [generate, setGenerate] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const coaches = useQuery({
    queryKey: schoolQK.coaches(clubId),
    queryFn: () => schoolService.coaches.list(clubId),
  });
  const courts = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId),
  });

  const coachOptions = (coaches.data ?? []).map((c) => ({ value: c.staffId, label: c.name }));
  if (group?.coach && !coachOptions.some((o) => o.value === group.coach!.staffId)) {
    coachOptions.push({ value: group.coach.staffId, label: `${group.coach.name} (ya no es entrenador)` });
  }

  const set = (patch: Partial<GroupFormValues>) => {
    setForm((f) => ({ ...f, ...patch }));
    setFormError(null);
  };
  const setSlot = (key: string, patch: Partial<SlotFormValues>) => {
    setForm((f) => ({ ...f, slots: f.slots.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
    setFormError(null);
  };

  const save = useMutation({
    mutationFn: async () => {
      const checked = checkGroupForm(form);
      if (!checked.ok) throw new Error(checked.message);
      const saved = group
        ? await schoolService.groups.update(clubId, group.id, checked.value)
        : await schoolService.groups.create(clubId, checked.value);
      const mustGenerate = generate && (!group || scheduleChanged(group, checked.value));
      let generated: GenerateSessionsResult | null = null;
      let generateError: string | null = null;
      if (mustGenerate) {
        try {
          generated = await schoolService.sessions.generate(clubId, saved.id);
        } catch (err) {
          // El grupo ya está guardado: se avisa de lo que falló sin perder lo hecho
          generateError = schoolErrorText(err);
        }
      }
      return { saved, generated, generateError };
    },
    onSuccess: ({ saved, generated, generateError }) => {
      invalidateSchool(qc, clubId);
      toast.success(editing ? "Grupo guardado" : "Grupo creado");
      if (generated) {
        const text = generateSummaryText(generated);
        if (generated.withoutCourt > 0) toast.warning(text);
        else toast.success(text);
      }
      if (generateError) {
        toast.error(`El grupo se ha guardado, pero no se han podido generar las clases: ${generateError}`);
      }
      onSaved(saved.id);
    },
    onError: (err: unknown) => setFormError(schoolErrorText(err)),
  });

  const submit = () => {
    const checked = checkGroupForm(form);
    if (!checked.ok) {
      setFormError(checked.message);
      return;
    }
    setFormError(null);
    save.mutate();
  };

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={editing ? "Editar grupo" : "Nuevo grupo"}
      description="Con su entrenador, sus plazas y su horario semanal"
      variant="panel"
      size="lg"
      busy={save.isPending}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button loading={save.isPending} loadingLabel="Guardando…" onClick={submit}>
              {editing ? "Guardar grupo" : "Crear grupo"}
            </Button>
          }
        />
      }
    >
      <form
        noValidate
        aria-busy={save.isPending || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-5"
      >
        {formError && <Banner tone="danger">{formError}</Banner>}

        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Field label="Nombre del grupo">
            <Input
              type="text"
              maxLength={80}
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Iniciación martes y jueves"
            />
          </Field>
          <Field label="Nivel" optional>
            <Input
              type="text"
              maxLength={40}
              value={form.level}
              onChange={(e) => set({ level: e.target.value })}
              placeholder="Iniciación, intermedio…"
            />
          </Field>
          <Field
            label="Entrenador"
            hint={
              !coaches.isLoading && coachOptions.length === 0
                ? "Aún no hay nadie con el rol de entrenador en el equipo del club: se asigna desde Equipo."
                : undefined
            }
          >
            <Select
              value={form.coachStaffId}
              onChange={(e) => set({ coachStaffId: e.target.value })}
              options={[{ value: "", label: "Sin entrenador" }, ...coachOptions]}
            />
          </Field>
          <Field label="Actividad">
            <Select
              value={form.activity}
              onChange={(e) => set({ activity: e.target.value as SchoolActivity })}
              options={ACTIVITIES.map((a) => ({ value: a, label: ACTIVITY_LABEL[a] }))}
            />
          </Field>
          <Field label="Plazas">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={40}
              value={form.maxStudents}
              onChange={(e) => set({ maxStudents: e.target.value })}
            />
          </Field>
          <Field label="Cuota mensual por alumno (€)" optional hint="Vacío: el grupo no cobra cuota.">
            <Input
              type="text"
              inputMode="decimal"
              value={form.monthlyFee}
              onChange={(e) => set({ monthlyFee: e.target.value })}
            />
          </Field>
          <DateField label="Inicio de la temporada" value={form.startDate} onChange={(startDate) => set({ startDate })} />
          <DateField label="Fin de la temporada" value={form.endDate} min={form.startDate || undefined} onChange={(endDate) => set({ endDate })} />
        </div>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-semibold text-foreground">Horario semanal</legend>
          {form.slots.map((s, index) => (
            <div
              key={s.key}
              role="group"
              aria-label={`Franja ${index + 1}`}
              className="grid grid-cols-2 items-start gap-x-3 rounded-lg border border-border p-3"
            >
              <Field label="Día">
                <Select
                  value={s.weekday}
                  onChange={(e) => setSlot(s.key, { weekday: e.target.value })}
                  options={WEEKDAYS.map((d) => ({ value: String(d.value), label: d.label }))}
                />
              </Field>
              <Field label="Hora">
                <Input type="time" value={s.startTime} onChange={(e) => setSlot(s.key, { startTime: e.target.value })} />
              </Field>
              <Field label="Duración (min)">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  max={240}
                  step={15}
                  value={s.durationMinutes}
                  onChange={(e) => setSlot(s.key, { durationMinutes: e.target.value })}
                />
              </Field>
              <Field label="Pista preferida">
                <Select
                  value={s.preferredCourtId}
                  onChange={(e) => setSlot(s.key, { preferredCourtId: e.target.value })}
                  options={[
                    { value: "", label: "La primera libre" },
                    ...(courts.data ?? [])
                      .filter((c) => c.active || c.id === s.preferredCourtId)
                      .map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </Field>
              <div className="col-span-2 flex justify-end">
                <IconButton
                  label={`Quitar la franja ${index + 1}`}
                  icon={Trash2}
                  variant="ghost"
                  size="sm"
                  disabled={form.slots.length === 1}
                  onClick={() => {
                    setForm((f) => ({ ...f, slots: f.slots.filter((x) => x.key !== s.key) }));
                    setFormError(null);
                  }}
                />
              </div>
            </div>
          ))}
          <Button
            variant="secondary"
            iconStart={Plus}
            disabled={form.slots.length >= SCHOOL_MAX_SLOTS}
            onClick={() => setForm((f) => ({ ...f, slots: [...f.slots, newSlotForm()] }))}
          >
            Añadir franja
          </Button>
        </fieldset>

        <Field label="Notas" optional>
          <Textarea rows={2} maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>

        <div className="space-y-1">
          <Checkbox
            label={
              editing
                ? "Si cambio el horario o las fechas, regenerar las clases futuras"
                : "Generar ahora las clases de la temporada y reservar sus pistas"
            }
            checked={generate}
            onCheckedChange={setGenerate}
          />
          <p className="pl-[30px] text-xs text-muted-foreground">
            {editing
              ? "Se rehacen las clases futuras sin asistencia. No se tocan las pasadas, las canceladas, las que hayas movido o cambiado de pista a mano ni las que ya tienen asistencia, recuperaciones o solicitudes pendientes."
              : "Se crea una clase por franja y semana hasta el fin de la temporada, saltando los días que el club cierra."}
          </p>
        </div>
      </form>
    </Modal>
  );
}
