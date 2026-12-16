"use client";

import { useId } from "react";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DAY_TYPE_OPTIONS, type ScheduleData } from "@/lib/tournament-form";
import type { LeagueDayForm } from "@/lib/utils/league-days";
import type { TimeBlock } from "@/lib/utils/schedule-windows";
import { capitalizeFirst, formatDayKey } from "@/lib/utils/time-zone";
import { FormSection } from "./tournament-form-fields";
import { LeagueDaysFields, TimeBlockRows, UnavailableSlotsField } from "./schedule-fields";

/** Un número de franjas escrito: entero y sin negativos (un decimal no vale para el back). */
const wholeNumber = (value: number) => Math.max(0, Math.trunc(value) || 0);

/** El tope de franjas «no puedo» que puede marcar cada pareja en todo el torneo o liga. */
function TotalUnavailableField({ form, hint }: { form: UseFormReturn<ScheduleData>; hint: string }) {
  const total = useWatch({ control: form.control, name: "maxUnavailableTotalHours" });
  return (
    <Field label={'Máximo de franjas "no puedo" por pareja, en total'} hint={hint} className="max-w-xs">
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        placeholder="0"
        value={total || ""}
        onChange={(e) =>
          form.setValue("maxUnavailableTotalHours", wholeNumber(Number(e.target.value)), { shouldDirty: true })
        }
      />
    </Field>
  );
}

function DayBlock({ form, index }: { form: UseFormReturn<ScheduleData>; index: number }) {
  const headingId = useId();
  const { errors } = useFormState({ control: form.control });
  const day = useWatch({ control: form.control, name: `days.${index}` });
  if (!day) return null;

  const title = capitalizeFirst(formatDayKey(day.date, { weekday: "long", day: "numeric", month: "long" }));
  // En el nombre de cada campo, para distinguir los de una jornada de los de otra
  const context = formatDayKey(day.date, { weekday: "short", day: "numeric" });
  const blockErrors = errors.days?.[index]?.blocks;

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-surface-muted p-4"
    >
      <h4 id={headingId} className="text-sm font-semibold text-foreground">
        {title}
      </h4>

      <Field label={`Tipo de jornada (${context})`}>
        <Select
          name={`days.${index}.type`}
          value={day.type}
          onChange={(e) =>
            form.setValue(`days.${index}.type`, e.target.value as ScheduleData["days"][number]["type"], {
              shouldDirty: true,
            })
          }
          options={DAY_TYPE_OPTIONS}
        />
      </Field>

      <Checkbox
        label={
          <>
            Día de finales <span className="text-muted-foreground">(asistencia obligatoria)</span>
          </>
        }
        checked={day.isFinal ?? false}
        onCheckedChange={(isFinal) => form.setValue(`days.${index}.isFinal`, isFinal, { shouldDirty: true })}
      />
      {!day.isFinal && (
        <UnavailableSlotsField
          label={`Franjas "no puedo" por pareja (${context})`}
          value={day.maxUnavailableSlots}
          onChange={(value) =>
            form.setValue(`days.${index}.maxUnavailableSlots`, wholeNumber(value), { shouldDirty: true })
          }
          className="max-w-xs"
        />
      )}

      <TimeBlockRows
        blocks={day.blocks}
        context={context}
        // Tras un «Siguiente» con fallos, se revalida para que se vayan al corregirlos
        onChange={(blocks: TimeBlock[]) =>
          form.setValue(`days.${index}.blocks`, blocks, { shouldDirty: true, shouldValidate: !!errors.days })
        }
        errors={day.blocks.map((_, b) => blockErrors?.[b]?.start?.message ?? blockErrors?.[b]?.end?.message)}
      />
    </div>
  );
}

/**
 * Paso 4 de un torneo, «Horarios»: una jornada por cada día entre el inicio y
 * el fin, con su tipo, si es de finales, las franjas «no puedo» por pareja y
 * los tramos horarios. Las jornadas las genera el asistente al llegar aquí.
 */
export function WizardTournamentDaysStep({ form }: { form: UseFormReturn<ScheduleData> }) {
  const days = useWatch({ control: form.control, name: "days" });
  const { errors } = useFormState({ control: form.control });

  return (
    <FormSection title="Horarios por jornada" hint="Configura los tramos horarios de cada día.">
      <div className="space-y-4">
        {(days ?? []).map((day, index) => (
          <DayBlock key={day.date} form={form} index={index} />
        ))}
      </div>
      <TotalUnavailableField form={form} hint="0 = sin límite · suma de todas las jornadas" />
      {/* Junto a «Siguiente»: el tramo con el error puede quedar lejos en la lista */}
      {errors.days && (
        <Banner tone="danger">
          Hay tramos que corregir: revisa el aviso de cada jornada.
        </Banner>
      )}
    </FormSection>
  );
}

/**
 * Paso 4 de una liga, «Días de juego»: los días de la semana en que se juega y
 * sus franjas. No hay una jornada por fecha: las jornadas de la liga salen del
 * sorteo y cada una cae en una semana.
 */
export function WizardLeagueDaysStep({
  form, days, onChange, newDayBlock, error,
}: {
  form: UseFormReturn<ScheduleData>;
  days: LeagueDayForm[];
  onChange: (days: LeagueDayForm[]) => void;
  /** La franja de un día recién elegido (la de apertura del club). */
  newDayBlock: () => TimeBlock;
  /** Lo que impide seguir, tras pulsar «Siguiente». */
  error: string | null;
}) {
  return (
    <FormSection
      title="Días de juego"
      hint="Elige los días de la semana en que se juega la liga y a qué horas. Cada jornada del calendario cae en una semana."
    >
      <LeagueDaysFields days={days} onChange={onChange} newDayBlock={newDayBlock} />
      {error && (
        // El foco de «Siguiente» con fallos viene aquí: es lo que impide seguir
        <p role="alert" tabIndex={-1} data-wizard-error className="text-sm text-danger outline-none">
          {error}
        </p>
      )}
      <TotalUnavailableField form={form} hint="0 = sin límite · suma de todos los días" />
    </FormSection>
  );
}
