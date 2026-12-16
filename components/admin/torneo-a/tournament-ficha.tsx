"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AvailabilityHeatmap } from "@/components/admin/availability-heatmap";
import { AvailabilityModal } from "@/components/admin/availability-modal";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { EnrollSheet } from "@/components/admin/inscripciones-a/enroll-sheet";
import { LeagueRoundsTab, LeagueStandingsTab, type LeagueStandingsGroup } from "@/components/admin/league-tabs";
import { ResultModal } from "@/components/admin/result-modal";
import { ShareViewerModal } from "@/components/admin/share-viewer-modal";
import { DuplicateDialog } from "@/components/admin/torneo-a/duplicate-dialog";
import { LeagueCalendarA } from "@/components/admin/torneo-a/league-calendar-a";
import { LeagueFinalA } from "@/components/admin/torneo-a/league-final-a";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { TournamentDrawTab } from "@/components/admin/torneo-a/tournament-draw-tab";
import { TournamentHeader } from "@/components/admin/torneo-a/tournament-header";
import { TournamentMoreTab } from "@/components/admin/torneo-a/tournament-more-tab";
import { TournamentNotices } from "@/components/admin/torneo-a/tournament-notices";
import { TournamentRegistrationsTab } from "@/components/admin/torneo-a/tournament-registrations-tab";
import { TournamentScheduleTab } from "@/components/admin/torneo-a/tournament-schedule-tab";
import { TournamentSummaryTab } from "@/components/admin/torneo-a/tournament-summary-tab";
import {
  parseTournamentTab,
  registeredPairs,
  tournamentTabItems,
  type TournamentTab,
} from "@/components/admin/torneo-a/tournament-tabs";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { kindWord, tournamentsBase } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useAppPathname } from "@/lib/use-app-pathname";
import { useClubAccess } from "@/lib/use-club-access";
import { useTournamentLifecycle } from "@/lib/use-tournament-lifecycle";
import { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { useTournamentStandings } from "@/lib/use-tournament-standings";
import { canManageRegistrations } from "@/lib/utils/registration-enroll";
import { dateOnlyKey } from "@/lib/utils/time-zone";
import type { MatchResult } from "@/types";

const FORCE_CONFIRM = /Confirma para/i;

/** Qué se está haciendo con el resultado de un partido: meterlo o corregirlo. */
interface ResultTarget {
  match: MatchResult;
  correction: boolean;
}

/**
 * La ficha de un torneo o de una liga en A (R3 E3, plantilla T3 ancha con
 * fases): la cabecera, los avisos y las pestañas, con cada pestaña en su
 * componente de `torneo-a/`. Esta pieza es el pegamento: carga el torneo, los
 * partidos y la clasificación, lleva la pestaña en `?tab=` (como el calendario
 * de Reservas: `history.replaceState`, sin navegar) y monta los diálogos que
 * comparten varias pestañas (inscribir, disponibilidad, resultado, compartir,
 * duplicar, cancelar y eliminar).
 *
 * Torneo y liga comparten ficha: el tipo lo da el propio torneo, y una liga
 * abierta por `/torneos/:id` pasa a `/ligas/:id` (y al revés; una rueda, a la
 * suya). Cada acción pide el área de su endpoint: el back es quien manda, esto
 * evita ofrecer lo que daría 403.
 */
export function TournamentFicha({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const pathname = useAppPathname();
  const searchParams = useSearchParams();
  const { can } = useClubAccess();
  const force = useForceConfirm();

  const canEdit = can("tournaments", "write");
  const canResults = can("results", "write");

  const [rawTab, setRawTab] = useState(searchParams.get("tab"));
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [availRegId, setAvailRegId] = useState<string | null>(null);
  const [showShare, setShowShare] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [result, setResult] = useState<ResultTarget | null>(null);
  const [savingResultId, setSavingResultId] = useState<string | null>(null);

  const {
    data: tournament,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["tournament", id],
    queryFn: () => adminService.tournaments.adminDetail(id),
  });

  const league = tournament?.kind === "LEAGUE";
  const base = tournamentsBase(tournament?.kind);
  const word = kindWord(tournament?.kind);
  const tab = parseTournamentTab(rawTab, league);

  // Una liga abierta por /torneos/:id pasa a /ligas/:id (y al revés). Una rueda tiene
  // su propia ficha, sin más rutas que ella: lo que siga a su id no se conserva
  useEffect(() => {
    if (!tournament) return;
    const own = tournamentsBase(tournament.kind);
    const expected = `${own}/${id}`;
    const other = (["/torneos", "/ligas"] as const)
      .filter((b) => b !== own)
      .map((b) => `${b}/${id}`)
      .find((o) => pathname === o || pathname.startsWith(`${o}/`));
    if (other) router.replace(own === "/ruedas" ? expected : pathname.replace(other, expected));
  }, [tournament, pathname, id, router]);

  // La inscripción se lista en Inscripciones y se usa para sortear en Cuadro
  const registrations = useTournamentRegistrations(id, tab === "inscripciones" || tab === "cuadro");

  const { data: bracketMatches = [] } = useQuery({
    queryKey: ["bracket", id],
    queryFn: () => adminService.matches.list(id),
  });

  // O3: un borrador no tiene grupos que enseñar y el endpoint responde 404 hasta publicarlo
  const { allStandings } = useTournamentStandings(id, tournament, { skipDraft: true });
  const standings = allStandings as Record<string, LeagueStandingsGroup[] | undefined>;

  const { deleteTournament, canRestore, showDeleteModal, setShowDeleteModal, deleteBlocked, setDeleteBlocked } =
    useTournamentLifecycle(id, league, base, {
      onNeedsForce: (message, retry) => force.ask(message, retry, { title: `¿Eliminar ${word} igualmente?`, confirmLabel: "Eliminar" }),
    });

  const goTo = (next: TournamentTab) => {
    setRawTab(next);
    window.history.replaceState(null, "", `${window.location.pathname}?tab=${next}`);
  };

  /** Vuelve a cargar el torneo, sus partidos y la clasificación, sin cambiar de pestaña. */
  const refreshBracket = () => {
    for (const key of ["tournament", "matches", "bracket", "standings"]) void qc.invalidateQueries({ queryKey: [key, id] });
    void refetch();
  };

  const cancelTournament = useMutation({
    mutationFn: (forced: boolean) => adminService.tournaments.update(id, { status: "CANCELLED", ...(forced ? { force: true } : {}) }),
    onSuccess: () => {
      setCancelOpen(false);
      void qc.invalidateQueries({ queryKey: ["tournament", id] });
      void qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(`${league ? "Liga cancelada" : "Torneo cancelado"}`);
    },
    onError: (err: Error, forced) => {
      setCancelOpen(false);
      const msg = err?.message ?? "";
      if (!forced && FORCE_CONFIRM.test(msg)) {
        force.ask(msg, () => cancelTournament.mutate(true), { title: `¿Cancelar ${word} igualmente?`, confirmLabel: "Cancelar igualmente" });
        return;
      }
      toast.error(msg || `No se pudo cancelar ${league ? "la liga" : "el torneo"}`);
    },
  });

  const saveResult = async (
    sets1: number[],
    sets2: number[],
    opts?: { walkover?: boolean; walkoverWinnerTeam?: 1 | 2 },
    forced = false,
  ) => {
    if (!result) return;
    setSavingResultId(result.match.id);
    try {
      const saved = await adminService.matches.setResult(
        result.match.id,
        sets1,
        sets2,
        opts?.walkover,
        opts?.walkoverWinnerTeam,
        forced,
      );
      toast.success(
        saved.spaRecalcScheduled
          ? "Resultado corregido. El SPA se actualizará esta noche."
          : opts?.walkover
            ? "Walkover registrado"
            : "Resultado guardado",
      );
      setResult(null);
      for (const key of ["matches", "bracket", "standings", "tournament"]) void qc.invalidateQueries({ queryKey: [key, id] });
    } catch (err) {
      // «Confirma para…»: el back deja forzar lo que el dueño del torneo puede hacer
      // bajo su riesgo (torneo que no está en curso, corregir un resultado cuya
      // siguiente ronda ya se jugó): se pregunta y se repite forzado
      const msg = err instanceof Error ? err.message : "";
      if (!forced && FORCE_CONFIRM.test(msg)) {
        force.ask(`${msg} Recalculará clasificación y avance.`, () => void saveResult(sets1, sets2, opts, true), {
          title: "¿Registrar el resultado igualmente?",
          confirmLabel: "Registrar igualmente",
        });
        return;
      }
      toast.error(msg || "Error al guardar el resultado");
    } finally {
      setSavingResultId(null);
    }
  };

  if (isLoading || (tournament && tournament.kind === "RUEDA")) {
    return (
      <PageContainer width="full">
        <Skeleton variant="block" />
      </PageContainer>
    );
  }
  if (isError || !tournament) {
    return (
      <PageContainer width="full">
        <ErrorState message="No se pudo cargar el torneo." onRetry={() => void refetch()} />
      </PageContainer>
    );
  }

  const enterResult = (match: MatchResult) => setResult({ match, correction: false });
  const correctResult = (match: MatchResult) => setResult({ match, correction: true });
  const deleteQuestion = canRestore
    ? `¿Eliminar «${tournament.name}»? Dejará de verse en el panel y en la app. Podrás restaurarlo desde Torneos → Eliminados.`
    : `¿Eliminar «${tournament.name}»? Dejará de verse en el panel y en la app. Solo AMT puede restaurarlo: pídeselo si lo necesitas.`;

  return (
    <PageContainer width="full">
      <TournamentHeader
        tournament={tournament}
        base={base}
        onEnroll={() => setEnrollOpen(true)}
        onShare={() => setShowShare(true)}
        onDuplicate={() => setDuplicateOpen(true)}
        onCancelTournament={() => setCancelOpen(true)}
        onDelete={() => setShowDeleteModal(true)}
      />
      <div className="space-y-4">
        <TournamentNotices tournament={tournament} onGoTo={goTo} />

        <Tabs
          label={`Secciones de ${league ? "la liga" : "el torneo"}`}
          value={tab}
          onValueChange={goTo}
          items={tournamentTabItems(league, registeredPairs(tournament.categories))}
        >
          <Tabs.Panel value="resumen" className="pt-4">
            <TournamentSummaryTab tournament={tournament} base={base} canEdit={canEdit} onGoTo={goTo} onDeleteBlocked={setDeleteBlocked} />
          </Tabs.Panel>

          <Tabs.Panel value="cuadro" className="pt-4">
            <TournamentDrawTab
              tournament={tournament}
              bracketMatches={bracketMatches}
              standings={standings}
              registrations={registrations}
              canEdit={canEdit}
              canResults={canResults}
              onEnterResult={enterResult}
              onCorrectResult={correctResult}
              onChanged={refreshBracket}
              onGoTo={goTo}
            />
          </Tabs.Panel>

          {league && (
            <>
              <Tabs.Panel value="jornadas" className="pt-4">
                <LeagueRoundsTab
                  startDate={dateOnlyKey(tournament.startDate)}
                  categories={tournament.categories}
                  matches={bracketMatches}
                  standings={standings}
                  onEnterResult={enterResult}
                  onCorrectResult={correctResult}
                  canWrite={canResults}
                />
              </Tabs.Panel>
              <Tabs.Panel value="calendario" className="pt-4">
                <LeagueCalendarA
                  tournamentId={id}
                  tournament={tournament}
                  matches={bracketMatches}
                  canWrite={canEdit}
                  onCorrectResult={canResults ? correctResult : undefined}
                />
              </Tabs.Panel>
              <Tabs.Panel value="clasificacion" className="pt-4">
                <div className="space-y-6">
                  <LeagueStandingsTab categories={tournament.categories} standings={standings} />
                  <LeagueFinalA
                    tournamentId={id}
                    categories={tournament.categories}
                    matches={bracketMatches}
                    standings={standings}
                    canWrite={canEdit}
                  />
                </div>
              </Tabs.Panel>
            </>
          )}

          <Tabs.Panel value="inscripciones" className="pt-4">
            <TournamentRegistrationsTab tournament={tournament} registrations={registrations} onAvailability={setAvailRegId} />
          </Tabs.Panel>

          <Tabs.Panel value="horarios" className="pt-4">
            {league ? (
              <AvailabilityHeatmap tournamentId={id} categories={tournament.categories} />
            ) : (
              <TournamentScheduleTab
                tournament={tournament}
                standings={standings}
                canEdit={canEdit}
                canResults={canResults}
                onEnterResult={enterResult}
                onCorrectResult={correctResult}
                onChanged={refreshBracket}
              />
            )}
          </Tabs.Panel>

          <Tabs.Panel value="mas" className="pt-4">
            <TournamentMoreTab tournament={tournament} />
          </Tabs.Panel>
        </Tabs>
      </div>

      {enrollOpen && canManageRegistrations(can) && (
        <EnrollSheet
          tournament={tournament}
          initialCategoryId={registrations.regCatFilter !== "all" ? registrations.regCatFilter : null}
          onClose={() => setEnrollOpen(false)}
          onEnrolled={setAvailRegId}
        />
      )}

      {duplicateOpen && <DuplicateDialog tournament={tournament} onClose={() => setDuplicateOpen(false)} />}

      {availRegId && <AvailabilityModal registrationId={availRegId} onClose={() => setAvailRegId(null)} canEdit={canEdit} />}

      {result && (
        <ResultModal
          match={result.match}
          onClose={() => setResult(null)}
          onSave={(sets1, sets2, opts) => void saveResult(sets1, sets2, opts)}
          saving={savingResultId === result.match.id}
          isCorrection={result.correction}
        />
      )}

      <ShareViewerModal open={showShare} onClose={() => setShowShare(false)} tournamentId={id} tournamentName={tournament.name} />

      <ConfirmModal
        open={cancelOpen}
        danger
        title={`Cancelar ${word}`}
        description={`¿Cancelar «${tournament.name}»? Pasa a «Cancelado» y no admite más cambios de estado; sigue en el panel hasta que lo elimines.`}
        confirmLabel={`Cancelar ${word}`}
        cancelLabel="Volver"
        loading={cancelTournament.isPending}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelTournament.mutate(false)}
      />

      <ConfirmModal
        open={showDeleteModal}
        danger
        title={`Eliminar ${word}`}
        description={deleteQuestion}
        confirmLabel="Eliminar"
        loading={deleteTournament.isPending}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => deleteTournament.mutate(undefined)}
      />

      {/* Con cobros no se borra, ni forzándolo: se dice qué hacer */}
      <ConfirmModal
        open={deleteBlocked !== null}
        title="No se puede eliminar"
        description={deleteBlocked ?? ""}
        cancelLabel="Entendido"
        hideConfirm
        onClose={() => setDeleteBlocked(null)}
        onConfirm={() => setDeleteBlocked(null)}
      />

      {force.dialog}
    </PageContainer>
  );
}
