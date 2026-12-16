"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/format";
import { SCORING_FORMAT_OPTIONS, typicalDurationText } from "@/lib/scoring-format";
import { adminService, clubTournamentConfigQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { isClub, useRole } from "@/lib/use-role";
import {
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  WIZARD_FORMAT_OPTIONS,
  matchDurationOptions,
  tournamentDefaultsFromConfig,
  tournamentDefaultsIssues,
  tournamentDefaultsPayload,
  type TournamentDefaults,
} from "@/lib/utils/tournament-options";
import type { ScoringFormat } from "@/types";
import {
  FormSection as Section,
  OptionCheckbox,
  PlainTextField,
  TournamentVisibilityFields,
} from "./tournament-form-fields";

const TITLE = "Opciones de torneo";

/** El número de un campo de cifras: vacío (o no válido) se queda en `NaN`, que no pasa la validación. */
const toInt = (raw: string) => (raw === "" ? NaN : Number(raw));
const intValue = (value: number) => (Number.isFinite(value) ? value : "");

/** Los campos que ya no están como se guardaron. */
function changedFields(form: TournamentDefaults, saved: TournamentDefaults): (keyof TournamentDefaults)[] {
  return (Object.keys(saved) as (keyof TournamentDefaults)[]).filter((key) => !Object.is(form[key], saved[key]));
}

function Loading() {
  return (
    <PageContainer width="narrow">
      <PageHeader title={TITLE} sections="auto" />
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * Las opciones de torneo del club en el diseño nuevo (R3 E4, T4 en una columna):
 * los valores con los que el asistente de «Nuevo torneo» empieza cada torneo
 * del club. Hace lo mismo que la pantalla de hoy (`app/(admin)/mi-club/torneos`):
 * las mismas peticiones (`clubTournamentConfig.get` y `.update`, que manda todos
 * los campos), las reglas y los límites de `tournament-options.ts` y los mismos
 * permisos: el back las lee con «tournaments» y las guarda con «settings». Sin
 * escribir «settings» se ven los valores, deshabilitados y sin «Guardar».
 *
 * Lo propio de A: el pie de acciones aparece con cambios («Guardar» y
 * «Descartar»), salir con ellos pregunta (`useLeaveGuard`), lo que no vale se
 * dice en su campo y el foco va al primero, y el fallo del back sale encima del
 * pie sin perder lo escrito.
 */
export function TournamentClubOptions() {
  const qc = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const serverErrorRef = useRef<HTMLDivElement>(null);
  // Tras un «Guardar» con fallos, el foco va al primer campo marcado en cuanto se pinta
  const focusFirstError = useRef(false);

  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  // El back lee estas opciones con «tournaments» pero las guarda con «settings»
  // (son la configuración del club): sin ese permiso se ven, sin guardar
  const canWrite = useClubAccess().can("settings", "write");

  const query = useQuery({
    queryKey: clubTournamentConfigQK(clubId ?? ""),
    queryFn: () => adminService.clubTournamentConfig.get(clubId!),
    enabled,
  });

  // Lo guardado, y lo que se lleva escrito encima (null: nada tocado). Sin
  // copiar lo guardado a un estado: si llega al volver a la pestaña, el
  // borrador se queda como está
  const saved = query.data ? tournamentDefaultsFromConfig(query.data) : null;
  const [draft, setDraft] = useState<TournamentDefaults | null>(null);
  const form = draft ?? saved;
  // Cuántas veces se ha pulsado «Guardar»: tras la primera, los fallos se enseñan (y se van al corregirlos)
  const [attempts, setAttempts] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);

  const changes = form && saved ? changedFields(form, saved).length : 0;
  const dirty = canWrite && changes > 0;
  const leaveGuard = useLeaveGuard(dirty);
  const issues = form && attempts > 0 ? tournamentDefaultsIssues(form) : {};

  const save = useMutation({
    mutationFn: (values: TournamentDefaults) =>
      adminService.clubTournamentConfig.update(clubId!, tournamentDefaultsPayload(values)),
    onSuccess: (config, sent) => {
      // El asistente las lee de aquí: el próximo torneo ya sale con las nuevas
      qc.setQueryData(clubTournamentConfigQK(clubId!), config);
      // Si se ha seguido escribiendo mientras guardaba, eso se queda como borrador
      setDraft((current) => (current && changedFields(current, sent).length === 0 ? null : current));
      setAttempts(0);
      toast.success("Opciones de torneo guardadas");
    },
    onError: (e: Error) => setServerError(e.message || "No se han podido guardar las opciones de torneo."),
  });

  useEffect(() => {
    if (!focusFirstError.current) return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!target) return;
    focusFirstError.current = false;
    target.scrollIntoView?.({ block: "center" });
    target.focus({ preventScroll: true });
  });

  // El aviso va encima del pie fijo y el campo puede estar lejos: se trae a la vista
  useEffect(() => {
    if (serverError) serverErrorRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [serverError]);

  if (role === null) return <Loading />;

  if (!enabled) {
    return (
      <PageContainer width="narrow">
        <PageHeader title={TITLE} sections="auto" />
        <EmptyState
          kind="first-use"
          icon={Trophy}
          title="Las opciones de torneo son de cada club"
          description="Entra con una cuenta de un club para ver y cambiar las suyas."
        />
      </PageContainer>
    );
  }

  // Sin ellas no se enseña nada: con unas supuestas, guardar pisaría las del club
  if (!form) {
    if (!query.isError) return <Loading />;
    return (
      <PageContainer width="narrow">
        <PageHeader title={TITLE} sections="auto" />
        <Card>
          <ErrorState
            message="No se pudieron cargar las opciones de torneo del club."
            onRetry={() => void query.refetch()}
          />
        </Card>
      </PageContainer>
    );
  }

  const set = (patch: Partial<TournamentDefaults>) => setDraft((current) => ({ ...(current ?? form), ...patch }));

  const discard = () => {
    setDraft(null);
    setAttempts(0);
    setServerError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || save.isPending) return;
    setAttempts((n) => n + 1);
    if (Object.keys(tournamentDefaultsIssues(form)).length > 0) {
      focusFirstError.current = true;
      return;
    }
    setServerError(null);
    save.mutate(form);
  };

  return (
    <PageContainer width="narrow">
      <PageHeader
        title={TITLE}
        subtitle="Con estos valores empieza cada torneo nuevo de tu club en «Nuevo torneo». En cada torneo los puedes cambiar antes de crearlo y después, en Editar; cambiarlos aquí no toca los torneos que ya existen."
        sections="auto"
      />

      {!canWrite && (
        <Banner tone="info" className="mb-5">
          Puedes ver estas opciones, pero tu rol en este club no permite cambiarlas.
        </Banner>
      )}

      <form ref={formRef} noValidate onSubmit={submit} aria-busy={save.isPending || undefined}>
        {/* Los campos de la página, deshabilitados de golpe; las casillas y las tarjetas de opción no son
            del navegador y llevan su propio `disabled` */}
        <fieldset disabled={!canWrite} className="min-w-0 space-y-5">
          <Section
            title="Sobre el torneo y normas"
            hint="Texto plano, sin formato: se enseña tal cual, con sus saltos de línea, en el visor público del torneo."
          >
            <PlainTextField
              label="Sobre el torneo"
              value={form.description}
              onChange={(description) => set({ description })}
              max={TOURNAMENT_DESCRIPTION_MAX}
              placeholder="Qué es el torneo, a quién va dirigido, qué incluye…"
              error={issues.description}
            />
            <PlainTextField
              label="Normas"
              value={form.rules}
              onChange={(rules) => set({ rules })}
              max={TOURNAMENT_RULES_MAX}
              rows={6}
              placeholder="Puntualidad, bolas, material, qué pasa si no se presenta una pareja…"
              error={issues.rules}
            />
          </Section>

          <Section title="Categorías nuevas" hint="Cada categoría que añadas al crear un torneo empieza con este precio y estas plazas.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Precio por pareja (€)" hint="Euros enteros; 0 si es gratis" error={issues.categoryPrice}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={intValue(form.categoryPrice)}
                  onChange={(e) => set({ categoryPrice: toInt(e.target.value) })}
                />
              </Field>
              <Field label="Plazas (parejas)" hint="De 4 a 128" error={issues.categorySpots}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={4}
                  max={128}
                  value={intValue(form.categorySpots)}
                  onChange={(e) => set({ categorySpots: toInt(e.target.value) })}
                />
              </Field>
            </div>
          </Section>

          <Section title="Formato">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Formato">
                <Select
                  value={form.format}
                  onChange={(e) => set({ format: e.target.value })}
                  options={WIZARD_FORMAT_OPTIONS}
                />
              </Field>
              <Field label="Duración por partido" error={issues.matchDuration}>
                <Select
                  value={String(form.matchDuration)}
                  onChange={(e) => set({ matchDuration: Number(e.target.value) })}
                  options={matchDurationOptions(form.matchDuration)}
                />
              </Field>
              <Field
                label="Formato de partido"
                hint={`${typicalDurationText(form.scoringFormat)}. Es el de las categorías de cada torneo nuevo; la «Duración por partido» no cambia sola con él.`}
                className="sm:col-span-2"
              >
                <Select
                  value={form.scoringFormat}
                  onChange={(e) => set({ scoringFormat: e.target.value as ScoringFormat })}
                  options={SCORING_FORMAT_OPTIONS}
                />
              </Field>
            </div>
            <OptionCheckbox
              title="Usar cabezas de serie en el cuadro"
              help="Las parejas se reparten en los grupos y el cuadro según su ranking SPA. Sin marcar, el sorteo es aleatorio."
              checked={form.useSeeding}
              onCheckedChange={(useSeeding) => set({ useSeeding })}
              disabled={!canWrite}
            />
            <OptionCheckbox
              title="Incluir camisetas"
              help="Los jugadores indican su talla al inscribirse."
              checked={form.hasShirts}
              onCheckedChange={(hasShirts) => set({ hasShirts })}
              disabled={!canWrite}
            />
            <OptionCheckbox
              title="Exigir el pago para confirmar"
              help="Ninguna pareja pasa a confirmada hasta que se cobre a cada uno de sus jugadores (el cobro se apunta a mano en Inscripciones)."
              checked={form.requirePaymentToConfirm}
              onCheckedChange={(requirePaymentToConfirm) => set({ requirePaymentToConfirm })}
              disabled={!canWrite}
            />
          </Section>

          <Section title="Lo que ven los jugadores" hint="La lista de inscritos, la pista y el listado de la app.">
            <TournamentVisibilityFields
              value={form}
              onChange={set}
              hideFromAppError={issues.hideFromAppAfterDays}
              disabled={!canWrite}
            />
          </Section>

          <Section title="Jornadas" hint="Las jornadas del torneo se generan con este horario, de su primer a su último día.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Inicio de cada jornada" error={issues.dayStartTime}>
                <Input type="time" value={form.dayStartTime} onChange={(e) => set({ dayStartTime: e.target.value })} />
              </Field>
              <Field label="Fin de cada jornada" error={issues.dayEndTime}>
                <Input type="time" value={form.dayEndTime} onChange={(e) => set({ dayEndTime: e.target.value })} />
              </Field>
              <Field
                label={'Máximo de franjas "no puedo" por pareja, en total'}
                hint="Las franjas de 30 minutos que cada pareja puede marcar como «no puedo», sumando todas las jornadas. 0 = sin límite."
                error={issues.maxUnavailableTotalHours}
                className="sm:col-span-2"
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  className="sm:max-w-40"
                  value={intValue(form.maxUnavailableTotalHours)}
                  onChange={(e) => set({ maxUnavailableTotalHours: toInt(e.target.value) })}
                />
              </Field>
            </div>
          </Section>
        </fieldset>

        {serverError && (
          <div ref={serverErrorRef} className="mt-5">
            <Banner tone="danger">{serverError}</Banner>
          </div>
        )}

        <ActionBar
          visible={dirty}
          className="mt-6"
          status={formatCount(changes, "cambio sin guardar", "cambios sin guardar")}
          secondary={
            <Button type="button" variant="secondary" size="md" disabled={save.isPending} onClick={discard}>
              Descartar
            </Button>
          }
          primary={
            <Button type="submit" size="lg" loading={save.isPending} loadingLabel="Guardando…">
              Guardar
            </Button>
          }
        />
      </form>

      {leaveGuard}
    </PageContainer>
  );
}
