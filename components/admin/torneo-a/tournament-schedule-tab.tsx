"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, GitBranch, MoreHorizontal, Printer, RefreshCw, Send, Trophy } from "lucide-react";
import { AvailabilityHeatmap } from "@/components/admin/availability-heatmap";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { GroupsLockedPrompt } from "@/components/admin/groups-lock-banner";
import type { LeagueStandingsGroup } from "@/components/admin/league-tabs";
import { MatchCreateDialog } from "@/components/admin/match-create-dialog";
import { MatchEditPairsDialog } from "@/components/admin/match-edit-pairs-dialog";
import { ScheduleGrid, type ScheduleTarget } from "@/components/admin/schedule-grid";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { ScheduleCategoryPicker, ScheduleConflictsDialog } from "@/components/admin/torneo-a/schedule-dialogs";
import { ScheduleListA } from "@/components/admin/torneo-a/schedule-list-a";
import { ScheduleMatchDialog, type ScheduleMatchChange } from "@/components/admin/torneo-a/schedule-match-dialog";
import { TournamentCourtsA } from "@/components/admin/torneo-a/tournament-courts-a";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService, registrationsQK, type ScheduleConflict } from "@/lib/services/admin";
import { useGroupsLockedPrompt } from "@/lib/use-groups-locked-prompt";
import { useScheduleMatchActions } from "@/lib/use-schedule-match-actions";
import { useSchedulePublishing } from "@/lib/use-tournament-lifecycle";
import { downloadCsv } from "@/lib/utils/csv";
import { hasDate } from "@/lib/utils/match-status";
import { printSchedule, printTournamentReport } from "@/lib/utils/print";
import { tournamentTimeZone, zonedDateTimeToIso } from "@/lib/utils/time-zone";
import {
  categoryNames,
  confirmedPairOptions,
  scheduleByCategory,
  scheduleCsvRows,
  scheduleFileName,
} from "@/lib/utils/tournament-schedule";
import type { MatchResult, Tournament, TournamentCourt } from "@/types";

type ScheduleView = "lista" | "rejilla" | "pistas" | "disponibilidad";

const VIEWS = [
  { value: "lista", label: "Lista" },
  { value: "rejilla", label: "Rejilla" },
  { value: "pistas", label: "Pistas" },
  { value: "disponibilidad", label: "Disponibilidad" },
] as const;

/** Las vistas que son de los partidos (llevan las acciones del horario). */
const MATCH_VIEWS: readonly ScheduleView[] = ["lista", "rejilla"];

/**
 * La pestaña Horarios de un torneo en A (R3 E3b; una liga usa Disponibilidad y
 * su calendario): ponerle hora y pista a cada partido, publicar el horario de
 * cada categoría y ver cómo queda.
 * - **Lista:** los partidos por categoría y día, con «Publicar horario» en cada
 *   categoría, la fecha y pista de cada partido, sus parejas y su resultado.
 * - **Rejilla:** las pistas en columnas y las horas en filas; un partido se
 *   mueve arrastrándolo y se crea uno pulsando un hueco.
 * - **Pistas:** el tablero del día y las pistas del torneo.
 * - **Disponibilidad:** cuántas parejas no pueden en cada franja.
 * «Asignar horarios» los pone solos; «Publicar todo» publica todas las
 * categorías y avisa a los jugadores. Cada pregunta del back («Confirma
 * para…», un choque de pista) es un diálogo del panel, no el `confirm()` del
 * navegador. Con permiso de torneos se cambia el calendario; con el de
 * resultados, se meten, corrigen y reabren; sin ninguno, solo se ve.
 */
export function TournamentScheduleTab({
  tournament,
  standings,
  canEdit,
  canResults,
  onEnterResult,
  onCorrectResult,
  onChanged,
}: {
  tournament: Tournament;
  /** La clasificación de los grupos de cada categoría (para crear un partido dentro de un grupo). */
  standings: Record<string, LeagueStandingsGroup[] | undefined>;
  /** Cambiar el calendario (horarios, publicar, parejas, borrar partidos): área «tournaments». */
  canEdit: boolean;
  /** Meter, corregir y reabrir resultados: área «results». */
  canResults: boolean;
  onEnterResult: (match: MatchResult) => void;
  onCorrectResult: (match: MatchResult) => void;
  /** Recarga el torneo, sus partidos y la clasificación. */
  onChanged: () => void;
}) {
  const id = tournament.id;
  const timeZone = tournamentTimeZone(tournament);
  const force = useForceConfirm();
  const lockedPrompt = useGroupsLockedPrompt();
  const actions = useScheduleMatchActions(id, { askForce: force.ask, lockedPrompt });
  const publishing = useSchedulePublishing(id);
  const { publishMut, publishAllMut, unpublishMut } = publishing;

  const [view, setView] = useState<ScheduleView>("lista");
  const [editing, setEditing] = useState<MatchResult | null>(null);
  const [editingPairs, setEditingPairs] = useState<MatchResult | null>(null);
  const [deleting, setDeleting] = useState<MatchResult | null>(null);
  const [reopening, setReopening] = useState<MatchResult | null>(null);
  const [confirmReschedule, setConfirmReschedule] = useState(false);
  // Crear un partido desde un hueco de la rejilla: la hora y la pista pulsadas y, con varias categorías, su elección
  const [pickingFor, setPickingFor] = useState<ScheduleTarget | null>(null);
  const [creating, setCreating] = useState<{ categoryId: string; at: ScheduleTarget } | null>(null);

  const {
    data: matches = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["bracket", id],
    queryFn: () => adminService.matches.list(id),
  });

  const { data: tournamentCourts = [] } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", id],
    queryFn: () => adminService.tournamentCourts.list(id),
  });
  const courtNames = useMemo(() => tournamentCourts.map((tc) => tc.court.name), [tournamentCourts]);

  // Las parejas confirmadas solo se piden al crear un partido o cambiar las parejas de uno
  const { data: registrations = [] } = useQuery({
    queryKey: registrationsQK.list(id),
    queryFn: () => adminService.registrations.list(id),
    enabled: !!creating || !!editingPairs,
    staleTime: 60_000,
  });

  const groups = useMemo(() => scheduleByCategory(matches, tournament.categories, timeZone), [matches, tournament.categories, timeZone]);
  const names = useMemo(() => categoryNames(tournament.categories), [tournament.categories]);
  const labelOf = (categoryId: string | null | undefined) => (categoryId ? names[categoryId] : undefined) ?? "la categoría";
  const hasDated = matches.some(hasDate);

  const exportCsv = () => downloadCsv(scheduleFileName(tournament.name), scheduleCsvRows(matches, timeZone, names));

  const saveMatch = (change: ScheduleMatchChange, onResult: (conflicts: ScheduleConflict[]) => void) => {
    if (!editing) return;
    actions.patchMatch.mutate({ matchId: editing.id, data: change }, { onSuccess: (res) => onResult(res.conflicts ?? []) });
  };

  const createAt = (target: ScheduleTarget) => {
    const only = tournament.categories.length === 1 ? tournament.categories[0] : null;
    if (only) setCreating({ categoryId: only.id, at: target });
    else setPickingFor(target);
  };

  const finished = (m: MatchResult | null) => !!m?.isResult;
  const pairsCategoryId = editingPairs?.categoryId;

  const menuItems: MenuItem[] = [
    { label: "Exportar CSV", icon: Download, onSelect: exportCsv, disabled: !hasDated },
    { label: "Imprimir horario", icon: Printer, onSelect: () => printSchedule(tournament, matches, names), disabled: !hasDated },
    { label: "Informe PDF del torneo", icon: Trophy, onSelect: () => printTournamentReport(tournament, matches), disabled: matches.length === 0 },
    ...(canEdit
      ? [
          {
            label: "Reprogramar todo",
            icon: RefreshCw,
            danger: true,
            onSelect: () => setConfirmReschedule(true),
            disabled: matches.length === 0 || actions.autoSchedule.isPending,
          } satisfies MenuItem,
        ]
      : []),
  ];

  const body = () => {
    if (view === "disponibilidad") return <AvailabilityHeatmap tournamentId={id} categories={tournament.categories} />;
    if (view === "pistas")
      return <TournamentCourtsA tournamentId={id} categories={tournament.categories} timeZone={timeZone} canWrite={canEdit} />;
    if (isLoading) return <Skeleton variant="block" />;
    if (isError) return <ErrorState message="No se pudieron cargar los partidos." onRetry={() => void refetch()} />;

    if (view === "rejilla")
      return (
        <ScheduleGrid
          matches={matches}
          duration={tournament.matchDuration ?? 60}
          tournament={tournament}
          onMatchClick={(m) => {
            if (canResults) onEnterResult(m);
          }}
          onCorrectClick={canResults ? onCorrectResult : undefined}
          onMove={
            canEdit
              ? (m, target) =>
                  actions.moveMatch.mutate({ matchId: m.id, data: { date: zonedDateTimeToIso(target.date, timeZone), court: target.court } })
              : undefined
          }
          onDelete={canEdit ? setDeleting : undefined}
          onCreateAt={canEdit ? createAt : undefined}
        />
      );

    return (
      <ScheduleListA
        groups={groups}
        timeZone={timeZone}
        canEdit={canEdit}
        canResults={canResults}
        isPublishing={(categoryId) => publishMut.isPending && publishing.publishCatId === categoryId}
        isUnpublishing={(categoryId) => unpublishMut.isPending && publishing.unpublishCatId === categoryId}
        onPublish={(categoryId) => {
          publishing.setPublishCatId(categoryId);
          publishMut.mutate({ catId: categoryId });
        }}
        onUnpublish={publishing.setUnpublishCatId}
        handlers={{
          onEnterResult,
          onCorrectResult,
          onEdit: setEditing,
          onEditPairs: setEditingPairs,
          onReopen: setReopening,
          onDelete: setDeleting,
        }}
      />
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<ScheduleView> label="Vista de los horarios" value={view} onValueChange={setView} items={VIEWS} />
        {MATCH_VIEWS.includes(view) && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <Button
                  variant="secondary"
                  iconStart={GitBranch}
                  loading={actions.autoSchedule.isPending}
                  disabled={matches.length === 0}
                  onClick={() => actions.autoSchedule.mutate(false)}
                >
                  Asignar horarios
                </Button>
                <Button
                  iconStart={Send}
                  loading={publishAllMut.isPending}
                  disabled={matches.length === 0}
                  onClick={() => publishAllMut.mutate(false)}
                >
                  Publicar todo
                </Button>
              </>
            )}
            <Menu trigger={<IconButton label="Más acciones del horario" icon={MoreHorizontal} variant="secondary" />} items={menuItems} />
          </div>
        )}
      </div>

      {MATCH_VIEWS.includes(view) && actions.warnings.length > 0 && (
        <Banner tone="warning" title={`${actions.warnings.length} partido(s) sin hueco disponible`} onDismiss={actions.clearWarnings}>
          <p>Estos jugadores no se han podido programar. Ajusta las jornadas, las pistas o el límite diario y vuelve a intentarlo.</p>
          <ul className="mt-2 space-y-1.5">
            {actions.warnings.map((w, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <StatusChip tone="warning">
                  {w.phase} · {w.category}
                </StatusChip>
                <span>{w.pair}</span>
              </li>
            ))}
          </ul>
        </Banner>
      )}

      {body()}

      {editing && (
        <ScheduleMatchDialog
          key={editing.id}
          match={editing}
          timeZone={timeZone}
          courts={courtNames}
          saving={actions.patchMatch.isPending}
          onSave={saveMatch}
          onClose={() => setEditing(null)}
        />
      )}

      {publishing.showConflicts && (
        <ScheduleConflictsDialog
          conflicts={publishing.pendingConflicts}
          publishing={publishMut.isPending}
          onClose={() => {
            publishing.setShowConflicts(false);
            publishing.setPublishCatId(null);
          }}
          onPublishAnyway={() => publishing.publishCatId && publishMut.mutate({ catId: publishing.publishCatId, force: true })}
        />
      )}

      {pickingFor && (
        <ScheduleCategoryPicker
          categories={tournament.categories}
          onPick={(categoryId) => {
            setCreating({ categoryId, at: pickingFor });
            setPickingFor(null);
          }}
          onClose={() => setPickingFor(null)}
        />
      )}

      {creating && (
        <MatchCreateDialog
          open
          onClose={() => setCreating(null)}
          tournamentId={id}
          categoryId={creating.categoryId}
          initialDate={creating.at.date}
          initialCourt={creating.at.court}
          timeZone={timeZone}
          categoryLabel={labelOf(creating.categoryId)}
          groups={(standings[creating.categoryId] ?? []).map((g) => ({ id: g.id, label: g.label }))}
          pairs={confirmedPairOptions(registrations, creating.categoryId)}
          schedule={tournament.schedule}
          durations={tournament}
          onGroupsLocked={(retry) => lockedPrompt.open(creating.categoryId, retry)}
          onCreated={onChanged}
        />
      )}

      {editingPairs && (
        <MatchEditPairsDialog
          key={editingPairs.id}
          open
          onClose={() => setEditingPairs(null)}
          matchId={editingPairs.id}
          categoryLabel={labelOf(editingPairs.categoryId)}
          pairs={confirmedPairOptions(registrations, editingPairs.categoryId)}
          team1UserIds={(editingPairs.players ?? []).filter((p) => p.team === 1).map((p) => p.userId)}
          team2UserIds={(editingPairs.players ?? []).filter((p) => p.team === 2).map((p) => p.userId)}
          onGroupsLocked={pairsCategoryId ? (retry) => lockedPrompt.open(pairsCategoryId, retry) : undefined}
          onSaved={onChanged}
        />
      )}

      <GroupsLockedPrompt
        tournamentId={id}
        categoryId={lockedPrompt.categoryId}
        categoryLabel={labelOf(lockedPrompt.categoryId)}
        onClose={lockedPrompt.close}
        onForce={lockedPrompt.force}
      />

      <ConfirmModal
        open={!!deleting}
        danger
        title="Borrar partido"
        description={
          finished(deleting)
            ? "Este partido ya tiene resultado. Al borrarlo se elimina también su resultado."
            : "Se borra el partido del calendario del torneo."
        }
        confirmLabel="Borrar partido"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          actions.deleteMatch.mutate({ matchId: deleting.id, force: finished(deleting), categoryId: deleting.categoryId });
          setDeleting(null);
        }}
      />

      <ConfirmModal
        open={!!reopening}
        title="Reabrir partido"
        description="Se deshará el resultado y el partido volverá a quedar por jugar."
        confirmLabel="Reabrir partido"
        onClose={() => setReopening(null)}
        onConfirm={() => {
          if (!reopening) return;
          actions.reopenMatch.mutate({ matchId: reopening.id });
          setReopening(null);
        }}
      />

      <ConfirmModal
        open={!!publishing.unpublishCatId}
        danger
        title="Despublicar horario"
        description="Los partidos de esta categoría dejan de verse con su hora en la app, se avisa a los inscritos de que el cuadro va a cambiar y sus grupos se desbloquean. Cuando acabes, vuelve a publicarlo (se les avisa otra vez)."
        confirmLabel="Despublicar y avisar"
        loading={unpublishMut.isPending}
        onClose={() => publishing.setUnpublishCatId(null)}
        onConfirm={() => publishing.unpublishCatId && unpublishMut.mutate(publishing.unpublishCatId)}
      />

      <ConfirmModal
        open={confirmReschedule}
        danger
        title="Reprogramar todo el calendario"
        description="Se borrarán los horarios de todos los partidos que no se han jugado y se recalcularán desde cero. Los resultados ya registrados no se tocan."
        irreversible
        confirmLabel="Reprogramar todo"
        loading={actions.autoSchedule.isPending}
        onClose={() => setConfirmReschedule(false)}
        onConfirm={() => {
          actions.autoSchedule.mutate(true);
          setConfirmReschedule(false);
        }}
      />

      {force.dialog}
    </div>
  );
}
