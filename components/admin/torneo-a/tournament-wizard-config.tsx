"use client";

import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DEFAULT_SCORING_FORMAT, SCORING_FORMAT_OPTIONS, typicalDurationText } from "@/lib/scoring-format";
import type { ConfigData } from "@/lib/tournament-form";
import { timeZoneLabel, timeZoneOptions, tournamentTimeZone } from "@/lib/utils/time-zone";
import { WIZARD_FORMAT_OPTIONS, matchDurationOptions } from "@/lib/utils/tournament-options";
import type { ScoringFormat } from "@/types";
import {
  FormSection,
  OptionCheckbox,
  TierChoice,
  TournamentVisibilityFields,
  type TournamentVisibility,
} from "./tournament-form-fields";
import { useFieldChange } from "./tournament-wizard-shared";

const SCORING_SYSTEM_OPTIONS = [
  { value: "AMT+ELO+SPA", label: "Puntos AMT + ELO + SPA" },
  { value: "AMT",         label: "Solo Puntos AMT" },
  { value: "ELO",         label: "Solo ELO" },
];

/**
 * Paso 3 del asistente, «Configuración»: el nivel en el circuito AMT, el
 * formato y la puntuación, la logística (duración, zona, cierre de
 * inscripciones) y lo que ven los jugadores. Una liga siempre es grupos + fase
 * final: no tiene formato que elegir.
 */
export function WizardConfigStep({ form, league }: { form: UseFormReturn<ConfigData>; league: boolean }) {
  const values = useWatch({ control: form.control });
  const { errors } = useFormState({ control: form.control });
  const change = useFieldChange(form);

  const of = league ? "de la liga" : "del torneo";
  const zone = values.timezone ?? tournamentTimeZone(null);
  const scoringFormat: ScoringFormat = values.scoringFormat ?? DEFAULT_SCORING_FORMAT;

  /** Los campos de «Lo que ven los jugadores». */
  const setVisibility = (patch: Partial<TournamentVisibility>) => {
    if (patch.participantsVisibility !== undefined) change("participantsVisibility", patch.participantsVisibility);
    if (patch.showClubInsteadOfCourt !== undefined) change("showClubInsteadOfCourt", patch.showClubInsteadOfCourt);
    if ("hideFromAppAfterDays" in patch) change("hideFromAppAfterDays", patch.hideFromAppAfterDays ?? null);
  };

  return (
    <div className="space-y-5">
      <FormSection title={`Formato ${of}`} hint="Nivel, formato, puntuación y cómo se juega cada partido.">
        <TierChoice value={values.tier ?? "BRONZE"} onChange={(tier) => change("tier", tier)} />
        <div className="grid gap-4 sm:grid-cols-2">
          {!league && (
            <Field label="Formato" error={errors.format?.message}>
              <Select
                name="format"
                value={values.format ?? ""}
                onChange={(e) => change("format", e.target.value)}
                options={WIZARD_FORMAT_OPTIONS}
              />
            </Field>
          )}
          <Field label="Sistema de puntuación" error={errors.scoringSystem?.message}>
            <Select
              name="scoringSystem"
              value={values.scoringSystem ?? ""}
              onChange={(e) => change("scoringSystem", e.target.value)}
              options={SCORING_SYSTEM_OPTIONS}
            />
          </Field>
        </div>
        <Field
          label="Formato de partido"
          error={errors.scoringFormat?.message}
          hint={`${typicalDurationText(scoringFormat)}. La «Duración por partido» de más abajo no cambia sola: ajústala tú si hace falta. Vale para todas las categorías; luego se puede cambiar en cada una, o en cada fase, desde la ficha ${of}.`}
        >
          <Select
            name="scoringFormat"
            value={scoringFormat}
            onChange={(e) => change("scoringFormat", e.target.value as ScoringFormat)}
            options={SCORING_FORMAT_OPTIONS}
          />
        </Field>
        <OptionCheckbox
          title="Usar cabezas de serie en el cuadro"
          help="Las parejas se reparten en los grupos y el cuadro según su ranking SPA. Sin marcar, el sorteo es aleatorio."
          checked={values.useSeeding ?? false}
          onCheckedChange={(checked) => change("useSeeding", checked)}
        />
      </FormSection>

      <FormSection title="Logística" hint="Duración, zona horaria y cierre de inscripciones.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Duración por partido" error={errors.matchDuration?.message}>
            <Select
              name="matchDuration"
              value={String(values.matchDuration ?? 60)}
              onChange={(e) => change("matchDuration", Number(e.target.value))}
              options={matchDurationOptions(values.matchDuration)}
            />
          </Field>
          <Field
            label="Zona horaria"
            hint={`La de su club, salvo que la cambies. Las horas ${of} (jornadas, partidos y cierre) van en esta zona.`}
            error={errors.timezone?.message}
          >
            <Select
              name="timezone"
              value={zone}
              onChange={(e) => change("timezone", e.target.value)}
              options={timeZoneOptions(zone)}
            />
          </Field>
          <Field
            label="Cierre de inscripciones"
            hint={`Hora ${of} (${timeZoneLabel(zone)})`}
            error={errors.registrationDeadline?.message}
          >
            <Input type="datetime-local" {...form.register("registrationDeadline")} />
          </Field>
        </div>
        <OptionCheckbox
          title={`${league ? "La liga" : "El torneo"} incluye camisetas`}
          help="Los jugadores indican su talla al inscribirse."
          checked={values.hasShirts ?? false}
          onCheckedChange={(checked) => change("hasShirts", checked)}
        />
        <OptionCheckbox
          title="Exigir el pago para confirmar"
          help="Ninguna pareja pasa a confirmada hasta que se cobre a cada uno de sus jugadores (el cobro se apunta a mano en Inscripciones)."
          checked={values.requirePaymentToConfirm ?? false}
          onCheckedChange={(checked) => change("requirePaymentToConfirm", checked)}
        />
      </FormSection>

      <FormSection title="Lo que ven los jugadores" hint="La lista de inscritos, la pista y el listado de la app.">
        <TournamentVisibilityFields
          value={{
            participantsVisibility: values.participantsVisibility ?? "PUBLIC",
            showClubInsteadOfCourt: values.showClubInsteadOfCourt ?? false,
            hideFromAppAfterDays: values.hideFromAppAfterDays ?? null,
          }}
          onChange={setVisibility}
          hideFromAppError={errors.hideFromAppAfterDays?.message}
        />
      </FormSection>
    </div>
  );
}
