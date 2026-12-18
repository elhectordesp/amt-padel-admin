"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, GitBranch, Lock, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { GenerateBracketDialog } from "@/components/admin/generate-bracket-dialog";
import { GroupMemberStatsDialog } from "@/components/admin/group-member-stats-dialog";
import { GroupsLockBanner, GroupsLockedPrompt } from "@/components/admin/groups-lock-banner";
import type { LeagueStandingsGroup } from "@/components/admin/league-tabs";
import { ManualCrossDialog } from "@/components/admin/manual-cross-dialog";
import { MatchCreateDialog } from "@/components/admin/match-create-dialog";
import { DrawGroupEditor, savedMembers, type GroupMember } from "@/components/admin/torneo-a/draw-group-editor";
import { RenameGroupDialog, RestructureGroupsDialog } from "@/components/admin/torneo-a/draw-group-dialogs";
import { DrawMatchLine } from "@/components/admin/torneo-a/draw-match-line";
import { DrawStandings, type StatsTarget } from "@/components/admin/torneo-a/draw-standings";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { conflictStyle } from "@/components/admin/torneo-a/schedule-conflicts";
import type { TournamentTab } from "@/components/admin/torneo-a/tournament-tabs";
import { Banner } from "@/components/ui/banner";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { categoryLabel } from "@/lib/category-gender";
import { phaseLabel } from "@/lib/constants";
import { DEFAULT_SCORING_FORMAT, SCORING_FORMAT_OPTIONS, scoringFormatLabel } from "@/lib/scoring-format";
import { adminService, type ScheduleConflict } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useForcedGroupsLock } from "@/lib/use-forced-groups-lock";
import { useGroupsLockedPrompt } from "@/lib/use-groups-locked-prompt";
import type { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { groupByPair } from "@/lib/utils/registration-pairs";
import { formatInTimeZone, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { MatchResult, Tournament, TournamentCategory } from "@/types";

type Standings = Record<string, LeagueStandingsGroup[] | undefined>;

const ELIM_ORDER: Record<string, number> = { R32: 0, R16: 1, QF: 2, SF: 3, FINAL: 4, CONSOLATION: 5 };
const ELIM_LABEL: Record<string, string> = {
  R32: "Dieciseisavos", R16: "Octavos", QF: "Cuartos", SF: "Semifinales", FINAL: "Final", CONSOLATION: "Consolación",
};
const ROUND_PHASES = [
  { key: "GROUPS", label: "Grupos" },
  { key: "R32", label: "Dieciseisavos" },
  { key: "R16", label: "Octavos" },
  { key: "QF", label: "Cuartos" },
  { key: "SF", label: "Semifinales" },
  { key: "FINAL", label: "Final" },
  { key: "CONSOLATION", label: "Consolación" },
] as const;

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? (err as Error)?.message ?? fallback;

/**
 * La pestaña Cuadro (Grupos en una liga) de la ficha, en A (R3 E3). Una sola
 * categoría a la vez, la que se elige arriba, para todo: generar el cuadro,
 * repartir los grupos y ver la clasificación y los partidos (antes eran dos
 * selectores que no se hablaban). Cada pregunta del back («Confirma para…»,
 * grupos bloqueados) es un diálogo del panel, no el `confirm()` del navegador.
 *
 * Con el cuadro publicado, los grupos están bloqueados: el aviso de arriba dice
 * cómo desbloquearlos (ocultar el cuadro, o forzar una vez) y los controles que
 * cambiarían los grupos salen apagados, con su motivo.
 */
export function TournamentDrawTab({
  tournament,
  bracketMatches,
  standings,
  registrations,
  canEdit,
  canResults,
  onEnterResult,
  onCorrectResult,
  onChanged,
  onGoTo,
}: {
  tournament: Tournament;
  /** Todos los partidos del torneo. */
  bracketMatches: readonly MatchResult[];
  /** La clasificación de los grupos de cada categoría. */
  standings: Standings;
  registrations: ReturnType<typeof useTournamentRegistrations>;
  canEdit: boolean;
  canResults: boolean;
  onEnterResult: (match: MatchResult) => void;
  onCorrectResult: (match: MatchResult) => void;
  /** Recarga el torneo, sus partidos y la clasificación. */
  onChanged: () => void;
  onGoTo: (tab: TournamentTab) => void;
}) {
  const qc = useQueryClient();
  const id = tournament.id;
  const league = tournament.kind === "LEAGUE";
  const timeZone = tournamentTimeZone(tournament);
  const force = useForceConfirm();
  const lockedPrompt = useGroupsLockedPrompt();

  const [pickedCatId, setPickedCatId] = useState("");
  const cat: TournamentCategory | undefined =
    tournament.categories.find((c) => c.id === pickedCatId) ?? tournament.categories[0];
  const catId = cat?.id ?? "";

  const [showGenerate, setShowGenerate] = useState(false);
  const [regenCatId, setRegenCatId] = useState<string | null>(null);
  const [regenForceLocked, setRegenForceLocked] = useState(false);
  const [regenElimCatId, setRegenElimCatId] = useState<string | null>(null);
  const [manualCrossCatId, setManualCrossCatId] = useState<string | null>(null);
  const [createMatchCatId, setCreateMatchCatId] = useState<string | null>(null);
  const [statsTarget, setStatsTarget] = useState<StatsTarget | null>(null);
  const [groupEditMode, setGroupEditMode] = useState(false);
  const [groupEdits, setGroupEdits] = useState<Record<string, GroupMember[]>>({});
  const [restructureOpen, setRestructureOpen] = useState(false);
  const [renaming, setRenaming] = useState<LeagueStandingsGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<LeagueStandingsGroup | null>(null);
  const [swapSource, setSwapSource] = useState<string | null>(null);
  const [swapAsk, setSwapAsk] = useState<{ sourceId: string; targetId: string } | null>(null);
  const [showStandings, setShowStandings] = useState(false);
  const [roundFormatsOpen, setRoundFormatsOpen] = useState(false);
  const [roundFormats, setRoundFormats] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<ScheduleConflict[] | null>(null);
  const [validating, setValidating] = useState(false);

  // Cambiar de categoría deja atrás lo que se estaba preparando de la anterior
  const pickCategory = (next: string) => {
    setPickedCatId(next);
    setGroupEditMode(false);
    setGroupEdits({});
    setSwapSource(null);
    setShowStandings(false);
    setRoundFormatsOpen(false);
    setConflicts(null);
  };

  // Grupos bloqueados con el cuadro publicado (horario publicado y con partidos).
  // «Cambiar sin avisar» vale para esa categoría y esa publicación, y se pierde al cambiar de categoría
  const publishedAtOf = (id2: string) => tournament.categories.find((c) => c.id === id2)?.schedulePublishedAt ?? null;
  const forcedLock = useForcedGroupsLock(publishedAtOf, catId);
  const lockOpts = (id2: string) => ({ forceLocked: forcedLock.isForced(id2) });
  const isPublishedDraw = (id2: string) => !!publishedAtOf(id2) && bracketMatches.some((m) => m.categoryId === id2);
  /** Bloqueada y sin forzar: los cambios de grupos se apagan. */
  const groupsLocked = (id2: string) => isPublishedDraw(id2) && !forcedLock.isForced(id2);
  /** Lo que mandan las peticiones de grupos: forzado solo esa vez, o el del aviso. */
  const lockFor = (id2: string, forceLocked?: boolean) => (forceLocked ? { forceLocked: true } : lockOpts(id2));

  const invalidateStandings = () => qc.invalidateQueries({ queryKey: ["standings", id] });
  const invalidateBracketKeys = () => {
    invalidateStandings();
    qc.invalidateQueries({ queryKey: ["bracket", id] });
  };

  // ── Mutaciones (las mismas que la ficha de hoy; los «Confirma para…» y los grupos bloqueados, en diálogos) ──

  const regenerateBracket = useMutation({
    mutationFn: ({ categoryId, forceLocked }: { categoryId: string; forceLocked?: boolean }) =>
      adminService.tournaments.regenerateBracket(id, categoryId, undefined, undefined, lockFor(categoryId, forceLocked)),
    onSuccess: () => {
      toast.success("Cuadro regenerado correctamente");
      setRegenCatId(null);
      setRegenForceLocked(false);
      onChanged();
    },
    onError: (err: Error, vars) => {
      setRegenCatId(null);
      setRegenForceLocked(false);
      if (!vars.forceLocked && lockedPrompt.onError(err, vars.categoryId, () => regenerateBracket.mutate({ ...vars, forceLocked: true }))) return;
      toast.error(err.message);
    },
  });

  const regenerateElimination = useMutation({
    mutationFn: ({ categoryId, force: forced }: { categoryId: string; force?: boolean }) =>
      adminService.tournaments.regenerateElimination(id, categoryId, forced ? { force: true } : undefined),
    onSuccess: () => {
      toast.success("Eliminatorias regeneradas correctamente");
      setRegenElimCatId(null);
      onChanged();
    },
    onError: (err: Error, vars) => {
      setRegenElimCatId(null);
      const msg = err?.message ?? "";
      if (!vars.force && /Confirma para/i.test(msg)) {
        force.ask(msg, () => regenerateElimination.mutate({ ...vars, force: true }), { confirmLabel: "Regenerar igualmente" });
        return;
      }
      toast.error(msg || "Error al regenerar");
    },
  });

  const saveRoundFormats = useMutation({
    mutationFn: ({ catId: c, formats }: { catId: string; formats: Record<string, string> | null }) =>
      adminService.categories.updateRoundFormats(id, c, formats),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Formatos de puntuación guardados");
      setRoundFormatsOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  type SaveGroupsVars = {
    catId: string;
    groups: { groupId: string; members: { userId: string; partnerId?: string | null }[] }[];
    force?: boolean;
    forceLocked?: boolean;
  };
  const saveAllGroups = useMutation({
    mutationFn: ({ catId: c, groups, force: forced, forceLocked }: SaveGroupsVars) =>
      adminService.tournaments.updateAllGroupMembers(id, c, groups, forced, lockFor(c, forceLocked)),
    onSuccess: () => {
      toast.success("Reparto de grupos guardado");
      setGroupEdits({});
      setGroupEditMode(false);
      invalidateBracketKeys();
    },
    onError: (err: unknown, vars: SaveGroupsVars) => {
      if (!vars.forceLocked && lockedPrompt.onError(err, vars.catId, () => saveAllGroups.mutate({ ...vars, forceLocked: true }))) return;
      const msg = errorMessage(err, "No se pudo guardar el reparto");
      if (!vars.force && /jugad|resultad/i.test(msg)) {
        force.ask(msg, () => saveAllGroups.mutate({ ...vars, force: true }), {
          title: "Hay partidos o resultados afectados",
          confirmLabel: "Continuar y regenerar",
        });
        return;
      }
      toast.error(msg);
    },
  });

  const swapPair = useMutation({
    mutationFn: ({ matchAId, matchBId, force: forced }: { matchAId: string; matchBId: string; force?: boolean }) =>
      adminService.tournaments.swapMatchPair(matchAId, matchBId, forced),
    onSuccess: () => {
      toast.success("Parejas intercambiadas");
      setSwapSource(null);
      setSwapAsk(null);
      qc.invalidateQueries({ queryKey: ["bracket", id] });
      qc.invalidateQueries({ queryKey: ["matches", id] });
    },
    onError: (err: unknown, vars) => {
      setSwapAsk(null);
      const msg = errorMessage(err, "Error al intercambiar las parejas");
      if (!vars.force && /Confirma para/i.test(msg)) {
        force.ask(msg, () => swapPair.mutate({ ...vars, force: true }), { confirmLabel: "Intercambiar igualmente" });
        return;
      }
      toast.error(msg);
    },
  });

  const addEmptyGroup = useMutation({
    mutationFn: ({ catId: c, forceLocked }: { catId: string; forceLocked?: boolean }) =>
      adminService.tournaments.addEmptyGroup(id, c, lockFor(c, forceLocked)),
    onSuccess: () => {
      toast.success("Grupo vacío añadido");
      invalidateStandings();
    },
    onError: (err: Error, vars) => {
      if (!vars.forceLocked && lockedPrompt.onError(err, vars.catId, () => addEmptyGroup.mutate({ ...vars, forceLocked: true }))) return;
      toast.error(err.message);
    },
  });

  const renameGroup = useMutation({
    mutationFn: ({ catId: c, groupId, name }: { catId: string; groupId: string; name: string }) =>
      adminService.tournaments.renameGroup(id, c, groupId, name),
    onSuccess: () => {
      toast.success("Grupo renombrado");
      setRenaming(null);
      invalidateStandings();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteGroup = useMutation({
    mutationFn: ({ catId: c, groupId, force: forced, forceLocked }: { catId: string; groupId: string; force?: boolean; forceLocked?: boolean }) =>
      adminService.tournaments.deleteGroup(id, c, groupId, forced, lockFor(c, forceLocked)),
    onSuccess: (_data, vars) => {
      toast.success("Grupo borrado");
      setDeletingGroup(null);
      invalidateBracketKeys();
      setGroupEdits((prev) => {
        const next = { ...prev };
        delete next[vars.groupId];
        return next;
      });
    },
    onError: (err: Error, vars) => {
      setDeletingGroup(null);
      if (!vars.forceLocked && lockedPrompt.onError(err, vars.catId, () => deleteGroup.mutate({ ...vars, forceLocked: true }))) return;
      const msg = err?.message ?? "";
      if (!vars.force && /Confirma para/i.test(msg)) {
        force.ask(msg, () => deleteGroup.mutate({ ...vars, force: true }), { confirmLabel: "Borrar igualmente" });
        return;
      }
      toast.error(msg || "Error al borrar el grupo");
    },
  });

  const restructureGroups = useMutation({
    mutationFn: ({ catId: c, numGroups, force: forced, forceLocked }: { catId: string; numGroups: number; force: boolean; forceLocked?: boolean }) =>
      adminService.tournaments.restructureGroups(id, c, { numGroups, force: forced, ...lockFor(c, forceLocked) }),
    onSuccess: (data) => {
      const slots = (data.slotsPreserved ?? 0) > 0 ? ` · ${data.slotsPreserved} horarios preservados` : "";
      toast.success(`Grupos reestructurados: ${data.fromNumGroups} → ${data.toNumGroups} (${data.matchesCreated} partidos)${slots}`);
      // Si quedaron partidos sin hora, se avisa aparte
      if ((data.slotsNeeded ?? 0) > 0) {
        if (data.autoScheduled) toast.success(`${data.slotsNeeded} partidos nuevos programados automáticamente`);
        else if (data.scheduleWarning) toast.warning(data.scheduleWarning);
      }
      setRestructureOpen(false);
      setGroupEdits({});
      invalidateBracketKeys();
      qc.invalidateQueries({ queryKey: ["matches", id] });
    },
    onError: (err: Error, vars) => {
      if (
        !vars.forceLocked &&
        lockedPrompt.onError(err, vars.catId, () => restructureGroups.mutate({ ...vars, forceLocked: true }))
      ) {
        setRestructureOpen(false);
        return;
      }
      toast.error(errorMessage(err, "Error al reestructurar grupos"));
    },
  });

  const validateSchedule = async () => {
    if (conflicts) {
      setConflicts(null);
      return;
    }
    setValidating(true);
    try {
      setConflicts(await adminService.schedule.validate(id, catId));
    } catch {
      toast.error("No se ha podido validar el horario");
    } finally {
      setValidating(false);
    }
  };

  if (!cat) return <Banner tone="info">{league ? "Esta liga aún no tiene niveles. Añádelos en Resumen." : "Este torneo aún no tiene categorías. Añádelas en Resumen."}</Banner>;

  // ── Lo de la categoría que se ve ──────────────────────────────────────────
  const catGroups = standings[catId];
  const allMatches = bracketMatches.filter((m) => m.categoryId === catId);
  const groupMatches = allMatches.filter((m) => m.phase === "GROUPS");
  const elimMatches = allMatches.filter((m) => m.phase !== "GROUPS");
  const groupNames = [...new Set(groupMatches.map((m) => m.group ?? "Grupo"))];
  const elimPhases = [...new Set(elimMatches.map((m) => m.phase))].sort((a, b) => (ELIM_ORDER[a] ?? 99) - (ELIM_ORDER[b] ?? 99));
  const hasGroups = groupMatches.length > 0;
  const locked = groupsLocked(catId);
  const confirmedPairs = groupByPair(registrations.registrations.filter((r) => r.categoryId === catId && r.status === "CONFIRMED"));
  const pairOptions = (categoryId: string) =>
    groupByPair(registrations.registrations.filter((r) => r.categoryId === categoryId && r.status === "CONFIRMED")).map((p) => ({
      userId: p.primary.userId,
      partnerId: p.primary.partnerId ?? null,
      label: p.primary.partner ? `${p.primary.user.name} / ${p.primary.partner.name}` : p.primary.user.name,
    }));
  const labelOf = (id2: string | null) => {
    const c = tournament.categories.find((x) => x.id === id2);
    return c ? categoryLabel(c) : "la categoría";
  };

  // Lo que impide generar el cuadro ahora, y cómo desbloquearlo
  const status = tournament.status;
  const canGenerate = status === "OPEN" || status === "DRAW" || (league && status === "DRAFT");
  const deadline = tournament.registrationDeadline;
  const deadlineLabel = deadline
    ? formatInTimeZone(deadline, timeZone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;
  const deadlinePassed = status === "DRAW" ? true : deadline ? new Date() > new Date(deadline) : false;
  const prep = league ? "«Preparación de la liga»" : "«Preparación del torneo»";
  const blockedReason =
    status === "DRAFT"
      ? `La liga es un borrador. Publícala y cierra las inscripciones en ${prep} (pestaña Resumen) para sortear los grupos.`
      : !deadlinePassed
        ? `Las inscripciones siguen abiertas${deadlineLabel ? ` hasta el ${deadlineLabel}` : ""}. Ciérralas en ${prep} (pestaña Resumen) para ${league ? "sortear los grupos" : "generar el cuadro"}.`
        : null;
  const registrationsOpenReason =
    status === "OPEN" && (!deadline || new Date() <= new Date(deadline))
      ? `Las inscripciones siguen abiertas${deadline ? ` hasta ${deadlineLabel}` : ""}.`
      : null;

  const toolbarMenu: MenuItem[] = [
    ...(hasGroups && cat.currentPhase !== "GROUPS"
      ? [{ label: showStandings ? "Ocultar la clasificación de grupos" : "Ver la clasificación de grupos", onSelect: () => setShowStandings((v) => !v) }]
      : []),
    ...(canEdit && hasGroups && cat.currentPhase !== "GROUPS"
      ? [{ label: "Regenerar eliminatorias", icon: RefreshCw, onSelect: () => setRegenElimCatId(catId) }]
      : []),
    ...(canEdit && hasGroups && (catGroups?.length ?? 0) > 0
      ? [{ label: "Cruce manual de la eliminatoria", icon: GitBranch, onSelect: () => setManualCrossCatId(catId) }]
      : []),
    ...(canEdit && hasGroups ? [{ label: "Crear un partido a mano", onSelect: () => setCreateMatchCatId(catId) }] : []),
    ...(canEdit && hasGroups
      ? [{
          label: "Regenerar todo el cuadro",
          icon: RefreshCw,
          danger: true,
          onSelect: () =>
            // Con el cuadro publicado, primero se explica cómo desbloquearlo; «Cambiar sin avisar» va a la confirmación, forzado solo esa vez
            locked
              ? lockedPrompt.open(catId, () => {
                  setRegenForceLocked(true);
                  setRegenCatId(catId);
                })
              : setRegenCatId(catId),
        }]
      : []),
  ];

  const saveGroups = () => {
    const groups = (catGroups ?? []).map((g) => ({ groupId: g.id, members: groupEdits[g.id] ?? savedMembers(g) }));
    saveAllGroups.mutate({ catId, groups });
  };

  return (
    <div className="space-y-4">
      {tournament.categories.length > 1 && (
        <Segmented<string>
          label="Categoría"
          value={catId}
          onValueChange={pickCategory}
          items={tournament.categories.map((c) => ({ value: c.id, label: categoryLabel(c) }))}
        />
      )}

      {canGenerate && (
        <Card
          title={league ? "Sortear los grupos" : "Generar el cuadro"}
          actions={
            canEdit ? (
              <Button variant="primary" size="md" iconStart={GitBranch} onClick={() => setShowGenerate(true)}>
                {league ? "Sortear grupos" : "Generar cuadro"}
              </Button>
            ) : undefined
          }
        >
          {blockedReason ? (
            <Banner
              tone="warning"
              action={
                <Button variant="secondary" size="sm" onClick={() => onGoTo("resumen")}>
                  Ir a la preparación
                </Button>
              }
            >
              {blockedReason}
            </Banner>
          ) : (
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{cat.confirmedCount} parejas confirmadas</span> en {categoryLabel(cat)}:
              elige el formato y {league ? "sortea los grupos" : "genera el cuadro"}.
            </p>
          )}
        </Card>
      )}

      {/* El aviso solo sirve para poder cambiar los grupos: sin permiso, no sale */}
      {canEdit && (
        <GroupsLockBanner
          tournamentId={id}
          categoryId={catId}
          categoryLabel={labelOf(catId)}
          published={isPublishedDraw(catId)}
          forced={forcedLock.isForced(catId)}
          onForcedChange={(f) => (f ? forcedLock.force(catId) : forcedLock.release())}
        />
      )}

      <DrawGroupEditor
        groups={catGroups ?? []}
        confirmedPairs={confirmedPairs}
        loading={registrations.loadingRegs}
        canEdit={canEdit}
        locked={locked}
        editMode={groupEditMode}
        edits={groupEdits}
        saving={saveAllGroups.isPending}
        addingGroup={addEmptyGroup.isPending}
        onEditModeChange={(on) => {
          setGroupEditMode(on);
          if (!on) setGroupEdits({});
        }}
        onEdit={(groupId, members) => setGroupEdits((prev) => ({ ...prev, [groupId]: members }))}
        onSave={saveGroups}
        onRename={setRenaming}
        onDeleteGroup={setDeletingGroup}
        onAddGroup={() => addEmptyGroup.mutate({ catId })}
        onRestructure={() => setRestructureOpen(true)}
      />

      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {categoryLabel(cat)}
            <StatusChip tone="info" icon={null}>{cat.currentPhaseLabel ?? phaseLabel(cat.currentPhase)}</StatusChip>
            {locked && hasGroups && (
              <StatusChip tone="warning" icon={Lock}>Publicado · bloqueado</StatusChip>
            )}
          </span>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              iconStart={conflicts && conflicts.length === 0 ? ShieldCheck : ShieldAlert}
              loading={validating}
              aria-pressed={!!conflicts}
              onClick={() => void validateSchedule()}
            >
              Validar horario
            </Button>
            {canEdit && (
              <Button
                variant="secondary"
                size="md"
                aria-pressed={roundFormatsOpen}
                onClick={() => {
                  setRoundFormatsOpen((open) => !open);
                  setRoundFormats({ ...(cat.roundFormats ?? {}) });
                }}
              >
                Formatos de puntuación
              </Button>
            )}
            {toolbarMenu.length > 0 && (
              <Menu trigger={<IconButton label="Más acciones del cuadro" icon={Ellipsis} variant="secondary" />} items={toolbarMenu} />
            )}
          </>
        }
      >
        {swapSource && elimMatches.some((m) => m.id === swapSource) && (
          <Banner
            tone="info"
            title="Intercambio de parejas activo"
            className="mb-3"
            action={<Button variant="secondary" size="sm" onClick={() => setSwapSource(null)}>Cancelar el intercambio</Button>}
          >
            Elige otro partido de la misma fase para mover la pareja.
          </Banner>
        )}

        {conflicts && (
          <div className="mb-3">
            {conflicts.length === 0 ? (
              <Banner tone="success">Sin conflictos: el horario es válido.</Banner>
            ) : (
              <Banner tone="danger" title={`${conflicts.length} ${conflicts.length === 1 ? "conflicto detectado" : "conflictos detectados"}`}>
                <ul className="mt-1 space-y-1">
                  {conflicts.map((c, i) => (
                    <li key={i} className="flex flex-wrap items-start gap-2">
                      <StatusChip tone={conflictStyle(c.type).tone}>{conflictStyle(c.type).label}</StatusChip>
                      <span>{c.description}</span>
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
          </div>
        )}

        {roundFormatsOpen && (
          <div className="mb-3 space-y-3 rounded-md border border-border bg-surface-muted p-3">
            <p className="text-sm text-muted-foreground">
              Formato base de la categoría: <span className="font-medium text-foreground">{scoringFormatLabel(cat.scoringFormat ?? DEFAULT_SCORING_FORMAT)}</span>.
              Configura uno distinto por fase si lo necesitas.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {ROUND_PHASES.map(({ key, label }) => (
                <div key={key}>
                  <label htmlFor={`fmt-${key}`} className="mb-1 block text-sm font-medium text-foreground">{label}</label>
                  <Select
                    id={`fmt-${key}`}
                    value={roundFormats[key] ?? ""}
                    onChange={(e) =>
                      setRoundFormats((prev) => {
                        const next = { ...prev };
                        if (e.target.value === "") delete next[key];
                        else next[key] = e.target.value;
                        return next;
                      })
                    }
                    options={[
                      { value: "", label: `Automático (${scoringFormatLabel(cat.scoringFormat ?? DEFAULT_SCORING_FORMAT)})` },
                      ...SCORING_FORMAT_OPTIONS,
                    ]}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button
                variant="primary"
                loading={saveRoundFormats.isPending}
                onClick={() => saveRoundFormats.mutate({ catId, formats: Object.keys(roundFormats).length > 0 ? roundFormats : null })}
              >
                Guardar formatos
              </Button>
            </div>
          </div>
        )}

        {/* Grupos: siempre a la vista. Con la eliminatoria en marcha, solo si se pide */}
        {(cat.currentPhase === "GROUPS" || showStandings) && (
          <div className="mb-4">
            <DrawStandings groups={catGroups} canEdit={canEdit} categoryId={catId} onEditStats={setStatsTarget} />
          </div>
        )}

        {elimPhases.length > 0 && (
          <div className="mb-4 space-y-4">
            {elimPhases.map((phase) => (
              <section key={phase} aria-label={ELIM_LABEL[phase] ?? phase}>
                <h4 className="mb-2 text-sm font-semibold text-foreground">{ELIM_LABEL[phase] ?? phase}</h4>
                <div className="grid gap-2 md:grid-cols-2">
                  {elimMatches.filter((m) => m.phase === phase).map((m) => {
                    const canBeTarget = !!swapSource && swapSource !== m.id && !m.isResult && (m.team1?.length ?? 0) > 0;
                    const canInitSwap = canEdit && !swapSource && !m.isResult && (m.team1?.length ?? 0) > 0;
                    return (
                      <DrawMatchLine
                        key={m.id}
                        match={m}
                        timeZone={timeZone}
                        canResults={canResults}
                        onEnterResult={onEnterResult}
                        onCorrectResult={onCorrectResult}
                        highlight={swapSource === m.id}
                      >
                        {canInitSwap && (
                          <Button variant="ghost" size="sm" onClick={() => setSwapSource(m.id)}>Mover pareja</Button>
                        )}
                        {canBeTarget && swapSource && (
                          <Button variant="secondary" size="sm" onClick={() => setSwapAsk({ sourceId: swapSource, targetId: m.id })}>
                            Intercambiar con este partido
                          </Button>
                        )}
                      </DrawMatchLine>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {!hasGroups && elimPhases.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin partidos generados todavía.</p>
        ) : (
          hasGroups && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {groupNames.map((name) => (
                <section key={name} aria-label={`Partidos de ${name}`} className="space-y-2 rounded-md border border-border bg-surface-muted p-3">
                  <h4 className="text-sm font-semibold text-foreground">{name}</h4>
                  {groupMatches.filter((m) => (m.group ?? "Grupo") === name).map((m) => (
                    <DrawMatchLine
                      key={m.id}
                      match={m}
                      timeZone={timeZone}
                      canResults={canResults}
                      onEnterResult={onEnterResult}
                      onCorrectResult={onCorrectResult}
                    />
                  ))}
                </section>
              ))}
            </div>
          )
        )}
      </Card>

      {/* ── Diálogos ── */}
      {showGenerate && (
        <GenerateBracketDialog
          open={showGenerate}
          onClose={() => setShowGenerate(false)}
          tournamentId={id}
          categoryId={catId}
          categoryLabel={labelOf(catId)}
          totalConfirmedPairs={cat.confirmedCount ?? 0}
          league={league}
          alreadyHasBracket={allMatches.length > 0}
          currentFormat={cat.format ?? tournament.format ?? null}
          registrationsOpenReason={registrationsOpenReason}
          lock={lockOpts(catId)}
          onGroupsLocked={(retry) => lockedPrompt.open(catId, retry)}
          onGenerated={onChanged}
        />
      )}

      {manualCrossCatId && (
        <ManualCrossDialog
          open
          onClose={() => setManualCrossCatId(null)}
          tournamentId={id}
          categoryId={manualCrossCatId}
          categoryLabel={labelOf(manualCrossCatId)}
          groups={(standings[manualCrossCatId] ?? []).map((g) => ({ label: g.label, size: g.rows?.length ?? 0 }))}
          onGenerated={onChanged}
        />
      )}

      {createMatchCatId && (
        <MatchCreateDialog
          open
          onClose={() => setCreateMatchCatId(null)}
          tournamentId={id}
          categoryId={createMatchCatId}
          timeZone={timeZone}
          league={league}
          categoryLabel={labelOf(createMatchCatId)}
          groups={(standings[createMatchCatId] ?? []).map((g) => ({ id: g.id, label: g.label }))}
          pairs={pairOptions(createMatchCatId)}
          schedule={tournament.schedule}
          durations={tournament}
          lock={lockOpts(createMatchCatId)}
          onGroupsLocked={(retry) => lockedPrompt.open(createMatchCatId, retry)}
          onCreated={onChanged}
        />
      )}

      {statsTarget && (
        <GroupMemberStatsDialog
          key={`${statsTarget.groupId}-${statsTarget.userId}`}
          open
          onClose={() => setStatsTarget(null)}
          tournamentId={id}
          categoryId={statsTarget.categoryId}
          groupId={statsTarget.groupId}
          userId={statsTarget.userId}
          pairLabel={statsTarget.pairLabel}
          initial={statsTarget.initial}
          onSaved={invalidateStandings}
        />
      )}

      <GroupsLockedPrompt
        tournamentId={id}
        categoryId={lockedPrompt.categoryId}
        categoryLabel={labelOf(lockedPrompt.categoryId)}
        onClose={lockedPrompt.close}
        onForce={lockedPrompt.force}
      />

      {restructureOpen && (
        <RestructureGroupsDialog
          categoryLabel={categoryLabel(cat, "full")}
          totalPairs={cat.confirmedCount ?? 0}
          currentGroups={catGroups?.length ?? 0}
          playedInGroups={groupMatches.filter((m) => m.isResult).length}
          pending={restructureGroups.isPending}
          onClose={() => setRestructureOpen(false)}
          onConfirm={(numGroups, forced) => restructureGroups.mutate({ catId, numGroups, force: forced })}
        />
      )}

      {renaming && (
        <RenameGroupDialog
          currentName={renaming.label}
          pending={renameGroup.isPending}
          onClose={() => setRenaming(null)}
          onConfirm={(name) => renameGroup.mutate({ catId, groupId: renaming.id, name })}
        />
      )}

      <ConfirmModal
        open={!!deletingGroup}
        title={`Borrar ${deletingGroup?.label ?? "el grupo"}`}
        description="Solo se puede borrar si no tiene partidos jugados. Sus parejas quedan sin grupo."
        confirmLabel="Borrar grupo"
        danger
        loading={deleteGroup.isPending}
        onClose={() => setDeletingGroup(null)}
        onConfirm={() => deletingGroup && deleteGroup.mutate({ catId, groupId: deletingGroup.id })}
      />

      <ConfirmModal
        open={!!swapAsk}
        title="Intercambiar las parejas"
        description="Las parejas de estos dos partidos se cambian de sitio. Solo se puede mientras ninguno tenga resultado."
        confirmLabel="Intercambiar"
        loading={swapPair.isPending}
        onClose={() => setSwapAsk(null)}
        onConfirm={() => swapAsk && swapPair.mutate({ matchAId: swapAsk.sourceId, matchBId: swapAsk.targetId })}
      />

      <ConfirmModal
        open={!!regenCatId}
        title="Regenerar el cuadro completo"
        description={
          "Esto borrará todos los partidos no jugados de esta categoría y regenerará los grupos desde cero. Si hay partidos jugados se mostrará un error." +
          (regenCatId && isPublishedDraw(regenCatId)
            ? " El cuadro está publicado: al regenerarlo queda sin publicar, y hay que volver a publicarlo (en Horarios o en la preparación) para avisar a los inscritos de sus partidos."
            : "")
        }
        confirmLabel="Regenerar cuadro"
        danger
        loading={regenerateBracket.isPending}
        onClose={() => {
          setRegenCatId(null);
          setRegenForceLocked(false);
        }}
        onConfirm={() => regenCatId && regenerateBracket.mutate({ categoryId: regenCatId, forceLocked: regenForceLocked })}
      />

      <ConfirmModal
        open={!!regenElimCatId}
        title="Regenerar las eliminatorias"
        description="Borrará los partidos de eliminatoria no jugados y recalculará los emparejamientos según la clasificación de grupos actual. Los partidos de grupos y sus resultados no se tocan."
        confirmLabel="Regenerar eliminatorias"
        focusCancel
        loading={regenerateElimination.isPending}
        onClose={() => setRegenElimCatId(null)}
        onConfirm={() => regenElimCatId && regenerateElimination.mutate({ categoryId: regenElimCatId })}
      />

      {force.dialog}
    </div>
  );
}
