"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch, type Path, type PathValue } from "react-hook-form";
import { CalendarDays, ChevronRight, Lock } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "@/lib/club-permissions";
import { TOURNAMENT_STATUS_LABEL } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { kindWord, tournamentsBase } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import {
  makeTournamentEditSchema,
  type TournamentEditFormData as FormData,
  type TournamentEditOriginal,
} from "@/lib/tournament-form";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { isClub, useRole } from "@/lib/use-role";
import { hasDate } from "@/lib/utils/match-status";
import {
  dateOnlyKey,
  timeZoneLabel,
  timeZoneOptions,
  toZonedDateTimeInput,
  tournamentTimeZone,
} from "@/lib/utils/time-zone";
import {
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  matchDurationOptions,
  plainTextOrNull,
} from "@/lib/utils/tournament-options";
import { tournamentUpdatePayload } from "@/lib/utils/tournament-update";
import { isStandardTransition, standardNextStatuses } from "@/lib/utils/tournament-status";
import type { Tournament, TournamentScheduleDay, TournamentStatus } from "@/types";
import { LeagueDaysDialog } from "./league-days-dialog";
import { TournamentDaysDialog } from "./tournament-days-dialog";
import {
  FormDateField,
  FormSection as Section,
  OptionCheckbox,
  PlainTextField,
  TierChoice,
  TournamentBannerField,
  TournamentVisibilityFields,
  type TournamentVisibility,
} from "./tournament-form-fields";

const FORMAT_OPTIONS = [
  { value: "", label: "Sin especificar" },
  { value: "eliminatoria", label: "Eliminatoria directa" },
  { value: "eliminatoria+consolacion", label: "Eliminatoria + Consolación" },
  { value: "grupos+eliminatoria", label: "Grupos + Eliminatoria" },
  { value: "grupos+eliminatoria+consolacion", label: "Grupos + Eliminatoria + Consolación" },
  { value: "round-robin", label: "Round Robin" },
];

const SCORING_OPTIONS = [
  { value: "", label: "Sin especificar" },
  { value: "AMT+ELO+SPA", label: "Puntos AMT + ELO + SPA" },
  { value: "AMT", label: "Solo Puntos AMT" },
  { value: "ELO", label: "Solo ELO" },
];

const MAX_MATCHES_OPTIONS = [
  { value: "", label: "Sin límite" },
  { value: "1", label: "1 partido" },
  { value: "2", label: "2 partidos" },
  { value: "3", label: "3 partidos" },
  { value: "4", label: "4 partidos" },
];

/** Los estados, sin emoji: el color del estado lo da su chip en la ficha. */
const STATUS_OPTIONS: readonly { value: TournamentStatus; label: string }[] = [
  { value: "DRAFT", label: "Borrador" },
  { value: "OPEN", label: "Abierto (inscripciones)" },
  { value: "DRAW", label: "Sorteo (generando cuadro)" },
  { value: "SCHEDULED", label: "Programado (cuadro listo)" },
  { value: "ONGOING", label: "En curso" },
  { value: "FINISHED", label: "Finalizado" },
  { value: "CANCELLED", label: "Cancelado" },
];

/** Pasar a uno de estos pide confirmar antes de guardar: puede afectar a inscripciones y partidos. */
const DELICATE_STATUSES: readonly TournamentStatus[] = ["DRAW", "SCHEDULED", "ONGOING", "FINISHED", "CANCELLED"];

function Loading() {
  return (
    <PageContainer width="narrow">
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * Las jornadas guardadas, para «Editar jornadas». El back manda también el tipo
 * de cada una (`type`), que el tipo del panel no recoge.
 */
function scheduleEditorDays(tournament: Tournament) {
  return (tournament.schedule ?? []).map((d: TournamentScheduleDay & { type?: string }) => ({
    date: d.date ?? "",
    type: d.type,
    isFinal: d.isFinal,
    slots: d.slots,
    maxUnavailableHours: d.maxUnavailableHours,
  }));
}

/**
 * «Editar torneo» y «Editar liga» en el diseño nuevo (R3 E4): el tipo sale del
 * propio torneo. Usa las peticiones, el esquema de
 * `lib/tournament-form.ts` y el cuerpo de `tournamentUpdatePayload` (el estado,
 * el cierre y la zona, solo si se han tocado); confirma antes de un estado
 * delicado, de cambiar la zona con partidos con hora y de forzar lo que el back
 * pide confirmar («Confirma para…»); una rueda pasa a su ficha. Los errores, en
 * su campo y con el foco en el primero; el pie de acciones sale con cambios y
 * salir con ellos pregunta (`useLeaveGuard`). Sin permiso de escritura en
 * torneos, el aviso en vez del formulario.
 */
export function TournamentFormEdit({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [pendingStatus, setPendingStatus] = useState<FormData | null>(null);
  // Cambio de zona con partidos con hora, a la espera de confirmar
  const [pendingZone, setPendingZone] = useState<FormData | null>(null);
  // El back pide confirmar («Confirma para…»): se pregunta y, si se acepta, se reenvía forzando
  const [pendingForce, setPendingForce] = useState<{ data: FormData; message: string } | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  // «Avanzado» (el estado a mano) abierto y a la vista si se llega con
  // #avanzado (desde la preparación), una vez pintado el formulario
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const jumpedToAdvanced = useRef(false);
  // Tras un envío con fallos, el foco va al primero en cuanto se pinta
  const focusFirstError = useRef(false);

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["admin-tournament", id],
    queryFn: () => adminService.tournaments.adminDetail(id),
  });

  // Para pedir confirmación al cambiar la zona si ya hay partidos con hora
  const { data: matches = [] } = useQuery({
    queryKey: ["matches", id],
    queryFn: () => adminService.matches.list(id),
  });
  const scheduledMatches = matches.filter(hasDate).length;

  // AMT ve el listado completo; un club solo carga el suyo (el listado le daría
  // un 403) y lo ve en solo lectura
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  // Sin escribir «tournaments» no hay formulario: el back rechazaría el cambio
  const canEdit = useClubAccess().can("tournaments", "write");

  const { data: clubs = [] } = useQuery({
    queryKey: ["admin-clubs"],
    queryFn: () => adminService.clubs.list(),
    // Hasta conocer el rol (sale del token tras el primer pintado) no se pide:
    // un club recibía un 403 del listado de AMT
    enabled: role !== null && !isClubUser,
  });

  const { data: myClub } = useQuery({
    queryKey: ["my-club", myClubId],
    queryFn: () => adminService.clubs.findOne(myClubId!),
    enabled: isClubUser && !!myClubId,
  });

  const league = tournament?.kind === "LEAGUE";
  const base = tournamentsBase(tournament?.kind);
  const word = kindWord(tournament?.kind);

  // Una rueda se edita en su ficha (pestaña Ajustes): este formulario es de torneos y de ligas,
  // y el back rechazaría casi todo lo que cambia. Un enlace que la abre por aquí pasa a su ficha
  const isRueda = tournament?.kind === "RUEDA";
  useEffect(() => {
    if (isRueda) router.replace(`${base}/${id}`);
  }, [isRueda, base, id, router]);

  // Lo que tenía el torneo al abrir el formulario (para saber qué se ha tocado)
  const original = useMemo<TournamentEditOriginal | null>(() => {
    if (!tournament) return null;
    const tz = tournamentTimeZone(tournament);
    return {
      // En la hora del torneo, y al guardar se manda con su zona
      // (zonedDateTimeToIso): sin zona, cada guardado lo movía 1-2 h
      registrationDeadline: toZonedDateTimeInput(tournament.registrationDeadline, tz),
      // Fechas de calendario: el día guardado, no el del navegador
      startDate: dateOnlyKey(tournament.startDate),
      timezone: tz,
    };
  }, [tournament]);
  const schema = useMemo(() => makeTournamentEditSchema(original), [original]);
  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    setError,
    trigger,
    formState: { errors, isDirty, dirtyFields, isSubmitted },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    // El foco lo lleva la pantalla al primer fallo que se ve: muchos campos no se registran con `register`
    shouldFocusError: false,
  });
  const values = useWatch({ control });
  const leaveGuard = useLeaveGuard(isDirty);

  useEffect(() => {
    if (!tournament || !original) return;

    const { timezone: tz, startDate: startStr, registrationDeadline: regDeadline } = original;
    const endStr = dateOnlyKey(tournament.endDate);

    reset(
      {
        name: tournament.name,
        clubId: tournament.club?.id ?? "",
        imageUrl: tournament.imageUrl ?? "",
        startDate: startStr,
        endDate: endStr,
        ...(tournament.kind === "LEAGUE" ? { groupsEndDate: dateOnlyKey(tournament.groupsEndDate) } : {}),
        prize: tournament.prize ?? "",
        format: tournament.format ?? "",
        scoringSystem: tournament.scoringSystem ?? "",
        matchDuration: tournament.matchDuration ?? 60,
        elimMatchDuration: tournament.elimMatchDuration ?? null,
        maxMatchesPerPlayerPerDay: tournament.maxMatchesPerPlayerPerDay ?? null,
        maxUnavailableTotalHours: tournament.maxUnavailableTotalHours ?? 0,
        hasShirts: tournament.hasShirts ?? false,
        useSeeding: tournament.useSeeding ?? false,
        requirePaymentToConfirm: tournament.requirePaymentToConfirm ?? false,
        registrationDeadline: regDeadline,
        timezone: tz,
        status: tournament.status as FormData["status"],
        tier: tournament.tier ?? "BRONZE",
        // Textos null: sin texto. Los otros tres no vienen de un back anterior
        // a B5-1: los valores por defecto de la base de datos
        description: tournament.description ?? "",
        rules: tournament.rules ?? "",
        participantsVisibility: tournament.participantsVisibility ?? "PUBLIC",
        showClubInsteadOfCourt: tournament.showClubInsteadOfCourt ?? false,
        hideFromAppAfterDays: tournament.hideFromAppAfterDays ?? null,
      },
      // Si el torneo vuelve a llegar cambiado (al guardar las jornadas, que van
      // aparte), lo que se está editando se queda: solo se pone al día lo demás
      { keepDirtyValues: true },
    );
  }, [tournament, original, reset]);

  const formShown = !!tournament && !isRueda && role !== null && canEdit;
  useEffect(() => {
    if (!formShown || jumpedToAdvanced.current || window.location.hash !== "#avanzado") return;
    jumpedToAdvanced.current = true;
    setAdvancedOpen(true);
    document.getElementById("avanzado")?.scrollIntoView({ block: "start" });
  }, [formShown]);

  // Tras cada pintado: si un envío ha fallado, el foco va al primer campo con
  // fallo (el pie de acciones está abajo y el campo puede quedar lejos)
  useEffect(() => {
    if (!focusFirstError.current) return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!target) return;
    focusFirstError.current = false;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  });

  const save = useMutation({
    // El estado y el cierre de inscripciones, solo si se han tocado
    // La descripción y las normas, sin los espacios de los bordes: vacías (null) se quitan
    mutationFn: (data: FormData & { force?: boolean }) =>
      adminService.tournaments.update(
        id,
        tournamentUpdatePayload(
          {
            ...data,
            description: plainTextOrNull(data.description),
            rules: plainTextOrNull(data.rules),
          },
          dirtyFields,
        ),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tournament", id] });
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      // Con otra zona, los partidos con hora cambian de instante
      qc.invalidateQueries({ queryKey: ["matches", id] });
      toast.success(`${league ? "Liga actualizada" : "Torneo actualizado"} correctamente`);
      router.push(`${base}/${id}`);
    },
    onError: (err: Error, variables) => {
      // Convención «Confirma para…»: el dueño puede forzar transiciones no
      // estándar (reabrir FINISHED→ONGOING, cerrar con categorías pendientes…)
      const message = err.message;
      if (!variables.force && /Confirma para/i.test(message)) {
        setPendingForce({ data: variables, message });
        return;
      }
      toast.error(message || `Error al actualizar ${league ? "la liga" : "el torneo"}`);
    },
  });

  if (isLoading || isRueda || role === null) return <Loading />;

  if (!tournament) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Editar torneo" />
        <Card>
          <p className="text-sm text-muted-foreground">Torneo no encontrado o sin permisos.</p>
        </Card>
      </PageContainer>
    );
  }

  const listLabel = league ? "Ligas" : "Torneos";
  const breadcrumbs = [
    { label: listLabel, href: base },
    { label: tournament.name, href: `${base}/${id}` },
  ];

  if (!canEdit) {
    return (
      <PageContainer width="narrow">
        <PageHeader title={`Editar ${word}`} breadcrumbs={breadcrumbs} />
        <EmptyState
          kind="first-use"
          icon={Lock}
          title={CLUB_ROLE_FORBIDDEN_MESSAGE}
          action={
            <Link href={base} data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
              Volver a {listLabel}
            </Link>
          }
        />
      </PageContainer>
    );
  }

  const zone = values.timezone ?? tournamentTimeZone(tournament);
  // El estado guardado: desde él se ve qué cambios son los habituales
  const savedStatus = (tournament.status?.toUpperCase() ?? "DRAFT") as TournamentStatus;
  const nextStatuses = standardNextStatuses(savedStatus);
  const started = tournament.status === "ONGOING" || tournament.status === "FINISHED";
  // Parejas con inscripción viva (ocupan plaza o esperan una)
  const activeRegistrations = (tournament.categories ?? []).reduce(
    (s, c) => s + c.occupiedCount + c.waitlistCount,
    0,
  );
  const changes = Object.keys(dirtyFields).length;

  /**
   * Cambia un campo que no va con `register`. Tras un envío fallido se
   * revalida al momento (y `deps`, los que dependen de él), como los demás.
   */
  const change = <P extends Path<FormData>>(name: P, value: PathValue<FormData, P>, deps?: Path<FormData>[]) => {
    setValue(name, value, { shouldDirty: true, shouldValidate: isSubmitted });
    if (isSubmitted && deps) void trigger(deps);
  };

  /** Los campos de «Lo que ven los jugadores». */
  const setVisibility = (patch: Partial<TournamentVisibility>) => {
    if (patch.participantsVisibility !== undefined) change("participantsVisibility", patch.participantsVisibility);
    if (patch.showClubInsteadOfCourt !== undefined) change("showClubInsteadOfCourt", patch.showClubInsteadOfCourt);
    if ("hideFromAppAfterDays" in patch) change("hideFromAppAfterDays", patch.hideFromAppAfterDays ?? null);
  };

  /** Guarda, pidiendo antes confirmación si cambia a un estado delicado. */
  const saveOrConfirmStatus = (data: FormData) => {
    const statusChanged = dirtyFields.status && data.status !== savedStatus;
    if (statusChanged && DELICATE_STATUSES.includes(data.status)) {
      setPendingStatus(data);
    } else {
      save.mutate(data);
    }
  };

  const onValid = (data: FormData) => {
    // Un cierre que había no se puede quitar desde aquí (vacío no se manda y
    // el back conserva el de antes): mejor decirlo
    if (!data.registrationDeadline && tournament.registrationDeadline) {
      setError("registrationDeadline", { message: "No se puede quitar el cierre de inscripciones: pon una fecha" });
      focusFirstError.current = true;
      return;
    }
    // El back valida imageUrl con @IsUrl() y "" lo rechaza con un 400: null la quita
    const sanitized: FormData = { ...data, imageUrl: data.imageUrl?.trim() ? data.imageUrl : null };
    // Otra zona con partidos con hora: cambian de instante, así que se confirma
    const zoneChanged = sanitized.timezone !== tournamentTimeZone(tournament);
    if (zoneChanged && scheduledMatches > 0) {
      setPendingZone(sanitized);
      return;
    }
    saveOrConfirmStatus(sanitized);
  };

  const clubField = isClubUser ? (
    // Solo lectura: el del club edita siempre en el suyo
    <Field label="Club">
      <Input readOnly value={myClub ? `${myClub.name} — ${myClub.city}` : (tournament.club?.name ?? "")} />
    </Field>
  ) : (
    <Field label="Club" error={errors.clubId?.message}>
      <Select
        name="clubId"
        value={values.clubId ?? ""}
        onChange={(e) => change("clubId", e.target.value)}
        placeholder="Selecciona un club…"
        options={clubs.map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` }))}
      />
    </Field>
  );

  return (
    <PageContainer width="narrow">
      <PageHeader title={`Editar ${word}`} breadcrumbs={breadcrumbs} />

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) =>
          void handleSubmit(onValid, () => {
            focusFirstError.current = true;
          })(e)
        }
        aria-busy={save.isPending || undefined}
      >
        <div className="space-y-5">
          {activeRegistrations > 0 && (
            <Banner tone="warning">
              {league ? "Esta liga" : "Este torneo"} tiene{" "}
              <strong>{formatCount(activeRegistrations, "pareja inscrita", "parejas inscritas")}</strong>. Los cambios
              en fechas o formato pueden afectarles.
            </Banner>
          )}

          <Section title="Información básica">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Nombre ${league ? "de la liga" : "del torneo"}`} error={errors.name?.message}>
                <Input {...register("name")} placeholder="AMT GOLD MADRID" autoComplete="off" />
              </Field>
              {clubField}
              <Field label="Premio" optional error={errors.prize?.message}>
                <Input {...register("prize")} placeholder="5.000 € + trofeo" />
              </Field>
              <FormDateField
                label="Fecha de inicio"
                name="startDate"
                value={values.startDate ?? ""}
                // El error del cierre depende del inicio y se revalida al cambiarlo
                onChange={(v) => change("startDate", v, ["registrationDeadline"])}
                error={errors.startDate?.message}
              />
              <FormDateField
                label={league ? "Fin de la liga" : "Fecha de fin"}
                name="endDate"
                value={values.endDate ?? ""}
                onChange={(v) => change("endDate", v, ["groupsEndDate"])}
                error={errors.endDate?.message}
              />
              {league && (
                <FormDateField
                  label="Fin de la fase de grupos"
                  name="groupsEndDate"
                  value={values.groupsEndDate ?? ""}
                  onChange={(v) => change("groupsEndDate", v)}
                  error={errors.groupsEndDate?.message}
                />
              )}
            </div>
            <TournamentBannerField value={values.imageUrl ?? ""} onChange={(url) => change("imageUrl", url)} />
            <PlainTextField
              label={`Sobre ${league ? "la liga" : "el torneo"}`}
              name="description"
              value={values.description ?? ""}
              onChange={(v) => change("description", v)}
              max={TOURNAMENT_DESCRIPTION_MAX}
              placeholder={`Qué es ${league ? "la liga" : "el torneo"}, a quién va dirigido, qué incluye…`}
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
          </Section>

          <Section title="Configuración" hint="Formato, puntuación y horarios.">
            <TierChoice value={values.tier ?? "BRONZE"} onChange={(v) => change("tier", v)} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Formato">
                <Select
                  name="format"
                  value={values.format ?? ""}
                  onChange={(e) => change("format", e.target.value)}
                  options={FORMAT_OPTIONS}
                />
              </Field>
              <Field label="Sistema de puntuación">
                <Select
                  name="scoringSystem"
                  value={values.scoringSystem ?? ""}
                  onChange={(e) => change("scoringSystem", e.target.value)}
                  options={SCORING_OPTIONS}
                />
              </Field>
              <Field label="Duración por partido (grupos)">
                <Select
                  name="matchDuration"
                  value={String(values.matchDuration ?? 60)}
                  onChange={(e) => change("matchDuration", Number(e.target.value))}
                  options={matchDurationOptions(values.matchDuration)}
                />
              </Field>
              <Field label="Duración por partido (eliminatoria)" error={errors.elimMatchDuration?.message}>
                <Select
                  name="elimMatchDuration"
                  value={String(values.elimMatchDuration ?? "")}
                  onChange={(e) => change("elimMatchDuration", e.target.value === "" ? null : Number(e.target.value))}
                  options={[
                    { value: "", label: "Igual que grupos" },
                    ...matchDurationOptions(values.elimMatchDuration ?? undefined),
                  ]}
                />
              </Field>
              <Field label="Máximo de partidos por jugador y día" error={errors.maxMatchesPerPlayerPerDay?.message}>
                <Select
                  name="maxMatchesPerPlayerPerDay"
                  value={String(values.maxMatchesPerPlayerPerDay ?? "")}
                  onChange={(e) =>
                    change("maxMatchesPerPlayerPerDay", e.target.value === "" ? null : Number(e.target.value))
                  }
                  options={MAX_MATCHES_OPTIONS}
                />
              </Field>
              <Field
                label={'Máximo de franjas "no puedo" por pareja, en total'}
                hint="0 = sin límite · suma de todos los días"
                error={errors.maxUnavailableTotalHours?.message}
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  {...register("maxUnavailableTotalHours", { valueAsNumber: true })}
                />
              </Field>
              <Field
                label="Zona horaria"
                hint={`Las horas ${league ? "de la liga" : "del torneo"} (jornadas, partidos y cierre) van en esta zona. Si la cambias, los partidos y el cierre mantienen su hora del reloj en la zona nueva.`}
                error={errors.timezone?.message}
              >
                <Select
                  name="timezone"
                  value={zone}
                  // El cierre se queda como está: conserva su hora del reloj en la zona nueva
                  onChange={(e) => change("timezone", e.target.value)}
                  options={timeZoneOptions(tournament.timezone)}
                />
              </Field>
              <Field
                label="Cierre de inscripciones"
                hint={`Hora ${league ? "de la liga" : "del torneo"} (${timeZoneLabel(zone)})`}
                error={errors.registrationDeadline?.message}
              >
                <Input type="datetime-local" {...register("registrationDeadline")} />
              </Field>
            </div>
            <OptionCheckbox
              title={`${league ? "La liga" : "El torneo"} incluye camisetas`}
              help="Los jugadores indican su talla al inscribirse."
              checked={values.hasShirts ?? false}
              onCheckedChange={(checked) => change("hasShirts", checked)}
            />
            <OptionCheckbox
              title="Usar cabezas de serie en el cuadro"
              help="Las parejas se reparten en los grupos y el cuadro según su ranking SPA. Sin marcar, el sorteo es aleatorio."
              checked={values.useSeeding ?? false}
              onCheckedChange={(checked) => change("useSeeding", checked)}
            />
            <OptionCheckbox
              title="Exigir el pago para confirmar"
              help="Ninguna pareja pasa a confirmada hasta que se cobre a cada uno de sus jugadores. Activarlo no cambia las ya confirmadas."
              checked={values.requirePaymentToConfirm ?? false}
              onCheckedChange={(checked) => change("requirePaymentToConfirm", checked)}
            />
          </Section>

          <Section title="Lo que ven los jugadores" hint="La lista de inscritos, la pista y el listado de la app.">
            <TournamentVisibilityFields
              value={{
                participantsVisibility: values.participantsVisibility ?? "PUBLIC",
                showClubInsteadOfCourt: values.showClubInsteadOfCourt ?? false,
                hideFromAppAfterDays: values.hideFromAppAfterDays ?? null,
              }}
              onChange={setVisibility}
              hideFromAppError={errors.hideFromAppAfterDays?.message}
            />
          </Section>

          {/* Jornadas y horarios (editar = crear, solo durante el montaje): se guardan aparte */}
          <Section
            title={league ? "Días de juego" : "Jornadas y horarios"}
            hint={
              started
                ? league
                  ? "La liga ya ha empezado: los días de juego no se pueden editar."
                  : "El torneo ya ha empezado: las jornadas no se pueden editar."
                : league
                  ? "Edita los días de la semana en que se juega y sus franjas horarias."
                  : "Edita los días y tramos horarios del torneo."
            }
          >
            <div>
              <Button
                type="button"
                variant="secondary"
                size="md"
                iconStart={CalendarDays}
                disabled={started}
                onClick={() => setShowSchedule(true)}
              >
                {league ? "Editar días de juego" : "Editar jornadas"}
              </Button>
            </div>
          </Section>

          {/* Avanzado: el estado avanza solo con la preparación (ficha → Resumen);
              aquí queda para corregirlo a mano */}
          <details
            id="avanzado"
            open={advancedOpen}
            onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
            className="group rounded-lg border border-border bg-card text-card-foreground"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 text-base font-semibold xl:px-5 [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-90" />
              Avanzado
            </summary>
            <div className="space-y-4 px-4 pb-4 xl:px-5 xl:pb-5">
              <p className="text-sm text-muted-foreground">
                El estado avanza solo al completar la preparación {league ? "de la liga" : "del torneo"} (en su ficha,
                pestaña Resumen): abrir inscripciones, cerrarlas y publicar y avisar. Cámbialo aquí solo para
                corregirlo a mano.
              </p>
              <Field
                label="Estado"
                className="sm:max-w-sm"
                hint={
                  nextStatuses.length > 0
                    ? `Desde «${TOURNAMENT_STATUS_LABEL[savedStatus]}», lo habitual es pasar a ${nextStatuses.map((s) => `«${TOURNAMENT_STATUS_LABEL[s]}»`).join(", ")}. Los demás cambios piden confirmar al guardar.`
                    : `Desde «${TOURNAMENT_STATUS_LABEL[savedStatus]}», cualquier cambio pide confirmar al guardar.`
                }
              >
                <Select
                  name="status"
                  value={values.status ?? savedStatus}
                  onChange={(e) => change("status", e.target.value as FormData["status"])}
                  // Los saltos que no son el paso habitual desde el estado guardado lo dicen
                  options={STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: isStandardTransition(savedStatus, o.value) ? o.label : `${o.label} · pide confirmar`,
                  }))}
                />
              </Field>
            </div>
          </details>
        </div>

        <ActionBar
          visible={isDirty}
          className="mt-6"
          status={formatCount(changes, "cambio sin guardar", "cambios sin guardar")}
          secondary={
            <Button type="button" variant="secondary" size="md" disabled={save.isPending} onClick={() => reset()}>
              Descartar
            </Button>
          }
          primary={
            <Button type="submit" size="lg" loading={save.isPending} loadingLabel="Guardando…">
              Guardar cambios
            </Button>
          }
        />
      </form>

      <ConfirmModal
        open={!!pendingStatus}
        title="Cambio de estado"
        description={`¿Confirmas cambiar el estado a «${pendingStatus ? TOURNAMENT_STATUS_LABEL[pendingStatus.status] : ""}»? Esta acción puede afectar a inscripciones y partidos en curso.`}
        confirmLabel="Sí, cambiar estado"
        danger
        onConfirm={() => {
          if (pendingStatus) save.mutate(pendingStatus);
          setPendingStatus(null);
        }}
        onClose={() => setPendingStatus(null)}
      />

      <ConfirmModal
        open={!!pendingZone}
        title="Cambio de zona horaria"
        description={`${league ? "La liga" : "El torneo"} tiene ${formatCount(scheduledMatches, "partido", "partidos")} con hora. Al pasar a ${timeZoneLabel(pendingZone?.timezone ?? "")}, los partidos y el cierre de inscripciones mantienen su hora del reloj (las 10:00 seguirán siendo las 10:00, ahora en la zona nueva). ¿Cambiar la zona?`}
        confirmLabel="Sí, cambiar la zona"
        onConfirm={() => {
          const data = pendingZone;
          setPendingZone(null);
          if (data) saveOrConfirmStatus(data);
        }}
        onClose={() => setPendingZone(null)}
      />

      <ConfirmModal
        open={!!pendingForce}
        title="¿Continuar de todas formas?"
        description={pendingForce?.message ?? ""}
        confirmLabel="Sí, continuar"
        danger
        onConfirm={() => {
          if (pendingForce) save.mutate({ ...pendingForce.data, force: true });
          setPendingForce(null);
        }}
        onClose={() => setPendingForce(null)}
      />

      {showSchedule && league && (
        <LeagueDaysDialog
          open={showSchedule}
          onClose={() => setShowSchedule(false)}
          tournamentId={id}
          initialDays={tournament.schedule ?? []}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["admin-tournament", id] });
            qc.invalidateQueries({ queryKey: ["tournament", id] });
          }}
        />
      )}

      {showSchedule && !league && (
        <TournamentDaysDialog
          open={showSchedule}
          onClose={() => setShowSchedule(false)}
          tournamentId={id}
          initialDays={scheduleEditorDays(tournament)}
          // Las fechas guardadas: las jornadas se guardan aparte del formulario
          startDate={dateOnlyKey(tournament.startDate)}
          endDate={dateOnlyKey(tournament.endDate)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["admin-tournament", id] })}
        />
      )}

      {leaveGuard}
    </PageContainer>
  );
}
