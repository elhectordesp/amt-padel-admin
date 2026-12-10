"use client";

import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Header } from "@/components/admin/header";
import { CustomSelect, Field, Input } from "@/components/admin/form";
import { RuedaFranjaClashesDialog } from "@/components/admin/rueda/rueda-franja-clashes";
import { PlainTextField } from "@/components/admin/tournament-options-fields";
import { ApiError } from "@/lib/api";
import { CATEGORY_LABEL } from "@/lib/constants";
import { CATEGORY_GENDER_OPTIONS } from "@/lib/category-gender";
import { CLUB_ROLE_FORBIDDEN_MESSAGE } from "@/lib/club-permissions";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { isClub, useRole } from "@/lib/use-role";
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
import {
  DEFAULT_TIME_ZONE,
  isBeforeToday,
  timeZoneLabel,
  tournamentTimeZone,
  zonedToDate,
} from "@/lib/utils/time-zone";
import type { CategoryLevel } from "@/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, Info, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "@/lib/toast";

const LABEL = "text-xs font-semibold text-muted-foreground uppercase tracking-wide";
const OPTION_CARD =
  "flex items-start gap-3 p-3 rounded-md border bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors";

const LEVEL_OPTIONS = (Object.keys(CATEGORY_LABEL) as CategoryLevel[]).map((value) => ({
  value,
  label: CATEGORY_LABEL[value],
}));

/** Un bloque del formulario, con su título. */
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="bg-card border border-border rounded-lg p-5 sm:p-6 space-y-4">
      <div>
        <h3 className="font-heading text-lg text-foreground">{title}</h3>
        {hint && <p className="text-sm text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Una opción entre varias, cada una con su explicación: lo que se elige se ve de un vistazo. */
function RadioCards<T extends string>({
  legend, value, onChange, options, columns = "sm:grid-cols-2",
}: {
  legend:   string;
  value:    T;
  onChange: (value: T) => void;
  options:  readonly { value: T; label: string; help: string }[];
  columns?: string;
}) {
  const name = useId();
  return (
    <fieldset className="space-y-2">
      <legend className={`${LABEL} mb-1.5`}>{legend}</legend>
      <div className={`grid grid-cols-1 gap-2 ${columns}`}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              className={`${OPTION_CARD} ${checked ? "border-[#D4AF37] bg-[rgba(212,175,55,0.07)]" : "border-border"}`}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="mt-0.5 w-4 h-4 accent-[#D4AF37] shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{option.label}</span>
                <span className="block text-xs text-muted-foreground mt-0.5">{option.help}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Nueva rueda (americana o pozo): un día de rondas sobre las pistas del club. */
export default function NuevaRuedaPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const uid = useId();
  const id = (field: string) => `${uid}-${field}`;

  // Crear es escribir «tournaments»: sin permiso no hay nada que rellenar (el
  // back rechazaría el alta), así que el formulario no se abre
  const canCreate = useClubAccess().can("tournaments", "write");

  const [form, setForm] = useState<RuedaForm>(EMPTY_RUEDA_FORM);
  // Algo escrito: salir pide confirmar
  const [touched, setTouched] = useState(false);
  // Tras pulsar «Crear rueda» con fallos, se enseñan (y se van al corregirlos)
  const [submitted, setSubmitted] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  // Lo que el back respondió al crear (o por qué no se sabe si se creó)
  const [serverError, setServerError] = useState<string | null>(null);
  // Lo que ya ocupa las pistas a esa hora (el 409 del back lo lista): se enseña en un diálogo, que no se va solo
  const [clashes, setClashes] = useState<{ message: string; list: FranjaClashes } | null>(null);
  // El último intento no tuvo respuesta clara (red, 30 s, 5xx): puede haberse
  // creado, y antes de reintentar se pide confirmación
  const [maybeCreated, setMaybeCreated] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);

  // ── Club ───────────────────────────────────────────────────────────────
  // AMT elige el club; el del club solo puede crear en el suyo (el back lo
  // fuerza de todas formas: esto es UX)
  const { role, clubId: myClubId } = useRole();
  const isClubUser = isClub(role);
  const clubsQuery = useQuery({
    queryKey: ["admin-clubs"],
    queryFn:  () => adminService.clubs.list(),
    // Hasta conocer el rol (sale del token tras el primer pintado) no se pide:
    // un club recibía un 403 del listado de AMT
    enabled:  role !== null && !isClubUser,
  });
  const myClubQuery = useQuery({
    queryKey: ["my-club", myClubId],
    queryFn:  () => adminService.clubs.findOne(myClubId!),
    enabled:  isClubUser && !!myClubId,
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
    queryFn:  () => adminService.courts.list(clubId),
    enabled:  !!clubId,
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

  // Con algo escrito, el navegador avisa antes de cerrar o recargar
  useEffect(() => {
    if (!touched) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [touched]);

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
    if (Object.keys(issues).length > 0) {
      // El primer fallo se lleva a la vista: el botón está al final de la página
      requestAnimationFrame(() => {
        document.querySelector("[data-field-error]")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      });
      return;
    }
    if (maybeCreated) {
      setConfirmRetry(true);
      return;
    }
    submitCreate();
  };

  const handleCancel = () => {
    if (touched) setShowLeave(true);
    else router.push("/ruedas");
  };

  if (!canCreate) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title="Nueva rueda" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm text-center space-y-3">
            <Lock size={28} className="mx-auto text-muted-foreground" />
            <p className="text-sm text-foreground">{CLUB_ROLE_FORBIDDEN_MESSAGE}</p>
            <Link href="/ruedas" className="inline-block text-xs text-[#D4AF37] hover:underline">
              Volver a Ruedas
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const needsTarget = ruedaScoringNeedsTarget(form.scoring);
  const showCourtsIssue = shown("courtIds");

  return (
    <div className="flex flex-col min-h-full">
      <Header title="Nueva rueda" />

      <form onSubmit={handleSubmit} noValidate className="flex-1 flex flex-col">
        <div className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full space-y-5">
          <Link href="/ruedas" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <ChevronLeft size={14} /> Ruedas
          </Link>

          <Section title="Datos de la rueda">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Nombre" htmlFor={id("name")} error={shown("name")}>
                <Input
                  id={id("name")}
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="Pozo de los viernes"
                  maxLength={200}
                />
              </Field>
              {isClubUser ? (
                <Field label="Club" htmlFor={id("club")}>
                  <Input
                    id={id("club")}
                    value={club ? `${club.name} — ${club.city}` : "Cargando..."}
                    readOnly
                    disabled
                    className="cursor-not-allowed opacity-80"
                  />
                </Field>
              ) : (
                <Field label="Club" error={shown("clubId")}>
                  <CustomSelect
                    value={form.clubId}
                    onChange={(v) => set("clubId", v)}
                    options={[
                      { value: "", label: "Selecciona un club…" },
                      ...(clubsQuery.data ?? []).map((c) => ({ value: c.id, label: `${c.name} — ${c.city}` })),
                    ]}
                  />
                </Field>
              )}
            </div>
          </Section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <Section title="Día y rondas" hint="Una rueda se juega en un solo día.">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Field label="Día" htmlFor={id("day")} error={shown("day")}>
                    <Input id={id("day")} type="date" value={form.day} onChange={(e) => set("day", e.target.value)} />
                  </Field>
                  {dayInThePast && (
                    <p className="text-xs text-amber-500 mt-1.5 flex items-center gap-1">
                      <AlertTriangle size={12} /> El día elegido es anterior a hoy.
                    </p>
                  )}
                </div>
                <Field label="Inicio" htmlFor={id("start")} error={shown("startTime")}>
                  <Input id={id("start")} type="time" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
                </Field>
                <Field label="Fin" htmlFor={id("end")} error={endNotAfterStart ? issues.endTime : shown("endTime")}>
                  <Input id={id("end")} type="time" value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
                </Field>
                {/* En su propia fila: su etiqueta es larga y, junto a Inicio y Fin, se parte en dos líneas y descuadra el campo */}
                <div className="sm:col-span-2">
                  <Field label="Minutos por ronda" htmlFor={id("minutes")} error={rounds === 0 ? undefined : shown("roundMinutes")}>
                    <Input
                      id={id("minutes")}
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
              </div>
              {timeZone !== DEFAULT_TIME_ZONE && (
                <p className="text-xs text-muted-foreground">Las horas son las de {timeZoneLabel(timeZone)}.</p>
              )}
              {rounds === null ? (
                <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <Info size={13} className="shrink-0 mt-px" />
                  Con el día, el horario y los minutos por ronda se calcula cuántas rondas caben.
                </p>
              ) : rounds < 1 ? (
                <p role="alert" className="text-xs text-destructive flex items-start gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 mt-px" />
                  No cabe ninguna ronda: acorta la ronda o alarga el horario.
                </p>
              ) : (
                <p role="status" className="text-sm text-foreground flex items-start gap-1.5 rounded-md border border-[rgba(212,175,55,0.3)] bg-[rgba(212,175,55,0.07)] px-3 py-2">
                  <Info size={15} className="shrink-0 mt-0.5 text-[#D4AF37]" />
                  <span>
                    Caben <strong>{rounds}</strong> {rounds === 1 ? "ronda" : "rondas"} de {form.roundMinutes} minutos.
                  </span>
                </p>
              )}
            </Section>

            <Section title="Pistas" hint="En orden: la 1 es la de arriba (en el pozo, a la que se sube).">
              {!clubId ? (
                <p className="text-sm text-muted-foreground">Elige primero el club para ver sus pistas.</p>
              ) : courtsQuery.isError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
                  <span>No se pudieron cargar las pistas del club.</span>
                  <button type="button" onClick={() => void courtsQuery.refetch()} className="font-semibold text-[#D4AF37] hover:underline">
                    Reintentar
                  </button>
                </div>
              ) : !clubCourts ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-md bg-secondary animate-pulse" />)}
                </div>
              ) : courts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Este club no tiene pistas activas: da de alta sus pistas antes de crear la rueda.
                </p>
              ) : (
                <ol aria-label="Pistas de la rueda, en orden" className="space-y-2">
                  {courts.map((court, index) => {
                    const used = !off?.includes(court.id);
                    const position = used ? chosenCourts.findIndex((c) => c.id === court.id) + 1 : null;
                    return (
                      <li
                        key={court.id}
                        className={`flex items-center gap-3 rounded-md border px-3 py-2 ${used ? "border-border bg-secondary/40" : "border-border/60 opacity-60"}`}
                      >
                        <input
                          type="checkbox"
                          checked={used}
                          onChange={() => toggleCourt(court.id)}
                          aria-label={`Usar ${court.name}`}
                          className="w-4 h-4 accent-[#D4AF37] shrink-0"
                        />
                        <span
                          aria-hidden
                          className="w-6 h-6 rounded-full border border-border text-[11px] font-semibold tabular-nums flex items-center justify-center shrink-0 text-muted-foreground"
                        >
                          {position ?? "–"}
                        </span>
                        <span className="flex-1 min-w-0 text-sm text-foreground truncate">{court.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setCourts(moveCourt(courts.map((c) => c.id), court.id, -1), off ?? [])}
                            disabled={index === 0}
                            aria-label={`Subir ${court.name}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCourts(moveCourt(courts.map((c) => c.id), court.id, 1), off ?? [])}
                            disabled={index === courts.length - 1}
                            aria-label={`Bajar ${court.name}`}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                          >
                            <ArrowDown size={15} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {showCourtsIssue && (
                <p data-field-error className="text-xs text-destructive">{showCourtsIssue}</p>
              )}
            </Section>
          </div>

          <Section title="Formato y reglas" hint="Solo se ofrece lo que admite el formato elegido.">
            <RadioCards
              legend="Formato"
              value={form.format}
              onChange={(v) => set("format", v)}
              options={RUEDA_FORMAT_OPTIONS}
            />

            <RadioCards
              legend="Marcador"
              value={form.scoring}
              onChange={(v) => set("scoring", v)}
              options={RUEDA_SCORING_OPTIONS}
              columns="md:grid-cols-3"
            />
            {needsTarget && (
              <div className="max-w-xs">
                <Field
                  label={form.scoring === "POINTS_TO" ? "Puntos para ganar" : "Juegos para ganar"}
                  htmlFor={id("target")}
                  error={shown("scoringTarget")}
                >
                  <Input
                    id={id("target")}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    value={form.scoringTarget}
                    onChange={(e) => set("scoringTarget", e.target.value)}
                    placeholder="Ej.: 21"
                  />
                </Field>
              </div>
            )}

            {ruedaAllowsDraw(form.format) ? (
              <label className={`${OPTION_CARD} ${form.allowDraw ? "border-[#D4AF37] bg-[rgba(212,175,55,0.07)]" : "border-border"}`}>
                <input
                  type="checkbox"
                  checked={form.allowDraw}
                  onChange={(e) => set("allowDraw", e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#D4AF37] shrink-0"
                />
                <span>
                  <span className="block text-sm font-medium text-foreground">Se admiten empates</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">
                    Si no, el 4-4 se resuelve con punto de oro, que se apunta como un juego más.
                  </span>
                </span>
              </label>
            ) : (
              <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                <Info size={13} className="shrink-0 mt-px" />
                En el pozo no hay empates: hay que saber quién sube y quién baja.
              </p>
            )}

            <RadioCards
              legend="Clasificación"
              value={form.ranking}
              onChange={(v) => set("ranking", v)}
              options={ruedaRankingOptions(form.format)}
              columns={ruedaRankingOptions(form.format).length > 2 ? "md:grid-cols-3" : "sm:grid-cols-2"}
            />

            <RadioCards
              legend="Rondas"
              value={form.roundsMode}
              onChange={(v) => set("roundsMode", v)}
              options={RUEDA_ROUNDS_MODE_OPTIONS}
            />
          </Section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <Section title="Categoría y precio">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Género">
                  <CustomSelect options={CATEGORY_GENDER_OPTIONS} value={form.gender} onChange={(v) => set("gender", v as RuedaForm["gender"])} />
                </Field>
                <Field label="Nivel">
                  <CustomSelect options={LEVEL_OPTIONS} value={form.level} onChange={(v) => set("level", v as CategoryLevel)} />
                </Field>
                <Field label="Plazas (jugadores)" htmlFor={id("spots")} error={shown("totalSpots")}>
                  <Input
                    id={id("spots")}
                    type="number"
                    inputMode="numeric"
                    min={RUEDA_SPOTS_MIN}
                    max={RUEDA_SPOTS_MAX}
                    value={form.totalSpots}
                    onChange={(e) => set("totalSpots", e.target.value)}
                  />
                </Field>
                <Field label="Precio por jugador (€)" htmlFor={id("price")} error={shown("playerPrice")}>
                  <Input
                    id={id("price")}
                    type="text"
                    inputMode="decimal"
                    value={form.playerPrice}
                    onChange={(e) => set("playerPrice", e.target.value)}
                    placeholder="Ej.: 5 o 7,50"
                  />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                Las plazas se cuentan en jugadores: una pareja ocupa dos.
                {pairPrice !== null && <> Cada pareja paga <strong className="text-foreground">{formatEuros(pairPrice)}</strong>.</>}
              </p>
            </Section>

            <Section title="Descripción y normas" hint="Opcional. Es lo que ven los jugadores.">
              <PlainTextField
                label="Descripción"
                value={form.description}
                onChange={(v) => set("description", v)}
                max={TOURNAMENT_DESCRIPTION_MAX}
                rows={3}
                error={shown("description")}
              />
              <PlainTextField
                label="Normas"
                value={form.rules}
                onChange={(v) => set("rules", v)}
                max={TOURNAMENT_RULES_MAX}
                rows={3}
                error={shown("rules")}
              />
            </Section>
          </div>
        </div>

        {/* Las acciones siempre a mano: el formulario es largo */}
        <div className="sticky bottom-0 z-10 border-t border-border bg-background/95 backdrop-blur px-4 sm:px-6 py-3">
          <div className="max-w-5xl mx-auto w-full space-y-2">
            {serverError && (
              <p role="alert" className="flex items-start gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertTriangle size={13} className="shrink-0 mt-px" />
                {serverError}
              </p>
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleCancel}
                disabled={create.isPending}
                className="px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={create.isPending || !club}
                className="flex items-center gap-1.5 px-5 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] disabled:opacity-60 transition-colors"
              >
                {create.isPending && <Loader2 size={14} className="animate-spin" />}
                {create.isPending ? "Creando..." : "Crear rueda"}
              </button>
            </div>
          </div>
        </div>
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
        open={showLeave}
        title="¿Salir sin guardar?"
        description="Perderás todos los datos introducidos en el formulario."
        confirmLabel="Salir"
        danger
        onClose={() => setShowLeave(false)}
        onConfirm={() => router.push("/ruedas")}
      />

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
    </div>
  );
}
