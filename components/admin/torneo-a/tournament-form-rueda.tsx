"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CircleAlert, Info, Lock, TriangleAlert } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards, type ChoiceOption } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, joinDescribedBy } from "@/components/ui/field";
import { Input, MoneyInput, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { CATEGORY_GENDER_OPTIONS } from "@/lib/category-gender";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "@/lib/club-permissions";
import { CATEGORY_LABEL } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { isClub, useRole } from "@/lib/use-role";
import { cn } from "@/lib/utils";
import { formatEuros } from "@/lib/utils/registration-amounts";
import { franjaClashesOf, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";
import {
  RUEDA_FORMAT_OPTIONS,
  RUEDA_ROUNDS_MODE_OPTIONS,
  RUEDA_SCORING_OPTIONS,
  normalizeRuedaRules,
  pairPriceFromPlayerText,
  ruedaAllowsDraw,
  ruedaRankingOptions,
  ruedaScoringNeedsTarget,
} from "@/lib/utils/rueda";
import {
  EMPTY_RUEDA_FORM,
  ROUND_MINUTES_MAX,
  ROUND_MINUTES_MIN,
  RUEDA_SPOTS_MAX,
  RUEDA_SPOTS_MIN,
  moveCourt,
  orderCourts,
  ruedaCreatePayload,
  ruedaFormDates,
  ruedaFormIssues,
  ruedaFormRounds,
  type RuedaForm,
} from "@/lib/utils/rueda-form";
import { TOURNAMENT_DESCRIPTION_MAX, TOURNAMENT_RULES_MAX } from "@/lib/utils/tournament-options";
import { DEFAULT_TIME_ZONE, isBeforeToday, timeZoneLabel, tournamentTimeZone, zonedToDate } from "@/lib/utils/time-zone";
import type { CategoryGender, CategoryLevel } from "@/types";
import { RuedaFranjaClashesDialog } from "./rueda-franja-clashes-dialog";

const BREADCRUMBS = [{ label: "Ruedas", href: "/ruedas" }];

const LEAVE_MESSAGE = "Perderás todos los datos introducidos en el formulario.";

const LEVEL_OPTIONS = (Object.keys(CATEGORY_LABEL) as CategoryLevel[]).map((value) => ({
  value,
  label: CATEGORY_LABEL[value],
}));

/** Las opciones de una regla como tarjetas: la explicación de cada una, debajo de su nombre. */
const choices = <V extends string>(options: readonly { value: V; label: string; help: string }[]): ChoiceOption<V>[] =>
  options.map((o) => ({ value: o.value, label: o.label, hint: o.help }));

const FORMAT_CHOICES = choices(RUEDA_FORMAT_OPTIONS);
const SCORING_CHOICES = choices(RUEDA_SCORING_OPTIONS);
const ROUNDS_MODE_CHOICES = choices(RUEDA_ROUNDS_MODE_OPTIONS);

/**
 * Las explicaciones de las reglas son frases enteras: `wrapHints` las deja partir
 * en varias líneas y, en el móvil, va una tarjeta por fila.
 */
const LONG_CHOICES = "[&_[role=radiogroup]]:max-sm:grid-cols-1";

/** Los campos que pueden fallar, en el orden en que se ven: el foco va al primero. */
const ISSUE_ORDER = [
  "name",
  "clubId",
  "day",
  "startTime",
  "endTime",
  "roundMinutes",
  "courtIds",
  "scoringTarget",
  "totalSpots",
  "playerPrice",
  "description",
  "rules",
] as const satisfies readonly (keyof RuedaForm)[];

/** Un bloque del formulario: tarjeta con su título y, si hace falta, una línea que lo explica. */
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card title={title}>
      {hint && <p className="-mt-2 mb-4 text-sm text-muted-foreground">{hint}</p>}
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

/** El fallo de lo que no va dentro de un `Field` (el día, las pistas), pintado como en `Field`. */
function FieldError({ id, children }: { id: string; children?: React.ReactNode }) {
  return (
    // Vacía sigue en el árbol: así el fallo se anuncia al aparecer
    <p id={id} aria-live="polite" className="flex items-start gap-1.5 text-sm text-danger [&:not(:empty)]:mt-1.5">
      {children && (
        <>
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{children}</span>
        </>
      )}
    </p>
  );
}

/** Lo que no ha llegado, con «Reintentar». */
function LoadError({ children, onRetry }: { children: React.ReactNode; onRetry: () => void }) {
  return (
    <Banner
      tone="danger"
      action={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      }
    >
      {children}
    </Banner>
  );
}

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Nueva rueda" breadcrumbs={BREADCRUMBS} />
      <Skeleton variant="block" />
    </PageContainer>
  );
}

/**
 * «Nueva rueda» (americana o pozo) en el diseño nuevo (R3 E4): un día de rondas
 * sobre las pistas del club, en un formulario de una sola página con el pie de
 * acciones fijo. Hace lo mismo que la pantalla de hoy (`app/(admin)/ruedas/nueva`):
 * las mismas peticiones, la validación y el alta de `rueda-form.ts`, el diálogo
 * de lo que ya ocupa las pistas (409) y la confirmación antes de reintentar
 * cuando no se sabe si se creó. Salir con cambios pregunta (`useLeaveGuard`).
 */
export function TournamentFormRueda() {
  const router = useRouter();
  const qc = useQueryClient();
  const baseId = useId();
  const fieldId = (field: keyof RuedaForm) => `${baseId}-${field}`;
  const serverErrorId = `${baseId}-servidor`;

  // Crear es escribir «tournaments»: sin permiso no hay nada que rellenar (el
  // back rechazaría el alta), así que el formulario no se abre
  const canCreate = useClubAccess().can("tournaments", "write");

  const [form, setForm] = useState<RuedaForm>(EMPTY_RUEDA_FORM);
  // Algo escrito: salir pide confirmar
  const [touched, setTouched] = useState(false);
  // Tras pulsar «Crear rueda» con fallos, se enseñan (y se van al corregirlos)
  const [submitted, setSubmitted] = useState(false);
  // Lo que el back respondió al crear (o por qué no se sabe si se creó)
  const [serverError, setServerError] = useState<string | null>(null);
  // Lo que ya ocupa las pistas a esa hora (el 409 del back lo lista): se enseña en un diálogo, que no se va solo
  const [clashes, setClashes] = useState<{ message: string; list: FranjaClashes } | null>(null);
  // El último intento no tuvo respuesta clara (red, 30 s, 5xx): puede haberse
  // creado, y antes de reintentar se pide confirmación
  const [maybeCreated, setMaybeCreated] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);
  const leaveGuard = useLeaveGuard(touched, LEAVE_MESSAGE);

  // ── Club ───────────────────────────────────────────────────────────────
  // AMT elige el club; el del club solo puede crear en el suyo (el back lo
  // fuerza de todas formas: esto es UX)
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  const clubsQuery = useQuery({
    queryKey: ["admin-clubs"],
    queryFn: () => adminService.clubs.list(),
    // Hasta conocer el rol (sale del token tras el primer pintado) no se pide:
    // un club recibía un 403 del listado de AMT
    enabled: role !== null && !isClubUser,
  });
  const myClubQuery = useQuery({
    queryKey: ["my-club", myClubId],
    queryFn: () => adminService.clubs.findOne(myClubId!),
    enabled: isClubUser && !!myClubId,
  });
  const clubId = isClubUser ? (myClubId ?? "") : form.clubId;
  const club = isClubUser ? myClubQuery.data : clubsQuery.data?.find((c) => c.id === clubId);
  // Las horas son las de la zona del club
  const timeZone = tournamentTimeZone(club);

  // ── Pistas ─────────────────────────────────────────────────────────────
  // Todas las del club, en su orden: se reordenan con las flechas y se quitan
  // las que no se usan. Lo cambiado va con su club, así que al cambiar de club
  // vuelve el orden del nuevo
  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId),
    enabled: !!clubId,
  });
  const clubCourts = courtsQuery.data;
  const [courtPrefs, setCourtPrefs] = useState<{ clubId: string; order: string[]; off: string[] } | null>(null);
  const prefs = courtPrefs?.clubId === clubId ? courtPrefs : null;
  const courts = useMemo(() => orderCourts(clubCourts ?? [], prefs?.order), [clubCourts, prefs?.order]);
  const off = prefs?.off;
  const chosenCourts = courts.filter((c) => !off?.includes(c.id));

  const setCourts = (order: string[], offIds: string[]) => {
    setTouched(true);
    setCourtPrefs({ clubId, order, off: offIds });
  };
  const toggleCourt = (courtId: string) =>
    setCourts(
      courts.map((c) => c.id),
      off?.includes(courtId) ? off.filter((o) => o !== courtId) : [...(off ?? []), courtId],
    );

  // ── Valores y fallos ───────────────────────────────────────────────────
  const values: RuedaForm = { ...form, clubId, courtIds: chosenCourts.map((c) => c.id) };
  const issues = ruedaFormIssues(values, timeZone);
  const shown = (field: keyof RuedaForm) => (submitted ? issues[field] : undefined);
  const rounds = ruedaFormRounds(values, timeZone);
  // Un fin que no es posterior al inicio se avisa nada más escribirlo, sin esperar al botón
  const dates = ruedaFormDates(values, timeZone);
  const endNotAfterStart = !!dates && dates.end <= dates.start;

  const set = <K extends keyof RuedaForm>(field: K, value: RuedaForm[K]) => {
    setTouched(true);
    setForm((f) => normalizeRuedaRules({ ...f, [field]: value }));
  };

  const pairPrice = pairPriceFromPlayerText(form.playerPrice);
  const dayStart = form.day ? zonedToDate(form.day, timeZone) : null;
  const dayInThePast = !!dayStart && isBeforeToday(dayStart, timeZone);

  /** Lleva a la vista lo que sale tras volver a pintar (un fallo, el aviso del back) y, si se puede, le da el foco. */
  const reveal = (find: () => HTMLElement | null | undefined) => {
    requestAnimationFrame(() => {
      const target = find();
      target?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      target?.focus({ preventScroll: true });
    });
  };

  // ── Crear ──────────────────────────────────────────────────────────────
  const create = useMutation({
    mutationFn: () => adminService.tournaments.create(ruedaCreatePayload(values, timeZone)),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success("Rueda creada correctamente");
      router.push(`/ruedas/${t.id}`);
    },
    onError: (err: Error) => {
      // El botón se vuelve a habilitar siempre. Con un 4xx el back lo rechazó
      // (RUEDA_CONFIG_INVALID dice qué reglas no valen) y no se creó nada. Sin
      // respuesta o con un 5xx puede haberse creado: reintentar pide confirmar
      const status = err instanceof ApiError ? err.status : undefined;
      if (status && status < 500) {
        setServerError(err.message);
        const list = franjaClashesOf(err);
        if (list) setClashes({ message: err.message, list });
      } else {
        setMaybeCreated(true);
        qc.invalidateQueries({ queryKey: ["tournaments"] });
        setServerError(
          `${status ? `${err.message}. ` : ""}No se sabe si la rueda se ha creado: revisa el listado de ruedas antes de volver a intentarlo`,
        );
      }
      // El aviso va al final del formulario y el botón, en el pie fijo: se trae a la vista
      reveal(() => document.getElementById(serverErrorId));
    },
  });

  const submitCreate = () => {
    setServerError(null);
    create.mutate();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    setSubmitted(true);
    const first = ISSUE_ORDER.find((field) => issues[field]);
    if (first) {
      // Las pistas no son un campo: a la casilla de la primera (sin pistas, a su aviso)
      reveal(() =>
        first === "courtIds"
          ? (document.getElementById(fieldId("courtIds"))?.querySelector<HTMLElement>('[role="checkbox"]') ??
            document.getElementById(`${fieldId("courtIds")}-error`))
          : document.getElementById(fieldId(first)),
      );
      return;
    }
    if (maybeCreated) {
      setConfirmRetry(true);
      return;
    }
    submitCreate();
  };

  if (role === null) return <Loading />;

  if (!canCreate) {
    return (
      <PageContainer width="narrow">
        <PageHeader title="Nueva rueda" />
        <EmptyState
          kind="first-use"
          icon={Lock}
          title={CLUB_ROLE_FORBIDDEN_MESSAGE}
          action={
            <Link href="/ruedas" data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
              Volver a Ruedas
            </Link>
          }
        />
      </PageContainer>
    );
  }

  const needsTarget = ruedaScoringNeedsTarget(form.scoring);
  const rankingChoices = choices(ruedaRankingOptions(form.format));
  const dayError = shown("day");
  const dayNoteId = `${fieldId("day")}-aviso`;
  const dayErrorId = `${fieldId("day")}-error`;
  const courtsError = shown("courtIds");
  const courtsErrorId = `${fieldId("courtIds")}-error`;

  const clubField = isClubUser ? (
    myClubQuery.isError ? (
      <LoadError onRetry={() => void myClubQuery.refetch()}>No se pudo cargar el club.</LoadError>
    ) : (
      // Solo lectura: el del club crea siempre en el suyo
      <Field label="Club">
        {club ? <Input readOnly value={`${club.name} — ${club.city}`} /> : <Skeleton variant="line" className="py-2.5" />}
      </Field>
    )
  ) : clubsQuery.isError ? (
    <LoadError onRetry={() => void clubsQuery.refetch()}>No se pudieron cargar los clubes.</LoadError>
  ) : (
    <Field label="Club" id={fieldId("clubId")} error={shown("clubId")}>
      <Select
        value={form.clubId}
        onChange={(e) => set("clubId", e.target.value)}
        placeholder="Selecciona un club…"
        options={(clubsQuery.data ?? []).map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` }))}
      />
    </Field>
  );

  const courtsList = !clubId ? (
    <p className="text-sm text-muted-foreground">Elige primero el club para ver sus pistas.</p>
  ) : courtsQuery.isError ? (
    <LoadError onRetry={() => void courtsQuery.refetch()}>No se pudieron cargar las pistas del club.</LoadError>
  ) : !clubCourts ? (
    <Skeleton variant="table" rows={3} />
  ) : courts.length === 0 ? (
    <p className="text-sm text-muted-foreground">
      Este club no tiene pistas activas: da de alta sus pistas antes de crear la rueda.
    </p>
  ) : (
    <ol
      id={fieldId("courtIds")}
      aria-label="Pistas de la rueda, en orden"
      aria-describedby={courtsError ? courtsErrorId : undefined}
      className="space-y-2"
    >
      {courts.map((court, index) => {
        const used = !off?.includes(court.id);
        const position = used ? chosenCourts.findIndex((c) => c.id === court.id) + 1 : null;
        const order = courts.map((c) => c.id);
        return (
          <li
            key={court.id}
            className={cn(
              "flex items-center gap-1 rounded-lg border border-border pr-1 pl-3",
              used ? "bg-surface" : "bg-surface-muted",
            )}
          >
            <Checkbox
              className="min-w-0 flex-1"
              checked={used}
              onCheckedChange={() => toggleCourt(court.id)}
              label={
                <span className="flex min-w-0 items-center gap-2.5">
                  {/* El puesto en la rueda: sin usarse, no tiene */}
                  <span
                    data-slot="court-position"
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold text-muted-foreground tabular-nums"
                  >
                    {position ?? "–"}
                  </span>
                  <span className={cn("truncate", !used && "text-muted-foreground")}>
                    {/* El espacio, fuera del span: dentro, el nombre accesible lo pierde («UsarPista 1») */}
                    <span className="sr-only">Usar</span> {court.name}
                  </span>
                </span>
              }
            />
            <IconButton
              label={`Subir ${court.name}`}
              icon={ArrowUp}
              disabled={index === 0}
              onClick={() => setCourts(moveCourt(order, court.id, -1), off ?? [])}
            />
            <IconButton
              label={`Bajar ${court.name}`}
              icon={ArrowDown}
              disabled={index === courts.length - 1}
              onClick={() => setCourts(moveCourt(order, court.id, 1), off ?? [])}
            />
          </li>
        );
      })}
    </ol>
  );

  return (
    <PageContainer width="full">
      <PageHeader title="Nueva rueda" breadcrumbs={BREADCRUMBS} />

      <form noValidate onSubmit={handleSubmit} aria-busy={create.isPending || undefined}>
        <div className="space-y-5">
          <Section title="Datos de la rueda">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" id={fieldId("name")} error={shown("name")}>
                <Input
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="Pozo de los viernes"
                  maxLength={200}
                  autoComplete="off"
                />
              </Field>
              {clubField}
            </div>
          </Section>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Section title="Día y rondas" hint="Una rueda se juega en un solo día.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <DateField
                    label="Día"
                    id={fieldId("day")}
                    value={form.day}
                    onChange={(day) => set("day", day)}
                    aria-invalid={dayError ? true : undefined}
                    aria-describedby={joinDescribedBy(dayInThePast ? dayNoteId : undefined, dayError ? dayErrorId : undefined)}
                  />
                  {dayInThePast && (
                    <p id={dayNoteId} className="mt-1.5 flex items-start gap-1.5 text-sm text-foreground">
                      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                      El día elegido es anterior a hoy.
                    </p>
                  )}
                  <FieldError id={dayErrorId}>{dayError}</FieldError>
                </div>
                <Field label="Inicio" id={fieldId("startTime")} error={shown("startTime")}>
                  <Input type="time" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
                </Field>
                <Field
                  label="Fin"
                  id={fieldId("endTime")}
                  error={endNotAfterStart ? issues.endTime : shown("endTime")}
                >
                  <Input type="time" value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
                </Field>
                {/* En su propia fila: su etiqueta es larga y, junto a Inicio y Fin, se parte en dos líneas y descuadra el campo */}
                <Field
                  label="Minutos por ronda"
                  id={fieldId("roundMinutes")}
                  // Si no cabe ninguna ronda ya lo dice el aviso de debajo
                  error={rounds === 0 ? undefined : shown("roundMinutes")}
                  className="sm:col-span-2"
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={ROUND_MINUTES_MIN}
                    max={ROUND_MINUTES_MAX}
                    step={5}
                    value={form.roundMinutes}
                    onChange={(e) => set("roundMinutes", e.target.value)}
                  />
                </Field>
              </div>
              {timeZone !== DEFAULT_TIME_ZONE && (
                <p className="text-sm text-muted-foreground">Las horas son las de {timeZoneLabel(timeZone)}.</p>
              )}
              {rounds === null ? (
                <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Con el día, el horario y los minutos por ronda se calcula cuántas rondas caben.
                </p>
              ) : rounds < 1 ? (
                <Banner tone="danger">No cabe ninguna ronda: acorta la ronda o alarga el horario.</Banner>
              ) : (
                <Banner tone="info">
                  Caben <strong>{rounds}</strong> {rounds === 1 ? "ronda" : "rondas"} de {form.roundMinutes} minutos.
                </Banner>
              )}
            </Section>

            <Section title="Pistas" hint="En orden: la 1 es la de arriba (en el pozo, a la que se sube).">
              <div>
                {courtsList}
                <FieldError id={courtsErrorId}>{courtsError}</FieldError>
              </div>
            </Section>
          </div>

          <Section title="Formato y reglas" hint="Solo se ofrece lo que admite el formato elegido.">
            <ChoiceCards
              label="Formato"
              value={form.format}
              onValueChange={(v) => set("format", v)}
              options={FORMAT_CHOICES}
              wrapHints
              className={LONG_CHOICES}
            />

            <ChoiceCards
              label="Marcador"
              value={form.scoring}
              onValueChange={(v) => set("scoring", v)}
              options={SCORING_CHOICES}
              columns={3}
              wrapHints
              className={LONG_CHOICES}
            />
            {needsTarget && (
              <Field
                label={form.scoring === "POINTS_TO" ? "Puntos para ganar" : "Juegos para ganar"}
                id={fieldId("scoringTarget")}
                error={shown("scoringTarget")}
                className="sm:max-w-xs"
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={form.scoringTarget}
                  onChange={(e) => set("scoringTarget", e.target.value)}
                  placeholder="Ej.: 21"
                />
              </Field>
            )}

            {ruedaAllowsDraw(form.format) ? (
              <Checkbox
                checked={form.allowDraw}
                onCheckedChange={(checked) => set("allowDraw", checked)}
                label={
                  <>
                    <span className="block font-medium">Se admiten empates</span>
                    <span className="block text-muted-foreground">
                      Si no, el 4-4 se resuelve con punto de oro, que se apunta como un juego más.
                    </span>
                  </>
                }
              />
            ) : (
              <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                En el pozo no hay empates: hay que saber quién sube y quién baja.
              </p>
            )}

            <ChoiceCards
              label="Clasificación"
              value={form.ranking}
              onValueChange={(v) => set("ranking", v)}
              options={rankingChoices}
              columns={rankingChoices.length > 2 ? 3 : 2}
              wrapHints
              className={LONG_CHOICES}
            />

            <ChoiceCards
              label="Rondas"
              value={form.roundsMode}
              onValueChange={(v) => set("roundsMode", v)}
              options={ROUNDS_MODE_CHOICES}
              wrapHints
              className={LONG_CHOICES}
            />
          </Section>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Section title="Categoría y precio">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Género">
                  <Select
                    value={form.gender}
                    onChange={(e) => set("gender", e.target.value as CategoryGender)}
                    options={CATEGORY_GENDER_OPTIONS}
                  />
                </Field>
                <Field label="Nivel">
                  <Select
                    value={form.level}
                    onChange={(e) => set("level", e.target.value as CategoryLevel)}
                    options={LEVEL_OPTIONS}
                  />
                </Field>
                <Field
                  label="Plazas (jugadores)"
                  hint="Una pareja ocupa dos."
                  id={fieldId("totalSpots")}
                  error={shown("totalSpots")}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={RUEDA_SPOTS_MIN}
                    max={RUEDA_SPOTS_MAX}
                    value={form.totalSpots}
                    onChange={(e) => set("totalSpots", e.target.value)}
                  />
                </Field>
                <Field
                  label="Precio por jugador"
                  hint={pairPrice !== null ? `Cada pareja paga ${formatEuros(pairPrice)}.` : undefined}
                  id={fieldId("playerPrice")}
                  error={shown("playerPrice")}
                >
                  <MoneyInput
                    value={form.playerPrice}
                    onValueChange={(text) => set("playerPrice", text)}
                    placeholder="Ej.: 5 o 7,50"
                  />
                </Field>
              </div>
            </Section>

            <Section title="Descripción y normas" hint="Es lo que ven los jugadores.">
              <Field label="Descripción" optional id={fieldId("description")} error={shown("description")}>
                <Textarea
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  maxLength={TOURNAMENT_DESCRIPTION_MAX}
                  rows={3}
                />
              </Field>
              <Field label="Normas" optional id={fieldId("rules")} error={shown("rules")}>
                <Textarea
                  value={form.rules}
                  onChange={(e) => set("rules", e.target.value)}
                  maxLength={TOURNAMENT_RULES_MAX}
                  rows={3}
                />
              </Field>
            </Section>
          </div>

          {serverError && (
            <div id={serverErrorId}>
              <Banner tone="danger">{serverError}</Banner>
            </div>
          )}
        </div>

        {/* Las acciones siempre a mano: el formulario es largo */}
        <ActionBar
          visible
          className="mt-6"
          secondary={
            // Mientras se crea no se sale: la rueda llevaría a su ficha igualmente
            create.isPending ? (
              <Button variant="secondary" size="md" disabled>
                Cancelar
              </Button>
            ) : (
              // Un enlace: con cambios, el aviso de salir lo para y pregunta
              <Link href="/ruedas" data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
                Cancelar
              </Link>
            )
          }
          primary={
            <Button type="submit" size="lg" loading={create.isPending} loadingLabel="Creando…" disabled={!club}>
              Crear rueda
            </Button>
          }
        />
      </form>

      {clashes && (
        <RuedaFranjaClashesDialog
          message={clashes.message}
          clashes={clashes.list}
          courtNames={new Map(courts.map((c) => [c.id, c.name]))}
          timeZone={timeZone}
          onClose={() => setClashes(null)}
        />
      )}

      <ConfirmModal
        open={confirmRetry}
        title="¿Volver a intentarlo?"
        description="El intento anterior no tuvo una respuesta clara y puede que la rueda ya se haya creado. Revisa el listado de ruedas: si está, volver a crearla la duplicaría."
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
