"use client";

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CATEGORY_GENDER_OPTIONS } from "@/lib/category-gender";
import { LEVELS, type CatData } from "@/lib/tournament-form";
import type { CategoryGender } from "@/types";
import { FormSection } from "./tournament-form-fields";

export type WizardCategory = CatData["categories"][number];

/** Una categoría nueva: masculina de 4.ª, con las plazas y el precio de partida (los del club, si han llegado). */
export function emptyCategory(totalSpots: number, price: number): WizardCategory {
  return {
    gender: "M",
    level: "4a",
    totalSpots,
    price,
    prizeChampion: "",
    prizeRunnerUp: "",
    prizeConsolation: "",
    hasConsolation: false,
  };
}

function CategoryBlock({
  form, index, canRemove, onRemove,
}: {
  form: UseFormReturn<CatData>;
  index: number;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const headingId = useId();
  const { errors, isSubmitted } = useFormState({ control: form.control });
  const row = useWatch({ control: form.control, name: `categories.${index}` });
  const rowErrors = errors.categories?.[index];
  const options = { shouldDirty: true, shouldValidate: isSubmitted };

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-surface-muted p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 id={headingId} className="text-sm font-semibold text-foreground">
          Categoría {index + 1}
        </h4>
        <IconButton
          label={`Quitar categoría ${index + 1}`}
          icon={Trash2}
          disabled={!canRemove}
          onClick={onRemove}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Género">
          <Select
            value={row?.gender ?? "M"}
            onChange={(e) => form.setValue(`categories.${index}.gender`, e.target.value as CategoryGender, options)}
            options={CATEGORY_GENDER_OPTIONS}
          />
        </Field>
        <Field label="Nivel">
          <Select
            value={row?.level ?? "4a"}
            onChange={(e) => form.setValue(`categories.${index}.level`, e.target.value, options)}
            options={LEVELS}
          />
        </Field>
        <Field label="Plazas (parejas)" error={rowErrors?.totalSpots?.message}>
          <Input
            type="number"
            inputMode="numeric"
            min={4}
            max={128}
            step={1}
            {...form.register(`categories.${index}.totalSpots`, { valueAsNumber: true })}
          />
        </Field>
        <Field label="Precio por pareja (€)" error={rowErrors?.price?.message}>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            {...form.register(`categories.${index}.price`, { valueAsNumber: true })}
          />
        </Field>
      </div>

      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-1.5 text-sm font-medium text-foreground">
          Premios <span className="font-normal text-muted-foreground">(opcional)</span>
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Campeón">
            <Input {...form.register(`categories.${index}.prizeChampion`)} placeholder="Ej: Pala Head + 300€" />
          </Field>
          <Field label="Subcampeón">
            <Input {...form.register(`categories.${index}.prizeRunnerUp`)} placeholder="Ej: 150€" />
          </Field>
        </div>
        <Checkbox
          label="Hay premio de consolación"
          checked={!!row?.hasConsolation}
          onCheckedChange={(checked) => form.setValue(`categories.${index}.hasConsolation`, checked, options)}
        />
        {row?.hasConsolation && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Consolación">
              <Input {...form.register(`categories.${index}.prizeConsolation`)} placeholder="Ej: Material deportivo" />
            </Field>
          </div>
        )}
      </fieldset>
    </div>
  );
}

/**
 * Paso 2 del asistente, «Categorías»: género, nivel, plazas, precio y premios
 * de cada una. Quitar una con premios escritos pide confirmar. `newCategory`
 * da la de partida (con las plazas y el precio del club).
 */
export function WizardCategoriesStep({
  form, league, newCategory,
}: {
  form: UseFormReturn<CatData>;
  league: boolean;
  newCategory: () => WizardCategory;
}) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "categories" });
  const { errors } = useFormState({ control: form.control });
  // La categoría con premios que se va a quitar, a la espera de confirmar
  const [removing, setRemoving] = useState<number | null>(null);

  // Solo se pide confirmar si la categoría tiene algo que perder (los premios)
  const tryRemove = (index: number) => {
    const cat = form.getValues().categories[index];
    const hasPrizes = !!(cat?.prizeChampion || cat?.prizeRunnerUp || cat?.prizeConsolation);
    if (hasPrizes) setRemoving(index);
    else remove(index);
  };

  return (
    <>
      <FormSection
        title={league ? "Niveles de la liga (categorías)" : "Categorías del torneo"}
        hint="Define las categorías y las plazas disponibles."
      >
        {errors.categories?.root && (
          <p role="alert" className="text-sm text-danger">
            {errors.categories.root.message}
          </p>
        )}
        <div className="space-y-4">
          {fields.map((field, index) => (
            <CategoryBlock
              key={field.id}
              form={form}
              index={index}
              canRemove={fields.length > 1}
              onRemove={() => tryRemove(index)}
            />
          ))}
        </div>
        <div>
          <Button type="button" variant="secondary" iconStart={Plus} onClick={() => append(newCategory())}>
            Añadir categoría
          </Button>
        </div>
      </FormSection>

      <ConfirmModal
        open={removing !== null}
        title="Eliminar categoría"
        description="Se perderán los premios configurados para esta categoría."
        confirmLabel="Sí, eliminar"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing !== null) remove(removing);
          setRemoving(null);
        }}
      />
    </>
  );
}
