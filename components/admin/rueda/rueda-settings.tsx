"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Save } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Field, Input } from "@/components/admin/form";
import { RuedaFranjaClashesDialog } from "@/components/admin/rueda/rueda-franja-clashes";
import { adminService, invalidateRegistrations, ruedaViewQK } from "@/lib/services/admin";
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
  view:       RuedaView;
  /** Puede cambiar la rueda. */
  canEdit:    boolean;
}

const SELECT = "w-full h-9 px-2 rounded-md bg-input border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-60 disabled:cursor-not-allowed";
const TEXTAREA = "w-full px-3 py-2 rounded-md bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground resize-y outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-60 disabled:cursor-not-allowed";
const LOCKED = "disabled:opacity-60 disabled:cursor-not-allowed";

/** Los campos que se guardan con las plazas y el precio de la categoría, no con el torneo. */
const CATEGORY_FIELDS: readonly RuedaSettingsField[] = ["totalSpots", "playerPrice"];

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="bg-card border border-border rounded-lg p-5 space-y-4">
      <div>
        <h3 className="font-heading text-base text-foreground">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Los ajustes de la rueda. Antes de empezar se puede cambiar casi todo; empezada,
 * solo lo que admite el back (nombre, descripción, normas, premios, la hora de
 * fin y pasar las rondas a mano): lo demás sale bloqueado, con el motivo. Las
 * plazas y el precio (por jugador; se guarda por pareja, × 2) son de la
 * categoría y se guardan aparte.
 */
export function RuedaSettings({ tournament, view, canEdit }: Props) {
  const timeZone = tournamentTimeZone(tournament);
  const initial = ruedaSettingsForm(tournament, view, timeZone);
  if (!initial) {
    return (
      <p className="text-sm text-muted-foreground bg-card border border-border rounded-lg p-5">
        Esta rueda no tiene sus reglas guardadas: no se pueden editar sus ajustes.
      </p>
    );
  }
  return <SettingsForm tournament={tournament} view={view} canEdit={canEdit} initial={initial} timeZone={timeZone} />;
}

function SettingsForm({
  tournament, view, canEdit, initial, timeZone,
}: Props & { initial: RuedaSettingsForm; timeZone: string }) {
  const qc = useQueryClient();
  const id = tournament.id;
  const categoryId = tournament.categories[0].id;
  const phase = view.phase;
  const started = phase !== "REGISTRATION";

  const [form, setForm] = useState<RuedaSettingsForm>(initial);
  // Lo guardado: cada parte (torneo, categoría) lo actualiza al guardarse, sin pisar lo que se está escribiendo en la otra
  const [baseline, setBaseline] = useState<RuedaSettingsForm>(initial);
  const [forceAsk, setForceAsk] = useState<{ message: string; saved: RuedaSettingsForm } | null>(null);
  // Al cambiar el horario, lo que ya ocupa las pistas a esa hora (el 409 lo lista): en un diálogo que no se va solo
  const [clashes, setClashes] = useState<{ message: string; list: FranjaClashes } | null>(null);

  const set = (patch: Partial<RuedaSettingsForm>) => setForm((f) => ({ ...f, ...patch }));
  const editable = editableRuedaFields(phase, baseline.roundsMode);
  const can = (field: RuedaSettingsField) => canEdit && editable.has(field);

  const lastRoundEnd = view.rounds.length > 0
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
    mutationFn: ({ body, force }: { body: { totalSpots?: number; price?: number }; saved: RuedaSettingsForm; force?: boolean }) =>
      adminService.categories.update(id, categoryId, { ...body, ...(force ? { force: true } : {}) }),
    onSuccess: (_res, { saved }) => {
      setBaseline((b) => ({ ...b, totalSpots: saved.totalSpots, playerPrice: saved.playerPrice }));
      setForceAsk(null);
      // Con más plazas suben los de la lista de espera: la lista de inscripciones también cambia
      invalidateRegistrations(qc, id);
      toast.success("Plazas y precio guardados");
    },
    onError: (err: Error, { saved, force }) => {
      // «Confirma para…»: reducir las plazas por debajo de los inscritos deja sobrecupo, y se pregunta antes
      if (!force && /Confirma para/i.test(err.message)) {
        setForceAsk({ message: err.message, saved });
        return;
      }
      setForceAsk(null);
      toast.error(err.message || "No se pudieron guardar las plazas y el precio");
    },
  });

  const ranking = ruedaRankingOptions(form.format);
  const needsTarget = ruedaScoringNeedsTarget(form.scoring);
  const scoringHelp = RUEDA_SCORING_OPTIONS.find((o) => o.value === form.scoring)?.help;
  const roundsModeHelp = RUEDA_ROUNDS_MODE_OPTIONS.find((o) => o.value === form.roundsMode)?.help;

  const fieldError = (field: RuedaSettingsField) => issues[field];
  const text = (field: "name" | "prize") => (
    <Input
      id={`rueda-${field}`}
      value={form[field]}
      onChange={(e) => set({ [field]: e.target.value })}
      disabled={!can(field)}
      maxLength={field === "name" ? 200 : 500}
      className={LOCKED}
    />
  );

  return (
    <div className="space-y-4 max-w-3xl">
      {!canEdit && (
        <p className="text-xs text-muted-foreground bg-secondary/60 border border-border rounded-md px-3 py-2">
          No tienes permiso para cambiar la rueda: los ajustes se ven pero no se guardan.
        </p>
      )}
      {started && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground bg-secondary/60 border border-border rounded-md px-3 py-2">
          <Lock size={13} className="mt-0.5 shrink-0" />
          <span>
            La rueda ya ha empezado: solo se pueden cambiar el nombre, la descripción, las normas, los premios, la hora de fin
            {baseline.roundsMode === "AUTO" ? " y pasar las rondas a manuales" : ""}. Lo demás está bloqueado.
          </span>
        </p>
      )}

      <Card title="Datos">
        <Field label="Nombre" htmlFor="rueda-name" error={fieldError("name")}>{text("name")}</Field>
        <Field label="Descripción" htmlFor="rueda-description" error={fieldError("description")}>
          <textarea
            id="rueda-description"
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            disabled={!can("description")}
            rows={3}
            className={TEXTAREA}
          />
        </Field>
        <Field label="Normas" htmlFor="rueda-rules" error={fieldError("rules")}>
          <textarea
            id="rueda-rules"
            value={form.rules}
            onChange={(e) => set({ rules: e.target.value })}
            disabled={!can("rules")}
            rows={3}
            className={TEXTAREA}
          />
        </Field>
        <Field label="Premios" htmlFor="rueda-prize" error={fieldError("prize")}>{text("prize")}</Field>
      </Card>

      <Card title="Horario" hint="Una rueda se juega en un solo día. Los minutos por ronda son lo que dura cada partido.">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Día" htmlFor="rueda-day" error={fieldError("day")}>
            <Input id="rueda-day" type="date" value={form.day} onChange={(e) => set({ day: e.target.value })} disabled={!can("day")} className={LOCKED} />
          </Field>
          <Field label="Inicio" htmlFor="rueda-start" error={fieldError("startTime")}>
            <Input id="rueda-start" type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} disabled={!can("startTime")} className={LOCKED} />
          </Field>
          <Field label="Fin" htmlFor="rueda-end" error={fieldError("endTime")}>
            <Input id="rueda-end" type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} disabled={!can("endTime")} className={LOCKED} />
          </Field>
          <Field label="Minutos por ronda" htmlFor="rueda-minutes" error={fieldError("roundMinutes")}>
            <Input
              id="rueda-minutes"
              type="number"
              inputMode="numeric"
              min={ROUND_MINUTES_MIN}
              max={ROUND_MINUTES_MAX}
              value={form.roundMinutes}
              onChange={(e) => set({ roundMinutes: e.target.value })}
              disabled={!can("roundMinutes")}
              className={LOCKED}
            />
          </Field>
        </div>
        {rounds !== null && (
          <p className="text-xs text-muted-foreground">
            Caben <strong className="text-foreground">{rounds}</strong> {rounds === 1 ? "ronda" : "rondas"}
            {view.rounds.length > 0 && ` (ya hay ${view.rounds.length})`}.
          </p>
        )}
      </Card>

      <Card title="Reglas" hint={started ? undefined : "Solo se ofrece lo que admite el formato."}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Formato" htmlFor="rueda-format">
            <select
              id="rueda-format"
              value={form.format}
              onChange={(e) => setForm((f) => normalizeRuedaRules({ ...f, format: e.target.value as RuedaForm["format"] }))}
              disabled={!can("format")}
              className={SELECT}
            >
              {RUEDA_FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Marcador" htmlFor="rueda-scoring">
            <select
              id="rueda-scoring"
              value={form.scoring}
              onChange={(e) => set({ scoring: e.target.value as RuedaForm["scoring"] })}
              disabled={!can("scoring")}
              className={SELECT}
            >
              {RUEDA_SCORING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          {needsTarget && (
            <Field label="Objetivo del marcador" htmlFor="rueda-target" error={fieldError("scoringTarget")}>
              <Input
                id="rueda-target"
                type="number"
                inputMode="numeric"
                min={SCORING_TARGET_MIN}
                max={SCORING_TARGET_MAX}
                value={form.scoringTarget}
                onChange={(e) => set({ scoringTarget: e.target.value })}
                disabled={!can("scoringTarget")}
                className={LOCKED}
              />
            </Field>
          )}
          <Field label="Clasificación" htmlFor="rueda-ranking">
            <select
              id="rueda-ranking"
              value={form.ranking}
              onChange={(e) => set({ ranking: e.target.value as RuedaForm["ranking"] })}
              disabled={!can("ranking")}
              className={SELECT}
            >
              {ranking.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Rondas" htmlFor="rueda-rounds-mode">
            {started ? (
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input
                  id="rueda-rounds-mode"
                  type="checkbox"
                  checked={form.roundsMode === "MANUAL"}
                  // Solo se pasa de automáticas a manuales, y no se vuelve atrás
                  disabled={!can("roundsMode")}
                  onChange={(e) => set({ roundsMode: e.target.checked ? "MANUAL" : "AUTO" })}
                  className="mt-0.5 h-4 w-4 accent-[#D4AF37]"
                />
                <span>
                  {baseline.roundsMode === "MANUAL"
                    ? "A mano"
                    : "Pasar las rondas a mano"}
                  <span className="block text-xs text-muted-foreground">
                    {baseline.roundsMode === "MANUAL"
                      ? "Las rondas se ponen a mano."
                      : "Es la salida si algo se tuerce. No se puede volver a automáticas."}
                  </span>
                </span>
              </label>
            ) : (
              <select
                id="rueda-rounds-mode"
                value={form.roundsMode}
                onChange={(e) => set({ roundsMode: e.target.value as RuedaForm["roundsMode"] })}
                disabled={!can("roundsMode")}
                className={SELECT}
              >
                {RUEDA_ROUNDS_MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
          </Field>
        </div>
        {ruedaAllowsDraw(form.format) && (
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.allowDraw}
              onChange={(e) => set({ allowDraw: e.target.checked })}
              disabled={!can("allowDraw")}
              className="h-4 w-4 accent-[#D4AF37]"
            />
            Admitir empates
          </label>
        )}
        <p className="text-xs text-muted-foreground">
          {[scoringHelp, !started ? roundsModeHelp : null].filter(Boolean).join(" ")}
        </p>
      </Card>

      <div className="flex items-center justify-end gap-3">
        <button
          onClick={() => setForm((f) => ({ ...baseline, totalSpots: f.totalSpots, playerPrice: f.playerPrice }))}
          disabled={!tournamentChanged || saveTournament.isPending}
          className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
        >
          Descartar cambios
        </button>
        <button
          onClick={() => saveTournament.mutate({ body: changes.tournament, saved: form })}
          disabled={!canEdit || !tournamentChanged || tournamentIssue || saveTournament.isPending}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
        >
          {saveTournament.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Guardar ajustes
        </button>
      </div>

      <Card
        title="Plazas y precio"
        hint="Las plazas son jugadores: una pareja ocupa dos. El precio es por jugador, de 0,50 € en 0,50 €."
      >
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <Field label="Plazas (jugadores)" htmlFor="rueda-spots" error={fieldError("totalSpots")}>
            <Input
              id="rueda-spots"
              type="number"
              inputMode="numeric"
              value={form.totalSpots}
              onChange={(e) => set({ totalSpots: e.target.value })}
              disabled={!can("totalSpots")}
              className={LOCKED}
            />
          </Field>
          <Field label="Precio por jugador (€)" htmlFor="rueda-price" error={fieldError("playerPrice")}>
            <Input
              id="rueda-price"
              inputMode="decimal"
              value={form.playerPrice}
              onChange={(e) => set({ playerPrice: e.target.value })}
              disabled={!can("playerPrice")}
              className={LOCKED}
            />
          </Field>
        </div>
        {started && (
          <p className="text-xs text-muted-foreground">Con la rueda empezada, las plazas y el precio ya no se cambian.</p>
        )}
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={() => setForm((f) => ({ ...f, totalSpots: baseline.totalSpots, playerPrice: baseline.playerPrice }))}
            disabled={!categoryChanged || saveCategory.isPending}
            className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
          >
            Descartar
          </button>
          <button
            onClick={() => saveCategory.mutate({ body: changes.category, saved: form })}
            disabled={!canEdit || !categoryChanged || categoryIssue || saveCategory.isPending}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
          >
            {saveCategory.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Guardar plazas y precio
          </button>
        </div>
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

      <ConfirmModal
        open={!!forceAsk}
        title="¿Guardar igualmente?"
        description={forceAsk?.message ?? ""}
        confirmLabel="Guardar igualmente"
        loading={saveCategory.isPending}
        onClose={() => setForceAsk(null)}
        onConfirm={() => forceAsk && saveCategory.mutate({ body: changes.category, saved: forceAsk.saved, force: true })}
      />
    </div>
  );
}
