"use client";

/**
 * Los tramos horarios de un día y los días de juego de una liga, en el tema A
 * (R3 E4). Controlados: los usan el asistente de «Nuevo torneo» / «Nueva
 * liga», «Editar» y sus ventanas de jornadas. Las reglas (que no se solapen,
 * que el inicio sea anterior al fin) son las de `lib/utils/schedule-windows` y
 * `lib/utils/league-days`, las mismas de la pantalla de hoy.
 */

import { Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WEEKDAYS, sortLeagueDays, weekdayLabel, type LeagueDayForm } from "@/lib/utils/league-days";
import { nextFreeBlock, type TimeBlock } from "@/lib/utils/schedule-windows";

/** El nombre de lo que se reparte en un día: «tramo» en un torneo y «franja» en una liga. */
export type BlockNoun = "tramo" | "franja";

/** «del tramo» / «de la franja»: con su artículo, para los nombres accesibles. */
const OF_NOUN: Record<BlockNoun, string> = { tramo: "del tramo", franja: "de la franja" };
const THE_NOUN: Record<BlockNoun, string> = { tramo: "el tramo", franja: "la franja" };

/**
 * Los tramos de un día: inicio y fin de cada uno, «Añadir» y quitar (si queda
 * más de uno). `context` dice de qué día son («lunes», «sáb 12»): va en el
 * nombre de cada campo para los lectores de pantalla. `errors[i]` es el
 * mensaje del tramo i.
 */
export function TimeBlockRows({
  blocks, onChange, context, noun = "tramo", errors = [], disabled,
}: {
  blocks:    readonly TimeBlock[];
  onChange:  (next: TimeBlock[]) => void;
  context:   string;
  noun?:     BlockNoun;
  errors?:   readonly (string | undefined)[];
  disabled?: boolean;
}) {
  const free = nextFreeBlock(blocks);
  const set = (index: number, patch: Partial<TimeBlock>) =>
    onChange(blocks.map((b, i) => (i === index ? { ...b, ...patch } : b)));

  return (
    <div className="space-y-3">
      {blocks.map((block, index) => (
        <div key={index} className="space-y-1">
          <div className="flex items-end gap-2">
            <Field label={<>Inicio{" "}<span className="sr-only">{OF_NOUN[noun]} {index + 1} del {context}</span></>} className="min-w-0 flex-1">
              <Input
                type="time"
                value={block.start}
                disabled={disabled}
                aria-invalid={errors[index] ? true : undefined}
                onChange={(e) => set(index, { start: e.target.value })}
              />
            </Field>
            <Field label={<>Fin{" "}<span className="sr-only">{OF_NOUN[noun]} {index + 1} del {context}</span></>} className="min-w-0 flex-1">
              <Input
                type="time"
                value={block.end}
                disabled={disabled}
                aria-invalid={errors[index] ? true : undefined}
                onChange={(e) => set(index, { end: e.target.value })}
              />
            </Field>
            {blocks.length > 1 && (
              <IconButton
                label={`Quitar ${THE_NOUN[noun]} ${index + 1} del ${context}`}
                icon={Trash2}
                variant="ghost"
                disabled={disabled}
                className="mb-[1.375rem]"
                onClick={() => onChange(blocks.filter((_, i) => i !== index))}
              />
            )}
          </div>
          {errors[index] && <p role="alert" className="text-sm text-danger">{errors[index]}</p>}
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          iconStart={Plus}
          disabled={disabled || !free}
          onClick={() => free && onChange([...blocks, free])}
        >
          Añadir {noun}
        </Button>
        {!free && <p className="mt-1 text-xs text-muted-foreground">No queda hueco libre en el día.</p>}
      </div>
    </div>
  );
}

/** Cuántas franjas puede marcar cada pareja como «no puedo» en un día (0 = automático). */
export function UnavailableSlotsField({
  label = "Franjas \"no puedo\" por pareja", value, onChange, hint = "0 = automático · 1 franja = 30 min", disabled, className,
}: {
  label?:    string;
  value:     number;
  onChange:  (value: number) => void;
  hint?:     string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Field label={label} hint={hint} className={className}>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        placeholder="Auto"
        disabled={disabled}
        value={value || ""}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
    </Field>
  );
}

/**
 * Los días de juego de una liga: se eligen los días de la semana en que se
 * juega y, para cada uno, sus franjas horarias. No hay una jornada por fecha
 * (como en un torneo): las jornadas de la liga salen del sorteo y cada una
 * cae en una semana.
 */
export function LeagueDaysFields({
  days, onChange, newDayBlock, disabled,
}: {
  days:        LeagueDayForm[];
  onChange:    (days: LeagueDayForm[]) => void;
  /** La franja de un día recién elegido (la de apertura del club), al elegirlo. */
  newDayBlock: () => TimeBlock;
  disabled?:   boolean;
}) {
  const chosen = new Set(days.map((d) => d.weekday));

  const toggle = (weekday: number, on: boolean) => {
    if (!on) {
      onChange(days.filter((d) => d.weekday !== weekday));
      return;
    }
    onChange(sortLeagueDays([...days, { weekday, blocks: [newDayBlock()], maxUnavailableSlots: 0 }]));
  };

  const update = (weekday: number, patch: Partial<LeagueDayForm>) =>
    onChange(days.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-foreground">Días de la semana</legend>
        <div className="flex flex-wrap gap-x-5">
          {WEEKDAYS.map(({ value, label }) => (
            <Checkbox
              key={value}
              label={label}
              checked={chosen.has(value)}
              disabled={disabled}
              onCheckedChange={(on) => toggle(value, on)}
            />
          ))}
        </div>
        {days.length === 0 && <p className="text-xs text-muted-foreground">Elige al menos un día de la semana.</p>}
      </fieldset>

      {days.map((day) => {
        const label = weekdayLabel(day.weekday);
        return (
          <section key={day.weekday} aria-label={label} className="space-y-4 rounded-lg border border-border bg-surface-muted p-4">
            <h3 className="text-sm font-semibold text-foreground">{label}</h3>
            <TimeBlockRows
              blocks={day.blocks}
              noun="franja"
              context={label.toLowerCase()}
              disabled={disabled}
              onChange={(blocks) => update(day.weekday, { blocks })}
            />
            <UnavailableSlotsField
              label={`Franjas "no puedo" por pareja (${label.toLowerCase()})`}
              value={day.maxUnavailableSlots}
              disabled={disabled}
              onChange={(maxUnavailableSlots) => update(day.weekday, { maxUnavailableSlots })}
              className="max-w-xs"
            />
          </section>
        );
      })}
    </div>
  );
}
