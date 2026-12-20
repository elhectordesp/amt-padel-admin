"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Pencil } from "lucide-react";
import { LeagueMatchScheduleDialog, type LeagueScheduleChange } from "@/components/admin/league-match-schedule-dialog";
import { scoreText } from "@/components/admin/league-tabs";
import { ScheduleGrid, type ScheduleTarget } from "@/components/admin/schedule-grid";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { categoryLabel } from "@/lib/category-gender";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { leagueCalendar, leagueMatchTitle } from "@/lib/utils/league-calendar";
import { capitalizeFirst, formatDayKey, tournamentTimeZone, zonedDateTimeToIso, zonedTime } from "@/lib/utils/time-zone";
import type { MatchResult, Tournament, TournamentCourt } from "@/types";

type View = "lista" | "tablero";

const VIEWS = [
  { value: "lista", label: "Lista por fecha" },
  { value: "tablero", label: "Tablero por pista" },
] as const;

const ALL = "all";

/**
 * El calendario de una liga en A (R3 E3): qué se juega cada día y en qué pista.
 * - Lista por fecha: los partidos de cada día por hora y, aparte, los que aún
 *   no tienen fecha. Desde cada partido se pone o cambia su fecha, hora y pista.
 * - Tablero por pista: un día, con sus pistas en columnas; un partido se mueve
 *   arrastrándolo.
 * La ocupación de la pista (bloqueos, reservas y otros partidos) la comprueba el
 * back: si choca, el aviso dice con qué. Lo que el back deja confirmar («Confirma
 * para…», un día en que la liga no juega) se pregunta en un diálogo del panel y
 * se repite forzado.
 */
export function LeagueCalendarA({
  tournamentId,
  tournament,
  matches,
  canWrite,
  onCorrectResult,
}: {
  tournamentId: string;
  tournament: Tournament;
  /** Todos los partidos de la liga. */
  matches: readonly MatchResult[];
  /** Sin permiso para cambiar los torneos, el calendario solo se ve. */
  canWrite: boolean;
  /** Corregir el resultado de un partido ya jugado (lo abre la ficha). Sin él, no sale el botón. */
  onCorrectResult?: (match: MatchResult) => void;
}) {
  const qc = useQueryClient();
  const tz = tournamentTimeZone(tournament);
  const force = useForceConfirm();
  const [view, setView] = useState<View>("lista");
  const [categoryId, setCategoryId] = useState(ALL);
  const [editing, setEditing] = useState<MatchResult | null>(null);

  const { data: tournamentCourts = [] } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", tournamentId],
    queryFn: () => adminService.tournamentCourts.list(tournamentId),
  });
  const courts = useMemo(() => tournamentCourts.map((tc) => tc.court.name), [tournamentCourts]);

  const visible = useMemo(
    () => (categoryId === ALL ? [...matches] : matches.filter((m) => m.categoryId === categoryId)),
    [matches, categoryId],
  );
  const { days, unscheduled } = useMemo(() => leagueCalendar(visible, tz), [visible, tz]);
  const dated = useMemo(() => days.flatMap((d) => d.matches), [days]);

  const categoryOf = (m: MatchResult) => {
    const cat = tournament.categories.find((c) => c.id === m.categoryId);
    return cat ? categoryLabel(cat) : "";
  };

  const schedule = useMutation({
    mutationFn: ({ matchId, change, force: forced }: { matchId: string; change: LeagueScheduleChange; force?: boolean }) =>
      adminService.matches.scheduleLeagueMatch(matchId, forced ? { ...change, force: true } : change),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
      void qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
    },
  });

  // La pregunta del «Confirma para…», como promesa: `true` si se acepta y `false` si se
  // cierra sin confirmar. Quien la espera (el diálogo de programar, que no debe cerrarse
  // antes de la respuesta) sigue con lo que decida el gestor
  const askToForce = (message: string) =>
    new Promise<boolean>((resolve) =>
      force.ask(message, () => resolve(true), {
        title: "¿Programarlo de todas formas?",
        confirmLabel: "Programar igualmente",
        onCancel: () => resolve(false),
      }),
    );

  // Convención «Confirma para…»: si el back avisa de algo que se puede confirmar,
  // se pregunta y, si se acepta, se repite con `force`. Devuelve el aviso si el gestor
  // no lo confirma (null si se programó). Lo que no se puede confirmar (pista ocupada,
  // un jugador con otro partido) y un fallo del reintento forzado se lanzan
  const scheduleConfirmed = async (matchId: string, change: LeagueScheduleChange): Promise<string | null> => {
    try {
      await schedule.mutateAsync({ matchId, change });
      return null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (!/Confirma para/i.test(msg)) throw e;
      if (!(await askToForce(msg))) return msg;
      await schedule.mutateAsync({ matchId, change, force: true });
      return null;
    }
  };

  // Desde el diálogo: sigue abierto mientras se pregunta; si no se confirma, enseña el aviso
  const save = async (matchId: string, change: LeagueScheduleChange) => {
    const declined = await scheduleConfirmed(matchId, change);
    if (declined) throw new Error(declined);
    toast.success(change.date ? "Partido programado" : "Partido sin fecha");
  };

  // Arrastrar en el tablero: la misma petición; si la pista está ocupada, el aviso del
  // back; si no se confirma lo que se pregunta, el partido se queda donde estaba
  const move = (m: MatchResult, target: ScheduleTarget) => {
    scheduleConfirmed(m.id, { date: zonedDateTimeToIso(target.date, tz) ?? null, court: target.court }).then(
      (declined) => {
        if (!declined) toast.success("Partido movido");
      },
      (e: unknown) => toast.error(e instanceof Error && e.message ? e.message : "No se pudo mover el partido"),
    );
  };

  const matchRow = (m: MatchResult, action: "edit" | "schedule") => (
    <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      {m.date && <span className="w-12 shrink-0 font-mono tabular-nums text-foreground">{zonedTime(m.date, tz)}</span>}
      {m.date && (
        <span className={`w-24 shrink-0 truncate ${m.court ? "text-foreground" : "text-warning"}`}>{m.court ?? "Sin pista"}</span>
      )}
      <span className="shrink-0 font-medium text-primary">{leagueMatchTitle(m)}</span>
      {categoryOf(m) && <span className="shrink-0 text-muted-foreground">{categoryOf(m)}</span>}
      {/* En el móvil las parejas van en su línea, a todo el ancho, tras la acción; desde `sm`, en la fila y recortadas */}
      <span className="order-last min-w-0 basis-full text-foreground sm:order-none sm:flex-1 sm:basis-0 sm:truncate">
        {m.team1.join(" / ") || "Por definir"}
        <span className="mx-1.5 font-mono text-muted-foreground">{scoreText(m)}</span>
        {m.team2.join(" / ") || "Por definir"}
      </span>
      {m.isResult && <StatusChip tone="success">Jugado</StatusChip>}
      {canWrite && !m.isResult && (
        <Button variant="secondary" size="sm" iconStart={action === "edit" ? Pencil : CalendarClock} onClick={() => setEditing(m)}>
          {action === "edit" ? "Editar" : "Programar"}
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<View> label="Vista del calendario" value={view} onValueChange={setView} items={VIEWS} />
        {tournament.categories.length > 1 && (
          <div className="ml-auto w-full sm:w-64">
            <label htmlFor="calendario-categoria" className="sr-only">Categoría</label>
            <Select
              id="calendario-categoria"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              options={[
                { value: ALL, label: "Todas las categorías" },
                ...tournament.categories.map((c) => ({ value: c.id, label: categoryLabel(c) })),
              ]}
            />
          </div>
        )}
      </div>

      {view === "lista" ? (
        <>
          {days.length === 0 ? (
            <Card>
              <p className="text-center text-sm text-muted-foreground">
                Ningún partido tiene fecha todavía. Pon la de cada uno desde «Sin fecha», cuando las parejas te digan cuándo juegan.
              </p>
            </Card>
          ) : (
            days.map((day) => (
              <section key={day.dayKey} aria-label={day.dayKey} className="overflow-hidden rounded-lg border border-border bg-card">
                <h3 className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2.5 text-sm font-semibold text-foreground">
                  {capitalizeFirst(formatDayKey(day.dayKey, { weekday: "long", day: "numeric", month: "long" }))}
                  <span className="text-xs font-normal text-muted-foreground">
                    {day.matches.length} partido{day.matches.length === 1 ? "" : "s"}
                  </span>
                </h3>
                <div className="divide-y divide-border">{day.matches.map((m) => matchRow(m, "edit"))}</div>
              </section>
            ))
          )}

          <section aria-label="Sin fecha" className="overflow-hidden rounded-lg border border-border bg-card">
            <h3 className="border-b border-border bg-muted/50 px-4 py-2.5 text-sm font-semibold text-foreground">
              Sin fecha · {unscheduled.length} partido{unscheduled.length === 1 ? "" : "s"}
            </h3>
            {unscheduled.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">Todos los partidos tienen fecha.</p>
            ) : (
              <div className="divide-y divide-border">{unscheduled.map((m) => matchRow(m, "schedule"))}</div>
            )}
          </section>
        </>
      ) : (
        <ScheduleGrid
          matches={dated}
          duration={tournament.matchDuration ?? 60}
          tournament={{ ...tournament, courts }}
          onMatchClick={(m) => canWrite && setEditing(m)}
          onCorrectClick={onCorrectResult}
          onMove={canWrite ? move : undefined}
        />
      )}

      {editing && (
        <LeagueMatchScheduleDialog
          match={editing}
          timeZone={tz}
          courts={courts}
          onSave={(change) => save(editing.id, change)}
          onClose={() => setEditing(null)}
        />
      )}
      {force.dialog}
    </div>
  );
}
