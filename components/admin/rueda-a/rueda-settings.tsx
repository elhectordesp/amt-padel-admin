"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Save } from "lucide-react";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { RuedaFranjaClashesDialog } from "@/components/admin/torneo-a/rueda-franja-clashes-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { adminService, invalidateRegistrations, ruedaViewQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import {
  RUEDA_FORMAT_OPTIONS,
  RUEDA_ROUNDS_MODE_OPTIONS,
  RUEDA_SCORING_OPTIONS,
  SCORING_TARGET_MAX,
  SCORING_TARGET_MIN,
  normalizeRuedaRules,
  ruedaAllowsDraw,
  ruedaRankingOptions,
  ruedaScoringNeedsTarget,
} from "@/lib/utils/rueda";
import { ROUND_MINUTES_MAX, ROUND_MINUTES_MIN, ruedaFormRounds, type RuedaForm } from "@/lib/utils/rueda-form";
import { franjaClashesOf, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";
import {
  editableRuedaFields,
  ruedaSettingsChanges,
  ruedaSettingsForm,
  ruedaSettingsIssues,
  type RuedaSettingsField,
  type RuedaSettingsForm,
} from "@/lib/utils/rueda-settings";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { RuedaView, Tournament } from "@/types";

interface Props {
  tournament: Tournament;
  view: RuedaView;
  /** Puede cambiar la rueda. */
  canEdit: boolean;
}

/** Los campos que se guardan con las plazas y el precio de la categoría, no con el torneo. */
const CATEGORY_FIELDS: readonly RuedaSettingsField[] = ["totalSpots", "playerPrice"];

/**
 * Los ajustes de la rueda en A (R3 E5). Antes de empezar se puede cambiar casi
 * todo; empezada, solo lo que admite el back (nombre, descripción, normas,
 * premios, la hora de fin y pasar las rondas a mano): lo demás sale bloqueado,
 * con el motivo. Las plazas y el precio (por jugador; se guarda por pareja, × 2)
 * son de la categoría y se guardan aparte.
 */
export function RuedaSettings({ tournament, view, canEdit }: Props) {
  const timeZone = tournamentTimeZone(tournament);
  const initial = ruedaSettingsForm(tournament, view, timeZone);
  if (!initial) {
    return (
      <Banner tone="warning">Esta rueda no tiene sus reglas guardadas: no se pueden editar sus ajustes.</Banner>
    );
  }
  return <SettingsForm tournament={tournament} view={view} canEdit={canEdit} initial={initial} timeZone={timeZone} />;
}

function SettingsForm({
  tournament,
  view,
  canEdit,
  initial,
  timeZone,
}: Props & { initial: RuedaSettingsForm; timeZone: string }) {
  const qc = useQueryClient();
  const force = useForceConfirm();
  const id = tournament.id;
  const categoryId = tournament.categories[0].id;
  const phase = view.phase;
  const started = phase !== "REGISTRATION";

  const [form, setForm] = useState<RuedaSettingsForm>(initial);
  // Lo guardado: cada parte (torneo, categoría) lo actualiza al guardarse, sin pisar lo que se está escribiendo en la otra
  const [baseline, setBaseline] = useState<RuedaSettingsForm>(initial);
  // Al cambiar el horario, lo que ya ocupa las pistas a esa hora (el 409 lo lista): en un diálogo que no se va solo
  const [clashes, setClashes] = useState<{ message: string; list: FranjaClashes } | null>(null);

  const set = (patch: Partial<RuedaSettingsForm>) => setForm((f) => ({ ...f, ...patch }));
  const editable = editableRuedaFields(phase, baseline.roundsMode);
  const can = (field: RuedaSettingsField) => canEdit && editable.has(field);

  const lastRoundEnd =
    view.rounds.length > 0
      ? new Date(Math.max(...view.rounds.map((r) => new Date(r.startsAt).getTime())) + view.roundMinutes * 60_000)
      : null;
  const issues = ruedaSettingsIssues(form, timeZone, phase, baseline.roundsMode, lastRoundEnd);
  const changes = ruedaSettingsChanges(baseline, form, timeZone, phase);
  const tournamentChanged = Object.keys(changes.tournament).length > 0;
  const categoryChanged = Object.keys(changes.category).length > 0;
  const tournamentIssue = (Object.keys(issues) as RuedaSettingsField[]).some((f) => !CATEGORY_FIELDS.includes(f));
  const categoryIssue = CATEGORY_FIELDS.some((f) => issues[f]);
  const rounds = ruedaFormRounds(form, timeZone);

  const saveTournament = useMutation({
    mutationFn: ({ body }: { body: Record<string, unknown>; saved: RuedaSettingsForm }) =>
      adminService.tournaments.update(id, body),
    onSuccess: (_res, { saved }) => {
      setBaseline((b) => ({ ...saved, totalSpots: b.totalSpots, playerPrice: b.playerPrice }));
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      qc.invalidateQueries({ queryKey: ruedaViewQK(id), exact: true });
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success("Ajustes guardados");
    },
    onError: (err: Error) => {
      const list = franjaClashesOf(err);
      if (list) setClashes({ message: err.message, list });
      else toast.error(err.message || "No se pudieron guardar los ajustes");
    },
  });

  const saveCategory = useMutation({
    mutationFn: (vars: { body: { totalSpots?: number; price?: number }; saved: RuedaSettingsForm; force?: boolean }) =>
      adminService.categories.update(id, categoryId, { ...vars.body, ...(vars.force ? { force: true } : {}) }),
    onSuccess: (_res, { saved }) => {
      setBaseline((b) => ({ ...b, totalSpots: saved.totalSpots, playerPrice: saved.playerPrice }));
      // Con más plazas suben los de la lista de espera: la lista de inscripciones también cambia
      invalidateRegistrations(qc, id);
      toast.success("Plazas y precio guardados");
    },
    onError: (err: Error, vars) => {
      // «Confirma para…»: reducir las plazas por debajo de los inscritos deja sobrecupo, y se pregunta antes
      if (!vars.force && /Confirma para/i.test(err.message)) {
        force.ask(err.message, () => saveCategory.mutate({ ...vars, force: true }), {
          title: "¿Guardar igualmente?",
          confirmLabel: "Guardar igualmente",
        });
        return;
      }
      toast.error(err.message || "No se pudieron guardar las plazas y el precio");
    },
  });

  const ranking = ruedaRankingOptions(form.format);
  const needsTarget = ruedaScoringNeedsTarget(form.scoring);
  const scoringHelp = RUEDA_SCORING_OPTIONS.find((o) => o.value === form.scoring)?.help;
  const roundsModeHelp = RUEDA_ROUNDS_MODE_OPTIONS.find((o) => o.value === form.roundsMode)?.help;
  const error = (field: RuedaSettingsField) => issues[field];

  return (
    <div className="max-w-3xl space-y-4">
      {!canEdit && (
        <Banner tone="info">No tienes permiso para cambiar la rueda: los ajustes se ven pero no se guardan.</Banner>
      )}
      {started && (
        <Banner tone="info">
          <span className="flex items-start gap-2">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              La rueda ya ha empezado: solo se pueden cambiar el nombre, la descripción, las normas, los premios, la hora de fin
              {baseline.roundsMode === "AUTO" ? " y pasar las rondas a manuales" : ""}. Lo demás está bloqueado.
            </span>
          </span>
        </Banner>
      )}

      <Card title="Datos">
        <div className="space-y-4">
          <Field label="Nombre" error={error("name")}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} disabled={!can("name")} maxLength={200} />
          </Field>
          <Field label="Descripción" error={error("description")}>
            <Textarea value={form.description} onChange={(e) => set({ description: e.target.value })} disabled={!can("description")} />
          </Field>
          <Field label="Normas" error={error("rules")}>
            <Textarea value={form.rules} onChange={(e) => set({ rules: e.target.value })} disabled={!can("rules")} />
          </Field>
          <Field label="Premios" error={error("prize")}>
            <Input value={form.prize} onChange={(e) => set({ prize: e.target.value })} disabled={!can("prize")} maxLength={500} />
          </Field>
        </div>
      </Card>

      <Card title="Horario">
        <p className="mb-4 text-sm text-muted-foreground">
          Una rueda se juega en un solo día. Los minutos por ronda son lo que dura cada partido.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <DateField
              label="Día"
              value={form.day}
              onChange={(day) => set({ day })}
              disabled={!can("day")}
              aria-invalid={error("day") ? true : undefined}
            />
            {error("day") && <p className="mt-1.5 text-sm text-danger">{error("day")}</p>}
          </div>
          <Field label="Inicio" error={error("startTime")}>
            <Input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} disabled={!can("startTime")} />
          </Field>
          <Field label="Fin" error={error("endTime")}>
            <Input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} disabled={!can("endTime")} />
          </Field>
          <Field label="Minutos por ronda" error={error("roundMinutes")} className="sm:col-span-2">
            <Input
              type="number"
              inputMode="numeric"
              min={ROUND_MINUTES_MIN}
              max={ROUND_MINUTES_MAX}
              value={form.roundMinutes}
              onChange={(e) => set({ roundMinutes: e.target.value })}
              disabled={!can("roundMinutes")}
            />
          </Field>
        </div>
        {rounds !== null && (
          <p className="mt-3 text-sm text-muted-foreground">
            Caben <strong className="text-foreground">{rounds}</strong> {rounds === 1 ? "ronda" : "rondas"}
            {view.rounds.length > 0 && ` (ya hay ${view.rounds.length})`}.
          </p>
        )}
      </Card>

      <Card title="Reglas">
        {!started && <p className="mb-4 text-sm text-muted-foreground">Solo se ofrece lo que admite el formato.</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Formato">
            <Select
              value={form.format}
              onChange={(e) => setForm((f) => normalizeRuedaRules({ ...f, format: e.target.value as RuedaForm["format"] }))}
              disabled={!can("format")}
              options={RUEDA_FORMAT_OPTIONS}
            />
          </Field>
          <Field label="Marcador">
            <Select
              value={form.scoring}
              onChange={(e) => set({ scoring: e.target.value as RuedaForm["scoring"] })}
              disabled={!can("scoring")}
              options={RUEDA_SCORING_OPTIONS}
            />
          </Field>
          {needsTarget && (
            <Field label="Objetivo del marcador" error={error("scoringTarget")}>
              <Input
                type="number"
                inputMode="numeric"
                min={SCORING_TARGET_MIN}
                max={SCORING_TARGET_MAX}
                value={form.scoringTarget}
                onChange={(e) => set({ scoringTarget: e.target.value })}
                disabled={!can("scoringTarget")}
              />
            </Field>
          )}
          <Field label="Clasificación">
            <Select
              value={form.ranking}
              onChange={(e) => set({ ranking: e.target.value as RuedaForm["ranking"] })}
              disabled={!can("ranking")}
              options={ranking}
            />
          </Field>
          {started ? (
            // Solo se pasa de automáticas a manuales, y no se vuelve atrás
            <div className="self-end">
              <Checkbox
                label={baseline.roundsMode === "MANUAL" ? "Las rondas se ponen a mano" : "Pasar las rondas a mano"}
                checked={form.roundsMode === "MANUAL"}
                disabled={!can("roundsMode")}
                onCheckedChange={(checked) => set({ roundsMode: checked ? "MANUAL" : "AUTO" })}
              />
              {baseline.roundsMode === "AUTO" && (
                <p className="text-xs text-muted-foreground">
                  Es la salida si algo se tuerce. No se puede volver a automáticas.
                </p>
              )}
            </div>
          ) : (
            <Field label="Rondas">
              <Select
                value={form.roundsMode}
                onChange={(e) => set({ roundsMode: e.target.value as RuedaForm["roundsMode"] })}
                disabled={!can("roundsMode")}
                options={RUEDA_ROUNDS_MODE_OPTIONS}
              />
            </Field>
          )}
        </div>
        {ruedaAllowsDraw(form.format) && (
          <div className="mt-3">
            <Checkbox
              label="Admitir empates"
              checked={form.allowDraw}
              disabled={!can("allowDraw")}
              onCheckedChange={(allowDraw) => set({ allowDraw })}
            />
          </div>
        )}
        <p className="mt-3 text-sm text-muted-foreground">{[scoringHelp, !started ? roundsModeHelp : null].filter(Boolean).join(" ")}</p>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="secondary"
          size="md"
          disabled={!tournamentChanged || saveTournament.isPending}
          onClick={() => setForm((f) => ({ ...baseline, totalSpots: f.totalSpots, playerPrice: f.playerPrice }))}
        >
          Descartar cambios
        </Button>
        <Button
          variant="primary"
          size="md"
          iconStart={Save}
          loading={saveTournament.isPending}
          disabled={!canEdit || !tournamentChanged || tournamentIssue}
          onClick={() => saveTournament.mutate({ body: changes.tournament, saved: form })}
        >
          Guardar ajustes
        </Button>
      </div>

      <Card
        title="Plazas y precio"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={!categoryChanged || saveCategory.isPending}
              onClick={() => setForm((f) => ({ ...f, totalSpots: baseline.totalSpots, playerPrice: baseline.playerPrice }))}
            >
              Descartar
            </Button>
            <Button
              variant="primary"
              size="md"
              iconStart={Save}
              loading={saveCategory.isPending}
              disabled={!canEdit || !categoryChanged || categoryIssue}
              onClick={() => saveCategory.mutate({ body: changes.category, saved: form })}
            >
              Guardar plazas y precio
            </Button>
          </div>
        }
      >
        <p className="mb-4 text-sm text-muted-foreground">
          Las plazas son jugadores: una pareja ocupa dos. El precio es por jugador, de 0,50 € en 0,50 €.
        </p>
        <div className="grid max-w-md grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Plazas (jugadores)" error={error("totalSpots")}>
            <Input
              type="number"
              inputMode="numeric"
              value={form.totalSpots}
              onChange={(e) => set({ totalSpots: e.target.value })}
              disabled={!can("totalSpots")}
            />
          </Field>
          <Field label="Precio por jugador (€)" error={error("playerPrice")}>
            <Input
              inputMode="decimal"
              value={form.playerPrice}
              onChange={(e) => set({ playerPrice: e.target.value })}
              disabled={!can("playerPrice")}
            />
          </Field>
        </div>
        {started && (
          <p className="mt-3 text-sm text-muted-foreground">Con la rueda empezada, las plazas y el precio ya no se cambian.</p>
        )}
      </Card>

      {clashes && (
        <RuedaFranjaClashesDialog
          message={clashes.message}
          clashes={clashes.list}
          courtNames={new Map(view.courts.map((c) => [c.courtId, c.name]))}
          timeZone={timeZone}
          onClose={() => setClashes(null)}
        />
      )}

      {force.dialog}
    </div>
  );
}
