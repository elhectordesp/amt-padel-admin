"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Trophy } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { ResultModal } from "@/components/admin/result-modal";
import { TournamentSelectOptions } from "@/components/admin/tournament-select-options";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { SearchInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { phaseLabel } from "@/lib/constants";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { downloadCsv } from "@/lib/utils/csv";
import { isActiveTournamentStatus } from "@/lib/utils/dashboard-tournaments";
import { hasBothPairs } from "@/lib/utils/match-status";
import { paginate } from "@/lib/utils/pagination";
import { matchesSearch } from "@/lib/utils/search";
import type { MatchResult, Tournament } from "@/types";

const FORCE_CONFIRM = /Confirma para/i;

/** QuÃ© partidos se ven: todos, los que aÃºn no tienen resultado o los que ya lo tienen. */
type StateFilter = "all" | "open" | "done";

/** QuÃ© se estÃ¡ haciendo con el resultado de un partido: meterlo o corregirlo. */
interface ResultTarget {
  match: MatchResult;
  correction: boolean;
}

/** El marcador para la tabla y el CSV, con la marca W.O. si fue walkover. */
function scoreText(m: MatchResult): string {
  const sets = (m.sets1 ?? []).map((s, i) => `${s}-${m.sets2?.[i] ?? 0}`).join(", ");
  return m.isWalkover ? `W.O. ${sets}`.trim() : sets;
}

/** La fase de un partido; en una liga, tambiÃ©n su jornada (Â«Grupos Â· Jornada 3Â»). */
function phaseText(m: MatchResult, isLeague: boolean): string {
  return isLeague && m.phase === "GROUPS" && m.round ? `${phaseLabel(m.phase)} Â· Jornada ${m.round}` : phaseLabel(m.phase);
}

/**
 * Resultados en A (R5 E3, plantilla T2): los partidos de un torneo o de una liga
 * en curso o abiertos, para meter o corregir su resultado sin entrar en su ficha.
 * Es la pantalla de AMT y de los roles de un club que escriben Â«resultsÂ»; quien
 * solo lee ve los partidos y el marcador, sin botones.
 *
 * - **El torneo:** el selector lista los torneos y las ligas activos, cada grupo con
 *   su etiqueta; con uno solo, se abre ese.
 * - **La lista:** primero los que faltan por jugar, filtrable por estado y por
 *   jugador o pista (sin tildes), con Â«Exportar CSVÂ».
 * - **El resultado:** el mismo diÃ¡logo que la ficha. El Â«Confirma paraâ€¦Â» del back
 *   (torneo que no estÃ¡ en curso, siguiente ronda ya jugada) se pregunta con un
 *   diÃ¡logo del panel y se repite forzado.
 */
export function ResultadosPage() {
  const qc = useQueryClient();
  const force = useForceConfirm();
  // Meter y corregir resultados es escribir Â«resultsÂ»; sin ese permiso solo se ven
  const canResults = useClubAccess().can("results", "write");

  const [pickedId, setPickedId] = useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [result, setResult] = useState<ResultTarget | null>(null);
  const { page, setPage, pageSize, setPageSize } = usePagination();

  // Torneos y ligas: los resultados se meten igual en los dos
  const tournamentsQuery = useQuery({
    queryKey: ["tournaments", "all"],
    queryFn: adminService.tournaments.listAll,
  });
  const all = useMemo(() => tournamentsQuery.data ?? [], [tournamentsQuery.data]);
  const active = useMemo(() => all.filter((t: Tournament) => isActiveTournamentStatus(t.status)), [all]);
  // Con un solo torneo (o liga) activo no hay nada que elegir: se abre directamente
  const tournamentId = pickedId || (active.length === 1 ? active[0].id : "");
  const picked = all.find((t: Tournament) => t.id === tournamentId);
  const isLeague = picked?.kind === "LEAGUE";
  // La Ãºltima final cierra el torneo mientras estÃ¡ abierto aquÃ­: se queda en el selector hasta que se elija otro
  const options = picked && !active.includes(picked) ? [...active, picked] : active;

  const {
    data: matches = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["matches", tournamentId],
    queryFn: () => adminService.matches.list(tournamentId),
    enabled: !!tournamentId,
  });

  const open = useMemo(() => matches.filter((m: MatchResult) => !m.isResult), [matches]);
  const done = useMemo(() => matches.filter((m: MatchResult) => m.isResult), [matches]);

  const filtered = useMemo(() => {
    const byState = stateFilter === "open" ? open : stateFilter === "done" ? done : [...open, ...done];
    // Sin mirar tildes. Los partidos sin pista asignada llegan con court null
    return byState.filter((m: MatchResult) => matchesSearch(search, ...m.team1, ...m.team2, m.court));
  }, [open, done, stateFilter, search]);
  const rows = paginate(filtered, page, pageSize);
  const filtering = search.trim() !== "" || stateFilter !== "all";

  const saveResult = useMutation({
    mutationFn: ({
      match,
      sets1,
      sets2,
      opts,
      forced,
    }: {
      match: MatchResult;
      sets1: number[];
      sets2: number[];
      opts?: { walkover?: boolean; walkoverWinnerTeam?: 1 | 2 };
      forced: boolean;
    }) => adminService.matches.setResult(match.id, sets1, sets2, opts?.walkover, opts?.walkoverWinnerTeam, forced),
    onSuccess: (saved, { opts }) => {
      for (const key of ["matches", "standings", "bracket", "tournament"]) {
        void qc.invalidateQueries({ queryKey: [key, tournamentId] });
      }
      // La Ãºltima final cierra el torneo (FINISHED): el selector y la ficha tienen que enterarse
      void qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(
        saved.spaRecalcScheduled
          ? "Resultado corregido. El SPA se actualizarÃ¡ esta noche."
          : opts?.walkover
            ? "Walkover registrado"
            : "Resultado guardado",
      );
      setResult(null);
    },
    onError: (err: Error, vars) => {
      // Â«Confirma paraâ€¦Â»: el back deja forzar lo que el dueÃ±o del torneo puede hacer bajo su riesgo
      if (!vars.forced && FORCE_CONFIRM.test(err.message)) {
        force.ask(`${err.message} RecalcularÃ¡ clasificaciÃ³n y avance.`, () => saveResult.mutate({ ...vars, forced: true }), {
          title: "Â¿Registrar el resultado igualmente?",
          confirmLabel: "Registrar igualmente",
        });
        return;
      }
      toast.error(err.message || "Error al guardar el resultado");
    },
  });

  const pickTournament = (id: string) => {
    setPickedId(id);
    setSearch("");
    setStateFilter("all");
    setPage(1);
  };
  const clearFilters = () => {
    setSearch("");
    setStateFilter("all");
    setPage(1);
  };

  const exportCsv = () =>
    downloadCsv(
      `resultados-${tournamentId}`,
      filtered.map((m: MatchResult) => ({
        Fase: phaseLabel(m.phase),
        Pista: m.court ?? "",
        "Pareja 1": m.team1.join(" / "),
        "Pareja 2": m.team2.join(" / "),
        Estado: m.isResult ? "Con resultado" : "Sin resultado",
        Resultado: m.isResult ? scoreText(m) : "",
      })),
    );
  const exportAction: PageAction[] = tournamentId
    ? [{ label: "Exportar CSV", icon: Download, onSelect: exportCsv, disabled: filtered.length === 0 }]
    : [];

  if (tournamentsQuery.isError) {
    return (
      <PageContainer width="full">
        <PageHeader title="Resultados" />
        <Card>
          <ErrorState message="No se pudieron cargar los torneos y las ligas." onRetry={() => void tournamentsQuery.refetch()} />
        </Card>
      </PageContainer>
    );
  }
  if (tournamentsQuery.isLoading) {
    return (
      <PageContainer width="full">
        <PageHeader title="Resultados" />
        <Skeleton variant="block" />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="full">
      <PageHeader title="Resultados" actions={exportAction} />

      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <Field label="Torneo o liga" className="lg:w-80">
            <Select value={tournamentId} onChange={(e) => pickTournament(e.target.value)}>
              <option value="">Elige un torneo o una liga</option>
              <TournamentSelectOptions tournaments={options} />
            </Select>
          </Field>
          {tournamentId && (
            <>
              <Segmented<StateFilter>
                label="Filtrar partidos por estado"
                value={stateFilter}
                onValueChange={(next) => {
                  setStateFilter(next);
                  setPage(1);
                }}
                items={[
                  { value: "all", label: "Todos", count: matches.length },
                  { value: "open", label: "Sin resultado", count: open.length },
                  { value: "done", label: "Con resultado", count: done.length },
                ]}
                className="lg:shrink-0"
              />
              <SearchInput
                label="Buscar jugador o pista"
                placeholder="Buscar jugador o pista"
                value={search}
                onValueChange={(next) => {
                  setSearch(next);
                  setPage(1);
                }}
                className="lg:max-w-sm"
              />
            </>
          )}
        </div>

        {!tournamentId ? (
          <Card>
            <EmptyState
              kind="first-use"
              icon={Trophy}
              title={active.length === 0 ? "No hay torneos ni ligas en curso o abiertos" : "Elige un torneo o una liga"}
              description={
                active.length === 0
                  ? "Cuando haya uno, sus partidos salen aquÃ­ para meter los resultados."
                  : "AquÃ­ metes y corriges los resultados de sus partidos."
              }
            />
          </Card>
        ) : isError ? (
          <Card>
            <ErrorState message="No se pudieron cargar los partidos." onRetry={() => void refetch()} />
          </Card>
        ) : isLoading ? (
          <Skeleton variant="table" rows={6} />
        ) : matches.length === 0 ? (
          <Card>
            <EmptyState kind="first-use" icon={Trophy} title="No hay partidos registrados" />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              kind="no-results"
              title="No se encontraron partidos"
              description={filtering ? "Prueba con otra bÃºsqueda o con otro estado." : undefined}
              action={
                filtering ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Quitar filtros
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <Table label="Partidos">
              <Table.Head>
                <Table.Col primary>Partido</Table.Col>
                <Table.Col>Fase</Table.Col>
                <Table.Col priority={2}>Pista</Table.Col>
                <Table.Col status>Resultado</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {rows.map((m: MatchResult) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  isLeague={isLeague}
                  canResults={canResults}
                  onEnter={() => setResult({ match: m, correction: false })}
                  onCorrect={() => setResult({ match: m, correction: true })}
                />
              ))}
            </Table>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="partidos"
            />
          </>
        )}
      </div>

      {result && (
        <ResultModal
          match={result.match}
          onClose={() => setResult(null)}
          saving={saveResult.isPending}
          isCorrection={result.correction}
          onSave={(sets1, sets2, opts) => saveResult.mutate({ match: result.match, sets1, sets2, opts, forced: false })}
        />
      )}

      {force.dialog}
    </PageContainer>
  );
}

function MatchRow({
  match: m,
  isLeague,
  canResults,
  onEnter,
  onCorrect,
}: {
  match: MatchResult;
  isLeague: boolean;
  canResults: boolean;
  onEnter: () => void;
  onCorrect: () => void;
}) {
  const team1 = m.team1.join(" / ");
  const team2 = m.team2.join(" / ");
  const played = m.isResult && m.sets1 && m.sets2;
  const subject = `${team1} contra ${team2}`;

  return (
    <Table.Row>
      <Table.Cell>
        <span className="block truncate font-semibold">{team1}</span>
        <span className="block truncate text-sm text-muted-foreground">
          <span aria-hidden>vs </span>
          <span className="sr-only">contra </span>
          {team2}
        </span>
      </Table.Cell>
      <Table.Cell>
        <span className="whitespace-nowrap">{phaseText(m, isLeague)}</span>
      </Table.Cell>
      <Table.Cell>{m.court || "â€”"}</Table.Cell>
      <Table.Cell>
        {played ? (
          <span className="inline-flex items-center gap-2">
            <StatusChip tone="success">Con resultado</StatusChip>
            <span className="font-mono text-sm tabular-nums">{scoreText(m)}</span>
          </span>
        ) : (
          <StatusChip tone="warning">Sin resultado</StatusChip>
        )}
      </Table.Cell>
      <Table.Cell>
        {!hasBothPairs(m) ? (
          <span className="text-sm text-muted-foreground">{m.isResult ? "Pase directo" : "Faltan parejas"}</span>
        ) : canResults ? (
          m.isResult ? (
            <Button variant="ghost" size="sm" aria-label={`Corregir resultado de ${subject}`} onClick={onCorrect}>
              Corregir resultado
            </Button>
          ) : (
            <Button variant="secondary" size="sm" aria-label={`Meter resultado de ${subject}`} onClick={onEnter}>
              Meter resultado
            </Button>
          )
        ) : null}
      </Table.Cell>
    </Table.Row>
  );
}
