"use client";

import { Header } from "@/components/admin/header";
import { Field, Input, CustomSelect, TierPicker } from "@/components/admin/form";
import { TournamentImageUploader } from "@/components/admin/tournament-image-uploader";
import { PlainTextField, TournamentVisibilityFields, type TournamentVisibility } from "@/components/admin/tournament-options-fields";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { LeagueDaysDialog } from "@/components/admin/league-days-dialog";
import { ScheduleEditorDialog } from "@/components/admin/schedule-editor-dialog";
import { adminService } from "@/lib/services/admin";
import { TOURNAMENT_STATUS_LABEL } from "@/lib/constants";
import { useRole, isClub } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { hasDate } from "@/lib/utils/match-status";
import { tournamentUpdatePayload } from "@/lib/utils/tournament-update";
import { registrationDeadlineIssue } from "@/lib/utils/registration-deadline";
import { isStandardTransition, standardNextStatuses } from "@/lib/utils/tournament-status";
import {
  dateOnlyKey,
  timeZoneLabel,
  timeZoneOptions,
  toZonedDateTimeInput,
  tournamentTimeZone,
} from "@/lib/utils/time-zone";
import {
  HIDE_FROM_APP_MAX_DAYS,
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  matchDurationOptions,
  plainTextOrNull,
  textTooLong,
  tooLongMessage,
} from "@/lib/utils/tournament-options";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, Loader2, Save } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { kindWord, tournamentsBase } from "@/lib/league";
import { z } from "zod";
import type { TournamentStatus } from "@/types";

/** Lo que tenía el torneo al abrir el formulario (para saber qué se ha tocado). */
interface Original {
  registrationDeadline: string;
  startDate:            string;
  timezone:             string;
}

// ── Schema ───────────────────────────────────────────────────────────────
const HIDE_DAYS_MESSAGE = `Entre 0 y ${HIDE_FROM_APP_MAX_DAYS} días`;

const makeSchema = (original: { current: Original | null }) => z.object({
  name:                 z.string().min(3, "Nombre requerido"),
  clubId:               z.string().min(1, "Club requerido"),
  imageUrl:             z.string().nullable().optional(),
  startDate:            z.string().min(1, "Fecha de inicio requerida"),
  endDate:              z.string().min(1, "Fecha de fin requerida"),
  // Solo en una liga (el formulario de un torneo no lo trae): fin de la fase de grupos
  groupsEndDate:        z.string().optional(),
  prize:                z.string().optional(),
  tier:                 z.enum(["BRONZE", "SILVER", "GOLD", "PLATINUM"]),
  format:               z.string().optional(),
  scoringSystem:        z.string().optional(),
  matchDuration:             z.number().optional(),
  elimMatchDuration:         z.number().min(15).max(180).nullable().optional(),
  maxMatchesPerPlayerPerDay: z.number().min(1).max(10).nullable().optional(),
  maxUnavailableTotalHours:  z.number().min(0).optional(),
  hasShirts:                 z.boolean().optional(),
  useSeeding:                z.boolean().optional(),
  requirePaymentToConfirm:   z.boolean().optional(),
  registrationDeadline:      z.string().optional(),
  timezone:                  z.string().min(1),
  status:               z.enum(["DRAFT", "OPEN", "DRAW", "SCHEDULED", "ONGOING", "FINISHED", "CANCELLED"]),
  // Texto plano; se manda sin los espacios de los bordes, y vacío lo quita
  description:               z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_DESCRIPTION_MAX), tooLongMessage(TOURNAMENT_DESCRIPTION_MAX)),
  rules:                     z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_RULES_MAX), tooLongMessage(TOURNAMENT_RULES_MAX)),
  participantsVisibility:    z.enum(["PUBLIC", "REGISTERED_ONLY", "HIDDEN_UNTIL_START"]),
  showClubInsteadOfCourt:    z.boolean(),
  // null: no se quita nunca del listado de la app
  hideFromAppAfterDays:      z.number({ error: HIDE_DAYS_MESSAGE }).int(HIDE_DAYS_MESSAGE).min(0, HIDE_DAYS_MESSAGE).max(HIDE_FROM_APP_MAX_DAYS, HIDE_DAYS_MESSAGE).nullable(),
}).superRefine((data, ctx) => {
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "La fecha de fin no puede ser anterior a la de inicio" });
  }
  // Liga: obligatorio, posterior al inicio y no posterior al fin (como el back)
  if (data.groupsEndDate !== undefined) {
    if (!data.groupsEndDate) {
      ctx.addIssue({ code: "custom", path: ["groupsEndDate"], message: "Indica el fin de la fase de grupos" });
    } else if (data.startDate && data.endDate && (data.groupsEndDate <= data.startDate || data.groupsEndDate > data.endDate)) {
      ctx.addIssue({ code: "custom", path: ["groupsEndDate"], message: "Debe ser posterior al inicio y no posterior al fin de la liga" });
    }
  }
  // La regla del asistente y del back, en la zona del torneo y sin exigir que
  // sea futuro (un torneo pasado se tiene que poder guardar). Solo si cambia
  // el cierre o el inicio, como el back: un cierre guardado con la regla de
  // antes (que dejaba las 00:00-02:00 del día de inicio) no impide guardar lo
  // demás. Cambiar la zona no cuenta: el cierre conserva su hora del reloj
  const o = original.current;
  const touched =
    !o ||
    data.registrationDeadline !== o.registrationDeadline ||
    data.startDate !== o.startDate;
  const issue = data.registrationDeadline && touched
    ? registrationDeadlineIssue(data.registrationDeadline, data.startDate, { timeZone: data.timezone })
    : null;
  if (issue) ctx.addIssue({ code: "custom", path: ["registrationDeadline"], message: issue });
});

type FormData = z.infer<ReturnType<typeof makeSchema>>;

// ── Main Page ─────────────────────────────────────────────────────────────
export default function EditarTorneoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc     = useQueryClient();
  const [pendingData, setPendingData] = useState<FormData | null>(null);
  // Cambio de zona con partidos con hora, a la espera de confirmar
  const [pendingZone, setPendingZone] = useState<FormData | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  // «Avanzado» (el estado a mano) abierto y a la vista si se llega con
  // #avanzado (desde la preparación), una vez pintado el formulario
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const jumpedToAdvanced = useRef(false);

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["admin-tournament", id],
    queryFn:  () => adminService.tournaments.adminDetail(id),
  });

  // Para pedir confirmación al cambiar la zona si ya hay partidos con hora
  const { data: matches = [] } = useQuery({
    queryKey: ["matches", id],
    queryFn:  () => adminService.matches.list(id),
  });
  const scheduledMatches = matches.filter(hasDate).length;

  useEffect(() => {
    if (!tournament || jumpedToAdvanced.current || window.location.hash !== "#avanzado") return;
    jumpedToAdvanced.current = true;
    setAdvancedOpen(true);
    document.getElementById("avanzado")?.scrollIntoView({ block: "start" });
  }, [tournament]);

  // ADMIN ve el listado completo; CLUB solo carga su propio club (el listado
  // 403earía igualmente). El campo Club es read-only para CLUB.
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  // Sin escribir «tournaments» el formulario se ve entero, con los campos
  // deshabilitados y sin guardar (el back rechazaría el cambio)
  const canEdit = useClubAccess().can("tournaments", "write");

  const { data: clubs = [] } = useQuery({
    queryKey: ["admin-clubs"],
    queryFn:  () => adminService.clubs.list(),
    // Hasta conocer el rol (sale del token tras el primer pintado) no se pide:
    // un club recibía un 403 del listado de AMT
    enabled:  role !== null && !isClubUser,
  });

  const { data: myClub } = useQuery({
    queryKey: ["my-club", myClubId],
    queryFn:  () => adminService.clubs.findOne(myClubId!),
    enabled:  isClubUser && !!myClubId,
  });

  // Parejas con inscripción viva (ocupan plaza o esperan una): antes se
  // contaban filas, también las canceladas y las dos de una pareja espejo
  const activeRegistrations = (tournament?.categories ?? []).reduce(
    (s, c) => s + c.occupiedCount + c.waitlistCount,
    0,
  );

  const league = tournament?.kind === "LEAGUE";
  const base   = tournamentsBase(tournament?.kind);
  const word   = kindWord(tournament?.kind);

  // Una rueda se edita en su ficha (pestaña Ajustes): este formulario es de torneos y de ligas,
  // y el back rechazaría casi todo lo que cambia. Un enlace que la abre por aquí pasa a su ficha
  const isRueda = tournament?.kind === "RUEDA";
  useEffect(() => {
    if (isRueda) router.replace(`${base}/${id}`);
  }, [isRueda, base, id, router]);

  const original = useRef<Original | null>(null);
  const schema = useMemo(() => makeSchema(original), []);
  const { register, handleSubmit, reset, watch, setValue, setError, formState: { errors, isDirty, dirtyFields } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (!tournament) return;

    const tz = tournamentTimeZone(tournament);
    // Fechas de calendario: el día guardado, no el del navegador
    const startStr   = dateOnlyKey(tournament.startDate);
    const endStr     = dateOnlyKey(tournament.endDate);
    // En la hora del torneo, y al guardar se manda con su zona
    // (zonedDateTimeToIso): sin zona, cada guardado lo movía 1-2 h
    const regDeadline = toZonedDateTimeInput(tournament.registrationDeadline, tz);
    original.current = { registrationDeadline: regDeadline, startDate: startStr, timezone: tz };

    reset({
      name:                 tournament.name,
      clubId:               tournament.club?.id ?? "",
      imageUrl:             tournament.imageUrl ?? "",
      startDate:            startStr,
      endDate:              endStr,
      ...(tournament.kind === "LEAGUE" ? { groupsEndDate: dateOnlyKey(tournament.groupsEndDate) } : {}),
      prize:                tournament.prize ?? "",
      format:               tournament.format ?? "",
      scoringSystem:        tournament.scoringSystem ?? "",
      matchDuration:             tournament.matchDuration ?? 60,
      elimMatchDuration:         tournament.elimMatchDuration ?? null,
      maxMatchesPerPlayerPerDay: tournament.maxMatchesPerPlayerPerDay ?? null,
      maxUnavailableTotalHours:  tournament.maxUnavailableTotalHours ?? 0,
      hasShirts:                 tournament.hasShirts ?? false,
      useSeeding:                tournament.useSeeding ?? false,
      requirePaymentToConfirm:   tournament.requirePaymentToConfirm ?? false,
      registrationDeadline:      regDeadline,
      timezone:                  tz,
      status:               tournament.status as FormData["status"],
      tier:                 tournament.tier ?? "BRONZE",
      // Textos null: sin texto. Los otros tres no vienen de un back anterior
      // a B5-1: los valores por defecto de la base de datos
      description:               tournament.description ?? "",
      rules:                     tournament.rules ?? "",
      participantsVisibility:    tournament.participantsVisibility ?? "PUBLIC",
      showClubInsteadOfCourt:    tournament.showClubInsteadOfCourt ?? false,
      hideFromAppAfterDays:      tournament.hideFromAppAfterDays ?? null,
    });
  }, [tournament, reset]);

  const save = useMutation({
    // El estado y el cierre de inscripciones, solo si se han tocado
    // La descripción y las normas, sin los espacios de los bordes: vacías (null) se quitan
    mutationFn: (data: FormData & { force?: boolean }) =>
      adminService.tournaments.update(id, tournamentUpdatePayload({
        ...data,
        description: plainTextOrNull(data.description),
        rules:       plainTextOrNull(data.rules),
      }, dirtyFields)),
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
      // Convención "Confirma para…": el admin (dueño) puede forzar transiciones no
      // estándar (reabrir FINISHED→ONGOING, cerrar con categorías pendientes…).
      const msg: string = err?.message ?? "";
      if (!variables.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        save.mutate({ ...variables, force: true });
        return;
      }
      toast.error(msg || `Error al actualizar ${league ? "la liga" : "el torneo"}`);
    },
  });

  if (isLoading || isRueda) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title="Editar torneo" />
        <div className="p-6 space-y-4 max-w-3xl mx-auto w-full">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-14 rounded-lg bg-card animate-pulse border border-border" />
          ))}
        </div>
      </div>
    );
  }

  if (!tournament) return null;

  // eslint-disable-next-line react-hooks/incompatible-library
  const imageUrlValue = watch("imageUrl") ?? "";
  // El estado guardado: desde él se ve qué cambios son los habituales
  const savedStatus = (tournament.status?.toUpperCase() ?? "DRAFT") as TournamentStatus;

  /** Guarda, pidiendo antes confirmación si cambia a un estado delicado. */
  const saveOrConfirmStatus = (data: FormData) => {
    const DESTRUCTIVE = ["DRAW", "SCHEDULED", "ONGOING", "FINISHED", "CANCELLED"];
    const statusChanged =
      tournament && dirtyFields.status && data.status !== tournament.status?.toUpperCase();
    if (statusChanged && DESTRUCTIVE.includes(data.status)) {
      setPendingData(data);
    } else {
      save.mutate(data);
    }
  };

  /** Los campos de «Lo que ven los jugadores»; tras guardar con errores, revalida. */
  const setVisibility = (patch: Partial<TournamentVisibility>) => {
    const options = { shouldDirty: true, shouldValidate: !!errors.hideFromAppAfterDays };
    if (patch.participantsVisibility !== undefined) setValue("participantsVisibility", patch.participantsVisibility, options);
    if (patch.showClubInsteadOfCourt !== undefined) setValue("showClubInsteadOfCourt", patch.showClubInsteadOfCourt, options);
    if ("hideFromAppAfterDays" in patch) setValue("hideFromAppAfterDays", patch.hideFromAppAfterDays ?? null, options);
  };

  return (
    <div className="flex flex-col min-h-full">
      <Header title={`Editar ${word}`} />

      <div className="flex-1 p-6 max-w-3xl mx-auto w-full space-y-6">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link href={base} className="hover:text-foreground flex items-center gap-1">
            <ChevronLeft size={14} /> {league ? "Ligas" : "Torneos"}
          </Link>
          <span>/</span>
          <Link href={`${base}/${id}`} className="hover:text-foreground truncate max-w-[200px]">
            {tournament.name}
          </Link>
          <span>/</span>
          <span className="text-foreground">Editar</span>
        </div>

        {activeRegistrations > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-800/40 bg-amber-950/20 px-4 py-3 text-sm text-amber-400">
            <AlertTriangle size={16} className="shrink-0" />
            <span>
              Este torneo tiene <strong>{activeRegistrations} {activeRegistrations === 1 ? "pareja inscrita" : "parejas inscritas"}</strong>. Los cambios en fechas o formato pueden afectarles.
            </span>
          </div>
        )}

        <ConfirmModal
          open={!!pendingData}
          title="Cambio de estado"
          description={`¿Confirmas cambiar el estado a «${pendingData ? TOURNAMENT_STATUS_LABEL[pendingData.status] : ""}»? Esta acción puede afectar a inscripciones y partidos en curso.`}
          confirmLabel="Sí, cambiar estado"
          danger
          onConfirm={() => { if (pendingData) save.mutate(pendingData); setPendingData(null); }}
          onClose={() => setPendingData(null)}
        />

        <ConfirmModal
          open={!!pendingZone}
          title="Cambio de zona horaria"
          description={`El torneo tiene ${scheduledMatches} ${scheduledMatches === 1 ? "partido" : "partidos"} con hora. Al pasar a ${timeZoneLabel(pendingZone?.timezone ?? "")}, los partidos y el cierre de inscripciones mantienen su hora del reloj (las 10:00 seguirán siendo las 10:00, ahora en la zona nueva). ¿Cambiar la zona?`}
          confirmLabel="Sí, cambiar la zona"
          onConfirm={() => { const data = pendingZone; setPendingZone(null); if (data) saveOrConfirmStatus(data); }}
          onClose={() => setPendingZone(null)}
        />

        <form
          onSubmit={handleSubmit((data) => {
            // Un cierre que había no se puede quitar desde aquí (vacío no se
            // manda y el back conserva el de antes): mejor decirlo
            if (!data.registrationDeadline && tournament?.registrationDeadline) {
              setError("registrationDeadline", { message: "No se puede quitar el cierre de inscripciones: pon una fecha" });
              return;
            }
            // Backend valida imageUrl con @IsUrl() — "" lo rechaza con 400.
            // Convertimos a null para que el endpoint la limpie correctamente
            // (semántica de "quitar imagen" del uploader).
            const sanitized: FormData = {
              ...data,
              imageUrl: data.imageUrl?.trim() ? data.imageUrl : null,
            };
            // Otra zona con partidos con hora: cambian de instante, así que se confirma
            const zoneChanged = sanitized.timezone !== tournamentTimeZone(tournament);
            if (zoneChanged && scheduledMatches > 0) {
              setPendingZone(sanitized);
              return;
            }
            saveOrConfirmStatus(sanitized);
          })}
          className="space-y-6"
        >
          <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
          {/* Basic info */}
          <div className="bg-card border border-border rounded-lg p-6 space-y-5 shadow-sm">
            <div>
              <h3 className="font-heading text-lg text-foreground">Información básica</h3>
              <p className="text-sm text-muted-foreground mt-0.5">Datos generales del torneo</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Nombre del torneo" error={errors.name?.message}>
                <Input {...register("name")} placeholder="AMT GOLD MADRID" />
              </Field>
              <Field label="Imagen del banner">
                <TournamentImageUploader
                  value={imageUrlValue}
                  onChange={(url) => setValue("imageUrl", url, { shouldDirty: true })}
                />
              </Field>
              {isClubUser ? (
                <Field label="Club">
                  <Input
                    value={
                      myClub
                        ? `${myClub.name} — ${myClub.city}`
                        : (tournament?.club?.name ?? "Cargando...")
                    }
                    readOnly
                    disabled
                    className="cursor-not-allowed opacity-80"
                  />
                </Field>
              ) : (
                <Field label="Club" error={errors.clubId?.message}>
                  <CustomSelect
                    value={watch("clubId") ?? ""}
                    onChange={(v) => setValue("clubId", v, { shouldValidate: true, shouldDirty: true })}
                    options={[
                      { value: "", label: "Selecciona un club…" },
                      ...clubs.map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` })),
                    ]}
                  />
                </Field>
              )}
              <Field label="Premio (descripción)" error={errors.prize?.message}>
                <Input {...register("prize")} placeholder="5.000 € + trofeo" />
              </Field>
              <Field label="Fecha de inicio" error={errors.startDate?.message}>
                {/* deps: el error del cierre depende del inicio y se revalida al cambiarlo */}
                <Input {...register("startDate", { deps: ["registrationDeadline"] })} type="date" />
              </Field>
              <Field label={league ? "Fin de la liga" : "Fecha de fin"} error={errors.endDate?.message}>
                <Input {...register("endDate", { deps: ["groupsEndDate"] })} type="date" />
              </Field>
              {league && (
                <Field label="Fin de la fase de grupos" error={errors.groupsEndDate?.message}>
                  <Input {...register("groupsEndDate")} type="date" />
                </Field>
              )}
            </div>
            <PlainTextField
              label="Sobre el torneo"
              value={watch("description") ?? ""}
              onChange={(v) => setValue("description", v, { shouldDirty: true, shouldValidate: !!errors.description })}
              max={TOURNAMENT_DESCRIPTION_MAX}
              placeholder="Qué es el torneo, a quién va dirigido, qué incluye…"
              help="Opcional. Texto plano: se enseña tal cual, con sus saltos de línea, en el visor público."
              error={errors.description?.message}
            />
            <PlainTextField
              label="Normas"
              value={watch("rules") ?? ""}
              onChange={(v) => setValue("rules", v, { shouldDirty: true, shouldValidate: !!errors.rules })}
              max={TOURNAMENT_RULES_MAX}
              rows={6}
              placeholder="Puntualidad, bolas, material, qué pasa si no se presenta una pareja…"
              help="Opcional. Texto plano, como la descripción."
              error={errors.rules?.message}
            />
          </div>

          {/* Config */}
          <div className="bg-card border border-border rounded-lg p-6 space-y-5 shadow-sm">
            <div>
              <h3 className="font-heading text-lg text-foreground">Configuración</h3>
              <p className="text-sm text-muted-foreground mt-0.5">Formato, puntuación y estado</p>
            </div>
            
            <Field label="Tier del torneo">
              <TierPicker
                value={watch("tier") ?? "BRONZE"}
                onChange={(v) => setValue("tier", v as FormData["tier"], { shouldValidate: true, shouldDirty: true })}
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <Field label="Formato">
                <CustomSelect
                  options={[
                    { value: "", label: "— Sin especificar —" },
                    { value: "eliminatoria",                    label: "Eliminatoria directa" },
                    { value: "eliminatoria+consolacion",        label: "Eliminatoria + Consolación" },
                    { value: "grupos+eliminatoria",             label: "Grupos + Eliminatoria" },
                    { value: "grupos+eliminatoria+consolacion", label: "Grupos + Elim. + Consolación" },
                    { value: "round-robin",                     label: "Round Robin" },
                  ]}
                  value={watch("format") ?? ""}
                  onChange={(v) => setValue("format", v, { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <Field label="Sistema de puntuación">
                <CustomSelect
                  options={[
                    { value: "", label: "— Sin especificar —" },
                    { value: "AMT+ELO+SPA", label: "Puntos AMT + ELO + SPA" },
                    { value: "AMT",         label: "Solo Puntos AMT" },
                    { value: "ELO",         label: "Solo ELO" },
                  ]}
                  value={watch("scoringSystem") ?? ""}
                  onChange={(v) => setValue("scoringSystem", v, { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <Field label="Duración por partido (grupos)">
                <CustomSelect
                  options={matchDurationOptions(watch("matchDuration"))}
                  value={String(watch("matchDuration") ?? 60)}
                  onChange={(v) => setValue("matchDuration", Number(v), { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <Field label="Duración por partido (eliminatoria)">
                <CustomSelect
                  options={[
                    { value: "", label: "Igual que grupos" },
                    ...matchDurationOptions(watch("elimMatchDuration") ?? undefined),
                  ]}
                  value={String(watch("elimMatchDuration") ?? "")}
                  onChange={(v) => setValue("elimMatchDuration", v === "" ? null : Number(v), { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <Field label="Máx. partidos por jugador/día">
                <CustomSelect
                  options={[
                    { value: "", label: "Sin límite" },
                    { value: "1", label: "1 partido" },
                    { value: "2", label: "2 partidos" },
                    { value: "3", label: "3 partidos" },
                    { value: "4", label: "4 partidos" },
                  ]}
                  value={String(watch("maxMatchesPerPlayerPerDay") ?? "")}
                  onChange={(v) => setValue("maxMatchesPerPlayerPerDay", v === "" ? null : Number(v), { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <Field label="Zona horaria" error={errors.timezone?.message}>
                <CustomSelect
                  options={timeZoneOptions(tournament.timezone)}
                  value={watch("timezone") ?? tournamentTimeZone(tournament)}
                  // El cierre se queda como está: conserva su hora del reloj en la zona nueva
                  onChange={(v) => setValue("timezone", v, { shouldValidate: true, shouldDirty: true })}
                />
                <p className="text-xs text-muted-foreground">
                  Las horas del torneo (jornadas, partidos y cierre) van en esta zona. Si la cambias, los partidos y el cierre mantienen su hora del reloj en la zona nueva.
                </p>
              </Field>
              <Field label="Cierre de inscripciones" error={errors.registrationDeadline?.message}>
                <Input {...register("registrationDeadline")} type="datetime-local" />
                <p className="text-xs text-muted-foreground">
                  Hora del torneo ({timeZoneLabel(watch("timezone") ?? tournamentTimeZone(tournament))})
                </p>
              </Field>
              <Field label="Máx. horas no disponibles (total)">
                <Input
                  type="number"
                  min={0}
                  {...register("maxUnavailableTotalHours", { valueAsNumber: true })}
                />
              </Field>
              <Field label="Camisetas">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer h-10">
                  <input
                    type="checkbox"
                    checked={watch("hasShirts") ?? false}
                    onChange={(e) => setValue("hasShirts", e.target.checked, { shouldDirty: true })}
                    className="accent-[#D4AF37] h-4 w-4"
                  />
                  El torneo incluye camisetas
                </label>
              </Field>
              <Field label="Cabezas de serie">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer h-10">
                  <input
                    type="checkbox"
                    checked={watch("useSeeding") ?? false}
                    onChange={(e) => setValue("useSeeding", e.target.checked, { shouldDirty: true })}
                    className="accent-[#D4AF37] h-4 w-4"
                  />
                  Usar cabezas de serie en el cuadro
                </label>
              </Field>
              <Field label="Pago para confirmar">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer h-10">
                  <input
                    type="checkbox"
                    checked={watch("requirePaymentToConfirm") ?? false}
                    onChange={(e) => setValue("requirePaymentToConfirm", e.target.checked, { shouldDirty: true })}
                    className="accent-[#D4AF37] h-4 w-4"
                  />
                  Exigir el pago para confirmar
                </label>
                <p className="text-xs text-muted-foreground">
                  Ninguna pareja pasa a confirmada hasta que se marque pagado a cada uno de sus jugadores. Activarlo no cambia las ya confirmadas.
                </p>
              </Field>
            </div>
          </div>

          {/* Lo que ven los jugadores */}
          <div className="bg-card border border-border rounded-lg p-6 space-y-5 shadow-sm">
            <div>
              <h3 className="font-heading text-lg text-foreground">Lo que ven los jugadores</h3>
              <p className="text-sm text-muted-foreground mt-0.5">La lista de inscritos, la pista y el listado de la app</p>
            </div>
            <TournamentVisibilityFields
              value={{
                participantsVisibility: watch("participantsVisibility") ?? "PUBLIC",
                showClubInsteadOfCourt: watch("showClubInsteadOfCourt") ?? false,
                hideFromAppAfterDays:   watch("hideFromAppAfterDays") ?? null,
              }}
              onChange={setVisibility}
              hideFromAppError={errors.hideFromAppAfterDays?.message}
            />
          </div>

          {/* Jornadas y horarios (editar = crear, solo durante el montaje) */}
          <div className="rounded-lg border border-border bg-card/40 p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-foreground">{league ? "Días de juego" : "Jornadas y horarios"}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {tournament?.status === "ONGOING" || tournament?.status === "FINISHED"
                    ? (league ? "La liga ya ha empezado: los días de juego no se pueden editar." : "El torneo ya ha empezado: las jornadas no se pueden editar.")
                    : (league ? "Edita los días de la semana en que se juega y sus franjas horarias." : "Edita los días y tramos horarios del torneo.")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSchedule(true)}
                disabled={tournament?.status === "ONGOING" || tournament?.status === "FINISHED"}
                className="px-3 py-1.5 rounded-md border border-border text-sm text-foreground hover:bg-secondary disabled:opacity-50 transition-colors"
              >
                {league ? "Editar días de juego" : "Editar jornadas"}
              </button>
            </div>
          </div>

          {/* Avanzado: el estado avanza solo con la preparación (ficha → Resumen);
              aquí queda para corregirlo a mano */}
          <details
            id="avanzado"
            open={advancedOpen}
            onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
            className="rounded-lg border border-border bg-card/40 p-4"
          >
            <summary className="cursor-pointer text-sm font-semibold text-foreground">Avanzado</summary>
            <p className="text-xs text-muted-foreground mt-2">
              El estado avanza solo al completar la preparación del torneo (en su ficha, pestaña Resumen):
              abrir inscripciones, cerrarlas y publicar y avisar. Cámbialo aquí solo para corregirlo a mano.
            </p>
            <div className="mt-3 max-w-sm">
              <Field label="Estado">
                <CustomSelect
                  // Los saltos que no son el paso habitual desde el estado
                  // guardado lo dicen: antes se ofrecían todos igual y luego
                  // pedía forzar los que no lo eran (p. ej. Sorteo → En curso)
                  options={([
                    { value: "DRAFT",     label: "🔵 Borrador" },
                    { value: "OPEN",      label: "🟢 Abierto (Inscripciones)" },
                    { value: "DRAW",      label: "🟣 Sorteo (Generando cuadro)" },
                    { value: "SCHEDULED", label: "🩵 Programado (Cuadro listo)" },
                    { value: "ONGOING",   label: "🟡 En curso" },
                    { value: "FINISHED",  label: "⚫ Finalizado" },
                    { value: "CANCELLED", label: "🔴 Cancelado" },
                  ] as const).map((o) => ({
                    value: o.value,
                    label: isStandardTransition(savedStatus, o.value) ? o.label : `${o.label} · pide forzar`,
                  }))}
                  value={watch("status") ?? "OPEN"}
                  onChange={(v) => setValue("status", v as FormData["status"], { shouldValidate: true, shouldDirty: true })}
                />
              </Field>
              <p className="text-xs text-muted-foreground mt-2">
                {standardNextStatuses(savedStatus).length > 0
                  ? `Desde «${TOURNAMENT_STATUS_LABEL[savedStatus]}», lo habitual es pasar a ${standardNextStatuses(savedStatus).map((s) => `«${TOURNAMENT_STATUS_LABEL[s]}»`).join(", ")}. Los demás cambios piden confirmar al guardar.`
                  : `Desde «${TOURNAMENT_STATUS_LABEL[savedStatus]}», cualquier cambio pide confirmar al guardar.`}
              </p>
            </div>
          </details>
          </fieldset>

          {/* Actions */}
          <div className="flex items-center justify-between pt-2">
            <Link
              href={`${base}/${id}`}
              className="px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            >
              {canEdit ? "Cancelar" : "Volver"}
            </Link>
            {canEdit && (
              <button
                type="submit"
                disabled={save.isPending || !isDirty}
                className="flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] disabled:opacity-60 transition-colors"
              >
                {save.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {save.isPending ? "Guardando..." : "Guardar cambios"}
              </button>
            )}
          </div>
        </form>
      </div>

      {showSchedule && tournament && league && (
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

      {showSchedule && tournament && !league && (
        <ScheduleEditorDialog
          open={showSchedule}
          onClose={() => setShowSchedule(false)}
          tournamentId={id}
          initialDays={((tournament as any).schedule ?? []).map((d: any) => ({
            date: d.date,
            type: d.type,
            isFinal: d.isFinal,
            slots: d.slots,
            maxUnavailableHours: d.maxUnavailableHours,
          }))}
          // Las fechas guardadas: las jornadas se guardan aparte del formulario
          startDate={dateOnlyKey(tournament.startDate)}
          endDate={dateOnlyKey(tournament.endDate)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["admin-tournament", id] })}
        />
      )}
    </div>
  );
}
