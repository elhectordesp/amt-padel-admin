"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Send } from "lucide-react";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { categoryLabel } from "@/lib/category-gender";
import { formatInTimeZone } from "@/lib/utils/time-zone";
import { tournamentsBase } from "@/lib/league";
import type {
  PreparationCategory,
  PreparationStepKey,
  PublishAndNotifyResult,
  TournamentPreparation,
} from "@/types/preparation";

/** Clave de la consulta: la de siempre (cuelga de la del torneo, así se refresca con él). */
const preparationQK = (tournamentId: string) => ["tournament", tournamentId, "preparation"] as const;

const STEP_LABEL: Record<PreparationStepKey, string> = {
  CATEGORIES:          "Categorías creadas",
  REGISTRATION_OPEN:   "Inscripciones abiertas",
  REGISTRATION_CLOSED: "Inscripciones cerradas",
  DRAW:                "Cuadro generado",
  SCHEDULE:            "Horarios sin conflictos",
  PUBLISH:             "Publicar y avisar",
};

/** Los tres pasos de una liga (los mismos que el torneo, con sus palabras). */
const LEAGUE_STEP_LABEL: Partial<Record<PreparationStepKey, string>> = {
  CATEGORIES: "Niveles creados",
  DRAW:       "Grupos sorteados",
  PUBLISH:    "Liga publicada",
};

/** Solo se prepara un torneo que aún no ha empezado. */
const PREPARING = ["DRAFT", "OPEN", "DRAW", "SCHEDULED"];

type Confirm = "open" | "close" | "publish" | "publish-force" | null;

const catName = (c: { gender: string; level: string }) => categoryLabel(c);

// En la zona del torneo, no en la del navegador
const fmtDeadline = (iso: string, timeZone: string) =>
  formatInTimeZone(iso, timeZone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** El detalle de cada paso, en una línea. */
function stepDetail(key: PreparationStepKey, done: boolean, p: TournamentPreparation, timeZone: string): string {
  if (p.kind === "LEAGUE") return leagueStepDetail(key, done, p);
  const drawable = p.categories.filter((c) => c.hasDraw || c.canDraw);
  const drawn = p.categories.filter((c) => c.hasDraw);
  switch (key) {
    case "CATEGORIES":
      return done
        ? `${p.categories.length} ${p.categories.length === 1 ? "categoría" : "categorías"}`
        : "Añade al menos una categoría en «Categorías».";
    case "REGISTRATION_OPEN":
      return done ? "El torneo se ve en la app." : "Es un borrador: no se ve en la app.";
    case "REGISTRATION_CLOSED": {
      if (done) return "Ya no se admiten inscripciones desde la app.";
      if (!p.registrationDeadline) return "Sin fecha de cierre: ciérralas cuando quieras sortear.";
      return new Date(p.registrationDeadline) <= new Date()
        ? `El plazo terminó el ${fmtDeadline(p.registrationDeadline, timeZone)}: ciérralas para sortear.`
        : `Abiertas hasta el ${fmtDeadline(p.registrationDeadline, timeZone)}.`;
    }
    case "DRAW":
      return `${drawable.filter((c) => c.hasDraw).length} de ${drawable.length} categorías con cuadro.`;
    case "SCHEDULE": {
      const unscheduled = drawn.reduce((s, c) => s + c.unscheduled, 0);
      // Publicada forzando, sus conflictos ya están aceptados
      const conflicts = drawn.filter((c) => !c.published).reduce((s, c) => s + c.conflicts, 0);
      if (done) return "Todos los partidos con hora y pista, sin conflictos.";
      if (!drawn.length) return "Primero genera el cuadro.";
      return `${unscheduled} ${unscheduled === 1 ? "partido" : "partidos"} sin hora o pista · ${conflicts} ${conflicts === 1 ? "conflicto" : "conflictos"}.`;
    }
    case "PUBLISH":
      return done
        ? "Publicado: los inscritos tienen su horario y los grupos están bloqueados."
        : "Publica el cuadro y los horarios y avisa a cada pareja con su primer partido.";
  }
}

/** El detalle de cada paso de una liga. */
function leagueStepDetail(key: PreparationStepKey, done: boolean, p: TournamentPreparation): string {
  const drawable = p.categories.filter((c) => c.hasDraw || c.canDraw);
  switch (key) {
    case "CATEGORIES":
      return done
        ? `${p.categories.length} ${p.categories.length === 1 ? "nivel" : "niveles"}`
        : "Añade al menos un nivel (una categoría por nivel) en «Categorías».";
    case "DRAW":
      return `${drawable.filter((c) => c.hasDraw).length} de ${drawable.length} niveles con grupos sorteados.`;
    case "PUBLISH":
      return done ? "La liga ya no es un borrador." : "Publícala cuando los niveles y los grupos estén listos.";
    default:
      return "";
  }
}

/** Anillo con el % de la preparación. */
function ProgressRing({ percent }: { percent: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-16 shrink-0" role="img" aria-label={`Preparación al ${percent} %`}>
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-muted" />
        <circle
          cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round"
          className={percent === 100 ? "stroke-success" : "stroke-primary"}
          strokeDasharray={c}
          strokeDashoffset={c - (c * percent) / 100}
        />
      </svg>
      <span aria-hidden className="absolute inset-0 flex items-center justify-center text-sm font-bold text-foreground">
        {percent}%
      </span>
    </div>
  );
}

/**
 * La preparación del torneo o de la liga en A (R3 E3): los pasos que faltan,
 * con su %, y la acción de cada uno. El estado avanza con ellos (abrir:
 * Abierto; cerrar: Sorteo; publicar: Programado), sin tocar el desplegable de
 * «Avanzado» de la edición. Es la misma lógica y los mismos endpoints que la de
 * hoy (`components/admin/tournament-preparation-checklist.tsx`), con las piezas
 * de A; comparte la clave de consulta, así que una y otra se refrescan igual.
 */
export function TournamentPreparationChecklist({
  tournamentId,
  onNavigate,
  timeZone,
  base = "/torneos",
  readOnly = false,
}: {
  tournamentId: string;
  /** Raíz de las pantallas del tipo: `/torneos` o `/ligas`. */
  base?: ReturnType<typeof tournamentsBase>;
  /** Sin permiso para cambiar el torneo: se ve cómo va, sin los botones que lo cambian. */
  readOnly?: boolean;
  /** Zona del torneo: la del cierre de inscripciones. */
  timeZone: string;
  /** Ir a la pestaña donde se hace el paso. */
  onNavigate: (tab: "cuadro" | "horarios") => void;
}) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [blocked, setBlocked] = useState<PublishAndNotifyResult["results"]>([]);

  const { data: prep, isLoading, isError, refetch } = useQuery({
    queryKey: preparationQK(tournamentId),
    queryFn: () => adminService.tournaments.preparation(tournamentId),
    // Al volver a Resumen tras programar o sortear, con los recuentos de ahora
    refetchOnMount: "always",
  });
  const league = prep?.kind === "LEAGUE";

  // Todo lo del torneo (incluida esta lista), lo que cambia al publicar y el
  // torneo de la edición y del listado: con el de antes en caché, guardar la
  // edición devolvería el estado atrás
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
    qc.invalidateQueries({ queryKey: ["admin-tournament", tournamentId] });
    qc.invalidateQueries({ queryKey: ["tournaments"] });
    qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
    qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
  };
  const onError = (err: Error) => toast.error(err.message);

  const openMut = useMutation({
    mutationFn: () => adminService.tournaments.publish(tournamentId),
    onSuccess: () => {
      toast.success(league ? "Liga publicada" : "Inscripciones abiertas: el torneo ya se ve en la app y se ha avisado a los jugadores");
      setConfirm(null);
      refresh();
    },
    onError: (err: Error) => { setConfirm(null); onError(err); },
  });

  const closeMut = useMutation({
    mutationFn: () => adminService.tournaments.update(tournamentId, { status: "DRAW" }),
    onSuccess: () => {
      toast.success(league ? "Inscripciones cerradas: ya puedes sortear los grupos" : "Inscripciones cerradas: ya puedes generar el cuadro");
      setConfirm(null);
      refresh();
    },
    onError: (err: Error) => { setConfirm(null); onError(err); },
  });

  const publishMut = useMutation({
    mutationFn: (force: boolean) => adminService.tournaments.publishAndNotify(tournamentId, force),
    onSuccess: (res) => {
      setConfirm(null);
      const notPublished = res.results.filter((r) => !r.published);
      setBlocked(notPublished);
      if (res.publishedCount > 0)
        toast.success(
          `${res.publishedCount} ${res.publishedCount === 1 ? "categoría publicada" : "categorías publicadas"} y avisadas` +
            (res.status === "SCHEDULED" ? ". El torneo pasa a «Programado»." : "."),
        );
      else if (!notPublished.length) toast.success("Ya estaba todo publicado");
      refresh();
    },
    onError: (err: Error) => { setConfirm(null); onError(err); },
  });

  if (isLoading) return <Skeleton variant="block" />;
  if (isError || !prep) {
    return (
      <Banner
        tone="danger"
        title="No se pudo cargar la preparación"
        action={<Button variant="secondary" size="sm" onClick={() => refetch()}>Reintentar</Button>}
      />
    );
  }
  if (!PREPARING.includes(prep.status)) return null;

  // «Publicar igualmente» solo publica las que tienen conflictos que se pueden
  // aceptar: con un partido sin hora o pista el back no la publica nunca
  const blockedWithConflicts = blocked.filter(
    (b) => b.conflicts.length > 0 && b.conflicts.every((c) => c.type !== "MISSING_ASSIGNMENT"),
  );
  const { status, categories } = prep;
  const stepLabel = (key: PreparationStepKey) => (league ? LEAGUE_STEP_LABEL[key] : undefined) ?? STEP_LABEL[key];
  const hasCategories = prep.steps.find((s) => s.key === "CATEGORIES")?.done ?? false;
  // Lo mismo que exige el back para publicar: inscripciones cerradas (el paso,
  // con su criterio) y algún cuadro
  const registrationsClosed = prep.steps.find((s) => s.key === "REGISTRATION_CLOSED")?.done ?? false;
  const canPublish = registrationsClosed && categories.some((c) => c.hasDraw);
  const pendingCats = (pred: (c: PreparationCategory) => boolean) =>
    categories.filter(pred).map(catName).join(", ");

  /** La acción del paso, si se puede hacer desde aquí. */
  function action(key: PreparationStepKey) {
    // Abrir, cerrar y publicar cambian el torneo; ir a otra pestaña, no
    if (readOnly && (key === "REGISTRATION_OPEN" || key === "REGISTRATION_CLOSED" || key === "PUBLISH")) return null;
    switch (key) {
      case "REGISTRATION_OPEN":
        return status === "DRAFT" ? (
          <Button variant="primary" onClick={() => setConfirm("open")} disabled={!hasCategories}>
            Abrir inscripciones
          </Button>
        ) : null;
      case "REGISTRATION_CLOSED":
        return status === "OPEN" ? (
          <Button variant="secondary" onClick={() => setConfirm("close")}>Cerrar inscripciones</Button>
        ) : null;
      case "DRAW":
        return (
          <>
            {/* Una liga no tiene el paso «Inscripciones cerradas»: se cierran aquí, antes de sortear */}
            {league && status === "OPEN" && !readOnly && (
              <Button variant="secondary" onClick={() => setConfirm("close")}>Cerrar inscripciones</Button>
            )}
            <Button variant="secondary" onClick={() => onNavigate("cuadro")}>{league ? "Ir a los grupos" : "Ir al cuadro"}</Button>
          </>
        );
      case "SCHEDULE":
        return <Button variant="secondary" onClick={() => onNavigate("horarios")}>Ir a horarios</Button>;
      case "PUBLISH":
        // Una liga se publica como un torneo se abre: sale del borrador
        if (league)
          return status === "DRAFT" ? (
            <Button variant="primary" iconStart={Send} onClick={() => setConfirm("open")} disabled={!hasCategories}>
              Publicar liga
            </Button>
          ) : null;
        return (
          <Button
            variant="primary"
            iconStart={Send}
            onClick={() => setConfirm("publish")}
            loading={publishMut.isPending}
            disabled={!canPublish}
            title={canPublish ? undefined : "Cierra las inscripciones y genera el cuadro antes de publicar"}
          >
            Publicar y avisar
          </Button>
        );
      default:
        return null;
    }
  }

  return (
    <section aria-labelledby={`prep-${tournamentId}`} className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center gap-4 border-b border-border px-5 py-4">
        <ProgressRing percent={prep.percent} />
        <div className="min-w-0">
          <h3 id={`prep-${tournamentId}`} className="text-base font-semibold text-foreground">
            {league ? "Preparación de la liga" : "Preparación del torneo"}
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {prep.nextStep
              ? `Siguiente paso: ${stepLabel(prep.nextStep)}.${league ? "" : " El estado del torneo avanza solo al completarlos."}`
              : league ? "Todo listo: la liga está publicada." : "Todo listo: cuadro y horarios publicados."}
          </p>
        </div>
      </div>

      <ol className="divide-y divide-border">
        {prep.steps.map((s, i) => {
          const isNext = s.key === prep.nextStep;
          return (
            <li key={s.key} className={`flex flex-wrap items-start gap-3 px-5 py-3 ${isNext ? "bg-primary-soft" : ""}`}>
              <span
                className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  s.done
                    ? "bg-success-soft text-success"
                    : isNext
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                }`}
                aria-hidden
              >
                {s.done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <div className="min-w-[12rem] flex-1">
                <p className={`text-sm ${s.done ? "text-muted-foreground" : "font-medium text-foreground"}`}>
                  {stepLabel(s.key)}
                  <span className="sr-only">{s.done ? " (hecho)" : " (pendiente)"}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">{stepDetail(s.key, s.done, prep, timeZone)}</p>
                {s.key === "DRAW" && !s.done && pendingCats((c) => c.canDraw && !c.hasDraw) && (
                  <p className="mt-0.5 text-sm text-warning">Sin cuadro: {pendingCats((c) => c.canDraw && !c.hasDraw)}</p>
                )}
                {s.key === "DRAW" && pendingCats((c) => !c.canDraw && !c.hasDraw) && (
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Con menos de 3 parejas confirmadas (no entran): {pendingCats((c) => !c.canDraw && !c.hasDraw)}
                  </p>
                )}
              </div>
              {!s.done && <div className="ml-9 flex shrink-0 flex-wrap gap-2 sm:ml-0">{action(s.key)}</div>}
            </li>
          );
        })}
      </ol>

      {blocked.length > 0 && (
        <div className="space-y-2 border-t border-border p-3">
          <Banner
            tone="warning"
            blocking
            title="Sin publicar"
            action={
              blockedWithConflicts.length > 0 && !readOnly ? (
                <Button variant="secondary" size="sm" onClick={() => setConfirm("publish-force")}>
                  Publicar igualmente las que solo tienen conflictos
                </Button>
              ) : undefined
            }
          >
            <ul className="space-y-0.5">
              {blocked.map((b) => {
                const missing = b.conflicts.filter((c) => c.type === "MISSING_ASSIGNMENT").length;
                return (
                  <li key={b.categoryId}>
                    <span className="font-medium">{catName(b)}</span>:{" "}
                    {missing > 0
                      ? `${missing} ${missing === 1 ? "partido" : "partidos"} sin hora o pista (prográmalos antes en Horarios)`
                      : `${b.conflicts.length} ${b.conflicts.length === 1 ? "conflicto" : "conflictos"} de horario (revísalos en Horarios)`}
                  </li>
                );
              })}
            </ul>
          </Banner>
        </div>
      )}

      {!readOnly && (
        <p className="border-t border-border px-5 py-2.5 text-sm text-muted-foreground">
          ¿Hace falta corregir el estado a mano?{" "}
          <Link href={`${base}/${tournamentId}/editar#avanzado`} className="underline hover:text-foreground">
            Editar → Avanzado
          </Link>
        </p>
      )}

      <ConfirmModal
        open={confirm === "open"}
        title={league ? "Publicar liga" : "Abrir inscripciones"}
        description={league
          ? "La liga deja de ser un borrador y pasa a «Abierto». La app aún no muestra las ligas: no se avisa a los jugadores."
          : "El torneo se verá en la app y se avisará a los jugadores de sus categorías para que se inscriban."}
        confirmLabel={league ? "Publicar" : "Abrir y avisar"}
        focusCancel
        loading={openMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => openMut.mutate()}
      />
      <ConfirmModal
        open={confirm === "close"}
        title="Cerrar inscripciones"
        description={league
          ? "Nadie más podrá inscribirse y la liga pasa a «Sorteo» para generar los grupos."
          : "Nadie más podrá inscribirse desde la app y el torneo pasa a «Sorteo» para generar el cuadro."}
        confirmLabel="Cerrar inscripciones"
        loading={closeMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => closeMut.mutate()}
      />
      <ConfirmModal
        open={confirm === "publish" || confirm === "publish-force"}
        title="Publicar y avisar"
        description={
          confirm === "publish-force"
            ? "Se publicarán también las categorías con conflictos de horario (pista o jugador doblados, fuera de jornada…). Cada pareja recibe su primer partido y los grupos quedan bloqueados."
            : "Se publican el cuadro y los horarios de las categorías sorteadas y cada pareja inscrita recibe un aviso con su primer partido. Después, sus grupos quedan bloqueados."
        }
        confirmLabel={confirm === "publish-force" ? "Publicar igualmente" : "Publicar y avisar"}
        danger={confirm === "publish-force"}
        focusCancel
        loading={publishMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => publishMut.mutate(confirm === "publish-force")}
      />
    </section>
  );
}
