"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { TournamentPushPanel } from "@/components/admin/tournament-push-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Stat } from "@/components/ui/stat";
import { categoryLabel } from "@/lib/category-gender";
import { phaseLabel } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { useTournamentStatus } from "@/lib/use-tournament-lifecycle";
import { formatInTimeZone, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { AuditLogEntry, Tournament } from "@/types";

type MoreView = "estado" | "mensajes" | "historial";

/** Lo que devuelve `GET /admin/tournaments/:id/status` (el back no lo tipa en el servicio). */
interface StatusConflict {
  playerName: string;
  phase1: string;
  time1: string;
  court1: string;
  phase2: string;
  time2: string;
  court2: string;
}
interface StatusCategory {
  categoryId: string;
  gender: string;
  level: string;
  currentPhase: string | null;
  totalMatches: number;
  finishedMatches: number;
  pendingWithTime: number;
  unscheduled: number;
  isComplete: boolean;
  winner: string[] | null;
  conflicts: StatusConflict[];
}
interface TournamentStatusData {
  summary: {
    totalMatches: number;
    finishedMatches: number;
    unscheduled: number;
    totalConflicts: number;
    completedCategories: number;
    totalCategories: number;
  };
  categories: StatusCategory[];
}

/** La acción del historial en cristiano; la que no está aquí sale con su código. */
const AUDIT_ACTION_LABEL: Record<string, string> = {
  TORNEO_CREADO: "Torneo creado",
  TORNEO_EDITADO: "Torneo editado",
  TORNEO_ELIMINADO: "Torneo eliminado",
  TORNEO_RESTAURADO: "Torneo restaurado",
  TORNEO_DUPLICADO: "Torneo duplicado",
  TORNEO_PUBLICADO: "Torneo publicado",
  BRACKET_GENERADO: "Cuadro generado",
  BRACKET_REGENERADO: "Cuadro regenerado",
  ELIMINATORIA_REGENERADA: "Eliminatoria regenerada",
  PARTIDOS_PROGRAMADOS: "Partidos programados",
  HORARIO_PUBLICADO: "Horario publicado",
  HORARIO_DESPUBLICADO: "Horario despublicado",
  PARTIDO_REPROGRAMADO: "Partido reprogramado",
  RESULTADO_REGISTRADO: "Resultado registrado",
  ROUND_FORMATS_UPDATED: "Formatos por ronda",
  INSCRIPCION_ACTUALIZADA: "Inscripción actualizada",
  INSCRIPCIONES_ACTUALIZADAS_BULK: "Inscripciones actualizadas en bloque",
  INSCRIPCION_REUTILIZADA_CON_PAGOS: "Pagos de una cancelada",
  BRACKET_MANUAL_INIT: "Grupos manuales creados",
  GROUP_MEMBERS_UPDATED: "Grupo actualizado",
  PREMIOS_CATEGORIA_ACTUALIZADOS: "Premios actualizados",
  MENSAJE_INSCRITOS_ENVIADO: "Mensaje a inscritos",
  COBRO_TRASPASADO: "Cobro traspasado",
};

const percent = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="h-2 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${value}%` }} />
    </div>
  );
}

/** Cómo va el torneo: partidos jugados, sin programar y con conflictos, por categoría. */
function StatusView({ tournament }: { tournament: Tournament }) {
  const { tournamentStatus, loadingStatus, refetchStatus } = useTournamentStatus(tournament.id, true);
  const timeZone = tournamentTimeZone(tournament);
  const [expanded, setExpanded] = useState<string | null>(null);

  if (loadingStatus) return <Skeleton variant="block" />;
  const status = tournamentStatus as TournamentStatusData | undefined;
  if (!status) return <ErrorState message="No se pudo cargar el estado del torneo." onRetry={() => void refetchStatus()} />;

  const { summary, categories } = status;
  const pct = percent(summary.finishedMatches, summary.totalMatches);
  const hasIssues = summary.unscheduled > 0 || summary.totalConflicts > 0;
  const allDone = summary.completedCategories === summary.totalCategories;

  return (
    <div className="space-y-4">
      <Card
        title="Progreso global"
        actions={
          <Button variant="secondary" size="sm" iconStart={RefreshCw} onClick={() => void refetchStatus()}>
            Actualizar
          </Button>
        }
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{summary.finishedMatches} de {summary.totalMatches} partidos jugados</span>
            <span className="font-semibold text-foreground">{pct} %</span>
          </div>
          <ProgressBar value={pct} label="Partidos jugados" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Categorías finalizadas" value={`${summary.completedCategories}/${summary.totalCategories}`} />
          <Stat label="Sin programar" value={summary.unscheduled} hint={summary.unscheduled > 0 ? "Partidos sin fecha ni pista" : undefined} />
          <Stat label="Conflictos" value={summary.totalConflicts} hint={summary.totalConflicts > 0 ? "Jugadores con dos partidos a la vez" : undefined} />
          <Stat label="Categorías en curso" value={summary.totalCategories - summary.completedCategories} />
        </div>
        {!hasIssues && (
          <p className="mt-3 text-sm text-muted-foreground">
            {allDone ? "Todas las categorías han finalizado." : "Sin conflictos ni partidos sin programar."}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {categories.map((cat) => {
          const catPct = percent(cat.finishedMatches, cat.totalMatches);
          const label = categoryLabel(cat as Parameters<typeof categoryLabel>[0]);
          const open = expanded === cat.categoryId;
          return (
            <Card
              key={cat.categoryId}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {label}
                  <StatusChip tone="neutral" icon={null}>{phaseLabel(cat.currentPhase)}</StatusChip>
                  {cat.isComplete && <StatusChip tone="success">Finalizada</StatusChip>}
                </span>
              }
            >
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{cat.finishedMatches} de {cat.totalMatches} jugados</span>
                    <span>{catPct} %</span>
                  </div>
                  <ProgressBar value={catPct} label={`Partidos jugados de ${label}`} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <StatusChip tone="neutral" icon={null}>{cat.pendingWithTime} con hora</StatusChip>
                  {cat.unscheduled > 0 && <StatusChip tone="warning">{cat.unscheduled} sin programar</StatusChip>}
                  {cat.conflicts.length > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-expanded={open}
                      onClick={() => setExpanded(open ? null : cat.categoryId)}
                    >
                      {open ? "Ocultar" : "Ver"} {cat.conflicts.length} {cat.conflicts.length === 1 ? "conflicto" : "conflictos"}
                    </Button>
                  )}
                </div>
                {cat.winner && (
                  <p className="text-sm text-foreground">
                    <span className="text-muted-foreground">Campeones: </span>
                    <span className="font-semibold">{cat.winner.join(" / ")}</span>
                  </p>
                )}
                {open && cat.conflicts.length > 0 && (
                  <ul className="space-y-2 border-t border-border pt-3 text-sm" aria-label={`Conflictos de horario de ${label}`}>
                    {cat.conflicts.map((c, i) => (
                      <li key={i} className="space-y-0.5">
                        <p className="font-medium text-foreground">{c.playerName}</p>
                        <p className="text-muted-foreground">
                          {phaseLabel(c.phase1)} · {formatInTimeZone(c.time1, timeZone, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {c.court1}
                        </p>
                        <p className="text-muted-foreground">
                          {phaseLabel(c.phase2)} · {formatInTimeZone(c.time2, timeZone, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {c.court2}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/** Quién cambió qué en el torneo: los últimos 150 apuntes. */
function HistoryView({ tournament }: { tournament: Tournament }) {
  const timeZone = tournamentTimeZone(tournament);
  const { data: log = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["tournament-audit", tournament.id],
    queryFn: () => adminService.tournaments.auditLog(tournament.id, 150),
    staleTime: 60_000,
  });

  if (isLoading) return <Skeleton variant="table" />;
  if (isError) return <ErrorState message="No se pudo cargar el historial." onRetry={() => void refetch()} />;

  const describe = (e: AuditLogEntry): string => {
    const pairs = (obj: Record<string, unknown>, skip: string[] = []) =>
      Object.entries(obj)
        .filter(([k]) => !skip.includes(k))
        .map(([k, v]) => `${k}: ${v && typeof v === "object" ? JSON.stringify(v) : String(v ?? "—")}`)
        .join(", ");
    if (e.oldValue || e.newValue) {
      return [e.oldValue ? `Antes: ${pairs(e.oldValue)}` : null, e.newValue ? `Ahora: ${pairs(e.newValue)}` : null]
        .filter(Boolean)
        .join(" · ");
    }
    return e.details ? pairs(e.details, ["force"]) : "";
  };

  return (
    <Card title="Historial de cambios" actions={<span className="text-sm text-muted-foreground">{log.length} registros</span>}>
      {log.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Todavía no hay cambios apuntados.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Historial de cambios del torneo</caption>
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th scope="col" className="w-40 px-3 py-2 font-medium">Fecha</th>
                <th scope="col" className="w-36 px-3 py-2 font-medium">Quién</th>
                <th scope="col" className="px-3 py-2 font-medium">Qué hizo</th>
                <th scope="col" className="px-3 py-2 font-medium">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {log.map((entry) => (
                <tr key={entry.id} className="border-b border-border last:border-0 align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                    {formatInTimeZone(entry.createdAt, timeZone, { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="px-3 py-2 font-medium text-foreground">{entry.adminName}</td>
                  <td className="px-3 py-2 text-foreground">
                    {entry.actionLabel ?? AUDIT_ACTION_LABEL[entry.action] ?? `${entry.action} (${entry.resource})`}
                  </td>
                  <td className="break-words px-3 py-2 text-muted-foreground">{describe(entry)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * La pestaña Más de la ficha (R3 E3): el estado del torneo (cómo va cada
 * categoría), los mensajes a los inscritos y el historial de cambios. Cada vista
 * pide sus datos solo cuando se abre. Mandar un mensaje pide escribir en los
 * torneos; quien solo mira ve lo ya enviado.
 */
export function TournamentMoreTab({ tournament }: { tournament: Tournament }) {
  const { can } = useClubAccess();
  const [view, setView] = useState<MoreView>("estado");
  return (
    <div className="space-y-4">
      <Segmented<MoreView>
        label="Qué ver en Más"
        value={view}
        onValueChange={setView}
        items={[
          { value: "estado", label: "Estado" },
          { value: "mensajes", label: "Mensajes" },
          { value: "historial", label: "Historial" },
        ]}
      />
      {view === "estado" && <StatusView tournament={tournament} />}
      {view === "mensajes" && (
        <TournamentPushPanel
          tournamentId={tournament.id}
          categories={tournament.categories}
          isDraft={tournament.status === "DRAFT"}
          canWrite={can("tournaments", "write")}
        />
      )}
      {view === "historial" && <HistoryView tournament={tournament} />}
    </div>
  );
}
