"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { conflictStyle } from "@/components/admin/torneo-a/schedule-conflicts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { categoryLabel } from "@/lib/category-gender";
import { adminService, type ScheduleConflict } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { hasDate } from "@/lib/utils/match-status";
import { formatDayKey, zonedDayKey, zonedTime } from "@/lib/utils/time-zone";
import type { MatchResult, TournamentCourt } from "@/types";

/**
 * Cómo se ve un partido en el tablero según su estado. El color no basta: los
 * que no son «Por jugar» llevan también su texto.
 */
const BOARD_STATUS: Record<string, { box: string; label?: string }> = {
  SCHEDULED: { box: "border-border bg-muted" },
  ONGOING: { box: "border-warning bg-warning-soft", label: "En juego" },
  FINISHED: { box: "border-success bg-success-soft", label: "Jugado" },
  WALKOVER: { box: "border-danger bg-danger-soft", label: "W. O." },
};

/**
 * El tablero de pistas de un torneo en A (R3 E3b): un día, con las horas en
 * filas y las pistas en columnas, y el partido que se juega en cada hueco. Con
 * permiso de torneos, pulsar un partido deja cambiarle la pista; si choca con
 * otro partido o un bloqueo, el aviso dice con qué y se puede cambiar
 * igualmente. Sin permiso, solo se ve.
 */
export function CourtBoardA({
  tournamentId,
  categories,
  timeZone,
  canWrite,
}: {
  tournamentId: string;
  categories: { id: string; gender: string; level: string }[];
  /** Zona del torneo: la de los días y las horas del tablero. */
  timeZone: string;
  /** Cambiar la pista de un partido: área «tournaments». */
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [pickedDay, setPickedDay] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newCourt, setNewCourt] = useState("");
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);

  const catNames = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, categoryLabel(c)])), [categories]);

  const { data: courts = [] } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", tournamentId],
    queryFn: () => adminService.tournamentCourts.list(tournamentId),
  });
  const { data: allMatches = [], isLoading } = useQuery<MatchResult[]>({
    queryKey: ["bracket", tournamentId],
    queryFn: () => adminService.matches.list(tournamentId),
  });

  const scheduled = useMemo(() => allMatches.filter(hasDate), [allMatches]);

  // El día en la zona del torneo (con el de UTC, los de las 00:00-02:00 caían en el anterior)
  const days = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of scheduled) {
      const key = zonedDayKey(m.date, timeZone);
      if (!map.has(key)) map.set(key, formatDayKey(key, { weekday: "short", day: "numeric", month: "short" }));
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [scheduled, timeZone]);

  const day = days.some(([key]) => key === pickedDay) ? pickedDay : (days[0]?.[0] ?? "");
  const dayMatches = useMemo(() => scheduled.filter((m) => zonedDayKey(m.date, timeZone) === day), [scheduled, day, timeZone]);
  const timeSlots = useMemo(() => [...new Set(dayMatches.map((m) => zonedTime(m.date, timeZone)))].sort(), [dayMatches, timeZone]);
  const courtNames = useMemo(() => courts.map((c) => c.court.name), [courts]);
  const unassigned = useMemo(() => dayMatches.filter((m) => !m.court), [dayMatches]);

  const grid = useMemo(() => {
    const g: Record<string, Record<string, MatchResult>> = {};
    for (const m of dayMatches) (g[zonedTime(m.date, timeZone)] ??= {})[m.court ?? ""] = m;
    return g;
  }, [dayMatches, timeZone]);

  const patch = useMutation({
    mutationFn: ({ matchId, court, force }: { matchId: string; court: string; force?: boolean }) =>
      adminService.schedule.patchMatch(matchId, { court, force }),
    onSuccess: (res, { force }) => {
      // Con choques y sin forzar, el back no guarda: se enseñan y se decide
      if (res.conflicts.length > 0 && !force) {
        setConflicts(res.conflicts);
        return;
      }
      setConflicts([]);
      setEditingId(null);
      toast.success("Pista actualizada");
      for (const key of ["bracket", "matches"]) void qc.invalidateQueries({ queryKey: [key, tournamentId] });
    },
    onError: () => toast.error("Error al cambiar la pista"),
  });

  if (isLoading) return <Skeleton variant="block" />;

  if (scheduled.length === 0) {
    return (
      <EmptyState
        kind="first-use"
        icon={CalendarDays}
        title="No hay partidos programados"
        description="Asigna hora y pista a los partidos desde la lista y aquí verás qué se juega en cada pista."
      />
    );
  }

  const toggle = (match: MatchResult) => {
    setConflicts([]);
    if (editingId === match.id) {
      setEditingId(null);
      return;
    }
    setEditingId(match.id);
    setNewCourt(match.court ?? "");
  };

  return (
    <div className="space-y-4">
      {days.length > 1 && (
        <Segmented
          label="Día del tablero"
          value={day}
          onValueChange={(next) => {
            setPickedDay(next);
            setEditingId(null);
            setConflicts([]);
          }}
          items={days.map(([value, label]) => ({ value, label }))}
        />
      )}

      {conflicts.length > 0 && (
        <Banner tone="warning" title="Hay conflictos con ese cambio">
          <ul className="mt-1 space-y-1.5">
            {conflicts.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <StatusChip tone={conflictStyle(c.type).tone}>{conflictStyle(c.type).label}</StatusChip>
                <span>{c.description}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={patch.isPending}
              onClick={() => editingId && patch.mutate({ matchId: editingId, court: newCourt, force: true })}
            >
              Cambiar igualmente
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConflicts([]);
                setEditingId(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </Banner>
      )}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full border-collapse text-sm">
          <caption className="sr-only">Partidos del día por hora y pista</caption>
          <thead>
            <tr className="border-b border-border bg-muted">
              <th scope="col" className="sticky left-0 z-10 w-16 border-r border-border bg-muted px-3 py-2.5 text-left font-semibold text-foreground">
                Hora
              </th>
              {courtNames.map((name) => (
                <th key={name} scope="col" className="min-w-40 border-l border-border px-3 py-2.5 text-center font-semibold text-foreground">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {timeSlots.map((time) => (
              <tr key={time} className="border-t border-border">
                <th scope="row" className="sticky left-0 z-10 border-r border-border bg-card px-3 py-2 text-left font-mono font-medium tabular-nums text-foreground">
                  {time}
                </th>
                {courtNames.map((courtName) => {
                  const match = grid[time]?.[courtName];
                  return (
                    <td key={courtName} className="border-l border-border px-2 py-2 align-top">
                      {match ? (
                        <BoardMatch
                          match={match}
                          categoryName={match.categoryId ? catNames[match.categoryId] : undefined}
                          canWrite={canWrite}
                          editing={editingId === match.id}
                          courtNames={courtNames}
                          newCourt={newCourt}
                          saving={patch.isPending}
                          onToggle={() => toggle(match)}
                          onCourtChange={setNewCourt}
                          onSave={() => patch.mutate({ matchId: match.id, court: newCourt })}
                        />
                      ) : (
                        <div aria-hidden className="flex h-8 items-center justify-center text-muted-foreground">
                          —
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {unassigned.length > 0 && (
        <section aria-label="Sin pista asignada" className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Sin pista asignada ({unassigned.length})</h3>
          <div className="flex flex-wrap gap-2">
            {unassigned.map((m) => (
              <div key={m.id} className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                {m.team1.join(" / ")} vs {m.team2.join(" / ")}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Un partido del tablero: con permiso, un botón que despliega el cambio de pista. */
function BoardMatch({
  match,
  categoryName,
  canWrite,
  editing,
  courtNames,
  newCourt,
  saving,
  onToggle,
  onCourtChange,
  onSave,
}: {
  match: MatchResult;
  categoryName?: string;
  canWrite: boolean;
  editing: boolean;
  courtNames: readonly string[];
  newCourt: string;
  saving: boolean;
  onToggle: () => void;
  onCourtChange: (court: string) => void;
  onSave: () => void;
}) {
  const style = BOARD_STATUS[String(match.status ?? "").toUpperCase()] ?? BOARD_STATUS.SCHEDULED;
  const content = (
    <>
      <span className="block truncate font-medium text-foreground">{match.team1.join(" / ")}</span>
      <span className="block truncate text-muted-foreground">vs {match.team2.join(" / ")}</span>
      {categoryName && <span className="block truncate text-xs text-muted-foreground">{categoryName}</span>}
      {style.label && <span className="block text-xs font-semibold text-foreground">{style.label}</span>}
    </>
  );
  const box = `block w-full rounded-md border p-2 text-left ${style.box}`;

  return (
    <div>
      {canWrite ? (
        <button type="button" aria-expanded={editing} onClick={onToggle} className={`${box} pointer-fine:hover:brightness-95`}>
          <span className="sr-only">Cambiar la pista de</span>{" "}
          {content}
        </button>
      ) : (
        <div className={box}>{content}</div>
      )}
      {canWrite && editing && (
        <div className="mt-2 flex flex-col gap-2">
          <Select aria-label="Pista del partido" value={newCourt} onChange={(e) => onCourtChange(e.target.value)}>
            <option value="">Sin pista</option>
            {courtNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
          <Button size="sm" loading={saving} loadingLabel="Guardando…" onClick={onSave}>
            Guardar
          </Button>
        </div>
      )}
    </div>
  );
}
