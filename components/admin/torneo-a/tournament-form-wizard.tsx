"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "@/lib/club-permissions";
import { tournamentsBase } from "@/lib/league";
import { adminService, clubTournamentConfigQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import {
  WIZARD_STEPS,
  buildTournamentCreatePayload,
  catSchema,
  configSchema,
  infoSchemaFor,
  scheduleSchema,
  type CatData,
  type ConfigData,
  type InfoData,
  type ScheduleData,
} from "@/lib/tournament-form";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { isClub, useRole } from "@/lib/use-role";
import { cn } from "@/lib/utils";
import { leagueDaysIssue, type LeagueDayForm } from "@/lib/utils/league-days";
import { registrationDeadlineIssue } from "@/lib/utils/registration-deadline";
import { addDaysToKey, tournamentTimeZone } from "@/lib/utils/time-zone";
import {
  DEFAULT_TOURNAMENT_DEFAULTS,
  tournamentDefaultsFromConfig,
  untouchedChanges,
} from "@/lib/utils/tournament-options";
import { WizardCategoriesStep, emptyCategory } from "./tournament-wizard-categories";
import { WizardConfigStep } from "./tournament-wizard-config";
import { WizardInfoStep, type WizardClubs } from "./tournament-wizard-info";
import { WizardLeagueDaysStep, WizardTournamentDaysStep } from "./tournament-wizard-schedule";
import { stepIsValid } from "./tournament-wizard-shared";
import { WizardSummaryStep } from "./tournament-wizard-summary";

const LAST_STEP = WIZARD_STEPS.length;

const LEAVE_MESSAGE = "Perderás todos los datos introducidos en el formulario.";

// Los campos que no van con `register` (club, fechas) empiezan vacíos y no sin
// valor: con `undefined`, zod avisaba en inglés («expected string…») en vez de
// «Fecha de inicio requerida»
const EMPTY_INFO: InfoData = { name: "", clubId: "", startDate: "", endDate: "" };

/** El nombre de cada paso; el del horario, en una liga, son sus días de juego. */
const stepLabel = (num: number, league: boolean) =>
  league && num === 4 ? "Días de juego" : (WIZARD_STEPS.find((s) => s.num === num)?.label ?? "");

/**
 * Dónde va el asistente: «Paso 2 de 5 · Categorías» y la lista de pasos, con el
 * actual marcado (`aria-current="step"`). En pantallas estrechas solo se
 * escribe el nombre del paso actual.
 */
function StepIndicator({ current, league }: { current: number; league: boolean }) {
  return (
    <nav aria-label="Pasos del asistente" className="mb-5">
      <p aria-live="polite" className="mb-3 text-sm font-medium text-foreground">
        Paso {current} de {LAST_STEP} · {stepLabel(current, league)}
      </p>
      <ol className="flex items-center gap-2">
        {WIZARD_STEPS.map((s) => {
          const done = current > s.num;
          const isCurrent = current === s.num;
          return (
            <li
              key={s.num}
              aria-current={isCurrent ? "step" : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 last:flex-none"
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold",
                  done && "border-primary bg-primary text-primary-foreground",
                  isCurrent && "border-primary bg-primary-soft text-foreground",
                  !done && !isCurrent && "border-control text-muted-foreground",
                )}
              >
                {done ? <Check aria-hidden className="size-4" strokeWidth={3} /> : s.num}
              </span>
              <span
                className={cn(
                  "truncate text-sm",
                  isCurrent ? "font-semibold text-foreground" : "hidden text-muted-foreground sm:inline",
                )}
              >
                {stepLabel(s.num, league)}
                {done && <span className="sr-only"> (hecho)</span>}
              </span>
              {s.num < LAST_STEP && (
                <span aria-hidden className={cn("h-px min-w-3 flex-1", done ? "bg-primary" : "bg-border")} />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * «Nuevo torneo» y «Nueva liga» en el diseño nuevo (R3 E4): el asistente de
 * cinco pasos (información, categorías, configuración, horarios o días de
 * juego, y confirmación). Hace lo mismo que la pantalla de hoy
 * (`app/(admin)/torneos/nuevo`): las mismas peticiones, los esquemas y el
 * cuerpo de `lib/tournament-form.ts`, los valores de partida del club y su
 * zona horaria, y la confirmación antes de reintentar cuando no se sabe si se
 * creó. El tipo lo da la ruta (`kind`). Los errores salen en su campo, con el
 * foco en el primero; salir con datos escritos pregunta (`useLeaveGuard`). Sin
 * permiso de escritura en torneos, el aviso en vez del asistente.
 */
export function TournamentFormWizard({ kind }: { kind: "TOURNAMENT" | "LEAGUE" }) {
  const router = useRouter();
  const qc = useQueryClient();
  const league = kind === "LEAGUE";
  const base = tournamentsBase(kind);
  const listLabel = league ? "Ligas" : "Torneos";
  const title = league ? "Nueva liga" : "Nuevo torneo";
  const formRef = useRef<HTMLFormElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState(1);
  const [submitted, setSubmitted] = useState(false);
  // El último intento de crear no tuvo respuesta clara (red, 10 s, 5xx):
  // puede haberse creado, y antes de reintentar se pide confirmación
  const [maybeCreated, setMaybeCreated] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);

  // Lo reunido en cada paso
  const [infoData, setInfoData] = useState<InfoData | null>(null);
  const [catData, setCatData] = useState<CatData | null>(null);
  const [configData, setConfigData] = useState<ConfigData | null>(null);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  // Una liga no tiene un día por fecha: sus días de juego son los de la semana
  // (paso 4). Un torneo los lleva en scheduleData
  const [leagueDays, setLeagueDays] = useState<LeagueDayForm[]>([]);
  // Lo que impide seguir en «Días de juego», tras pulsar «Siguiente»
  const [leagueDaysError, setLeagueDaysError] = useState<string | null>(null);

  // Tras un «Siguiente» con fallos, el foco va al primero en cuanto se pinta
  const focusFirstError = useRef(false);
  const [, setFocusTick] = useState(0);
  const revealFirstError = () => {
    focusFirstError.current = true;
    // Un pintado más, para que el efecto de abajo vea los errores ya en pantalla
    setFocusTick((n) => n + 1);
  };

  // ── Clubes ─────────────────────────────────────────────────────────────
  // AMT ve el listado completo y elige; el equipo de un club solo puede crear
  // para el suyo, así que se carga solo ese (el listado le daría un 403)
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  const canCreate = useClubAccess().can("tournaments", "write");

  const clubsQuery = useQuery({
    queryKey: ["admin-clubs"],
    queryFn: () => adminService.clubs.list(),
    // Hasta conocer el rol (sale del token tras el primer pintado) no se pide:
    // un club recibía un 403 del listado de AMT
    enabled: canCreate && role !== null && !isClubUser,
  });
  const clubs = useMemo(() => clubsQuery.data ?? [], [clubsQuery.data]);

  const myClubQuery = useQuery({
    queryKey: ["my-club", myClubId],
    queryFn: () => adminService.clubs.findOne(myClubId!),
    enabled: canCreate && isClubUser && !!myClubId,
  });
  const myClub = myClubQuery.data;

  // ── Paso 1: información ────────────────────────────────────────────────
  const infoForm = useForm<InfoData>({
    resolver: zodResolver(infoSchemaFor(league)),
    defaultValues: infoData ?? EMPTY_INFO,
    // El foco lo lleva el asistente al primer fallo que se ve: muchos campos no van con `register`
    shouldFocusError: false,
  });

  // El club del equipo de un club va puesto de entrada (no puede cambiarlo).
  // El back lo fuerza de todas formas: esto es UX
  useEffect(() => {
    if (isClubUser && myClubId && !infoForm.getValues("clubId")) {
      infoForm.setValue("clubId", myClubId, { shouldValidate: true });
    }
  }, [isClubUser, myClubId, infoForm]);

  // Las opciones de torneo del club (el propio, o el elegido en el paso 1):
  // los valores con los que empieza cada paso
  const pickedClubId = useWatch({ control: infoForm.control, name: "clubId" });
  const knownClubId = isClubUser ? myClubId : pickedClubId;
  const clubConfigQuery = useQuery({
    queryKey: clubTournamentConfigQK(knownClubId ?? ""),
    queryFn: () => adminService.clubTournamentConfig.get(knownClubId!),
    enabled: canCreate && !!knownClubId,
  });
  const clubDefaults = useMemo(
    () => (clubConfigQuery.data ? tournamentDefaultsFromConfig(clubConfigQuery.data) : null),
    [clubConfigQuery.data],
  );
  // Los valores puestos en cada campo (los de siempre hasta que llegan los del
  // club): lo que sigue igual no lo ha tocado el admin y se puede cambiar
  const applied = useRef({ ...DEFAULT_TOURNAMENT_DEFAULTS, timezone: tournamentTimeZone(null) });

  // La zona del torneo empieza siendo la de su club (el elegido en el paso 1)
  const selectedClub = isClubUser ? myClub : clubs.find((c) => c.id === pickedClubId);
  const clubTimeZone = tournamentTimeZone(selectedClub);

  // ── Paso 2: categorías ─────────────────────────────────────────────────
  const catForm = useForm<CatData>({
    resolver: zodResolver(catSchema),
    // Revalida al cambiar un campo ya tocado: el mensaje de un valor no válido
    // se va al corregirlo
    mode: "onTouched",
    shouldFocusError: false,
    defaultValues: catData ?? {
      categories: [emptyCategory(DEFAULT_TOURNAMENT_DEFAULTS.categorySpots, DEFAULT_TOURNAMENT_DEFAULTS.categoryPrice)],
    },
  });

  // ── Paso 3: configuración ──────────────────────────────────────────────
  const configForm = useForm<ConfigData>({
    resolver: zodResolver(configSchema),
    shouldFocusError: false,
    defaultValues: configData ?? {
      tier: "BRONZE",
      scoringSystem: "AMT+ELO+SPA",
      timezone: tournamentTimeZone(null),
      format: DEFAULT_TOURNAMENT_DEFAULTS.format,
      scoringFormat: DEFAULT_TOURNAMENT_DEFAULTS.scoringFormat,
      matchDuration: DEFAULT_TOURNAMENT_DEFAULTS.matchDuration,
      hasShirts: DEFAULT_TOURNAMENT_DEFAULTS.hasShirts,
      useSeeding: DEFAULT_TOURNAMENT_DEFAULTS.useSeeding,
      requirePaymentToConfirm: DEFAULT_TOURNAMENT_DEFAULTS.requirePaymentToConfirm,
      participantsVisibility: DEFAULT_TOURNAMENT_DEFAULTS.participantsVisibility,
      showClubInsteadOfCourt: DEFAULT_TOURNAMENT_DEFAULTS.showClubInsteadOfCourt,
      hideFromAppAfterDays: DEFAULT_TOURNAMENT_DEFAULTS.hideFromAppAfterDays,
    },
  });

  // ── Paso 4: horarios ───────────────────────────────────────────────────
  const scheduleForm = useForm<ScheduleData>({
    // La entrada y la salida del esquema difieren (los `default`): el resolver es el mismo
    resolver: zodResolver(scheduleSchema) as unknown as Resolver<ScheduleData>,
    shouldFocusError: false,
    defaultValues: scheduleData ?? { days: [] },
  });

  // Genera las jornadas al llegar al paso 4 (solo un torneo: una liga no
  // tiene un día por fecha, elige los días de la semana)
  useEffect(() => {
    if (!league && step === 4 && infoData && scheduleForm.getValues().days.length === 0) {
      const days: ScheduleData["days"] = [];
      // Día a día sobre «YYYY-MM-DD», sin hora: con setDate en hora local, el
      // cambio de hora de marzo repetía una jornada
      for (
        let day = infoData.startDate;
        day <= infoData.endDate && days.length < 366;
        day = addDaysToKey(day, 1)
      ) {
        days.push({
          date: day,
          type: "AMBOS" as const,
          isFinal: false,
          maxUnavailableSlots: 0,
          // El tramo puesto; si llegan los del club, el efecto de abajo lo cambia
          blocks: [{ start: applied.current.dayStartTime, end: applied.current.dayEndTime }],
        });
      }
      scheduleForm.reset({ days });
    }
  }, [league, step, infoData, scheduleForm]);

  // ── Valores de partida: los del club y la zona de su club ──────────────
  // Al entrar en cada paso (y si llegan estando en él), en los campos de ese
  // paso que siguen con el valor puesto. Se compara con el valor y no con el
  // «tocado» del formulario: volver atrás lo reinicia (reset) y se perdía lo
  // cambiado a mano (la zona elegida volvía a la del club)
  useEffect(() => {
    const next = { ...applied.current, ...(clubDefaults ?? {}), timezone: clubTimeZone };
    const was = applied.current;
    const keep = (keys: readonly (keyof typeof next)[]) => {
      applied.current = { ...applied.current, ...Object.fromEntries(keys.map((k) => [k, next[k]])) };
    };

    if (step === 1) {
      const keys = ["description", "rules"] as const;
      const changes = untouchedChanges(infoForm.getValues(), was, next, keys);
      for (const key of keys) {
        const value = changes[key];
        if (value !== undefined) infoForm.setValue(key, value);
      }
      keep(keys);
    } else if (step === 2) {
      // Cada categoría que sigue con el precio y las plazas puestas
      const keys = ["categorySpots", "categoryPrice"] as const;
      catForm.getValues().categories.forEach((c, i) => {
        const changes = untouchedChanges({ categorySpots: c.totalSpots, categoryPrice: c.price }, was, next, keys);
        if (changes.categorySpots !== undefined) catForm.setValue(`categories.${i}.totalSpots`, changes.categorySpots);
        if (changes.categoryPrice !== undefined) catForm.setValue(`categories.${i}.price`, changes.categoryPrice);
      });
      keep(keys);
    } else if (step === 3) {
      const keys = [
        "format", "scoringFormat", "matchDuration", "hasShirts", "useSeeding", "requirePaymentToConfirm",
        "participantsVisibility", "showClubInsteadOfCourt", "hideFromAppAfterDays", "timezone",
      ] as const;
      const changes = untouchedChanges(configForm.getValues(), was, next, keys);
      for (const key of keys) {
        // Con «in»: hideFromAppAfterDays puede pasar a null (nunca)
        if (key in changes) configForm.setValue(key, changes[key] as ConfigData[typeof key]);
      }
      keep(keys);
    } else if (step === 4) {
      const { maxUnavailableTotalHours, days } = scheduleForm.getValues();
      const changes = untouchedChanges({ maxUnavailableTotalHours }, was, next, ["maxUnavailableTotalHours"]);
      if (changes.maxUnavailableTotalHours !== undefined) {
        scheduleForm.setValue("maxUnavailableTotalHours", changes.maxUnavailableTotalHours);
      }
      // Las jornadas que siguen con un solo tramo, el puesto
      if (was.dayStartTime !== next.dayStartTime || was.dayEndTime !== next.dayEndTime) {
        days.forEach((d, i) => {
          const [only] = d.blocks;
          if (d.blocks.length === 1 && only.start === was.dayStartTime && only.end === was.dayEndTime) {
            scheduleForm.setValue(`days.${i}.blocks`, [{ start: next.dayStartTime, end: next.dayEndTime }]);
          }
        });
      }
      keep(["maxUnavailableTotalHours", "dayStartTime", "dayEndTime"]);
    }
  }, [step, clubDefaults, clubTimeZone, infoForm, catForm, configForm, scheduleForm]);

  // ── Salir con datos escritos ───────────────────────────────────────────
  // Con el paso 1 ya dado o algo escrito en él (volver al 1 reinicia el
  // formulario, pero lo escrito sigue siendo lo que se perdería)
  const dirty = step > 1 || infoData !== null || infoForm.formState.isDirty;
  const leaveGuard = useLeaveGuard(dirty, LEAVE_MESSAGE);

  // ── Crear ──────────────────────────────────────────────────────────────
  const create = useMutation({
    mutationFn: () =>
      adminService.tournaments.create(
        buildTournamentCreatePayload({
          league,
          info: infoData!,
          categories: catData!,
          config: configData!,
          schedule: scheduleData,
          leagueDays,
        }),
      ),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(league ? "Liga creada correctamente" : "Torneo creado correctamente");
      router.push(`${base}/${t.id}`);
    },
    onError: (err: Error) => {
      // El botón se vuelve a habilitar siempre (antes había que recargar y
      // perder lo escrito). Con un 4xx el back lo rechazó y no se creó nada.
      // Sin respuesta (red, 30 s de espera) o con un 5xx puede haberse creado
      // (las pistas se asignan después de crearlo): reintentar pide confirmar,
      // y la lista de torneos se refresca para poder comprobarlo
      setSubmitted(false);
      const status = err instanceof ApiError ? err.status : undefined;
      if (status && status < 500) {
        toast.error(err.message);
      } else {
        setMaybeCreated(true);
        qc.invalidateQueries({ queryKey: ["tournaments"] });
        toast.error(
          `${status ? `${err.message}. ` : ""}No se sabe si ${league ? "la liga se ha creado: revisa la lista de ligas" : "el torneo se ha creado: revisa la lista de torneos"} antes de volver a intentarlo`,
        );
      }
    },
  });

  // El cierre: la regla de Editar y del back, y además futuro (el fin es
  // posterior al inicio: no hace falta comprobarlo aparte)
  const deadlineIssue = (value: string, timeZone: string) =>
    registrationDeadlineIssue(value, infoData?.startDate ?? "", { requireFuture: true, timeZone });

  /**
   * Crea el torneo. El cierre se comprobó en el paso 3; si se ha quedado en el
   * pasado mientras tanto (el torneo nacería con las inscripciones cerradas),
   * vuelve al paso 3 con el aviso.
   */
  const submitCreate = () => {
    const issue = deadlineIssue(configData!.registrationDeadline, configData!.timezone);
    if (issue) {
      setStep(3);
      configForm.setError("registrationDeadline", { message: issue });
      revealFirstError();
      return;
    }
    setSubmitted(true);
    create.mutate();
  };

  /** Valida el paso y sigue; con fallos, se queda y lleva el foco al primero. */
  const advance = async () => {
    if (submitted) return;
    if (step === 1) {
      if (!(await stepIsValid(infoForm))) return revealFirstError();
      setInfoData(infoForm.getValues());
      setStep(2);
    } else if (step === 2) {
      if (!(await stepIsValid(catForm))) return revealFirstError();
      setCatData(catForm.getValues());
      setStep(3);
    } else if (step === 3) {
      if (!(await stepIsValid(configForm))) return revealFirstError();
      const cfg = configForm.getValues();
      const issue = deadlineIssue(cfg.registrationDeadline, cfg.timezone);
      if (issue) {
        configForm.setError("registrationDeadline", { message: issue });
        return revealFirstError();
      }
      setConfigData(cfg);
      setStep(4);
    } else if (step === 4) {
      if (league) {
        // Sin fechas que validar: los días de la semana y sus franjas
        const issue = leagueDaysIssue(leagueDays);
        setLeagueDaysError(issue);
        if (issue) return revealFirstError();
        setScheduleData(scheduleForm.getValues());
        setStep(5);
        return;
      }
      if (!(await stepIsValid(scheduleForm))) return revealFirstError();
      setScheduleData(scheduleForm.getValues());
      setStep(5);
    } else if (step === 5) {
      if (maybeCreated) {
        setConfirmRetry(true);
        return;
      }
      submitCreate();
    }
  };

  const goBack = () => {
    if (step === 2 && infoData) infoForm.reset(infoData);
    if (step === 3 && catData) catForm.reset({ categories: catData.categories });
    if (step === 4 && configData) configForm.reset(configData);
    if (step === 5 && scheduleData) scheduleForm.reset(scheduleData);
    setStep((s) => s - 1);
  };

  // Tras cada pintado: si un «Siguiente» ha fallado, el foco va al primer
  // campo con fallo (el pie de acciones está abajo y el campo puede quedar lejos)
  useEffect(() => {
    if (!focusFirstError.current) return;
    focusFirstError.current = false;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wizard-error]');
    if (!target) return;
    target.scrollIntoView?.({ block: "center" });
    target.focus({ preventScroll: true });
  });

  // Al cambiar de paso, se vuelve al principio del asistente (el pie está abajo y el paso nuevo puede ser más corto)
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    indicatorRef.current?.scrollIntoView?.({ block: "start" });
  }, [step]);

  if (role === null) {
    return (
      <PageContainer width="narrow">
        <PageHeader title={title} />
        <Skeleton variant="block" />
      </PageContainer>
    );
  }

  // Crear es escribir «tournaments»: sin permiso no hay nada que rellenar (el
  // back rechazaría el alta), así que el asistente no se abre
  if (!canCreate) {
    return (
      <PageContainer width="narrow">
        <PageHeader title={title} breadcrumbs={[{ label: listLabel, href: base }]} />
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

  const clubSource: WizardClubs = {
    isClubUser,
    myClub,
    clubs,
    loadFailed: isClubUser ? myClubQuery.isError : clubsQuery.isError,
    onRetry: () => void (isClubUser ? myClubQuery.refetch() : clubsQuery.refetch()),
  };
  const summaryClubName =
    (isClubUser ? myClub?.name : clubs.find((c) => c.id === infoData?.clubId)?.name) ?? infoData?.clubId ?? "";
  const word = league ? "la liga" : "el torneo";

  return (
    <PageContainer width="narrow">
      <PageHeader title={title} breadcrumbs={[{ label: listLabel, href: base }]} />
      <div ref={indicatorRef} className="scroll-mt-4">
        <StepIndicator current={step} league={league} />
      </div>

      {/* Sin las opciones del club se sigue con los de siempre, pero se dice */}
      {clubConfigQuery.isError && step < LAST_STEP && (
        <Banner
          tone="warning"
          className="mb-5"
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => void clubConfigQuery.refetch()}>
              Reintentar
            </Button>
          }
        >
          No se pudieron cargar las opciones de torneo del club: los valores de partida son los de siempre.
        </Banner>
      )}
      {maybeCreated && step === LAST_STEP && (
        <Banner tone="warning" className="mb-5">
          No se sabe si {word} se ha creado: revisa la lista de {league ? "ligas" : "torneos"} antes de volver a
          intentarlo.
        </Banner>
      )}

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void advance();
        }}
        aria-busy={create.isPending || undefined}
      >
        {step === 1 && <WizardInfoStep form={infoForm} league={league} clubs={clubSource} timeZone={clubTimeZone} />}
        {step === 2 && (
          <WizardCategoriesStep
            form={catForm}
            league={league}
            newCategory={() => emptyCategory(applied.current.categorySpots, applied.current.categoryPrice)}
          />
        )}
        {step === 3 && <WizardConfigStep form={configForm} league={league} />}
        {step === 4 &&
          (league ? (
            <WizardLeagueDaysStep
              form={scheduleForm}
              days={leagueDays}
              onChange={(next) => {
                setLeagueDays(next);
                // Tras un «Siguiente» con error, se revalida para que se vaya al corregirlo
                if (leagueDaysError) setLeagueDaysError(leagueDaysIssue(next));
              }}
              newDayBlock={() => ({ start: applied.current.dayStartTime, end: applied.current.dayEndTime })}
              error={leagueDaysError}
            />
          ) : (
            <WizardTournamentDaysStep form={scheduleForm} />
          ))}
        {step === 5 && infoData && catData && configData && (
          <WizardSummaryStep
            league={league}
            info={infoData}
            categories={catData}
            config={configData}
            schedule={scheduleData}
            leagueDays={leagueDays}
            clubName={summaryClubName}
          />
        )}

        <ActionBar
          visible
          className="mt-6"
          secondary={
            step === 1 ? (
              <Link href={base} data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
                Cancelar
              </Link>
            ) : (
              <Button type="button" variant="secondary" size="md" iconStart={ChevronLeft} disabled={submitted} onClick={goBack}>
                Atrás
              </Button>
            )
          }
          primary={
            <Button
              type="submit"
              size="lg"
              loading={submitted}
              loadingLabel="Creando…"
              iconEnd={step < LAST_STEP ? ChevronRight : undefined}
            >
              {step < LAST_STEP ? "Siguiente" : league ? "Crear liga" : "Crear torneo"}
            </Button>
          }
        />
      </form>

      <ConfirmModal
        open={confirmRetry}
        title="¿Volver a intentarlo?"
        description={`El intento anterior no tuvo una respuesta clara y puede que ${league ? "la liga ya se haya creado" : "el torneo ya se haya creado"}. Revisa la lista de ${league ? "ligas" : "torneos"}: si ya aparece, crear ${league ? "otra igual la" : "otro igual lo"} duplicaría.`}
        confirmLabel="Crear de todos modos"
        focusCancel
        onClose={() => setConfirmRetry(false)}
        onConfirm={() => {
          setConfirmRetry(false);
          setMaybeCreated(false);
          submitCreate();
        }}
      />

      {leaveGuard}
    </PageContainer>
  );
}
