"use client";

/**
 * «Editar jornadas» de un torneo en el diseño nuevo (R3 E4), desde «Editar».
 * Solo durante el montaje (el back lo impide con el torneo empezado). Reemplaza
 * todas las jornadas: cada una con su fecha, su tipo, si es de finales, las
 * franjas «no puedo» de cada pareja y uno o varios tramos horarios. La misma
 * petición (`updateSchedule`) y las mismas reglas (`scheduleDaysIssue`) que la
 * ventana de hoy (`components/admin/schedule-editor-dialog.tsx`).
 */

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { scheduleDaysIssue, slotsToBlocks, type ScheduleEditorDay } from "@/components/admin/schedule-editor-dialog";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { DAY_TYPE_OPTIONS } from "@/lib/tournament-form";
import type { TimeBlock } from "@/lib/utils/schedule-windows";
import { dateOnlyKey } from "@/lib/utils/time-zone";
import { TimeBlockRows, UnavailableSlotsField } from "./schedule-fields";

interface DayForm {
  /** «AAAA-MM-DD», o vacío mientras no se elige. */
  date: string;
  type: string;
  isFinal: boolean;
  maxUnavailableSlots: number;
  blocks: TimeBlock[];
}

const TYPE_OPTIONS = DAY_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

const newDay = (): DayForm => ({
  date: "",
  type: "AMBOS",
  isFinal: false,
  maxUnavailableSlots: 0,
  blocks: [{ start: "09:00", end: "11:00" }],
});

/** Las jornadas guardadas, para editarlas; sin ninguna, una vacía. */
function daysFrom(initialDays: readonly ScheduleEditorDay[]): DayForm[] {
  if (initialDays.length === 0) return [newDay()];
  return initialDays.map((d) => ({
    // El día de la jornada guardada: con split("T"), una antigua guardada a la
    // medianoche de España salía el día anterior
    date: dateOnlyKey(d.date),
    type: d.type ?? "AMBOS",
    isFinal: d.isFinal ?? false,
    maxUnavailableSlots: d.maxUnavailableHours ?? 0,
    blocks: slotsToBlocks(d.slots),
  }));
}

export function TournamentDaysDialog({
  open,
  onClose,
  tournamentId,
  initialDays,
  startDate,
  endDate,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  tournamentId: string;
  initialDays: readonly ScheduleEditorDay[];
  /** Inicio y fin del torneo («AAAA-MM-DD»): las jornadas tienen que caer entre los dos. */
  startDate?: string;
  endDate?: string;
  onSaved?: () => void;
}) {
  const baseId = useId();
  const [initial] = useState(() => daysFrom(initialDays));
  const [days, setDays] = useState<DayForm[]>(initial);
  const [saving, setSaving] = useState(false);

  const update = (index: number, patch: Partial<DayForm>) =>
    setDays((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  const removeDay = (index: number) =>
    setDays((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));

  // Lo primero que impide guardar: tramos solapados, jornadas fuera del torneo…
  const error = scheduleDaysIssue(days, { startDate, endDate });
  const dirty = JSON.stringify(days) !== JSON.stringify(initial);

  const submit = async () => {
    if (error || saving) return;
    setSaving(true);
    try {
      await adminService.tournaments.updateSchedule(
        tournamentId,
        days.map((d) => ({
          date: d.date,
          type: d.type,
          isFinal: d.isFinal,
          maxUnavailableSlots: d.maxUnavailableSlots,
          blocks: d.blocks,
        })),
      );
      toast.success("Jornadas y horarios actualizados");
      onSaved?.();
      onClose();
    } catch (e) {
      // El mensaje del back viene en el ApiError
      toast.error(e instanceof Error && e.message ? e.message : "No se pudieron actualizar las jornadas");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Jornadas y horarios"
      description="Define los días y tramos horarios. Solo se puede editar mientras el torneo no haya empezado."
      size="lg"
      busy={saving}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={saving} loadingLabel="Guardando…" disabled={!!error} onClick={() => void submit()}>
              Guardar jornadas
            </Button>
          }
        />
      }
    >
      {days.map((day, index) => {
        const n = index + 1;
        const headingId = `${baseId}-jornada-${index}`;
        return (
          <section
            key={index}
            aria-labelledby={headingId}
            className="space-y-4 rounded-lg border border-border bg-surface-muted p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 id={headingId} className="text-sm font-semibold text-foreground">
                Jornada {n}
              </h3>
              {days.length > 1 && (
                <IconButton
                  label={`Quitar la jornada ${n}`}
                  icon={Trash2}
                  variant="ghost"
                  onClick={() => removeDay(index)}
                />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField
                label="Fecha"
                // La etiqueta se ve igual en cada jornada: el nombre dice de cuál es
                aria-label={`Fecha de la jornada ${n}`}
                value={day.date}
                min={startDate}
                max={endDate}
                onChange={(date) => update(index, { date })}
              />
              <Field
                label={
                  // El espacio, fuera del span: dentro, el nombre accesible lo pierde («Tipode la jornada 1»)
                  <>
                    Tipo <span className="sr-only">de la jornada {n}</span>
                  </>
                }
              >
                <Select value={day.type} onChange={(e) => update(index, { type: e.target.value })} options={TYPE_OPTIONS} />
              </Field>
            </div>
            <TimeBlockRows blocks={day.blocks} context={`día ${n}`} onChange={(blocks) => update(index, { blocks })} />
            <Checkbox
              label={
                <>
                  <span className="block font-medium">
                    Día de finales <span className="sr-only">(jornada {n})</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">Asistencia obligatoria.</span>
                </>
              }
              checked={day.isFinal}
              onCheckedChange={(isFinal) => update(index, { isFinal })}
              className="items-start"
            />
            {!day.isFinal && (
              <UnavailableSlotsField
                label={`Franjas "no puedo" por pareja (jornada ${n})`}
                value={day.maxUnavailableSlots}
                onChange={(maxUnavailableSlots) => update(index, { maxUnavailableSlots })}
                className="max-w-xs"
              />
            )}
          </section>
        );
      })}

      <div>
        <Button type="button" variant="secondary" size="md" iconStart={Plus} onClick={() => setDays((prev) => [...prev, newDay()])}>
          Añadir jornada
        </Button>
      </div>

      {error && (
        <Banner tone="warning" blocking>
          {error}
        </Banner>
      )}
    </Modal>
  );
}
