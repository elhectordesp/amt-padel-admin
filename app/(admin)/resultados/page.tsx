"use client";

import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trophy, Search, CheckCircle, Clock, Download } from "lucide-react";
import { downloadCsv } from "@/lib/utils/csv";
import { toast } from "@/lib/toast";
import { Header } from "@/components/admin/header";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { paginate } from "@/lib/utils/pagination";
import { matchesSearch } from "@/lib/utils/search";
import { ErrorState } from "@/components/admin/error-state";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ResultModal } from "@/components/admin/result-modal";
import { TournamentSelectOptions } from "@/components/admin/tournament-select-options";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { phaseLabel } from "@/lib/constants";
import { hasBothPairs } from "@/lib/utils/match-status";
import { isActiveTournamentStatus } from "@/lib/utils/dashboard-tournaments";
import type { MatchResult, Tournament } from "@/types";

/** El marcador para la lista y el CSV, con la marca W.O. si fue walkover. */
const scoreText = (m: MatchResult) => {
  const sets = (m.sets1 ?? []).map((s, i) => `${s}-${m.sets2?.[i] ?? 0}`).join(", ");
  return m.isWalkover ? `W.O. ${sets}`.trim() : sets;
};

// ── Main ──────────────────────────────────────────────────────────────────
export default function ResultadosPage() {
  const qc = useQueryClient();
  // Meter y corregir resultados es escribir «results»; sin ese permiso solo se ven
  const canResults = useClubAccess().can("results", "write");
  const [search,        setSearch]        = useState("");
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [pickedId,      setPickedId]      = useState<string>("");
  const [selectedMatch,  setSelectedMatch]  = useState<MatchResult | null>(null);
  const [savingId,       setSavingId]       = useState<string | null>(null);
  const [confirmEdit,    setConfirmEdit]    = useState<MatchResult | null>(null);

  // Torneos y ligas: los resultados se meten igual en los dos
  const { data: tournaments = [] } = useQuery({
    queryKey: ["tournaments", "all"],
    queryFn:  adminService.tournaments.listAll,
  });

  /** La fase de un partido; en una liga, también su jornada («Grupos · Jornada 3»). */
  const phaseText = (m: MatchResult, isLeague: boolean) =>
    isLeague && m.phase === "GROUPS" && m.round ? `${phaseLabel(m.phase)} · Jornada ${m.round}` : phaseLabel(m.phase);

  const ongoingTournaments = tournaments.filter((t: Tournament) => isActiveTournamentStatus(t.status));
  // Con un solo torneo (o liga) activo no hay nada que elegir: se abre directamente
  const tournamentId = pickedId || (ongoingTournaments.length === 1 ? ongoingTournaments[0].id : "");
  const isLeague = tournaments.find((t: Tournament) => t.id === tournamentId)?.kind === "LEAGUE";

  const {
    data: matches = [], isLoading, isError, refetch,
  } = useQuery({
    queryKey: ["matches", tournamentId],
    queryFn:  () => adminService.matches.list(tournamentId),
    enabled:  !!tournamentId,
  });

  // Como en la ficha del torneo: también walkover, y la convención
  // "Confirma para…" del back (torneo que no está en curso, siguiente ronda ya
  // jugada) se puede forzar. Antes aquí solo salía el toast, sin salida
  // «Confirma para…» del back (torneo no En curso, siguiente ronda ya jugada):
  // se pregunta en un diálogo del panel, no con el confirm() del navegador
  const [forceResultAsk, setForceResultAsk] = useState<{ message: string; retry: () => void } | null>(null);
  const saveResult = async (
    match: MatchResult,
    sets1: number[],
    sets2: number[],
    opts?: { walkover?: boolean; walkoverWinnerTeam?: 1 | 2 },
    force = false,
  ): Promise<void> => {
    setSavingId(match.id);
    try {
      const saved = await adminService.matches.setResult(match.id, sets1, sets2, opts?.walkover, opts?.walkoverWinnerTeam, force);
      qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
      qc.invalidateQueries({ queryKey: ["standings", tournamentId] });
      qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
      // La última final cierra el torneo (FINISHED): el selector y la ficha
      // tienen que enterarse
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
      toast.success(
        saved.spaRecalcScheduled
          ? "Resultado corregido. El SPA se actualizará esta noche."
          : opts?.walkover ? "Walkover registrado" : "Resultado guardado",
      );
      setSelectedMatch(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (!force && /Confirma para/i.test(msg)) {
        setForceResultAsk({ message: msg, retry: () => void saveResult(match, sets1, sets2, opts, true) });
        return;
      }
      toast.error(msg || "Error al guardar resultado");
    } finally {
      setSavingId(null);
    }
  };

  const pendingMatches  = useMemo(() => matches.filter((m: MatchResult) => !m.isResult), [matches]);
  const finishedMatches = useMemo(() => matches.filter((m: MatchResult) =>  m.isResult), [matches]);

  const filtered = useMemo(() =>
    [...pendingMatches, ...finishedMatches].filter((m: MatchResult) =>
      // Sin mirar tildes. Los partidos sin pista asignada llegan con court
      // null (rompía la página)
      matchesSearch(search, ...m.team1, ...m.team2, m.court),
    ),
  [pendingMatches, finishedMatches, search]);

  const paged = paginate(filtered, page, pageSize);

  const handleTournamentChange = (id: string) => { setPickedId(id); setPage(1); setSearch(""); };
  const handleSearchChange     = (v: string)  => { setSearch(v);        setPage(1); };

  return (
    <>
      <div className="flex flex-col min-h-full">
        <Header title="Resultados" />

        <div className="flex-1 p-6 space-y-5">

          {/* Tournament selector */}
          <div className="flex items-center gap-4 flex-wrap">
            <select
              value={tournamentId}
              onChange={(e) => handleTournamentChange(e.target.value)}
              className="h-9 px-3 rounded-md bg-secondary border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] min-w-[260px]"
            >
              <option value="">Selecciona un torneo o una liga...</option>
              {ongoingTournaments.length === 0 && (
                <option disabled>— No hay torneos ni ligas en curso o abiertos —</option>
              )}
              <TournamentSelectOptions tournaments={ongoingTournaments} />
            </select>

            {tournamentId && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary border border-border">
                <Search size={14} className="text-muted-foreground shrink-0" />
                <input
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Buscar jugador o pista..."
                  className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none w-44"
                />
              </div>
            )}

            {tournamentId && (
              <div className="flex items-center gap-4 ml-auto text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Clock size={12} className="text-yellow-400" />
                  {pendingMatches.length} pendientes
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle size={12} className="text-green-400" />
                  {finishedMatches.length} completados
                </span>
                <button
                  onClick={() => downloadCsv(
                    `resultados-${tournamentId}`,
                    filtered.map((m: MatchResult) => ({
                      Fase:       phaseLabel(m.phase),
                      Pista:      m.court ?? "",
                      "Pareja 1": m.team1.join(" / "),
                      "Pareja 2": m.team2.join(" / "),
                      Estado:     m.isResult ? "Completado" : "Pendiente",
                      Resultado:  m.isResult ? scoreText(m) : "",
                    }))
                  )}
                  disabled={filtered.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border hover:border-[#D4AF37] hover:text-foreground disabled:opacity-40 transition-colors"
                >
                  <Download size={12} /> Exportar CSV
                </button>
              </div>
            )}
          </div>

          {/* Empty / no tournament selected */}
          {!tournamentId && (
            <div className="bg-card border border-border rounded-lg p-12 flex flex-col items-center justify-center gap-3">
              <Trophy size={36} className="text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Selecciona un torneo para ver sus partidos</p>
            </div>
          )}

          {/* Matches table */}
          {tournamentId && (
            <div className="space-y-3">
              {isLoading ? (
                <div className="bg-card border border-border rounded-lg overflow-hidden">
                  <div className="space-y-0">
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className="flex gap-4 px-5 py-4 border-b border-border">
                        <div className="h-4 w-48 rounded bg-secondary animate-pulse" />
                        <div className="h-4 w-24 rounded bg-secondary animate-pulse" />
                        <div className="h-4 w-20 rounded bg-secondary animate-pulse ml-auto" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : isError ? (
                <div className="bg-card border border-border rounded-lg overflow-hidden">
                  <ErrorState message="No se pudieron cargar los partidos." onRetry={refetch} />
                </div>
              ) : filtered.length === 0 ? (
                <div className="bg-card border border-border rounded-lg py-12 text-center text-sm text-muted-foreground">
                  No hay partidos registrados
                </div>
              ) : (
                <>
                  {/* Mobile: cards */}
                  <div className="sm:hidden space-y-2">
                    {paged.map((match: MatchResult) => (
                      <div key={match.id} className="bg-card border border-border rounded-lg p-3">
                        {/* Header: fase + court + status */}
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="font-semibold text-foreground">{phaseText(match, isLeague)}</span>
                            {match.court && <span>· {match.court}</span>}
                          </div>
                          {match.isResult && match.sets1 && match.sets2 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-green-400">
                              <CheckCircle size={11} /> Completado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-yellow-400">
                              <Clock size={11} /> Pendiente
                            </span>
                          )}
                        </div>

                        {/* Teams */}
                        <div className="space-y-1">
                          <p className="text-sm text-foreground truncate">{match.team1.join(" / ")}</p>
                          <p className="text-[10px] text-muted-foreground text-center">vs</p>
                          <p className="text-sm text-foreground truncate">{match.team2.join(" / ")}</p>
                        </div>

                        {/* Result + action */}
                        <div className="flex items-center justify-between gap-2 mt-2.5 pt-2.5 border-t border-border/60">
                          {match.isResult && match.sets1 && match.sets2 ? (
                            <span className="text-xs text-foreground font-mono">{scoreText(match)}</span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground italic">Sin resultado</span>
                          )}
                          {!hasBothPairs(match) ? (
                            <span className="text-[11px] text-muted-foreground italic">
                              {match.isResult ? "Pase directo" : "Faltan parejas"}
                            </span>
                          ) : canResults ? (
                            <button
                              onClick={() => match.isResult ? setConfirmEdit(match) : setSelectedMatch(match)}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                                match.isResult
                                  ? "border border-border text-muted-foreground hover:text-foreground"
                                  : "bg-[#D4AF37] text-[#0C0C0C] hover:bg-[#C49F2A]"
                              }`}
                            >
                              {match.isResult ? "Editar" : "Introducir"}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop: table */}
                  <div className="hidden sm:block bg-card border border-border rounded-lg overflow-hidden">
                    <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-border bg-secondary/50">
                          {["Fase", "Pareja 1", "vs", "Pareja 2", "Pista", "Resultado", ""].map((h) => (
                            <th key={h} className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {paged.map((match: MatchResult) => (
                          <tr key={match.id} className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                            <td className="px-5 py-3.5">
                              <span className="text-xs text-muted-foreground">{phaseText(match, isLeague)}</span>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="text-sm font-medium text-foreground">{match.team1.join(" / ")}</span>
                            </td>
                            <td className="px-5 py-3.5 text-center text-xs text-muted-foreground">vs</td>
                            <td className="px-5 py-3.5">
                              <span className="text-sm font-medium text-foreground">{match.team2.join(" / ")}</span>
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="text-xs text-muted-foreground">{match.court || "—"}</span>
                            </td>
                            <td className="px-5 py-3.5">
                              {match.isResult && match.sets1 && match.sets2 ? (
                                <div className="flex items-center gap-1.5">
                                  <CheckCircle size={13} className="text-green-400" />
                                  <span className="text-xs text-foreground font-mono">{scoreText(match)}</span>
                                </div>
                              ) : (
                                <span className="flex items-center gap-1.5 text-xs text-yellow-400">
                                  <Clock size={13} />
                                  Pendiente
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              {!hasBothPairs(match) ? (
                                <span className="text-xs text-muted-foreground italic">
                                  {match.isResult ? "Pase directo" : "Faltan parejas"}
                                </span>
                              ) : canResults ? (
                                <button
                                  onClick={() => match.isResult ? setConfirmEdit(match) : setSelectedMatch(match)}
                                  className={`text-xs font-medium transition-colors hover:underline ${
                                    match.isResult ? "text-muted-foreground" : "text-[#D4AF37]"
                                  }`}
                                >
                                  {match.isResult ? "Editar" : "Introducir"}
                                </button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </div>
                </>
              )}

              {!isLoading && !isError && (
                <Pagination
                  page={page}
                  pageSize={pageSize}
                  total={filtered.length}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                  itemLabel="partidos"
                />
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={!!forceResultAsk}
        title="¿Registrar el resultado igualmente?"
        description={`${forceResultAsk?.message ?? ""} Recalculará clasificación y avance.`}
        confirmLabel="Registrar igualmente"
        onClose={() => setForceResultAsk(null)}
        onConfirm={() => { const retry = forceResultAsk?.retry; setForceResultAsk(null); retry?.(); }}
      />

      {/* Confirm overwrite existing result */}
      <ConfirmModal
        open={!!confirmEdit}
        title="Editar resultado"
        description={`Este partido ya tiene resultado registrado. ¿Seguro que quieres sobreescribirlo?`}
        confirmLabel="Sí, editar"
        danger
        onConfirm={() => { if (confirmEdit) setSelectedMatch(confirmEdit); setConfirmEdit(null); }}
        onClose={() => setConfirmEdit(null)}
      />

      {/* Result modal */}
      {selectedMatch && (
        <ResultModal
          match={selectedMatch}
          onClose={() => setSelectedMatch(null)}
          saving={savingId === selectedMatch.id}
          isCorrection={selectedMatch.isResult}
          onSave={(s1, s2, opts) => { void saveResult(selectedMatch, s1, s2, opts); }}
        />
      )}
    </>
  );
}
