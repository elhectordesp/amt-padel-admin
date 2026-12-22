"use client";

import { TriangleAlert } from "lucide-react";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { InfoData } from "@/lib/tournament-form";
import { isBeforeToday, zonedToDate } from "@/lib/utils/time-zone";
import { TOURNAMENT_DESCRIPTION_MAX, TOURNAMENT_RULES_MAX } from "@/lib/utils/tournament-options";
import type { Club } from "@/types";
import {
  FormDateField,
  FormSection,
  PlainTextField,
  TournamentBannerField,
} from "./tournament-form-fields";
import { useFieldChange } from "./tournament-wizard-shared";

/** De dónde sale el club del torneo: AMT lo elige; el equipo de un club crea siempre en el suyo. */
export interface WizardClubs {
  isClubUser: boolean;
  /** El club de quien crea (solo el equipo de un club). */
  myClub: Club | undefined;
  /** Todos los clubes (solo AMT). */
  clubs: readonly Club[];
  /** No se pudo cargar el club o la lista: se dice, con «Reintentar». */
  loadFailed: boolean;
  onRetry: () => void;
}

function ClubField({
  source, value, onChange, error,
}: {
  source: WizardClubs;
  value: string;
  onChange: (clubId: string) => void;
  error?: string;
}) {
  if (source.loadFailed) {
    return (
      <Banner
        tone="danger"
        className="sm:col-span-2"
        action={
          <Button type="button" variant="secondary" size="sm" onClick={source.onRetry}>
            Reintentar
          </Button>
        }
      >
        {source.isClubUser ? "No se pudo cargar el club." : "No se pudieron cargar los clubes."}
      </Banner>
    );
  }
  if (source.isClubUser) {
    // Solo lectura: el del club crea siempre en el suyo (el back lo fuerza igualmente)
    return (
      <Field label="Club">
        <Input readOnly value={source.myClub ? `${source.myClub.name} — ${source.myClub.city}` : "Cargando…"} />
      </Field>
    );
  }
  return (
    <Field label="Club" error={error}>
      <Select
        name="clubId"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Selecciona un club…"
        options={source.clubs.map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` }))}
      />
    </Field>
  );
}

/**
 * Paso 1 del asistente, «Información básica»: el nombre, el club, las fechas
 * (en una liga, también el fin de la fase de grupos), el banner y los textos.
 * `timeZone` es la del club elegido: con ella se dice si el inicio ya pasó.
 */
export function WizardInfoStep({
  form, league, clubs, timeZone,
}: {
  form: UseFormReturn<InfoData>;
  league: boolean;
  clubs: WizardClubs;
  timeZone: string;
}) {
  const values = useWatch({ control: form.control });
  const { errors } = useFormState({ control: form.control });
  const change = useFieldChange(form);

  const startDate = values.startDate ?? "";
  const start = startDate ? zonedToDate(startDate, timeZone) : null;
  const startInThePast = !!start && isBeforeToday(start, timeZone);
  const noun = league ? "la liga" : "el torneo";

  return (
    <FormSection title="Información básica" hint={`Datos generales ${league ? "de la liga" : "del torneo"}.`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Nombre ${league ? "de la liga" : "del torneo"}`} error={errors.name?.message}>
          <Input {...form.register("name")} placeholder={league ? "LIGA DE INVIERNO" : "AMT GOLD MADRID"} autoComplete="off" />
        </Field>
        <ClubField
          source={clubs}
          value={values.clubId ?? ""}
          onChange={(clubId) => change("clubId", clubId)}
          error={errors.clubId?.message}
        />
        <Field label="Premio (descripción)" optional error={errors.prize?.message}>
          <Input {...form.register("prize")} placeholder="5.000 € + trofeo" />
        </Field>
        <div>
          <FormDateField
            label="Fecha de inicio"
            name="startDate"
            value={startDate}
            // Los errores del fin y del fin de grupos dependen del inicio
            onChange={(v) => change("startDate", v, ["endDate", "groupsEndDate"])}
            error={errors.startDate?.message}
          />
          {startInThePast && (
            <p className="mt-1.5 flex items-start gap-1.5 text-sm text-foreground">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              La fecha de inicio es anterior a hoy.
            </p>
          )}
        </div>
        <FormDateField
          label={league ? "Fin de la liga" : "Fecha de fin"}
          name="endDate"
          value={values.endDate ?? ""}
          hint={league ? "El día del último partido del cuadro final." : undefined}
          onChange={(v) => change("endDate", v, ["groupsEndDate"])}
          error={errors.endDate?.message}
        />
        {league && (
          <FormDateField
            label="Fin de la fase de grupos"
            name="groupsEndDate"
            value={values.groupsEndDate ?? ""}
            hint="Hasta aquí se juegan los grupos; después, el cuadro final."
            onChange={(v) => change("groupsEndDate", v)}
            error={errors.groupsEndDate?.message}
          />
        )}
      </div>
      <TournamentBannerField value={values.imageUrl ?? ""} onChange={(url) => change("imageUrl", url)} />
      <PlainTextField
        label={`Sobre ${noun}`}
        name="description"
        value={values.description ?? ""}
        onChange={(v) => change("description", v)}
        max={TOURNAMENT_DESCRIPTION_MAX}
        placeholder={
          league
            ? "Qué es la liga, a quién va dirigida, cómo se juega…"
            : "Qué es el torneo, a quién va dirigido, qué incluye…"
        }
        hint="Se enseña tal cual, con sus saltos de línea, en el visor público."
        error={errors.description?.message}
      />
      <PlainTextField
        label="Normas"
        name="rules"
        value={values.rules ?? ""}
        onChange={(v) => change("rules", v)}
        max={TOURNAMENT_RULES_MAX}
        rows={6}
        placeholder="Puntualidad, bolas, material, qué pasa si no se presenta una pareja…"
        hint="Se enseñan como la descripción."
        error={errors.rules?.message}
      />
    </FormSection>
  );
}
