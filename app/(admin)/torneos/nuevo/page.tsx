"use client";

import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Header } from "@/components/admin/header";
import { Field, Input, CustomSelect, TierPicker } from "@/components/admin/form";
import { LeagueDaysEditor } from "@/components/admin/league-days-editor";
import { TournamentImageUploader } from "@/components/admin/tournament-image-uploader";
import { PlainTextField, TournamentVisibilityFields, type TournamentVisibility } from "@/components/admin/tournament-options-fields";
import { ApiError } from "@/lib/api";
import { adminService, clubTournamentConfigQK } from "@/lib/services/admin";
import { TIER_LABEL } from "@/lib/constants";
import { CATEGORY_GENDERS, CATEGORY_GENDER_OPTIONS, categoryLabel } from "@/lib/category-gender";
import { SCORING_FORMAT_OPTIONS, isScoringFormat, scoringFormatLabel, typicalDurationText } from "@/lib/scoring-format";
import { useRole, isClub } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "@/lib/club-permissions";
import { tournamentsBase, useRouteKind } from "@/lib/league";
import { leagueDaysIssue, leagueDaysPayload, weekdayLabel, type LeagueDayForm } from "@/lib/utils/league-days";
import { registrationDeadlineIssue } from "@/lib/utils/registration-deadline";
import { nextFreeBlock, overlappingBlocks } from "@/lib/utils/schedule-windows";
import {
  addDaysToKey,
  formatDayKey,
  formatInTimeZone,
  timeZoneLabel,
  timeZoneOptions,
  tournamentTimeZone,
  zonedDateTimeToIso,
} from "@/lib/utils/time-zone";
import {
  DEFAULT_TOURNAMENT_DEFAULTS,
  HIDE_FROM_APP_MAX_DAYS,
  TOURNAMENT_DESCRIPTION_MAX,
  TOURNAMENT_RULES_MAX,
  WIZARD_FORMAT_OPTIONS,
  hideFromAppLabel,
  matchDurationOptions,
  participantsVisibilityLabel,
  plainText,
  textTooLong,
  tooLongMessage,
  tournamentDefaultsFromConfig,
  untouchedChanges,
} from "@/lib/utils/tournament-options";
import type { CategoryGender, CategoryLevel, ScoringFormat } from "@/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Check, Loader2, Lock, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "@/lib/toast";
import { z } from "zod";

// ── Schemas ──────────────────────────────────────────────────────────────
const infoSchema = z.object({
  name:      z.string().min(3, "Nombre requerido"),
  // El club se elige en un desplegable que empieza sin valor: sin el mensaje
  // propio, zod daba el suyo en inglés («Invalid input: expected string…»)
  clubId:    z.string({ error: "Club requerido" }).min(1, "Club requerido"),
  startDate: z.string().min(1, "Fecha de inicio requerida"),
  endDate:   z.string().min(1, "Fecha de fin requerida"),
  // Fin de la fase de grupos: solo se pide en una liga (infoSchemaFor)
  groupsEndDate: z.string().optional(),
  prize:       z.string().optional(),
  imageUrl:    z.string().nullable().optional(),
  // Texto plano; se manda sin los espacios de los bordes
  description: z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_DESCRIPTION_MAX), tooLongMessage(TOURNAMENT_DESCRIPTION_MAX)),
  rules:       z.string().optional()
    .refine((v) => !textTooLong(v, TOURNAMENT_RULES_MAX), tooLongMessage(TOURNAMENT_RULES_MAX)),
}).refine(
  (d) => !d.startDate || !d.endDate || d.endDate >= d.startDate,
  { message: "La fecha de fin debe ser igual o posterior al inicio", path: ["endDate"] },
);

// En una liga, el fin de la fase de grupos es obligatorio, posterior al inicio y
// no posterior al fin (la regla del back)
const infoSchemaFor = (league: boolean) => infoSchema
  .refine((d) => !league || !!d.groupsEndDate, { message: "Indica el fin de la fase de grupos", path: ["groupsEndDate"] })
  .refine(
    (d) => !league || !d.groupsEndDate || !d.startDate || !d.endDate || (d.groupsEndDate > d.startDate && d.groupsEndDate <= d.endDate),
    { message: "Debe ser posterior al inicio y no posterior al fin de la liga", path: ["groupsEndDate"] },
  );

const catSchema = z.object({
  categories: z.array(z.object({
    gender:            z.enum(CATEGORY_GENDERS),
    level:             z.string().min(1),
    // Enteros: el back los guarda así y rechaza los decimales al crear
    totalSpots:        z.number({ error: "Pon el número de plazas" }).int("Las plazas son un número entero").min(4, "Mínimo 4 plazas").max(128, "Máximo 128 plazas"),
    price:             z.number({ error: "Pon el precio (0 si es gratis)" }).int("El precio va en euros, sin céntimos").min(0, "El precio no puede ser negativo"),
    prizeChampion:     z.string().optional(),
    prizeRunnerUp:     z.string().optional(),
    prizeConsolation:  z.string().optional(),
    hasConsolation:    z.boolean().optional(),
  })).min(1, "Añade al menos una categoría"),
});

const HIDE_DAYS_MESSAGE = `Entre 0 y ${HIDE_FROM_APP_MAX_DAYS} días`;

const configSchema = z.object({
  tier:                z.enum(["BRONZE", "SILVER", "GOLD", "PLATINUM"]),
  format:              z.string().min(1),
  // Cómo se juega cada partido: se manda en todas las categorías
  scoringFormat:       z.custom<ScoringFormat>(isScoringFormat, "Elige el formato de partido"),
  scoringSystem:       z.string().min(1),
  matchDuration:       z.number().int().min(10).max(180),
  registrationDeadline:z.string().min(1, "La fecha de cierre de inscripciones es obligatoria"),
  // Zona de las horas del torneo; por defecto, la de su club
  timezone:            z.string().min(1),
  hasShirts:           z.boolean(),
  useSeeding:          z.boolean(),
  requirePaymentToConfirm: z.boolean(),
  participantsVisibility: z.enum(["PUBLIC", "REGISTERED_ONLY", "HIDDEN_UNTIL_START"]),
  showClubInsteadOfCourt: z.boolean(),
  // null: no se quita nunca del listado de la app
  hideFromAppAfterDays: z.number({ error: HIDE_DAYS_MESSAGE }).int(HIDE_DAYS_MESSAGE).min(0, HIDE_DAYS_MESSAGE).max(HIDE_FROM_APP_MAX_DAYS, HIDE_DAYS_MESSAGE).nullable(),
});

const DAY_TYPE_OPTIONS = [
  { value: "AMBOS",         label: "Grupos + Eliminatorias", labelShort: "Ambos" },
  { value: "GRUPOS",        label: "Solo grupos",            labelShort: "Grupos" },
  { value: "ELIMINATORIAS", label: "Solo eliminatorias",     labelShort: "Elim." },
] as const;

const TIME_RE = /^\d{2}:\d{2}$/;

const scheduleSchema = z.object({
  maxUnavailableTotalHours: z.number().int().min(0).default(0),
  days: z.array(z.object({
    date:                z.string().min(1, "La fecha de la jornada es obligatoria"),
    type:                z.enum(["GRUPOS", "ELIMINATORIAS", "AMBOS"]).default("AMBOS"),
    isFinal:             z.boolean().default(false),
    maxUnavailableSlots: z.number().int().min(0).default(0),
    blocks: z.array(z.object({
      start: z.string().regex(TIME_RE, "Formato HH:MM"),
      end:   z.string().regex(TIME_RE, "Formato HH:MM"),
    }))
      .min(1, "Añade al menos un bloque horario")
      .superRefine((blocks, ctx) => {
        // 1) end > start per block
        blocks.forEach((b, i) => {
          if (b.start && b.end && b.start >= b.end) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [i, "end"],
              message: "La hora fin debe ser posterior a la hora inicio",
            });
          }
        });
        // 2) no overlap between blocks of the same day: la misma regla que
        // «Editar jornadas». Comparar cada tramo solo con el anterior dejaba
        // pasar 09-14, 10-11 y 12-13 (el de 12-13 pisa el de 09-14)
        for (const i of overlappingBlocks(blocks)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [i, "start"],
            message: "Este bloque se solapa con otro de la misma jornada",
          });
        }
      }),
  })).min(1, "Añade al menos una jornada"),
});

type InfoData     = z.infer<typeof infoSchema>;
type CatData      = z.infer<typeof catSchema>;
type ConfigData   = z.infer<typeof configSchema>;
type ScheduleData = z.infer<typeof scheduleSchema>;

// ── Constants ─────────────────────────────────────────────────────────────
const LEVELS: { value: CategoryLevel; label: string }[] = [
  { value: "1a", label: "1ª" }, { value: "2a", label: "2ª" },
  { value: "3a", label: "3ª" }, { value: "4a", label: "4ª" },
  { value: "5a", label: "5ª" }, { value: "6a", label: "6ª" },
  { value: "iniciacion", label: "Iniciación" },
];

/** El formato de toda liga: fase de grupos (la liga) y fase final. */
const LEAGUE_FORMAT = "grupos+eliminatoria";

const FORMAT_LABEL: Record<string, string> = {
  "eliminatoria":        "Eliminatoria + Consolación",
  "grupos+eliminatoria": "Grupos + Eliminatoria",
  "round-robin":         "Round Robin",
  "cuadro":              "Cuadro",
};

const SCORING_LABEL: Record<string, string> = {
  "AMT+ELO+SPA": "Puntos AMT + ELO + SPA",
  "AMT":         "Solo Puntos AMT",
  "ELO":         "Solo ELO",
};

/** Etiqueta de cada campo de una categoría en móvil (en escritorio la da la cabecera). */
const MOBILE_LABEL = "sm:hidden text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1";


const STEPS = [
  { num: 1, label: "Información"  },
  { num: 2, label: "Categorías"   },
  { num: 3, label: "Configuración"},
  { num: 4, label: "Horarios"     },
  { num: 5, label: "Confirmación" },
];

// ── Main ──────────────────────────────────────────────────────────────────
// También es el asistente de Nueva liga (`/ligas/nuevo`, que lo reexporta): la
// ruta decide el tipo
export default function NuevoTorneoPage() {
  const router = useRouter();
  const kind   = useRouteKind();
  const league = kind === "LEAGUE";
  const base   = tournamentsBase(kind);
  const qc     = useQueryClient();
  const [step, setStep] = useState(1);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [confirmRemoveCatIdx, setConfirmRemoveCatIdx] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  // El último intento de crear no tuvo respuesta clara (red, 10 s, 5xx):
  // puede haberse creado, y antes de reintentar se pide confirmación
  const [maybeCreated, setMaybeCreated] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);

  // Accumulated form data
  const [infoData,     setInfoData]     = useState<InfoData     | null>(null);
  const [catData,      setCatData]      = useState<CatData      | null>(null);
  const [configData,   setConfigData]   = useState<ConfigData   | null>(null);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  // Una liga no tiene un día por fecha: sus días de juego son los de la semana
  // (paso 4). Un torneo los lleva en scheduleData
  const [leagueDays, setLeagueDays] = useState<LeagueDayForm[]>([]);
  // Lo que impide seguir en «Días de juego», tras pulsar «Siguiente»
  const [leagueDaysError, setLeagueDaysError] = useState<string | null>(null);

  // ── Clubs list for selector ───────────────────────────────────────────
  // ADMIN ve el listado completo de clubes y elige; CLUB solo puede crear
  // torneos para su propio club, así que cargamos solo ese (el listado le
  // 403earía igualmente).
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  const canCreate = useClubAccess().can("tournaments", "write");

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

  // ── Step 1: Info ───────────────────────────────────────────────────────
  const infoForm = useForm<InfoData>({
    resolver:      zodResolver(infoSchemaFor(league)),
    defaultValues: infoData ?? undefined,
  });

  // Pre-fill clubId con el propio club del CLUB user (no podrá cambiarlo).
  // El backend lo fuerza de todas formas — esto es UX.
  useEffect(() => {
    if (isClubUser && myClubId && !infoForm.getValues("clubId")) {
      infoForm.setValue("clubId", myClubId, { shouldValidate: true });
    }
  }, [isClubUser, myClubId, infoForm]);

  // Las opciones de torneo del club (el propio, o el elegido en el paso 1):
  // los valores con los que empieza cada paso
  const pickedClubId = useWatch({ control: infoForm.control, name: "clubId" });
  const knownClubId  = isClubUser ? myClubId : pickedClubId;
  const clubConfigQuery = useQuery({
    queryKey: clubTournamentConfigQK(knownClubId ?? ""),
    queryFn:  () => adminService.clubTournamentConfig.get(knownClubId!),
    enabled:  !!knownClubId,
  });
  const clubDefaults = useMemo(
    () => (clubConfigQuery.data ? tournamentDefaultsFromConfig(clubConfigQuery.data) : null),
    [clubConfigQuery.data],
  );
  // Los valores puestos en cada campo (los de siempre hasta que llegan los del
  // club): lo que sigue igual no lo ha tocado el admin y se puede cambiar
  const applied = useRef({ ...DEFAULT_TOURNAMENT_DEFAULTS, timezone: tournamentTimeZone(null) });

  // Warn on accidental navigation away (must be after infoForm declaration)
  useEffect(() => {
    const dirty = step > 1 || infoForm.formState.isDirty;
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [step, infoForm.formState.isDirty]);

  const handleCancel = () => {
    const dirty = step > 1 || infoForm.formState.isDirty;
    if (dirty) setShowLeaveModal(true);
    else router.push(base);
  };

  // ── Step 2: Categories ────────────────────────────────────────────────
  const catForm = useForm<CatData>({
    resolver:      zodResolver(catSchema),
    // Revalida al cambiar un campo ya tocado: el mensaje de un valor no
    // válido se va al corregirlo (con trigger() solo se iba al volver a
    // pulsar "Siguiente")
    mode:          "onTouched",
    defaultValues: catData ?? { categories: [{ gender: "M", level: "4a", totalSpots: DEFAULT_TOURNAMENT_DEFAULTS.categorySpots, price: DEFAULT_TOURNAMENT_DEFAULTS.categoryPrice, prizeChampion: "", prizeRunnerUp: "", prizeConsolation: "", hasConsolation: false }] },
  });
  const { fields, append, remove } = useFieldArray({ control: catForm.control, name: "categories" });

  // Only ask for confirmation if the category has data worth losing (prizes set).
  const tryRemoveCategory = (idx: number) => {
    const cat = catForm.getValues().categories[idx];
    const hasData = !!(cat?.prizeChampion || cat?.prizeRunnerUp || cat?.prizeConsolation);
    if (hasData) setConfirmRemoveCatIdx(idx);
    else remove(idx);
  };

  // ── Step 3: Config ────────────────────────────────────────────────────
  const configForm = useForm<ConfigData>({
    resolver:      zodResolver(configSchema),
    defaultValues: configData ?? {
      tier: "BRONZE",
      scoringSystem: "AMT+ELO+SPA",
      timezone: tournamentTimeZone(null),
      format:                  DEFAULT_TOURNAMENT_DEFAULTS.format,
      scoringFormat:           DEFAULT_TOURNAMENT_DEFAULTS.scoringFormat,
      matchDuration:           DEFAULT_TOURNAMENT_DEFAULTS.matchDuration,
      hasShirts:               DEFAULT_TOURNAMENT_DEFAULTS.hasShirts,
      useSeeding:              DEFAULT_TOURNAMENT_DEFAULTS.useSeeding,
      requirePaymentToConfirm: DEFAULT_TOURNAMENT_DEFAULTS.requirePaymentToConfirm,
      participantsVisibility:  DEFAULT_TOURNAMENT_DEFAULTS.participantsVisibility,
      showClubInsteadOfCourt:  DEFAULT_TOURNAMENT_DEFAULTS.showClubInsteadOfCourt,
      hideFromAppAfterDays:    DEFAULT_TOURNAMENT_DEFAULTS.hideFromAppAfterDays,
    },
  });

  // La zona del torneo empieza siendo la de su club (la elegida en el paso 1)
  const selectedClub = isClubUser ? myClub : clubs.find((c) => c.id === infoData?.clubId);
  const clubTimeZone = tournamentTimeZone(selectedClub);

  /** Los campos de «Lo que ven los jugadores»; tras un «Siguiente» con errores, revalida. */
  const setVisibility = (patch: Partial<TournamentVisibility>) => {
    const options = { shouldDirty: true, shouldValidate: !!configForm.formState.errors.hideFromAppAfterDays };
    if (patch.participantsVisibility !== undefined) configForm.setValue("participantsVisibility", patch.participantsVisibility, options);
    if (patch.showClubInsteadOfCourt !== undefined) configForm.setValue("showClubInsteadOfCourt", patch.showClubInsteadOfCourt, options);
    if ("hideFromAppAfterDays" in patch) configForm.setValue("hideFromAppAfterDays", patch.hideFromAppAfterDays ?? null, options);
  };

  // ── Step 4: Schedule ──────────────────────────────────────────────────
  const scheduleForm = useForm<ScheduleData>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver:      zodResolver(scheduleSchema) as any,
    defaultValues: scheduleData ?? { days: [] },
  });

  /** Cambia los tramos de una jornada; tras un «Siguiente» con errores, revalida para que se vayan al corregirlos. */
  const setDayBlocks = (dIdx: number, blocks: ScheduleData["days"][number]["blocks"]) =>
    scheduleForm.setValue(`days.${dIdx}.blocks`, blocks, {
      shouldDirty:    true,
      shouldValidate: !!scheduleForm.formState.errors.days,
    });

  // Auto-generate days when reaching step 4 (solo un torneo: una liga no
  // tiene un día por fecha, elige los días de la semana)
  useEffect(() => {
    if (!league && step === 4 && infoData && (scheduleForm.getValues().days.length === 0)) {
      const days: ScheduleData["days"] = [];
      // Día a día sobre «YYYY-MM-DD», sin hora: con setDate en hora local, el
      // cambio de hora de marzo repetía una jornada
      for (
        let day = infoData.startDate;
        day <= infoData.endDate && days.length < 366;
        day = addDaysToKey(day, 1)
      ) {
        days.push({
          date:                day,
          type:                "AMBOS" as const,
          isFinal:             false,
          maxUnavailableSlots: 0,
          // El tramo puesto; si llegan los del club, el efecto de abajo lo cambia
          blocks:              [{ start: applied.current.dayStartTime, end: applied.current.dayEndTime }],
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
    const was  = applied.current;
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

  // ── Mutation ──────────────────────────────────────────────────────────
  const create = useMutation({
    mutationFn: () => adminService.tournaments.create({
      ...infoData!,
      // Una liga lleva su tipo y el fin de los grupos; un torneo, ninguno de los dos
      kind:          league ? "LEAGUE" : undefined,
      groupsEndDate: league ? infoData!.groupsEndDate : undefined,
      // Sanitiza imageUrl: backend valida con @IsUrl() y "" lo rechaza.
      // Si no hay banner, omitimos el campo del payload.
      imageUrl: infoData!.imageUrl?.trim() ? infoData!.imageUrl : undefined,
      // Sin texto, no se mandan (el torneo nace sin ellos)
      description: plainText(infoData!.description) || undefined,
      rules:       plainText(infoData!.rules) || undefined,
      tier:        configData!.tier,
      format:      league ? LEAGUE_FORMAT : configData!.format,
      scoringSystem: configData!.scoringSystem,
      matchDuration: configData!.matchDuration,
      // Como instante: lo escrito es hora de la zona del torneo (sin zona, un
      // back anterior lo leía en la hora del servidor, UTC en producción)
      registrationDeadline: zonedDateTimeToIso(configData!.registrationDeadline, configData!.timezone),
      timezone:    configData!.timezone,
      hasShirts:   configData!.hasShirts,
      useSeeding:  configData!.useSeeding,
      requirePaymentToConfirm: configData!.requirePaymentToConfirm,
      participantsVisibility:  configData!.participantsVisibility,
      showClubInsteadOfCourt:  configData!.showClubInsteadOfCourt,
      hideFromAppAfterDays:    configData!.hideFromAppAfterDays,
      categories: catData!.categories.map((c) => ({
        gender:          c.gender,
        level:           c.level  as CategoryLevel,
        totalSpots:      c.totalSpots,
        price:           c.price,
        // El del paso 3, para todas las categorías (cada una se puede cambiar después en la ficha)
        scoringFormat:   configData!.scoringFormat,
        prizeChampion:   c.prizeChampion   || undefined,
        prizeRunnerUp:   c.prizeRunnerUp   || undefined,
        prizeConsolation:c.hasConsolation ? (c.prizeConsolation || undefined) : undefined,
        hasConsolation:  c.hasConsolation  ?? false,
      })),
      maxUnavailableTotalHours: scheduleData?.maxUnavailableTotalHours ?? 0,
      // Una liga, un día por día de la semana (sin fecha); un torneo, uno por fecha
      schedule: league
        ? leagueDaysPayload(leagueDays)
        : scheduleData?.days.map(d => ({
            date:                d.date,
            type:                d.type,
            isFinal:             d.isFinal,
            maxUnavailableSlots: d.maxUnavailableSlots,
            blocks:              d.blocks,
          })),
    }),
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
        toast.error(`${status ? `${err.message}. ` : ""}No se sabe si ${league ? "la liga se ha creado: revisa la lista de ligas" : "el torneo se ha creado: revisa la lista de torneos"} antes de volver a intentarlo`);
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
      return;
    }
    setSubmitted(true);
    create.mutate();
  };

  // Tras un «Siguiente» con errores, el primero se lleva a la vista: el botón
  // está al final de la página y el error de un campo de arriba quedaba fuera
  const revealFirstError = () => {
    requestAnimationFrame(() => {
      document.querySelector("[data-field-error]")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    });
  };

  const goNext = async () => {
    await advance();
    revealFirstError();
  };

  const advance = async () => {
    if (step === 1) {
      const ok = await infoForm.trigger();
      if (!ok) return;
      setInfoData(infoForm.getValues());
      setStep(2);
    } else if (step === 2) {
      const ok = await catForm.trigger();
      if (!ok) return;
      setCatData(catForm.getValues());
      setStep(3);
    } else if (step === 3) {
      const ok = await configForm.trigger();
      if (!ok) return;
      const cfg = configForm.getValues();
      const issue = deadlineIssue(cfg.registrationDeadline, cfg.timezone);
      if (issue) {
        configForm.setError("registrationDeadline", { message: issue });
        return;
      }
      setConfigData(cfg);
      setStep(4);
    } else if (step === 4) {
      if (league) {
        // Sin fechas que validar: los días de la semana y sus franjas
        const issue = leagueDaysIssue(leagueDays);
        setLeagueDaysError(issue);
        if (issue) return;
        setScheduleData(scheduleForm.getValues());
        setStep(5);
        return;
      }
      const ok = await scheduleForm.trigger();
      if (!ok) return;
      setScheduleData(scheduleForm.getValues());
      setStep(5);
    } else if (step === 5) {
      if (submitted) return;
      if (maybeCreated) {
        setConfirmRetry(true);
        return;
      }
      submitCreate();
    }
  };

  const goBack = () => {
    if (step === 2 && infoData)   infoForm.reset(infoData);
    if (step === 3 && catData)    catForm.reset({ categories: catData.categories });
    if (step === 4 && configData) configForm.reset(configData);
    if (step === 5 && scheduleData) scheduleForm.reset(scheduleData);
    setStep((s) => s - 1);
  };

  // Crear es escribir «tournaments»: sin permiso no hay nada que rellenar (el
  // back rechazaría el alta), así que el asistente no se abre
  if (!canCreate) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title={league ? "Nueva liga" : "Nuevo torneo"} />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm text-center space-y-3">
            <Lock size={28} className="mx-auto text-muted-foreground" />
            <p className="text-sm text-foreground">{CLUB_ROLE_FORBIDDEN_MESSAGE}</p>
            <Link href={base} className="inline-block text-xs text-[#D4AF37] hover:underline">
              Volver a {league ? "Ligas" : "Torneos"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-full">
      <Header title={league ? "Nueva liga" : "Nuevo torneo"} />

      <div className="flex-1 p-6 max-w-3xl mx-auto w-full space-y-6">

        {/* Stepper */}
        <div className="flex items-center gap-0">
          {STEPS.map((s, i) => {
            const done    = step > s.num;
            const current = step === s.num;
            return (
              <div key={s.num} className="flex items-center flex-1 last:flex-none">
                <div className="flex flex-col items-center gap-1">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border-2 transition-all ${
                    done    ? "bg-[#D4AF37] border-[#D4AF37] text-[#0C0C0C]" :
                    current ? "border-[#D4AF37] text-[#D4AF37]" :
                              "border-border text-muted-foreground"
                  }`}>
                    {done ? <Check size={14} /> : s.num}
                  </div>
                  <span className={`text-[10px] font-medium ${current ? "text-[#D4AF37]" : "text-muted-foreground"}`}>
                    {league && s.num === 4 ? "Días de juego" : s.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-px mx-2 mb-4 ${done ? "bg-[#D4AF37]" : "bg-border"}`} />
                )}
              </div>
            );
          })}
        </div>

        {/* Sin las opciones del club se sigue con los de siempre, pero se dice */}
        {clubConfigQuery.isError && step < 5 && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
            <span>No se pudieron cargar las opciones de torneo del club: los valores de partida son los de siempre.</span>
            <button
              type="button"
              onClick={() => void clubConfigQuery.refetch()}
              className="font-semibold text-[#D4AF37] hover:underline"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Step content card */}
        <div className="bg-card border border-border rounded-lg p-6">

          {/* ── STEP 1: INFO ── */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-heading text-lg text-foreground">Información básica</h3>
                <p className="text-sm text-muted-foreground mt-0.5">Datos generales de{league ? " la liga" : "l torneo"}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={league ? "Nombre de la liga" : "Nombre del torneo"} error={infoForm.formState.errors.name?.message}>
                  <Input
                    {...infoForm.register("name")}
                    placeholder={league ? "LIGA DE INVIERNO" : "AMT GOLD MADRID"}
                  />
                </Field>
                {isClubUser ? (
                  <Field label="Club">
                    <Input
                      value={
                        myClub ? `${myClub.name} — ${myClub.city}` : "Cargando..."
                      }
                      readOnly
                      disabled
                      className="cursor-not-allowed opacity-80"
                    />
                  </Field>
                ) : (
                  <Field label="Club" error={infoForm.formState.errors.clubId?.message}>
                    <CustomSelect
                      value={infoForm.watch("clubId") ?? ""}
                      onChange={(v) => infoForm.setValue("clubId", v, { shouldValidate: true })}
                      options={[
                        { value: "", label: "Selecciona un club…" },
                        ...clubs.map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` })),
                      ]}
                    />
                  </Field>
                )}
                <Field label="Premio (descripción)" error={infoForm.formState.errors.prize?.message}>
                  <Input
                    {...infoForm.register("prize")}
                    placeholder="5.000 € + trofeo"
                  />
                </Field>
                <Field label="Fecha de inicio" error={infoForm.formState.errors.startDate?.message}>
                  <Input
                    {...infoForm.register("startDate")}
                    type="date"
                  />
                  {(() => {
                    // eslint-disable-next-line react-hooks/incompatible-library
                    const v = infoForm.watch("startDate");
                    return v && v < new Date().toISOString().slice(0, 10) ? (
                      <p className="text-xs text-amber-500 mt-1 flex items-center gap-1">
                        ⚠️ La fecha de inicio es anterior a hoy.
                      </p>
                    ) : null;
                  })()}
                </Field>
                <Field label={league ? "Fin de la liga (último partido del cuadro final)" : "Fecha de fin"} error={infoForm.formState.errors.endDate?.message}>
                  <Input
                    {...infoForm.register("endDate")}
                    type="date"
                  />
                </Field>
                {league && (
                  <Field label="Fin de la fase de grupos" error={infoForm.formState.errors.groupsEndDate?.message}>
                    <Input
                      {...infoForm.register("groupsEndDate")}
                      type="date"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Hasta aquí se juegan los grupos; después, el cuadro final.
                    </p>
                  </Field>
                )}
              </div>
              <Field label="Imagen del banner (opcional)">
                <TournamentImageUploader
                  value={infoForm.watch("imageUrl") ?? ""}
                  onChange={(url) => infoForm.setValue("imageUrl", url, { shouldDirty: true })}
                />
              </Field>
              <PlainTextField
                label={league ? "Sobre la liga" : "Sobre el torneo"}
                value={infoForm.watch("description") ?? ""}
                onChange={(v) => infoForm.setValue("description", v, { shouldDirty: true, shouldValidate: !!infoForm.formState.errors.description })}
                max={TOURNAMENT_DESCRIPTION_MAX}
                placeholder={league ? "Qué es la liga, a quién va dirigida, cómo se juega…" : "Qué es el torneo, a quién va dirigido, qué incluye…"}
                help="Opcional. Texto plano: se enseña tal cual, con sus saltos de línea, en el visor público."
                error={infoForm.formState.errors.description?.message}
              />
              <PlainTextField
                label="Normas"
                value={infoForm.watch("rules") ?? ""}
                onChange={(v) => infoForm.setValue("rules", v, { shouldDirty: true, shouldValidate: !!infoForm.formState.errors.rules })}
                max={TOURNAMENT_RULES_MAX}
                rows={6}
                placeholder="Puntualidad, bolas, material, qué pasa si no se presenta una pareja…"
                help="Opcional. Texto plano, como la descripción."
                error={infoForm.formState.errors.rules?.message}
              />
            </div>
          )}

          {/* ── STEP 2: CATEGORIES ── */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading text-lg text-foreground">{league ? "Niveles de la liga (categorías)" : "Categorías del torneo"}</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">Define las categorías y plazas disponibles</p>
                </div>
                <button
                  type="button"
                  // Con el precio y las plazas de partida (las del club, si han llegado)
                  onClick={() => append({ gender: "M", level: "4a", totalSpots: applied.current.categorySpots, price: applied.current.categoryPrice, prizeChampion: "", prizeRunnerUp: "", prizeConsolation: "", hasConsolation: false })}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[rgba(212,175,55,0.1)] border border-[rgba(212,175,55,0.3)] text-xs text-[#D4AF37] font-medium hover:bg-[rgba(212,175,55,0.2)] transition-colors"
                >
                  <Plus size={13} /> Añadir categoría
                </button>
              </div>

              {catForm.formState.errors.categories?.root && (
                <p className="text-xs text-destructive">{catForm.formState.errors.categories.root.message}</p>
              )}

              <div className="space-y-3">
                {/* Table header — desktop only */}
                <div className="hidden sm:grid grid-cols-[1fr_1fr_100px_100px_36px] gap-3 px-1">
                  {["Género", "Nivel", "Plazas (parejas)", "Precio por pareja (€)", ""].map((h) => (
                    <span key={h} className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{h}</span>
                  ))}
                </div>

                {fields.map((field, index) => {
                  const genderVal       = catForm.watch(`categories.${index}.gender`);
                  const levelVal        = catForm.watch(`categories.${index}.level`);
                  const hasConsolation  = catForm.watch(`categories.${index}.hasConsolation`);
                  const rowErrors       = catForm.formState.errors.categories?.[index];
                  return (
                    <div key={field.id} className="p-3 bg-secondary/50 rounded-md border border-border space-y-3">
                      {/* Fila principal: cada campo una sola vez. Antes había
                          una fila para escritorio y otra para móvil con los
                          mismos campos registrados dos veces, y el input oculto
                          pisaba al visible: en escritorio se guardaban las
                          plazas y el precio por defecto. Escritorio: 5
                          columnas; móvil: género y nivel arriba, plazas,
                          precio y borrar debajo */}
                      <div className="grid grid-cols-[1fr_1fr_36px] sm:grid-cols-[1fr_1fr_100px_100px_36px] gap-2 sm:gap-3 items-end sm:items-center">
                        <div>
                          <p className={MOBILE_LABEL}>Género</p>
                          <CustomSelect compact options={CATEGORY_GENDER_OPTIONS} value={genderVal} onChange={(v) => catForm.setValue(`categories.${index}.gender`, v as CategoryGender)} />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                          <p className={MOBILE_LABEL}>Nivel</p>
                          <CustomSelect compact options={LEVELS.map((l) => ({ value: l.value, label: l.label }))} value={levelVal} onChange={(v) => catForm.setValue(`categories.${index}.level`, v)} />
                        </div>
                        <div>
                          <p className={MOBILE_LABEL}>Plazas (parejas)</p>
                          <Input type="number" aria-label="Plazas (parejas)" {...catForm.register(`categories.${index}.totalSpots`, { valueAsNumber: true })} min={4} max={128} />
                        </div>
                        <div>
                          <p className={MOBILE_LABEL}>Precio por pareja (€)</p>
                          <Input type="number" aria-label="Precio por pareja (€)" {...catForm.register(`categories.${index}.price`, { valueAsNumber: true })} min={0} step={1} />
                        </div>
                        <button type="button" aria-label="Quitar categoría" onClick={() => tryRemoveCategory(index)} disabled={fields.length === 1} className="p-2 rounded-md hover:bg-destructive/10 hover:text-destructive text-muted-foreground transition-colors disabled:opacity-30"><Trash2 size={14} /></button>
                      </div>
                      {/* Sin esto, con un valor no válido "Siguiente" no hacía nada y no se sabía por qué */}
                      {[rowErrors?.totalSpots?.message, rowErrors?.price?.message].filter(Boolean).map((msg) => (
                        <p key={msg} className="text-xs text-destructive">{msg}</p>
                      ))}

                      {/* Premios por categoría */}
                      <div className="border-t border-border/50 pt-2.5 space-y-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Premios</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[#D4AF37] font-semibold w-24 shrink-0">🥇 Campeón</span>
                            <Input
                              {...catForm.register(`categories.${index}.prizeChampion`)}
                              placeholder="Ej: Pala Head + 300€"
                              className="text-xs h-8"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-muted-foreground font-semibold w-24 shrink-0">🥈 Subcampeón</span>
                            <Input
                              {...catForm.register(`categories.${index}.prizeRunnerUp`)}
                              placeholder="Ej: 150€"
                              className="text-xs h-8"
                            />
                          </div>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer w-fit">
                          <input
                            type="checkbox"
                            {...catForm.register(`categories.${index}.hasConsolation`)}
                            className="w-3.5 h-3.5 accent-[#D4AF37]"
                          />
                          <span className="text-[11px] text-muted-foreground">Hay premio de consolación</span>
                        </label>
                        {hasConsolation && (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-muted-foreground font-semibold w-24 shrink-0">🏅 Consolación</span>
                            <Input
                              {...catForm.register(`categories.${index}.prizeConsolation`)}
                              placeholder="Ej: Material deportivo"
                              className="text-xs h-8"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── STEP 3: CONFIG ── */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h3 className="font-heading text-lg text-foreground">Configuración general</h3>
                <p className="text-sm text-muted-foreground mt-0.5">Formato, puntuación y plazos</p>
              </div>

              {/* Grupo 1: Formato del torneo */}
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground border-b border-border pb-2">
                  {league ? "Formato de la liga" : "Formato del torneo"}
                </p>
                <Field label={league ? "Tier de la liga" : "Tier del torneo"}>
                  <TierPicker
                    value={configForm.watch("tier")}
                    onChange={(v) => configForm.setValue("tier", v as ConfigData["tier"], { shouldValidate: true })}
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Una liga siempre es grupos + fase final: no hay formato que elegir */}
                  {!league && (
                    <Field label="Formato" error={configForm.formState.errors.format?.message}>
                      <CustomSelect
                        options={WIZARD_FORMAT_OPTIONS}
                        value={configForm.watch("format")}
                        onChange={(v) => configForm.setValue("format", v, { shouldValidate: true })}
                      />
                    </Field>
                  )}
                  <Field label="Sistema de puntuación" error={configForm.formState.errors.scoringSystem?.message}>
                    <CustomSelect
                      options={[
                        { value: "AMT+ELO+SPA", label: "Puntos AMT + ELO + SPA" },
                        { value: "AMT",         label: "Solo Puntos AMT" },
                        { value: "ELO",         label: "Solo ELO" },
                      ]}
                      value={configForm.watch("scoringSystem")}
                      onChange={(v) => configForm.setValue("scoringSystem", v, { shouldValidate: true })}
                    />
                  </Field>
                </div>
                <Field label="Formato de partido" error={configForm.formState.errors.scoringFormat?.message}>
                  <CustomSelect
                    options={SCORING_FORMAT_OPTIONS}
                    value={configForm.watch("scoringFormat")}
                    onChange={(v) => configForm.setValue("scoringFormat", v as ScoringFormat, { shouldValidate: true })}
                  />
                  <p className="text-xs text-muted-foreground">
                    {typicalDurationText(configForm.watch("scoringFormat"))}. La «Duración por partido» de más abajo no cambia sola: ajústala tú si hace falta.
                    Vale para todas las categorías; luego se puede cambiar en cada una, o en cada fase, desde la ficha {league ? "de la liga" : "del torneo"}.
                  </p>
                </Field>
                <label className="flex items-center gap-3 p-3 rounded-md border border-border bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors">
                  <input
                    type="checkbox"
                    {...configForm.register("useSeeding")}
                    className="w-4 h-4 accent-[#D4AF37]"
                  />
                  <div>
                    <p className="text-sm font-medium text-foreground">Cabezas de serie (seeding por SPA)</p>
                    <p className="text-xs text-muted-foreground">Los equipos se distribuyen en grupos/cuadro según su ranking SPA. Sin activar, el sorteo es aleatorio.</p>
                  </div>
                </label>
              </div>

              {/* Grupo 2: Logística */}
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground border-b border-border pb-2">
                  Logística
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Duración por partido" error={configForm.formState.errors.matchDuration?.message}>
                    <CustomSelect
                      options={matchDurationOptions(configForm.watch("matchDuration"))}
                      value={String(configForm.watch("matchDuration"))}
                      onChange={(v) => configForm.setValue("matchDuration", Number(v), { shouldValidate: true })}
                    />
                  </Field>
                  <Field label="Zona horaria" error={configForm.formState.errors.timezone?.message}>
                    <CustomSelect
                      options={timeZoneOptions(configForm.watch("timezone"))}
                      value={configForm.watch("timezone")}
                      onChange={(v) => configForm.setValue("timezone", v, { shouldValidate: true, shouldDirty: true })}
                    />
                    <p className="text-xs text-muted-foreground">
                      La de su club, salvo que la cambies. Las horas {league ? "de la liga" : "del torneo"} (jornadas, partidos y cierre) van en esta zona.
                    </p>
                  </Field>
                  <Field label="Cierre de inscripciones" error={configForm.formState.errors.registrationDeadline?.message}>
                    <Input
                      {...configForm.register("registrationDeadline")}
                      type="datetime-local"
                    />
                    <p className="text-xs text-muted-foreground">
                      Hora {league ? "de la liga" : "del torneo"} ({timeZoneLabel(configForm.watch("timezone"))})
                    </p>
                  </Field>
                </div>
                <label className="flex items-center gap-3 p-3 rounded-md border border-border bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors">
                  <input
                    type="checkbox"
                    {...configForm.register("hasShirts")}
                    className="w-4 h-4 accent-[#D4AF37]"
                  />
                  <div>
                    <p className="text-sm font-medium text-foreground">Incluir camisetas</p>
                    <p className="text-xs text-muted-foreground">Los jugadores deberán indicar su talla al inscribirse</p>
                  </div>
                </label>
                <label className="flex items-center gap-3 p-3 rounded-md border border-border bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors">
                  <input
                    type="checkbox"
                    {...configForm.register("requirePaymentToConfirm")}
                    className="w-4 h-4 accent-[#D4AF37]"
                  />
                  <div>
                    <p className="text-sm font-medium text-foreground">Exigir el pago para confirmar</p>
                    <p className="text-xs text-muted-foreground">Ninguna pareja pasa a confirmada hasta que se cobre a cada uno de sus jugadores (el cobro se apunta a mano en Inscripciones)</p>
                  </div>
                </label>
              </div>

              {/* Grupo 3: Lo que ven los jugadores */}
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground border-b border-border pb-2">
                  Lo que ven los jugadores
                </p>
                <TournamentVisibilityFields
                  value={{
                    participantsVisibility: configForm.watch("participantsVisibility"),
                    showClubInsteadOfCourt: configForm.watch("showClubInsteadOfCourt"),
                    hideFromAppAfterDays:   configForm.watch("hideFromAppAfterDays"),
                  }}
                  onChange={setVisibility}
                  hideFromAppError={configForm.formState.errors.hideFromAppAfterDays?.message}
                />
              </div>
            </div>
          )}

          {/* ── STEP 4 (liga): DÍAS DE JUEGO ── */}
          {step === 4 && league && (
            <div className="space-y-5">
              <div>
                <h3 className="font-heading text-lg text-foreground">Días de juego</h3>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Elige los días de la semana en que se juega la liga y a qué horas. Cada jornada del calendario cae en una semana.
                </p>
              </div>

              <LeagueDaysEditor
                days={leagueDays}
                onChange={(next) => {
                  setLeagueDays(next);
                  // Tras un «Siguiente» con error, se revalida para que se vaya al corregirlo
                  if (leagueDaysError) setLeagueDaysError(leagueDaysIssue(next));
                }}
                newDayBlock={() => ({ start: applied.current.dayStartTime, end: applied.current.dayEndTime })}
              />

              {/* Límite total de disponibilidad */}
              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs text-muted-foreground shrink-0">Máx. franjas bloqueables en total:</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  placeholder="0"
                  aria-label="Máx. franjas bloqueables en total"
                  value={scheduleForm.watch("maxUnavailableTotalHours") || ""}
                  onChange={(e) => scheduleForm.setValue("maxUnavailableTotalHours", Number(e.target.value), { shouldDirty: true })}
                  className="w-16 h-7 px-2 rounded-md bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37]"
                />
                <span className="text-[10px] text-muted-foreground">(0 = sin límite · suma de todos los días)</span>
              </div>

              {leagueDaysError && (
                <p role="alert" className="text-xs text-destructive">{leagueDaysError}</p>
              )}
            </div>
          )}

          {/* ── STEP 4: SCHEDULE ── */}
          {step === 4 && !league && (
            <div className="space-y-5">
              <div>
                <h3 className="font-heading text-lg text-foreground">Horarios por jornada</h3>
                <p className="text-sm text-muted-foreground mt-0.5">Configura los tramos de mañana y tarde para cada día</p>
              </div>
              
              <div className="space-y-4">
                {scheduleForm.watch("days").map((day, dIdx) => {
                  // El tramo nuevo no pisa los que ya hay: antes era siempre
                  // 16:00-21:00, igual que el de por defecto, y «Siguiente» no
                  // avanzaba sin decir por qué
                  const newBlock  = nextFreeBlock(day.blocks);
                  const dayErrors = scheduleForm.formState.errors.days?.[dIdx]?.blocks;
                  return (
                  <div key={day.date} className="p-4 bg-secondary/30 rounded-lg border border-border space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-foreground capitalize">
                        {formatDayKey(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                      </span>
                      <button
                        type="button"
                        disabled={!newBlock}
                        title={newBlock ? undefined : "No queda hueco libre en el día"}
                        onClick={() => {
                          if (newBlock) setDayBlocks(dIdx, [...scheduleForm.getValues().days[dIdx].blocks, newBlock]);
                        }}
                        className="text-[10px] font-bold text-[#D4AF37] uppercase hover:underline disabled:opacity-40 disabled:no-underline"
                      >
                        + Añadir tramo
                      </button>
                    </div>

                    {/* Tipo de jornada */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground shrink-0">Tipo de jornada:</span>
                      <div className="flex gap-1 flex-wrap">
                        {DAY_TYPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => scheduleForm.setValue(`days.${dIdx}.type`, opt.value)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                              scheduleForm.watch(`days.${dIdx}.type`) === opt.value
                                ? "bg-[#D4AF37]/20 border-[#D4AF37]/60 text-[#D4AF37]"
                                : "border-border text-muted-foreground hover:border-border/80"
                            }`}
                          >
                            <span className="sm:hidden">{opt.labelShort}</span>
                            <span className="hidden sm:inline">{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* isFinal + maxUnavailableSlots */}
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={scheduleForm.watch(`days.${dIdx}.isFinal`) ?? false}
                          onChange={(e) => scheduleForm.setValue(`days.${dIdx}.isFinal`, e.target.checked, { shouldDirty: true })}
                          className="accent-[#D4AF37] w-3.5 h-3.5"
                        />
                        <span className="text-xs text-muted-foreground">Día de finales <span className="text-[10px]">(asistencia obligatoria)</span></span>
                      </label>
                      {!scheduleForm.watch(`days.${dIdx}.isFinal`) && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground shrink-0">Franjas bloqueables:</span>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            placeholder="Auto"
                            value={scheduleForm.watch(`days.${dIdx}.maxUnavailableSlots`) || ""}
                            onChange={(e) => scheduleForm.setValue(`days.${dIdx}.maxUnavailableSlots`, Number(e.target.value), { shouldDirty: true })}
                            className="w-16 h-7 px-2 rounded-md bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37]"
                          />
                          <span className="text-[10px] text-muted-foreground">(0 = automático · 1 franja = 30 min)</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {day.blocks.map((block, bIdx) => {
                        const blockError = dayErrors?.[bIdx]?.start?.message ?? dayErrors?.[bIdx]?.end?.message;
                        // Controlados: con defaultValue, al quitar un tramo el
                        // de debajo seguía enseñando las horas del quitado
                        const setTime = (field: "start" | "end", value: string) => {
                          const b = [...scheduleForm.getValues().days[dIdx].blocks];
                          b[bIdx] = { ...b[bIdx], [field]: value };
                          setDayBlocks(dIdx, b);
                        };
                        return (
                        <div key={bIdx} className="space-y-1">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 flex items-center gap-2">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0">Inicio</span>
                              <input
                                type="time"
                                aria-label="Inicio del tramo"
                                aria-invalid={!!blockError}
                                value={block.start}
                                onChange={(e) => setTime("start", e.target.value)}
                                className={`flex-1 h-8 px-2 rounded-md bg-input border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition-colors ${blockError ? "border-destructive" : "border-border"}`}
                              />
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0">Fin</span>
                              <input
                                type="time"
                                aria-label="Fin del tramo"
                                aria-invalid={!!blockError}
                                value={block.end}
                                onChange={(e) => setTime("end", e.target.value)}
                                className={`flex-1 h-8 px-2 rounded-md bg-input border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37] transition-colors ${blockError ? "border-destructive" : "border-border"}`}
                              />
                            </div>
                            {day.blocks.length > 1 && (
                              <button
                                type="button"
                                aria-label="Quitar tramo"
                                onClick={() => setDayBlocks(dIdx, scheduleForm.getValues().days[dIdx].blocks.filter((_, i) => i !== bIdx))}
                                className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                          {blockError && <p className="text-xs text-destructive">{blockError}</p>}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                  );
                })}
              </div>

              {/* Límite total de disponibilidad */}
              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs text-muted-foreground shrink-0">Máx. franjas bloqueables en total:</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  placeholder="0"
                  value={scheduleForm.watch("maxUnavailableTotalHours") || ""}
                  onChange={(e) => scheduleForm.setValue("maxUnavailableTotalHours", Number(e.target.value), { shouldDirty: true })}
                  className="w-16 h-7 px-2 rounded-md bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37]"
                />
                <span className="text-[10px] text-muted-foreground">(0 = sin límite · suma de todas las jornadas)</span>
              </div>

              {/* Junto a «Siguiente»: el tramo con el error puede quedar lejos en la lista */}
              {scheduleForm.formState.errors.days && (
                <p role="alert" className="text-xs text-destructive">
                  Hay tramos que corregir: revisa los marcados en rojo.
                </p>
              )}
            </div>
          )}

          {/* ── STEP 5: CONFIRMATION ── */}
          {step === 5 && infoData && catData && configData && (
            <div className="space-y-5">
              <div>
                <h3 className="font-heading text-lg text-foreground">Confirmar creación</h3>
                <p className="text-sm text-muted-foreground mt-0.5">Revisa los datos antes de crear {league ? "la liga" : "el torneo"}</p>
              </div>

              <div className="space-y-3">
                {/* Info summary */}
                <div className="bg-secondary/50 rounded-lg border border-border p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Información básica</p>
                  {[
                    ["Nombre",   infoData.name],
                    ["Club",     (isClubUser ? myClub?.name : clubs.find(c => c.id === infoData.clubId)?.name) ?? infoData.clubId],
                    ["Fechas",   `${infoData.startDate} → ${infoData.endDate}`],
                    ...(league ? [["Fin de grupos", infoData.groupsEndDate ?? "—"]] : []),
                    ["Premio",   infoData.prize || "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="text-foreground font-medium">{v}</span>
                    </div>
                  ))}
                  {/* Los textos, como se mandan (sin los espacios de los bordes) */}
                  {([[league ? "Sobre la liga" : "Sobre el torneo", infoData.description], ["Normas", infoData.rules]] as const).map(([k, v]) =>
                    plainText(v) ? (
                      <div key={k} className="text-sm space-y-0.5">
                        <span className="text-muted-foreground">{k}</span>
                        <p className="text-foreground whitespace-pre-line break-words line-clamp-4">{plainText(v)}</p>
                      </div>
                    ) : (
                      <div key={k} className="flex justify-between text-sm">
                        <span className="text-muted-foreground">{k}</span>
                        <span className="text-foreground font-medium">—</span>
                      </div>
                    ),
                  )}
                </div>

                {/* Categories summary */}
                <div className="bg-secondary/50 rounded-lg border border-border p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                    Categorías ({catData.categories.length})
                  </p>
                  <div className="space-y-2.5">
                    {catData.categories.map((c, i) => (
                      <div key={i} className="space-y-0.5">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground font-medium">
                            {categoryLabel(c)}
                          </span>
                          <span className="text-foreground">{c.totalSpots} plazas · {c.price} €/pareja</span>
                        </div>
                        {(c.prizeChampion || c.prizeRunnerUp) && (
                          <div className="text-xs text-muted-foreground pl-2 space-y-0.5">
                            {c.prizeChampion  && <p>🥇 Campeón: <span className="text-foreground">{c.prizeChampion}</span></p>}
                            {c.prizeRunnerUp  && <p>🥈 Subcampeón: <span className="text-foreground">{c.prizeRunnerUp}</span></p>}
                            {c.hasConsolation && c.prizeConsolation && <p>🏅 Consolación: <span className="text-foreground">{c.prizeConsolation}</span></p>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Config summary */}
                <div className="bg-secondary/50 rounded-lg border border-border p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Configuración</p>
                  {[
                    ["Tier",         TIER_LABEL[configData.tier] ?? configData.tier],
                    ["Formato",      FORMAT_LABEL[league ? LEAGUE_FORMAT : configData.format] ?? configData.format],
                    ["Formato de partido", scoringFormatLabel(configData.scoringFormat)],
                    ["Puntuación",   SCORING_LABEL[configData.scoringSystem] ?? configData.scoringSystem],
                    ["Duración part.", `${configData.matchDuration} mins`],
                    ["Cierre insc.", configData.registrationDeadline
                      ? formatInTimeZone(
                          zonedDateTimeToIso(configData.registrationDeadline, configData.timezone),
                          configData.timezone,
                          { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
                        )
                      : "—"],
                    ["Zona horaria", timeZoneLabel(configData.timezone)],
                    ["Camisetas",    configData.hasShirts  ? "Sí" : "No"],
                    ["Cabezas de serie", configData.useSeeding ? "Sí (por SPA)" : "No (sorteo)"],
                    ["Exigir el pago para confirmar", configData.requirePaymentToConfirm ? "Sí" : "No"],
                    ["Lista de inscritos", participantsVisibilityLabel(configData.participantsVisibility)],
                    ["El club en vez de la pista", configData.showClubInsteadOfCourt ? "Sí" : "No"],
                    ["Quitarlo del listado de la app", hideFromAppLabel(configData.hideFromAppAfterDays)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="text-foreground font-medium">{v}</span>
                    </div>
                  ))}
                </div>

                {/* Schedule summary */}
                <div className="bg-secondary/50 rounded-lg border border-border p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">{league ? "Días de juego" : "Horarios"}</p>
                  {league
                    ? leagueDays.map((d) => (
                        <div key={d.weekday} className="flex justify-between text-xs">
                          <span className="text-muted-foreground">{weekdayLabel(d.weekday)}</span>
                          <span className="text-foreground">
                            {d.blocks.map(b => `${b.start}-${b.end}`).join(", ")}
                          </span>
                        </div>
                      ))
                    : scheduleData?.days.map((d) => (
                        <div key={d.date} className="flex justify-between text-xs">
                          <span className="text-muted-foreground capitalize">
                            {formatDayKey(d.date, { weekday: 'short', day: 'numeric' })}
                          </span>
                          <span className="text-foreground">
                            {d.blocks.map(b => `${b.start}-${b.end}`).join(", ")}
                          </span>
                        </div>
                      ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={step === 1 ? handleCancel : goBack}
            className="flex items-center gap-1.5 px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <ChevronLeft size={15} />
            {step === 1 ? "Cancelar" : "Anterior"}
          </button>

          <button
            type="button"
            onClick={goNext}
            disabled={create.isPending || submitted}
            className="flex items-center gap-1.5 px-5 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] disabled:opacity-60 transition-colors"
          >
            {create.isPending && <Loader2 size={14} className="animate-spin" />}
            {step === 5 ? (create.isPending ? "Creando..." : league ? "Crear liga" : "Crear torneo") : "Siguiente"}
            {step < 5 && <ChevronRight size={15} />}
          </button>
        </div>
      </div>

      <ConfirmModal
        open={showLeaveModal}
        title="¿Salir sin guardar?"
        description="Perderás todos los datos introducidos en el formulario."
        confirmLabel="Salir"
        danger
        onClose={() => setShowLeaveModal(false)}
        onConfirm={() => router.push(base)}
      />

      <ConfirmModal
        open={confirmRetry}
        title="¿Volver a intentarlo?"
        description={`El intento anterior no tuvo una respuesta clara y puede que ${league ? "la liga ya se haya creado" : "el torneo ya se haya creado"}. Revisa la lista de ${league ? "ligas" : "torneos"}: si está, volver a crearl${league ? "a la duplicaría" : "o lo duplicaría"}.`}
        confirmLabel="Crear de todos modos"
        focusCancel
        onClose={() => setConfirmRetry(false)}
        onConfirm={() => {
          setConfirmRetry(false);
          setMaybeCreated(false);
          submitCreate();
        }}
      />

      <ConfirmModal
        open={confirmRemoveCatIdx !== null}
        title="Eliminar categoría"
        description="Se perderán los premios configurados para esta categoría."
        confirmLabel="Sí, eliminar"
        danger
        onClose={() => setConfirmRemoveCatIdx(null)}
        onConfirm={() => {
          if (confirmRemoveCatIdx !== null) remove(confirmRemoveCatIdx);
          setConfirmRemoveCatIdx(null);
        }}
      />
    </div>
  );
}
