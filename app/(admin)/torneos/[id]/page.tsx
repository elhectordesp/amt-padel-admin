"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useMemo, useEffect } from "react";
import { useParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Trophy, Calendar, ChevronLeft, MapPin,
  Check, X, Clock, Download, Search, Loader2,
  GitBranch, CheckCircle, Copy, Trash2, ChevronRight,
  Square, CheckSquare, Lock, RefreshCw, CalendarDays, Printer,
  LayoutGrid, Star, Ban, CalendarOff, AlarmClock,
  Pencil, Send, EyeOff, RotateCcw, List, Save, ShieldAlert, ShieldCheck, UserPlus,
  ArrowLeftRight, Users, Plus, CreditCard,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { kindWord, tournamentsBase } from "@/lib/league";
import { ShareViewerModal } from "@/components/admin/share-viewer-modal";
import { PublicViewerActions } from "@/components/admin/public-viewer-actions";
import { Header } from "@/components/admin/header";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { AvailabilityModal } from "@/components/admin/availability-modal";
import { EnrollTeamModal } from "@/components/admin/enroll-team-modal";
import { MoveCategoryModal } from "@/components/admin/move-category-modal";
import ReplacePartnerModal from "@/components/admin/replace-partner-modal";
import PaymentModal from "@/components/admin/payment-modal";
import PayPairModal from "@/components/admin/pay-pair-modal";
import { PairPayment } from "@/components/admin/pair-payment";
import { PaymentTotals } from "@/components/admin/payment-totals";
import { ResultModal } from "@/components/admin/result-modal";
import { BracketEditor, type PreviewGroup } from "@/components/admin/bracket-editor";
import { GenerateBracketDialog } from "@/components/admin/generate-bracket-dialog";
import { ManualCrossDialog } from "@/components/admin/manual-cross-dialog";
import { MatchCreateDialog } from "@/components/admin/match-create-dialog";
import { MatchEditPairsDialog } from "@/components/admin/match-edit-pairs-dialog";
import { GroupMemberStatsDialog } from "@/components/admin/group-member-stats-dialog";
import { ScheduleGrid } from "@/components/admin/schedule-grid";
import { TournamentPreparationChecklist } from "@/components/admin/tournament-preparation-checklist";
import { AvailabilityHeatmap } from "@/components/admin/availability-heatmap";
import { LeagueRoundsTab, LeagueStandingsTab, type LeagueStandingsGroup } from "@/components/admin/league-tabs";
import { LeagueCalendarTab } from "@/components/admin/league-calendar";
import { LeagueFinalPanel } from "@/components/admin/league-final-panel";
import { CategoryLevelBands } from "@/components/admin/category-level-bands";
import { GroupsLockBanner, GroupsLockedPrompt } from "@/components/admin/groups-lock-banner";
import { useForcedGroupsLock } from "@/lib/use-forced-groups-lock";
import { useRole } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { REGISTRATION_PAYMENT_AREAS } from "@/lib/club-permissions";
import { useRestoreTournament } from "@/lib/use-restore-tournament";
import { useGroupsLockedPrompt } from "@/lib/use-groups-locked-prompt";
import { isDeleteBlockedByPayments } from "@/lib/utils/delete-blocked";
import { TournamentPushPanel, DRAFT_MESSAGES_HINT } from "@/components/admin/tournament-push-panel";
import { ErrorState } from "@/components/admin/error-state";
import { CustomSelect } from "@/components/admin/form";
import { adminService, invalidateRegistrations, registrationsQK, type ScheduleConflict, type ConflictType } from "@/lib/services/admin";
import { downloadCsv } from "@/lib/utils/csv";
import { printRegistrations, printSchedule, printTournamentReport } from "@/lib/utils/print";
import { hasBothPairs, hasDate, isMatchFinished } from "@/lib/utils/match-status";
import { groupByPair, pairsSummary, paymentCsvColumns, pendingInviteLabel, type PairRegistration as PairReg, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { isFreeRegistration, isUnpaidPair } from "@/lib/utils/registration-amounts";
import { needsForce } from "@/lib/utils/registration-force";
import { leftMatchesNotice } from "@/lib/utils/registration-left-matches";
import { categoryNumbersIssue } from "@/lib/utils/category-numbers";
import { CATEGORY_GENDER_OPTIONS, categoryLabel } from "@/lib/category-gender";
import { DEFAULT_SCORING_FORMAT, SCORING_FORMAT_OPTIONS, scoringFormatLabel } from "@/lib/scoring-format";
import {
  CATEGORY_LABEL_SHORT, LEVELS,
  REGISTRATION_STATUS_CONFIG,
  TOURNAMENT_STATUS_LABEL, TOURNAMENT_STATUS_COLOR,
  resolveTier, phaseLabel, registrationStatusLabel,
} from "@/lib/constants";
import type { AdminRegistration, RegistrationStatus, MatchResult, TournamentStatus, TournamentCourt, CategoryGender, CategoryLevel, AuditLogEntry, Tournament, ScoringFormat } from "@/types";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import {
  dateOnlyKey,
  formatDayKey,
  formatInTimeZone,
  toZonedDateTimeInput,
  tournamentTimeZone,
  zonedDateTimeToIso,
  zonedDayKey,
  zonedTime,
} from "@/lib/utils/time-zone";

// ── Constants ─────────────────────────────────────────────────────────────
const PAGE_SIZE = 25;

const STATUS_ICON: Record<RegistrationStatus, React.ElementType> = {
  CONFIRMED: Check, PENDING: Clock, WAITLIST: Clock, CANCELLED: X,
};

// ── Sub-components ─────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: RegistrationStatus }) {
  const cfg = REGISTRATION_STATUS_CONFIG[status];
  const Icon = STATUS_ICON[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cfg.cls}`}>
      <Icon size={9} />
      {cfg.label}
    </span>
  );
}

const AUDIT_ACTION_LABELS: Record<string, { label: string; color: string }> = {
  TORNEO_CREADO:                  { label: "Torneo creado",           color: "text-green-400 bg-green-400/10 border-green-400/30"   },
  TORNEO_EDITADO:                 { label: "Torneo editado",          color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  TORNEO_ELIMINADO:               { label: "Torneo eliminado",        color: "text-red-400 bg-red-400/10 border-red-400/30"        },
  TORNEO_RESTAURADO:              { label: "Torneo restaurado",       color: "text-yellow-400 bg-yellow-400/10 border-yellow-400/30" },
  TORNEO_DUPLICADO:               { label: "Torneo duplicado",        color: "text-purple-400 bg-purple-400/10 border-purple-400/30" },
  TORNEO_PUBLICADO:               { label: "Torneo publicado",        color: "text-green-400 bg-green-400/10 border-green-400/30"   },
  BRACKET_GENERADO:               { label: "Cuadro generado",         color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  BRACKET_REGENERADO:             { label: "Cuadro regenerado",       color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  ELIMINATORIA_REGENERADA:        { label: "Eliminatoria regenerada", color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  PARTIDOS_PROGRAMADOS:           { label: "Partidos programados",    color: "text-teal-400 bg-teal-400/10 border-teal-400/30"     },
  HORARIO_PUBLICADO:              { label: "Horario publicado",       color: "text-green-400 bg-green-400/10 border-green-400/30"   },
  HORARIO_DESPUBLICADO:           { label: "Horario despublicado",    color: "text-orange-400 bg-orange-400/10 border-orange-400/30"},
  PARTIDO_REPROGRAMADO:           { label: "Partido reprogramado",    color: "text-yellow-400 bg-yellow-400/10 border-yellow-400/30" },
  RESULTADO_REGISTRADO:           { label: "Resultado registrado",    color: "text-teal-400 bg-teal-400/10 border-teal-400/30"     },
  ROUND_FORMATS_UPDATED:          { label: "Formatos por ronda",      color: "text-purple-400 bg-purple-400/10 border-purple-400/30" },
  INSCRIPCION_ACTUALIZADA:        { label: "Inscripción actualizada", color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  INSCRIPCIONES_ACTUALIZADAS_BULK:{ label: "Inscripciones bulk",      color: "text-blue-400 bg-blue-400/10 border-blue-400/30"     },
  // Quién había pagado una inscripción cancelada que se reutiliza (o que se
  // borra al mover otra a su categoría): quizá hay que devolverlo
  INSCRIPCION_REUTILIZADA_CON_PAGOS: { label: "Pagos de una cancelada", color: "text-orange-400 bg-orange-400/10 border-orange-400/30" },
  BRACKET_MANUAL_INIT:            { label: "Grupos manuales creados", color: "text-teal-400 bg-teal-400/10 border-teal-400/30"     },
  GROUP_MEMBERS_UPDATED:          { label: "Grupo actualizado",       color: "text-teal-400 bg-teal-400/10 border-teal-400/30"     },
  PREMIOS_CATEGORIA_ACTUALIZADOS: { label: "Premios actualizados",    color: "text-yellow-400 bg-yellow-400/10 border-yellow-400/30" },
  MENSAJE_INSCRITOS_ENVIADO:      { label: "Mensaje a inscritos",     color: "text-purple-400 bg-purple-400/10 border-purple-400/30" },
  // Un cobro que pasa de una inscripción anulada a la que se cobra (la caja no cambia)
  COBRO_TRASPASADO:               { label: "Cobro traspasado",        color: "text-orange-400 bg-orange-400/10 border-orange-400/30" },
};

function AuditActionBadge({ action, resource }: { action: string; resource: string }) {
  const cfg = AUDIT_ACTION_LABELS[action];
  if (cfg) {
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${cfg.color}`}>
        {cfg.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border text-muted-foreground bg-muted/30 border-border">
      {action} <span className="ml-1 opacity-50">({resource})</span>
    </span>
  );
}

// ── Orden de fases para listar partidos (Grupos → … → Final → Consolación) ──────
const CAL_PHASE_ORDER: Record<string, number> = {
  GROUPS: 0, R32: 1, R16: 2, QF: 3, SF: 4, FINAL: 5, CONSOLATION: 6,
};
const phaseRank = (phase?: string | null) => CAL_PHASE_ORDER[phase ?? ""] ?? 99;
/** ¿El partido tiene definidas las dos parejas? (no "Por definir") */
const hasBothTeams = (m: { team1?: unknown[]; team2?: unknown[] }) =>
  (m.team1?.length ?? 0) > 0 && (m.team2?.length ?? 0) > 0;

// ── Conflict labels ───────────────────────────────────────────────────────────
// Una tabla por tipo para el aviso de publicar y para «Validar» (antes eran
// dos, con nombres distintos, y lo que «Validar» no conocía salía «SIN ASIGNAR»).
// La etiqueta se pinta en mayúsculas con CSS.
interface ConflictStyle { label: string; text: string; chip: string }
const CONFLICT_STYLE: Record<ConflictType, ConflictStyle> = {
  MISSING_ASSIGNMENT:     { label: "Sin horario",      text: "text-yellow-400", chip: "border-yellow-400/40 text-yellow-400 bg-yellow-400/10" },
  COURT_OVERLAP:          { label: "Pista ocupada",    text: "text-orange-400", chip: "border-orange-400/40 text-orange-400 bg-orange-400/10" },
  PLAYER_DOUBLE_BOOKED:   { label: "Jugador doblado",  text: "text-red-400",    chip: "border-red-400/40 text-red-400 bg-red-400/10" },
  AVAILABILITY_VIOLATION: { label: "Disponibilidad",   text: "text-blue-400",   chip: "border-blue-400/40 text-blue-400 bg-blue-400/10" },
  OUTSIDE_SCHEDULE:       { label: "Fuera de jornada", text: "text-red-400",    chip: "border-red-400/40 text-red-400 bg-red-400/10" },
  PHASE_ORDER:            { label: "Orden de rondas",  text: "text-red-400",    chip: "border-red-400/40 text-red-400 bg-red-400/10" },
  BYE_SCHEDULED:          { label: "Bye con pista",    text: "text-purple-400", chip: "border-purple-400/40 text-purple-400 bg-purple-400/10" },
};
const UNKNOWN_CONFLICT_STYLE: ConflictStyle = {
  label: "Conflicto", text: "text-yellow-400", chip: "border-yellow-400/40 text-yellow-400 bg-yellow-400/10",
};
const conflictStyle = (type: ConflictType): ConflictStyle =>
  CONFLICT_STYLE[type] ?? UNKNOWN_CONFLICT_STYLE;

// ── ConflictModal ─────────────────────────────────────────────────────────────
function ConflictModal({
  conflicts, forcing, onClose, onForce,
}: {
  conflicts: ScheduleConflict[];
  forcing:   boolean;
  onClose:   () => void;
  onForce:   () => void;
}) {
  const blocking = conflicts.filter((c) => c.type === "MISSING_ASSIGNMENT");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Conflictos de horario</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-2 max-h-72 overflow-y-auto">
          {conflicts.map((c, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className={`text-[10px] font-bold uppercase shrink-0 mt-0.5 ${conflictStyle(c.type).text}`}>
                {conflictStyle(c.type).label}
              </span>
              <span className="text-xs text-muted-foreground">{c.description}</span>
            </div>
          ))}
        </div>
        <div className="px-5 py-4 border-t border-border flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancelar
          </button>
          {blocking.length === 0 && (
            <button
              onClick={onForce}
              disabled={forcing}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-sm text-yellow-400 font-semibold hover:bg-yellow-400/15 disabled:opacity-50 transition-colors"
            >
              {forcing && <Loader2 size={13} className="animate-spin" />}
              Publicar igualmente
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── CalendarTab ───────────────────────────────────────────────────────────────
function CalendarTab({
  matches, loading, isError, refetch, autoSchedule, onMatchClick, onCorrectClick, onEditPairs, tournament, tournamentId,
  scheduleWarnings, onClearWarnings, onCreateAt, canEdit, canResults,
}: {
  matches:          MatchResult[];
  loading:          boolean;
  isError:          boolean;
  refetch:          () => void;
  autoSchedule:     { mutate: (force?: boolean) => void; isPending: boolean };
  onMatchClick:     (m: MatchResult) => void;
  onCorrectClick:   (m: MatchResult) => void;
  onEditPairs:      (m: MatchResult) => void;
  tournament:       Tournament | null | undefined;
  tournamentId:     string;
  scheduleWarnings: { pair: string; phase: string; category: string }[];
  onClearWarnings:  () => void;
  onCreateAt?:      (target: { date: string; court: string }) => void;
  /** Cambiar el calendario del torneo (horarios, publicar, parejas, borrar partidos): área «tournaments». */
  canEdit:          boolean;
  /** Meter, corregir y reabrir resultados: área «results». */
  canResults:       boolean;
}) {
  const qc = useQueryClient();
  // Las horas se enseñan y se mandan en la zona del torneo, no en la del navegador
  const tz = tournamentTimeZone(tournament);

  // View mode
  const [viewMode, setViewMode] = useState<"lista" | "grid">("lista");

  // Publish state
  const [publishCatId,    setPublishCatId]    = useState<string | null>(null);
  const [pendingConflicts, setPendingConflicts] = useState<ScheduleConflict[]>([]);
  const [showConflicts,   setShowConflicts]   = useState(false);
  const [unpublishCatId,  setUnpublishCatId]  = useState<string | null>(null);
  const [confirmReschedule, setConfirmReschedule] = useState(false);

  // Inline match edit state
  const [editMatchId,  setEditMatchId]  = useState<string | null>(null);
  const [editDate,     setEditDate]     = useState("");
  const [editCourt,    setEditCourt]    = useState("");
  const [editReferee,  setEditReferee]  = useState("");
  const [editConflicts,setEditConflicts]= useState<ScheduleConflict[]>([]);

  // Courts for inline edit select
  const { data: courts = [] } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", tournamentId],
    queryFn:  () => adminService.tournamentCourts.list(tournamentId),
  });

  // Group matches by category then by date
  const byCat = useMemo(() => {
    const map: Record<string, MatchResult[]> = {};
    for (const m of (Array.isArray(matches) ? matches : [])) {
      const key = m.categoryId ?? "unknown";
      (map[key] ??= []).push(m);
    }
    return map;
  }, [matches]);

  // ── Publish mutation ────────────────────────────────────────────────────────
  const publishMut = useMutation({
    mutationFn: ({ catId, force }: { catId: string; force?: boolean }) =>
      adminService.schedule.publish(tournamentId, catId, force),
    onSuccess: (res, { catId }) => {
      if (!res.published) {
        setPendingConflicts(res.conflicts);
        setPublishCatId(catId);
        setShowConflicts(true);
      } else {
        const w = res.conflicts.length;
        toast.success(w > 0
          ? `Horario publicado con ${w} advertencia(s)`
          : "Horario publicado. Jugadores notificados.");
        setShowConflicts(false);
        setPublishCatId(null);
        qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ── Publish-all mutation (todas las categorías de golpe) ──────────────────────
  const publishAllMut = useMutation({
    mutationFn: (force?: boolean) => adminService.schedule.publishAll(tournamentId, force),
    onSuccess: (res) => {
      const blocked = res.total - res.publishedCount;
      if (res.publishedCount === 0) {
        toast.warning("Ninguna categoría se pudo publicar (revisa partidos sin asignar o conflictos).");
      } else if (blocked > 0) {
        toast.success(`${res.publishedCount}/${res.total} categorías publicadas. ${blocked} con partidos sin asignar o conflictos.`);
      } else {
        toast.success(`Horario de las ${res.total} categorías publicado. Jugadores notificados.`);
      }
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ── Unpublish mutation ──────────────────────────────────────────────────────
  const unpublishMut = useMutation({
    mutationFn: (catId: string) => adminService.schedule.unpublish(tournamentId, catId),
    onSuccess: () => {
      toast.success("Cuadro oculto: se ha avisado a los inscritos y sus grupos ya se pueden cambiar.");
      setUnpublishCatId(null);
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ── Patch match mutation ────────────────────────────────────────────────────
  const patchMut = useMutation({
    mutationFn: ({ matchId, data }: { matchId: string; data: { date?: string; court?: string; referee?: string | null; force?: boolean } }) =>
      adminService.schedule.patchMatch(matchId, data),
    onSuccess: (res, { data }) => {
      if (res.conflicts?.length > 0 && !data.force) {
        setEditConflicts(res.conflicts);
      } else {
        toast.success("Partido actualizado");
        setEditMatchId(null);
        setEditConflicts([]);
        qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
        qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Mover partido desde la rejilla (drag&drop). Reutiliza patchMatch; si hay
  // conflictos, pide confirmación para forzar.
  const moveMut = useMutation({
    mutationFn: ({ matchId, data }: { matchId: string; data: { date?: string; court?: string; force?: boolean } }) =>
      adminService.schedule.patchMatch(matchId, data),
    onSuccess: (res, { matchId, data }) => {
      if (res.conflicts?.length > 0 && !data.force) {
        const desc = res.conflicts.map((c) => `• ${c.description}`).join("\n");
        if (typeof window !== "undefined" &&
            window.confirm(`Conflictos detectados:\n${desc}\n\n¿Mover el partido igualmente?`)) {
          moveMut.mutate({ matchId, data: { ...data, force: true } });
        }
        return;
      }
      toast.success("Partido movido");
      qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
      qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Frente 2 — borrar partido a mano. Uno de grupos con el cuadro publicado
  // da 409 GROUPS_LOCKED: se ofrece ocultar el cuadro o borrarlo forzando
  type DeleteMatchVars = { matchId: string; force?: boolean; categoryId?: string; forceLocked?: boolean };
  const lockedPrompt = useGroupsLockedPrompt();
  const deleteMatchMut = useMutation({
    mutationFn: ({ matchId, force, forceLocked }: DeleteMatchVars) =>
      adminService.tournaments.deleteMatch(matchId, force, { forceLocked }),
    onSuccess: () => {
      toast.success("Partido borrado");
      qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
      qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
      qc.invalidateQueries({ queryKey: ["standings", tournamentId] });
    },
    onError: (e: unknown, vars) => {
      if (
        vars.categoryId && !vars.forceLocked &&
        lockedPrompt.onError(e, vars.categoryId, () => deleteMatchMut.mutate({ ...vars, forceLocked: true }))
      )
        return;
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (e as Error)?.message ?? "No se pudo borrar el partido";
      toast.error(msg);
    },
  });

  // Des-finalizar (reabrir) un partido: revierte su resultado y lo deja pendiente.
  const unfinishMatchMut = useMutation({
    mutationFn: ({ matchId, force }: { matchId: string; force?: boolean }) =>
      adminService.tournaments.unfinishMatch(matchId, force),
    onSuccess: (saved) => {
      toast.success(
        saved.spaRecalcScheduled
          ? "Partido reabierto (resultado deshecho). El SPA se actualizará esta noche."
          : "Partido reabierto (resultado deshecho)",
      );
      qc.invalidateQueries({ queryKey: ["matches", tournamentId] });
      qc.invalidateQueries({ queryKey: ["bracket", tournamentId] });
      qc.invalidateQueries({ queryKey: ["standings", tournamentId] });
      // Reabrir una final (o lo que había detrás) reabre el torneo cerrado
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
    },
    onError: (e: unknown, variables) => {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (e as Error)?.message ?? "No se pudo reabrir el partido";
      // Convención "Confirma para…": ronda siguiente ya jugada / elim ya generada.
      if (!variables.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        unfinishMatchMut.mutate({ ...variables, force: true });
        return;
      }
      toast.error(msg);
    },
  });

  const startEdit = (m: MatchResult) => {
    setEditMatchId(m.id);
    setEditDate(toZonedDateTimeInput(m.date, tz));
    setEditCourt(m.court ?? "");
    setEditReferee((m as { referee?: string | null }).referee ?? "");
    setEditConflicts([]);
  };

  const cancelEdit = () => { setEditMatchId(null); setEditDate(""); setEditCourt(""); setEditReferee(""); setEditConflicts([]); };

  const saveEdit = (matchId: string, force = false) => {
    patchMut.mutate({ matchId, data: { date: zonedDateTimeToIso(editDate, tz), court: editCourt.trim() || undefined, referee: editReferee, force } });
  };

  const catMap = Object.fromEntries(
    (tournament?.categories ?? []).map((c) => [
      c.id,
      categoryLabel(c),
    ]),
  );

  const exportCsv = () => {
    const rows = [...matches]
      .filter(hasDate)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((m) => {
        return {
          Fecha:      formatInTimeZone(m.date, tz, { day: "2-digit", month: "2-digit", year: "numeric" }),
          Hora:       formatInTimeZone(m.date, tz, { hour: "2-digit", minute: "2-digit" }),
          Pista:      m.court ?? "—",
          Categoría:  catMap[m.categoryId ?? ""] ?? "—",
          Fase:       phaseLabel(m.phase),
          "Equipo 1": m.team1.join(" / "),
          "Equipo 2": m.team2.join(" / "),
          Estado:     isMatchFinished(m) ? "Finalizado" : "Pendiente",
        };
      });

    const name = tournament?.name
      ? `horario_${tournament.name.replace(/\s+/g, "_").toLowerCase()}`
      : "horario";
    downloadCsv(name, rows);
  };

  const printDoc = () => {
    if (tournament) printSchedule(tournament, matches, catMap);
  };

  return (
    <div className="space-y-4">
      {/* Top toolbar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <Calendar size={14} className="text-[#D4AF37]" />
            Partidos ({matches.length})
          </h3>
          {/* Lista / Grid toggle */}
          <div className="flex items-center rounded-md border border-border overflow-hidden">
            <button
              onClick={() => setViewMode("lista")}
              title="Vista lista"
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs transition-colors ${
                viewMode === "lista"
                  ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List size={12} />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              title="Vista grid (por pistas)"
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs border-l border-border transition-colors ${
                viewMode === "grid"
                  ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid size={12} />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button
            onClick={exportCsv}
            disabled={matches.filter((m) => !!m.date).length === 0}
            aria-label="Exportar horario como CSV"
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-yellow-400/50 transition-colors disabled:opacity-50"
            title="Exportar horario como CSV"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>
          <button
            onClick={printDoc}
            disabled={matches.filter((m) => !!m.date).length === 0}
            aria-label="Imprimir horario"
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-yellow-400/50 transition-colors disabled:opacity-50"
            title="Imprimir horario o guardar como PDF"
          >
            <Printer size={13} />
            <span className="hidden sm:inline">Imprimir</span>
          </button>
          <button
            onClick={() => tournament && printTournamentReport(tournament, matches)}
            disabled={matches.length === 0}
            aria-label="Generar informe post-torneo"
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[#D4AF37] transition-colors disabled:opacity-50"
            title="Generar informe post-torneo (PDF)"
          >
            <Trophy size={13} />
            <span className="hidden sm:inline">Informe PDF</span>
          </button>
          {canEdit && (<>
          <button
            onClick={() => autoSchedule.mutate(false)}
            disabled={autoSchedule.isPending || matches.length === 0}
            title="Asignar horarios automáticos"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[rgba(212,175,55,0.1)] border border-[rgba(212,175,55,0.3)] text-xs text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.2)] transition-colors disabled:opacity-50"
          >
            {autoSchedule.isPending ? <Loader2 size={13} className="animate-spin" /> : <GitBranch size={13} />}
            <span className="hidden sm:inline">Asignar horarios</span>
            <span className="sm:hidden">Asignar</span>
          </button>
          <button
            onClick={() => setConfirmReschedule(true)}
            disabled={autoSchedule.isPending || matches.length === 0}
            aria-label="Reprogramar todo"
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-yellow-400/50 transition-colors disabled:opacity-50"
            title="Borra todos los horarios no jugados y los recalcula desde cero"
          >
            <RefreshCw size={13} />
            <span className="hidden sm:inline">Reprogramar todo</span>
          </button>
          <button
            onClick={() => publishAllMut.mutate(false)}
            disabled={publishAllMut.isPending || matches.length === 0}
            title="Publicar el horario de todas las categorías"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[rgba(212,175,55,0.1)] border border-[rgba(212,175,55,0.3)] text-xs text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.2)] transition-colors disabled:opacity-50"
          >
            {publishAllMut.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span className="hidden sm:inline">Publicar todo</span>
          </button>
          </>)}
        </div>
      </div>

      {/* Unscheduled-players warning banner */}
      {scheduleWarnings.length > 0 && (
        <div className="rounded-lg border border-yellow-400/30 bg-yellow-400/5 p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlarmClock size={14} className="text-yellow-400 shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-yellow-400">
                {scheduleWarnings.length} partido(s) sin hueco disponible
              </p>
            </div>
            <button
              onClick={onClearWarnings}
              className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
              title="Cerrar aviso"
            >
              <X size={13} />
            </button>
          </div>
          <p className="text-xs text-muted-foreground pl-5">
            Los siguientes jugadores no pudieron ser programados. Ajusta las jornadas, pistas o el límite diario e intenta de nuevo.
          </p>
          <ul className="pl-5 space-y-1">
            {scheduleWarnings.map((w, i) => (
              <li key={i} className="text-xs text-yellow-300/80 flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-yellow-400/10 text-[10px] font-semibold shrink-0">{w.phase} · {w.category}</span>
                {w.pair}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-16 rounded-lg bg-card border border-border animate-pulse" />
          ))}
        </div>
      ) : isError ? (
        <div className="bg-card border border-border rounded-lg">
          <ErrorState message="No se pudieron cargar los partidos." onRetry={refetch} />
        </div>
      ) : matches.length === 0 ? (
        <div className="bg-card border border-border rounded-lg p-12 flex flex-col items-center gap-3">
          <Calendar size={36} className="text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No hay partidos registrados aún</p>
        </div>
      ) : viewMode === "grid" ? (
        <ScheduleGrid
          matches={matches}
          duration={tournament?.matchDuration ?? 60}
          tournament={tournament}
          onMatchClick={(m) => { if (canResults) onMatchClick(m); }}
          onCorrectClick={canResults ? onCorrectClick : undefined}
          onMove={canEdit ? (m, target) => moveMut.mutate({ matchId: m.id, data: { date: zonedDateTimeToIso(target.date, tz), court: target.court } }) : undefined}
          onDelete={canEdit ? (m) => {
            const finished = !!(m as { isResult?: boolean }).isResult;
            if (typeof window !== "undefined" &&
                window.confirm(finished
                  ? "Este partido ya tiene resultado. ¿Borrarlo igualmente?"
                  : "¿Borrar este partido?")) {
              deleteMatchMut.mutate({ matchId: m.id, force: finished, categoryId: m.categoryId });
            }
          } : undefined}
          onCreateAt={canEdit ? onCreateAt : undefined}
        />
      ) : (
        // Per-category sections (lista)
        (tournament?.categories ?? []).map((cat) => {
          const catMatches = byCat[cat.id] ?? [];
          if (catMatches.length === 0) return null;

          const isPublished   = !!cat.schedulePublishedAt;
          const publishedDate = cat.schedulePublishedAt
            ? formatInTimeZone(cat.schedulePublishedAt, tz, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
            : null;
          const isPublishing  = publishMut.isPending && publishCatId === cat.id;

          // El día del partido en la zona del torneo (con el día UTC, uno de las
          // 00:00-02:00 salía en el día anterior)
          const byDate = catMatches.reduce<Record<string, MatchResult[]>>((acc, m) => {
            const date = m.date ? zonedDayKey(m.date, tz) : "sin-fecha";
            (acc[date] ??= []).push(m);
            return acc;
          }, {});

          return (
            <div key={cat.id} className="bg-card border border-border rounded-lg overflow-hidden">
              {/* Category header */}
              <div className="flex items-center justify-between px-5 py-3 bg-secondary/50 border-b border-border">
                <div className="flex items-center gap-3">
                  <h4 className="text-sm font-semibold text-foreground">
                    {categoryLabel(cat)}
                  </h4>
                  {isPublished ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-green-400/30 text-green-400 bg-green-400/10">
                      <CheckCircle size={9} /> Publicado · {publishedDate}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border text-muted-foreground">
                      <Clock size={9} /> Sin publicar
                    </span>
                  )}
                </div>
                {canEdit && <div className="flex items-center gap-2">
                  {isPublished && (
                    <button
                      onClick={() => setUnpublishCatId(cat.id)}
                      disabled={unpublishMut.isPending && unpublishCatId === cat.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-400 font-semibold hover:bg-red-500/20 transition-colors disabled:opacity-50"
                    >
                      {unpublishMut.isPending && unpublishCatId === cat.id
                        ? <Loader2 size={11} className="animate-spin" />
                        : <EyeOff size={11} />}
                      Despublicar
                    </button>
                  )}
                  <button
                    onClick={() => { setPublishCatId(cat.id); publishMut.mutate({ catId: cat.id }); }}
                    disabled={isPublishing}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[rgba(212,175,55,0.1)] border border-[rgba(212,175,55,0.3)] text-xs text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.2)] transition-colors disabled:opacity-50"
                  >
                    {isPublishing ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
                    {isPublished ? "Republicar" : "Publicar horario"}
                  </button>
                </div>}
              </div>

              {/* Matches grouped by date */}
              {Object.entries(byDate).map(([date, dayMatches]) => {
                const label    = date === "sin-fecha"
                  ? "Sin fecha asignada"
                  : formatDayKey(date, { weekday: "long", day: "numeric", month: "long" });
                const pending  = dayMatches.filter((m) => !m.isResult).length;
                const finished = dayMatches.filter((m) =>  m.isResult).length;

                return (
                  <div key={date}>
                    <div className="flex items-center justify-between px-5 py-2 bg-secondary/20 border-b border-border">
                      <p className="text-xs font-semibold text-foreground capitalize">{label}</p>
                      <div className="flex items-center gap-3 text-xs">
                        {finished > 0 && <span className="flex items-center gap-1 text-green-400"><CheckCircle size={11} /> {finished}</span>}
                        {pending  > 0 && <span className="flex items-center gap-1 text-yellow-400"><Clock size={11} /> {pending} pendientes</span>}
                      </div>
                    </div>

                    <div className="divide-y divide-border">
                      {[...dayMatches]
                        .sort(
                          (a, b) =>
                            phaseRank(a.phase) - phaseRank(b.phase) ||
                            (a.date ? new Date(a.date).getTime() : 0) -
                              (b.date ? new Date(b.date).getTime() : 0),
                        )
                        .map((m) => {
                        const time      = m.date
                          ? formatInTimeZone(m.date, tz, { hour: "2-digit", minute: "2-digit" })
                          : "—";
                        const isEditing = editMatchId === m.id;

                        return (
                          <div key={m.id}>
                            {/* Match row — mobile: stacked card, desktop: single horizontal row */}
                            <div
                              className={`flex flex-wrap items-center gap-2 sm:gap-4 px-4 py-3 sm:px-5 hover:bg-secondary/30 transition-colors ${canResults && !m.isResult && !isEditing && hasBothTeams(m) ? "cursor-pointer" : ""}`}
                              onClick={() => canResults && !m.isResult && !isEditing && hasBothTeams(m) && onMatchClick(m)}
                            >
                              <span className="text-xs font-mono text-muted-foreground sm:w-12 shrink-0">{time}</span>
                              <span className="text-xs text-muted-foreground sm:w-16 shrink-0 truncate">{m.court || "—"}</span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[rgba(212,175,55,0.1)] text-[#D4AF37] border border-[rgba(212,175,55,0.2)] shrink-0">
                                {phaseLabel(m.phase)}
                              </span>
                              {/* Teams: full row on mobile (basis-full), inline on desktop */}
                              <div className="basis-full sm:basis-auto sm:flex-1 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0 order-last sm:order-none">
                                <span className="text-sm font-medium text-foreground truncate">{(m.team1 ?? []).join(" / ") || "Por definir"}</span>
                                <span className="text-[10px] sm:text-xs text-muted-foreground shrink-0">vs</span>
                                <span className="text-sm font-medium text-foreground truncate">{(m.team2 ?? []).join(" / ") || "Por definir"}</span>
                              </div>
                              {m.isResult && m.sets1 && m.sets2 ? (
                                <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
                                  <div className="flex items-center gap-1.5">
                                    <CheckCircle size={13} className="text-green-400" />
                                    <span className="text-xs font-mono text-foreground">
                                      {m.sets1.map((s: number, i: number) => `${s}-${m.sets2![i]}`).join(" / ")}
                                    </span>
                                  </div>
                                  {/* Un bye (una sola pareja) no se corrige ni se reabre: el back lo rechaza */}
                                  {canResults && hasBothPairs(m) && (<>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); onCorrectClick(m); }}
                                    className="p-1.5 sm:p-1 rounded-md border border-border text-muted-foreground hover:text-amber-400 hover:border-amber-400/40 transition-colors"
                                    title="Corregir resultado"
                                  >
                                    <RotateCcw size={11} />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (window.confirm("¿Reabrir este partido? Se deshará el resultado y volverá a estar pendiente.")) {
                                        unfinishMatchMut.mutate({ matchId: m.id });
                                      }
                                    }}
                                    disabled={unfinishMatchMut.isPending}
                                    className="p-1.5 sm:p-1 rounded-md border border-border text-muted-foreground hover:text-yellow-400 hover:border-yellow-400/40 transition-colors"
                                    title="Reabrir partido (deshacer resultado)"
                                  >
                                    <Clock size={11} />
                                  </button>
                                  </>)}
                                </div>
                              ) : (
                                <span className="flex items-center gap-1 text-xs text-yellow-400 shrink-0 ml-auto sm:ml-0">
                                  <Clock size={12} /> Pendiente
                                </span>
                              )}
                              {canEdit && m.categoryId && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); onEditPairs(m); }}
                                  className="p-2 sm:p-1.5 rounded-md border border-border text-muted-foreground hover:text-[#D4AF37] hover:border-[rgba(212,175,55,0.4)] transition-colors shrink-0"
                                  title="Cambiar parejas"
                                  aria-label="Cambiar parejas"
                                >
                                  <Users size={12} />
                                </button>
                              )}
                              {canEdit && (<>
                              <button
                                onClick={(e) => { e.stopPropagation(); if (isEditing) { cancelEdit(); } else { startEdit(m); } }}
                                className={`p-2 sm:p-1.5 rounded-md border transition-colors shrink-0 ${
                                  isEditing
                                    ? "border-[rgba(212,175,55,0.4)] text-[#D4AF37] bg-[rgba(212,175,55,0.1)]"
                                    : "border-border text-muted-foreground hover:text-[#D4AF37] hover:border-[rgba(212,175,55,0.4)]"
                                }`}
                                title="Editar fecha y pista"
                                aria-label="Editar fecha y pista"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const finished = !!m.isResult;
                                  const msg = finished
                                    ? "Este partido tiene resultado. ¿Borrarlo? Se eliminará también su resultado."
                                    : "¿Borrar este partido?";
                                  if (window.confirm(msg)) {
                                    deleteMatchMut.mutate({ matchId: m.id, force: finished, categoryId: m.categoryId });
                                  }
                                }}
                                disabled={deleteMatchMut.isPending}
                                className="p-2 sm:p-1.5 rounded-md border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors shrink-0"
                                title="Borrar partido"
                                aria-label="Borrar partido"
                              >
                                <Trash2 size={12} />
                              </button>
                              </>)}
                            </div>

                            {/* Inline edit form */}
                            {isEditing && (
                              <div className="px-5 pb-4 pt-3 bg-[rgba(212,175,55,0.03)] border-b border-[rgba(212,175,55,0.15)] space-y-3">
                                <div className="flex items-end gap-3 flex-wrap">
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Fecha y hora</label>
                                    <input
                                      type="datetime-local"
                                      value={editDate}
                                      onChange={(e) => { setEditDate(e.target.value); setEditConflicts([]); }}
                                      className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Pista</label>
                                    <select
                                      value={editCourt}
                                      onChange={(e) => { setEditCourt(e.target.value); setEditConflicts([]); }}
                                      className="h-8 w-36 rounded-md border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                                    >
                                      <option value="">— Sin pista —</option>
                                      {courts.map((c) => (
                                        <option key={c.court.name} value={c.court.name}>{c.court.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Árbitro</label>
                                    <input
                                      type="text"
                                      value={editReferee}
                                      onChange={(e) => setEditReferee(e.target.value)}
                                      placeholder="Opcional"
                                      className="h-8 w-36 rounded-md border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                                    />
                                  </div>
                                  <div className="flex items-center gap-2 pb-0.5">
                                    <button
                                      onClick={() => saveEdit(m.id)}
                                      disabled={patchMut.isPending}
                                      className="flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-xs font-semibold hover:bg-[#C9A227] disabled:opacity-50"
                                    >
                                      {patchMut.isPending && !editConflicts.length ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                                      Guardar
                                    </button>
                                    <button onClick={cancelEdit} className="h-8 px-3 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground transition-colors">
                                      Cancelar
                                    </button>
                                  </div>
                                </div>

                                {editConflicts.length > 0 && (
                                  <div className="rounded-md bg-yellow-400/5 border border-yellow-400/20 p-3 space-y-2">
                                    <p className="text-xs font-semibold text-yellow-400">Conflictos detectados:</p>
                                    {editConflicts.map((c, i) => (
                                      <p key={i} className="text-xs text-muted-foreground">{c.description}</p>
                                    ))}
                                    <button
                                      onClick={() => saveEdit(m.id, true)}
                                      disabled={patchMut.isPending}
                                      className="flex items-center gap-1.5 h-7 px-3 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-xs text-yellow-400 font-semibold hover:bg-yellow-400/15 disabled:opacity-50"
                                    >
                                      {patchMut.isPending ? <Loader2 size={11} className="animate-spin" /> : null}
                                      Guardar igualmente
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        }).filter(Boolean)
      )}

      {showConflicts && (
        <ConflictModal
          conflicts={pendingConflicts}
          forcing={publishMut.isPending}
          onClose={() => { setShowConflicts(false); setPublishCatId(null); }}
          onForce={() => publishCatId && publishMut.mutate({ catId: publishCatId, force: true })}
        />
      )}

      <GroupsLockedPrompt
        tournamentId={tournamentId}
        categoryId={lockedPrompt.categoryId}
        categoryLabel={(() => {
          const c = tournament?.categories.find((x) => x.id === lockedPrompt.categoryId);
          return c ? categoryLabel(c) : "la categoría";
        })()}
        onClose={lockedPrompt.close}
        onForce={lockedPrompt.force}
      />

      <ConfirmModal
        open={!!unpublishCatId}
        title="Despublicar horario"
        description="Los partidos de esta categoría dejan de verse con su hora en la app, se avisa a los inscritos de que el cuadro va a cambiar y sus grupos se desbloquean. Cuando acabes, vuelve a publicarlo (se les avisa otra vez)."
        confirmLabel="Despublicar y avisar"
        danger
        loading={unpublishMut.isPending}
        onClose={() => setUnpublishCatId(null)}
        onConfirm={() => unpublishCatId && unpublishMut.mutate(unpublishCatId)}
      />

      <ConfirmModal
        open={confirmReschedule}
        title="Reprogramar todo el calendario"
        description="Se borrarán todos los horarios de los partidos NO jugados y se recalcularán desde cero. Los resultados ya registrados no se tocan. Esta acción no se puede deshacer."
        confirmLabel="Sí, reprogramar"
        danger
        loading={autoSchedule.isPending}
        onClose={() => setConfirmReschedule(false)}
        onConfirm={() => { autoSchedule.mutate(true); setConfirmReschedule(false); }}
      />
    </div>
  );
}

// ── StatusTab ─────────────────────────────────────────────────────────────
function StatusTab({ status, loading, onRefresh, timeZone }: { status: any; loading: boolean; onRefresh: () => void; timeZone: string }) {
  const [expandedCat, setExpandedCat] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
        <Loader2 size={18} className="animate-spin" /> Cargando estado…
      </div>
    );
  }
  if (!status) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground">
        <p className="text-sm">No se pudo cargar el estado del torneo.</p>
        <button onClick={onRefresh} className="text-xs underline">Reintentar</button>
      </div>
    );
  }

  const { summary, categories } = status;
  const pct = summary.totalMatches > 0 ? Math.round((summary.finishedMatches / summary.totalMatches) * 100) : 0;
  const hasIssues = summary.unscheduled > 0 || summary.totalConflicts > 0;

  return (
    <div className="space-y-6 p-4">
      {/* ── Summary bar ── */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-heading text-base text-foreground">Progreso global</h3>
          <button onClick={onRefresh} className="p-1.5 rounded-md border border-border text-muted-foreground hover:text-foreground transition-colors" title="Actualizar">
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Progress bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{summary.finishedMatches} / {summary.totalMatches} partidos jugados</span>
            <span className="font-semibold text-foreground">{pct}%</span>
          </div>
          <div className="h-2 bg-secondary rounded-full overflow-hidden">
            <div className="h-full bg-[#D4AF37] rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Key numbers */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Categorías finalizadas", value: `${summary.completedCategories}/${summary.totalCategories}`, color: summary.completedCategories === summary.totalCategories ? "text-green-400" : "text-foreground" },
            { label: "Sin programar",          value: summary.unscheduled,   color: summary.unscheduled   > 0 ? "text-amber-400" : "text-green-400" },
            { label: "Conflictos",             value: summary.totalConflicts, color: summary.totalConflicts > 0 ? "text-red-400"   : "text-green-400" },
            { label: "Categorías en curso",    value: summary.totalCategories - summary.completedCategories, color: "text-foreground" },
          ].map(({ label, value, color }) => (
            <div key={label} className="bg-secondary/40 rounded-lg p-3 text-center">
              <p className={`text-xl font-bold font-mono ${color}`}>{value}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{label}</p>
            </div>
          ))}
        </div>

        {!hasIssues && summary.completedCategories === summary.totalCategories && (
          <div className="flex items-center gap-2 text-green-400 text-sm font-medium">
            <CheckCircle size={15} /> Todas las categorías finalizadas. ¡Torneo completo!
          </div>
        )}
        {!hasIssues && summary.completedCategories < summary.totalCategories && (
          <div className="flex items-center gap-2 text-muted-foreground text-xs">
            <CheckCircle size={13} className="text-green-400" /> Sin conflictos ni partidos sin programar
          </div>
        )}
      </div>

      {/* ── Category cards ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat: any) => {
          const catLabel = categoryLabel(cat);
          const catPct   = cat.totalMatches > 0 ? Math.round((cat.finishedMatches / cat.totalMatches) * 100) : 0;
          const hasConflicts  = cat.conflicts.length > 0;
          const hasUnscheduled = cat.unscheduled > 0;
          const isExpanded = expandedCat === cat.categoryId;

          return (
            <div key={cat.categoryId} className={`bg-card border rounded-xl overflow-hidden transition-colors ${cat.isComplete ? "border-green-400/30" : hasConflicts ? "border-red-400/30" : hasUnscheduled ? "border-amber-400/30" : "border-border"}`}>
              {/* Card header */}
              <div className="px-4 pt-4 pb-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{catLabel}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground">{phaseLabel(cat.currentPhase)}</span>
                  </div>
                  {cat.isComplete && (
                    <span className="flex items-center gap-1 text-[10px] text-green-400 font-semibold"><CheckCircle size={11} /> Finalizada</span>
                  )}
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{cat.finishedMatches}/{cat.totalMatches} jugados</span>
                    <span>{catPct}%</span>
                  </div>
                  <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${catPct}%`, backgroundColor: cat.isComplete ? "#4ade80" : "#D4AF37" }} />
                  </div>
                </div>

                {/* Status chips */}
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                    <Clock size={9} /> {cat.pendingWithTime} con hora
                  </span>
                  {hasUnscheduled && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-400">
                      <CalendarOff size={9} /> {cat.unscheduled} sin programar
                    </span>
                  )}
                  {hasConflicts && (
                    <button onClick={() => setExpandedCat(isExpanded ? null : cat.categoryId)} className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-red-400/10 border border-red-400/30 text-red-400 hover:bg-red-400/20 transition-colors">
                      <Ban size={9} /> {cat.conflicts.length} conflicto{cat.conflicts.length !== 1 ? "s" : ""} {isExpanded ? "▲" : "▼"}
                    </button>
                  )}
                </div>

                {/* Winner badge */}
                {cat.winner && (
                  <div className="flex items-center gap-2 bg-[rgba(212,175,55,0.08)] border border-[rgba(212,175,55,0.25)] rounded-lg px-3 py-2">
                    <Trophy size={13} className="text-[#D4AF37] shrink-0" />
                    <div>
                      <p className="text-[10px] text-muted-foreground">Campeona</p>
                      <p className="text-xs font-semibold text-[#D4AF37]">{cat.winner.join(" / ")}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Conflicts detail */}
              {isExpanded && hasConflicts && (
                <div className="border-t border-red-400/20 bg-red-400/5 px-4 py-3 space-y-2">
                  <p className="text-[10px] font-semibold text-red-400 uppercase tracking-wide">Conflictos de horario</p>
                  {cat.conflicts.map((c: any, idx: number) => (
                    <div key={idx} className="text-[10px] text-muted-foreground space-y-0.5">
                      <p className="text-xs font-medium text-red-300">{c.playerName}</p>
                      <p>{phaseLabel(c.phase1)} · {formatInTimeZone(c.time1, timeZone, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {c.court1}</p>
                      <p>{phaseLabel(c.phase2)} · {formatInTimeZone(c.time2, timeZone, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {c.court2}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── CourtBoard ──────────────────────────────────────────────────────────────

const BOARD_STATUS: Record<string, string> = {
  SCHEDULED: "border-slate-500/30 bg-slate-500/10",
  ONGOING:   "border-yellow-400/30 bg-yellow-400/10",
  FINISHED:  "border-green-400/30 bg-green-400/10",
  WALKOVER:  "border-red-400/30 bg-red-400/10",
};

function CourtBoard({
  tournamentId,
  categories,
  timeZone,
  canWrite,
}: {
  tournamentId: string;
  categories:   { id: string; gender: string; level: string }[];
  /** Zona del torneo: la de los días y horas del tablero. */
  timeZone:     string;
  /** Cambiar la pista de un partido: área «tournaments». Sin ella, el tablero solo se ve. */
  canWrite:     boolean;
}) {
  const qc = useQueryClient();
  const [selectedDay,  setSelectedDay]  = useState("");
  const [editingId,    setEditingId]    = useState<string | null>(null);
  const [newCourt,     setNewCourt]     = useState("");
  const [boardConflicts, setBoardConflicts] = useState<ScheduleConflict[]>([]);

  const catMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categories) {
      m[c.id] = categoryLabel(c);
    }
    return m;
  }, [categories]);

  const { data: courts = [] } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", tournamentId],
    queryFn:  () => adminService.tournamentCourts.list(tournamentId),
  });

  const { data: allMatches = [], isLoading } = useQuery<MatchResult[]>({
    queryKey: ["matches-board", tournamentId],
    queryFn:  () => adminService.matches.list(tournamentId),
  });

  const scheduled = useMemo(
    () => allMatches.filter(hasDate),
    [allMatches],
  );

  const days = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of scheduled) {
      // El día en la zona del torneo (con el de UTC, los de las 00:00-02:00
      // caían en el anterior)
      const key = zonedDayKey(m.date, timeZone);
      if (!map.has(key))
        map.set(key, formatDayKey(key, { weekday: "short", day: "numeric", month: "short" }));
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [scheduled, timeZone]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (days.length > 0 && !selectedDay) setSelectedDay(days[0][0]);
  }, [days, selectedDay]);

  const dayMatches = useMemo(
    () => scheduled.filter((m) => zonedDayKey(m.date, timeZone) === selectedDay),
    [scheduled, selectedDay, timeZone],
  );

  const timeSlots = useMemo(() => {
    const set = new Set<string>();
    for (const m of dayMatches) set.add(zonedTime(m.date, timeZone));
    return [...set].sort();
  }, [dayMatches, timeZone]);

  const courtNames = useMemo(() => courts.map((c) => c.court.name), [courts]);

  const grid = useMemo(() => {
    const g: Record<string, Record<string, MatchResult>> = {};
    for (const m of dayMatches) {
      const t = zonedTime(m.date, timeZone);
      (g[t] ??= {})[(m.court as string) || ""] = m;
    }
    return g;
  }, [dayMatches, timeZone]);

  const unassigned = useMemo(() => dayMatches.filter((m) => !m.court), [dayMatches]);

  const patchMut = useMutation({
    mutationFn: ({ matchId, court, force }: { matchId: string; court: string; force?: boolean }) =>
      adminService.schedule.patchMatch(matchId, { court, force }),
    onSuccess: (res) => {
      const blocking = res.conflicts.filter(
        (c) => c.type === "COURT_OVERLAP" || c.type === "PLAYER_DOUBLE_BOOKED",
      );
      if (blocking.length > 0) {
        setBoardConflicts(res.conflicts);
      } else {
        setBoardConflicts([]);
        setEditingId(null);
        toast.success("Pista actualizada");
      }
      qc.invalidateQueries({ queryKey: ["matches-board", tournamentId] });
    },
    onError: () => toast.error("Error al cambiar la pista"),
  });

  if (isLoading) return (
    <div className="flex justify-center py-12">
      <Loader2 size={20} className="animate-spin text-muted-foreground" />
    </div>
  );

  if (scheduled.length === 0) return (
    <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
      <CalendarDays size={28} className="text-muted-foreground/30" />
      <p className="text-sm text-muted-foreground">No hay partidos programados todavía.</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Day selector */}
      {days.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {days.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSelectedDay(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                selectedDay === key
                  ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37] border-[rgba(212,175,55,0.3)]"
                  : "bg-secondary text-muted-foreground border-transparent hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Conflict warning */}
      {boardConflicts.length > 0 && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-400/10 border border-yellow-400/30 text-yellow-400 text-xs">
          <ShieldAlert size={13} className="shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            {boardConflicts.map((c, i) => <p key={i}>{c.description}</p>)}
            <div className="flex gap-3 pt-1">
              <button
                className="underline"
                onClick={() => {
                  if (editingId) patchMut.mutate({ matchId: editingId, court: newCourt, force: true });
                }}
              >
                Forzar igualmente
              </button>
              <button className="opacity-60" onClick={() => { setBoardConflicts([]); setEditingId(null); }}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Board */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-secondary/50 border-b border-border">
              <th className="sticky left-0 z-10 bg-secondary/50 px-2 sm:px-3 py-2.5 text-left font-semibold text-muted-foreground w-12 sm:w-16 border-r border-border">
                Hora
              </th>
              {courtNames.map((name) => (
                <th key={name} className="px-2 sm:px-3 py-2.5 text-center font-semibold text-muted-foreground min-w-[120px] sm:min-w-[160px] border-l border-border">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {timeSlots.map((time) => (
              <tr key={time} className="border-t border-border">
                <td className="sticky left-0 z-10 bg-card px-2 sm:px-3 py-2 font-mono text-muted-foreground border-r border-border whitespace-nowrap">
                  {time}
                </td>
                {courtNames.map((courtName) => {
                  const match = grid[time]?.[courtName];
                  const statusKey = ((match?.status as string) ?? "").toUpperCase();
                  const style = BOARD_STATUS[statusKey] ?? BOARD_STATUS.SCHEDULED;
                  return (
                    <td key={courtName} className="px-2 py-2 align-top border-l border-border">
                      {match ? (
                        <div
                          className={`rounded-md border p-2 space-y-1 transition-all ${canWrite ? "cursor-pointer hover:brightness-110" : ""} ${style}`}
                          onClick={() => {
                            if (!canWrite) return;
                            if (editingId === match.id) { setEditingId(null); setBoardConflicts([]); return; }
                            setEditingId(match.id);
                            setNewCourt((match.court as string) ?? "");
                            setBoardConflicts([]);
                          }}
                        >
                          <p className="font-medium text-foreground leading-tight truncate">
                            {match.team1.join(" / ")}
                          </p>
                          <p className="text-muted-foreground leading-tight truncate">
                            vs {match.team2.join(" / ")}
                          </p>
                          {match.categoryId && catMap[match.categoryId] && (
                            <span className="text-[10px] text-muted-foreground/70">
                              {catMap[match.categoryId]}
                            </span>
                          )}
                          {editingId === match.id && (
                            <div className="mt-2 flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={newCourt}
                                onChange={(e) => setNewCourt(e.target.value)}
                                className="w-full rounded border border-border bg-background px-1.5 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                              >
                                <option value="">— Sin pista —</option>
                                {courtNames.map((n) => (
                                  <option key={n} value={n}>{n}</option>
                                ))}
                              </select>
                              <button
                                disabled={patchMut.isPending}
                                onClick={() => patchMut.mutate({ matchId: match.id, court: newCourt })}
                                className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-[#D4AF37] text-[#0C0C0C] font-semibold disabled:opacity-50"
                              >
                                {patchMut.isPending ? <Loader2 size={11} className="animate-spin" /> : <><Save size={11} /> Guardar</>}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="h-8 flex items-center justify-center text-[10px] text-muted-foreground/40">—</div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Unassigned matches */}
      {unassigned.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Sin pista asignada ({unassigned.length})</p>
          <div className="flex flex-wrap gap-2">
            {unassigned.map((m) => (
              <div key={m.id} className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                {m.team1.join(" / ")} vs {m.team2.join(" / ")}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── PistasTab ──────────────────────────────────────────────────────────────

function TournamentCourtCard({ tc }: { tc: TournamentCourt }) {
  return (
    <div className="bg-card border rounded-lg p-4 space-y-1">
      <div className="flex items-center gap-2 min-w-0">
        {tc.court.isCentral && <Star size={13} className="text-[#D4AF37] fill-[#D4AF37] shrink-0" />}
        <p className="text-sm font-semibold truncate">{tc.court.name}</p>
      </div>
      {tc.court.isIndoor && <p className="text-[10px] text-muted-foreground">Cubierta</p>}
    </div>
  );
}

function PistasTab({
  tournamentId,
  categories,
  timeZone,
  canWrite,
}: {
  tournamentId: string;
  categories:   { id: string; gender: string; level: string }[];
  timeZone:     string;
  /** Sincronizar las pistas y cambiar la de un partido: área «tournaments». */
  canWrite:     boolean;
}) {
  const qc = useQueryClient();

  const { data: courts = [], isLoading } = useQuery({
    queryKey: ["tournament-courts", tournamentId],
    queryFn:  () => adminService.tournamentCourts.list(tournamentId),
  });

  const sync = useMutation({
    mutationFn: () => adminService.tournamentCourts.sync(tournamentId),
    onSuccess:  () => {
      qc.invalidateQueries({ queryKey: ["tournament-courts", tournamentId] });
      toast.success("Pistas sincronizadas con el club");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (courts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <LayoutGrid size={36} className="text-muted-foreground/30" />
        <p className="text-sm text-muted-foreground">No hay pistas asociadas a este torneo.</p>
        {canWrite && (
          <button
            onClick={() => sync.mutate()}
            disabled={sync.isPending}
            className="flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-[#D4AF37] text-[#0C0C0C] font-semibold hover:bg-[#C9A227] disabled:opacity-50"
          >
            {sync.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Sincronizar con club
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Board */}
      <div>
        <h3 className="text-sm font-semibold text-foreground mb-3">Tablero del día</h3>
        <CourtBoard tournamentId={tournamentId} categories={categories} timeZone={timeZone} canWrite={canWrite} />
      </div>

      {/* Court list */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs text-muted-foreground">
            {courts.length} pista{courts.length !== 1 ? "s" : ""} · Los bloqueos se gestionan desde el panel del club
          </p>
          {canWrite && (
            <button
              onClick={() => sync.mutate()}
              disabled={sync.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-border text-muted-foreground hover:text-foreground hover:border-[#D4AF37]/50 disabled:opacity-50 transition-colors"
            >
              {sync.isPending ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
              Sincronizar con club
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {courts.map((tc) => (
            <TournamentCourtCard key={tc.id} tc={tc} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

// «jornadas», «calendario» y «clasificacion» son de las ligas
type Tab = "resumen" | "inscripciones" | "cuadro" | "jornadas" | "calendario" | "clasificacion" | "horarios" | "mas";
// El filtro de Inscripciones: por estado o «Sin cobrar» (UNPAID: las no
// canceladas a las que les falta pagar a alguno de sus jugadores)
type RegFilter = "all" | RegistrationStatus | "UNPAID";

export default function TorneoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();
  const qc      = useQueryClient();
  const { role } = useRole();
  const access = useClubAccess();

  const [tab,             setTab]           = useState<Tab>("resumen");
  const [horariosView,    setHorariosView]  = useState<"lista" | "tablero" | "disponibilidad">("lista");
  const [masView,         setMasView]       = useState<"estado" | "mensajes" | "historial">("estado");
  const [showShare,       setShowShare]     = useState(false);
  const [regFilter,       setRegFilter]     = useState<RegFilter>("all");
  const [regCatFilter,    setRegCatFilter]  = useState<string>("all");
  const [regSearch,       setRegSearch]     = useState("");
  const [regPage,         setRegPage]       = useState(0);
  const [selectedKeys,    setSelectedKeys]  = useState<Set<string>>(new Set());
  const [updatingIds,     setUpdatingIds]   = useState<Set<string>>(new Set());
  const [bracketCatId,       setBracketCatId]       = useState("");
  const [bracketFormat,      setBracketFormat]      = useState("");
  const [cuadroCatId,        setCuadroCatId]        = useState("");
  const [showDeleteModal,    setShowDeleteModal]    = useState(false);
  // Borrar un torneo o una categoría con cobros: el mensaje del back, en un aviso que no se va solo
  const [deleteBlocked,       setDeleteBlocked]      = useState<string | null>(null);
  const [bracketPreview,     setBracketPreview]     = useState<{ groups: PreviewGroup[]; totalMatches: number; isGroups: boolean } | null>(null);
  const [loadingPreview,     setLoadingPreview]     = useState(false);
  const [showGenerateDialog, setShowGenerateDialog] = useState(false); // Bloque 1
  // Bloque 4 — swap de parejas en bracket elim
  const [swapSourceMatchId, setSwapSourceMatchId] = useState<string | null>(null);
  const [regenCatId,         setRegenCatId]         = useState<string | null>(null);
  const [regenElimCatId,     setRegenElimCatId]     = useState<string | null>(null);
  const [manualCrossCatId,   setManualCrossCatId]   = useState<string | null>(null);
  const [createMatchCatId,   setCreateMatchCatId]   = useState<string | null>(null);
  // Crear partido desde un hueco de la rejilla: hora/pista pre-rellenadas y, si
  // hay varias categorías, un selector previo.
  const [createAt,           setCreateAt]           = useState<{ date: string; court: string } | null>(null);
  const [pickCatFor,         setPickCatFor]         = useState<{ date: string; court: string } | null>(null);
  const [editPairsMatch,     setEditPairsMatch]     = useState<any | null>(null);
  const [editStatsTarget,    setEditStatsTarget]    = useState<any | null>(null);
  const [availRegId,         setAvailRegId]         = useState<string | null>(null);
  const [enrollOpen,         setEnrollOpen]         = useState(false);
  const [movePair,           setMovePair]           = useState<PairReg | null>(null);
  const [replaceReg,         setReplaceReg]         = useState<AdminRegistration | null>(null);
  const [paymentOf,          setPaymentOf]          = useState<{ reg: AdminRegistration; player: PaymentPlayer } | null>(null);
  const [payPairOf,          setPayPairOf]          = useState<AdminRegistration | null>(null);
  const [confirmCancel,      setConfirmCancel]      = useState<{ ids: string[]; name: string } | null>(null);
  const [confirmBulk,        setConfirmBulk]        = useState<{ ids: string[]; status: string; count: number } | null>(null);
  // Categoría llena o con cola: el aviso del back y el cambio a repetir con force
  const [forcePrompt,        setForcePrompt]        = useState<{ ids: string[]; status: string; message: string } | null>(null);
  const [resultMatch,        setResultMatch]        = useState<any | null>(null);
  const [resultCorrection,   setResultCorrection]   = useState(false);
  const [savingResultId,     setSavingResultId]     = useState<string | null>(null);
  // «Confirma para…» del back (torneo no En curso, siguiente ronda ya jugada):
  // se pregunta en un diálogo del panel, no con el confirm() del navegador
  const [forceResultAsk, setForceResultAsk] = useState<{ message: string; retry: () => void } | null>(null);
  const [showStandingsCatId,  setShowStandingsCatId]  = useState<string | null>(null);
  const [showRoundFmtCatId,   setShowRoundFmtCatId]   = useState<string | null>(null);
  const [editRoundFormats,    setEditRoundFormats]     = useState<Record<string, string>>({});
  const [manualMode,          setManualMode]           = useState(true); // Bloque 3: editor de grupos siempre visible
  const [manualNumGroups,     setManualNumGroups]      = useState(4);
  const [manualGroupEdits,    setManualGroupEdits]     = useState<Record<string, { userId: string; partnerId: string | null }[]>>({});
  const [groupEditMode,       setGroupEditMode]       = useState(false);
  // 409 GROUPS_LOCKED (o «Regenerar todo» con el cuadro publicado): se
  // ofrece ocultar el cuadro o forzar ESA petición una vez
  const lockedPrompt = useGroupsLockedPrompt();
  // «Regenerar todo» forzado desde ese diálogo (solo esa vez)
  const [regenForceLocked,    setRegenForceLocked]    = useState(false);
  const [editPrizesCatId,     setEditPrizesCatId]     = useState<string | null>(null);
  const [prizesForm,          setPrizesForm]           = useState<{ prizeChampion: string; prizeRunnerUp: string; prizeConsolation: string; hasConsolation: boolean }>({ prizeChampion: "", prizeRunnerUp: "", prizeConsolation: "", hasConsolation: false });
  const [editCatId,           setEditCatId]            = useState<string | null>(null);
  const [editCatForm,         setEditCatForm]          = useState<{ totalSpots: number; price: number; scoringFormat: ScoringFormat }>({ totalSpots: 0, price: 0, scoringFormat: DEFAULT_SCORING_FORMAT });
  const [addCatOpen,          setAddCatOpen]           = useState(false);
  const [addCatForm,          setAddCatForm]           = useState<{ gender: CategoryGender; level: CategoryLevel; totalSpots: number; price: number; scoringFormat: ScoringFormat }>({ gender: "M", level: "3a", totalSpots: 16, price: 25, scoringFormat: DEFAULT_SCORING_FORMAT });
  const [deleteCatId,         setDeleteCatId]          = useState<string | null>(null);
  // Borrar una categoría con inscripciones o partidos: lo que dice el back que se borra con ella
  const [cascadeCat,          setCascadeCat]           = useState<{ catId: string; message: string } | null>(null);
  const [validatingCatId,    setValidatingCatId]    = useState<string | null>(null);
  const [conflictsByCat,     setConflictsByCat]     = useState<Record<string, ScheduleConflict[]>>({});
  const [showConflictsCatId, setShowConflictsCatId] = useState<string | null>(null);
  // Bloque 5: dialog de reestructuración de grupos
  const [restructureOpen, setRestructureOpen] = useState(false);
  const [restructureNumGroups, setRestructureNumGroups] = useState<number>(3);
  const [restructureConfirm, setRestructureConfirm] = useState("");

  // ── Queries ──────────────────────────────────────────────────────────────
  const {
    data: tournament, isLoading, isError: isErrorTournament, refetch: refetchTournament,
  } = useQuery({
    queryKey: ["tournament", id],
    queryFn:  () => adminService.tournaments.adminDetail(id),
  });

  // Torneo y liga comparten esta ficha: el tipo lo da el propio torneo y la
  // ruta lo sigue (una liga abierta por /torneos/:id pasa a /ligas/:id)
  const pathname = usePathname();
  const league   = tournament?.kind === "LEAGUE";
  // Sin permiso de escritura (rol del club con «torneos», «resultados» o «caja»
  // solo en lectura) no salen los botones que cambian algo: cada acción, con el
  // área que le pide su endpoint (meter y corregir resultados, «results»;
  // cobrar, «cash» o «tournaments»; el resto del torneo, «tournaments»). El back
  // es quien manda de verdad; esto evita ofrecer lo que dará 403
  const canEdit    = access.can("tournaments", "write");
  const canResults = access.can("results", "write");
  const canCash    = REGISTRATION_PAYMENT_AREAS.some((area) => access.can(area, "write"));
  const base     = tournamentsBase(tournament?.kind);
  const word     = kindWord(tournament?.kind);
  useEffect(() => {
    if (!tournament) return;
    // Una rueda tiene su propia ficha (/ruedas/:id): un enlace que la abre por
    // aquí (el calendario, un aviso) pasa a ella
    const own      = tournamentsBase(tournament.kind);
    const expected = `${own}/${id}`;
    const other    = (["/torneos", "/ligas"] as const).filter((b) => b !== own).map((b) => `${b}/${id}`)
      .find((o) => pathname === o || pathname.startsWith(`${o}/`));
    if (other) {
      // Una rueda no tiene más rutas que su ficha (no hay /ruedas/:id/editar: se edita en Ajustes):
      // lo que siga a su id no se conserva. Una liga y un torneo sí, que su «editar» existe en los dos
      router.replace(own === "/ruedas" ? expected : pathname.replace(other, expected));
    }
  }, [tournament, pathname, id, router]);

  // Auto-seleccionar categoría si el torneo tiene solo una (UX: evita
  // un click innecesario al admin)
  useEffect(() => {
    if (!bracketCatId && tournament && tournament.categories.length === 1) {
      setBracketCatId(tournament.categories[0].id);
    }
  }, [tournament, bracketCatId]);

  const {
    data: registrations = [], isLoading: loadingRegs, isError: isErrorRegs, refetch: refetchRegs,
  } = useQuery({
    queryKey:  registrationsQK.list(id),
    queryFn:   () => adminService.registrations.list(id),
    // También con «Crear partido» abierto: desde un hueco de Horarios no
    // había parejas que elegir si no se había pasado antes por Inscripciones
    enabled:   tab === "inscripciones" || (tab === "cuadro" && manualMode) || !!createMatchCatId,
    staleTime: 60_000,
  });

  const {
    data: matches = [], isLoading: loadingMatches, isError: isErrorMatches, refetch: refetchMatches,
  } = useQuery({
    queryKey: ["matches", id],
    queryFn:  () => adminService.matches.list(id),
    enabled:  tab === "horarios",
  });

  const {
    data: bracketMatches = [],
  } = useQuery({
    queryKey: ["bracket", id],
    queryFn:  () => adminService.matches.list(id),
  });

  // Grupos bloqueados con el cuadro publicado (horario publicado y con
  // partidos). «Forzar» vale para esa categoría y esa publicación, y se pierde
  // al cambiar de categoría en el cuadro (use-forced-groups-lock.ts)
  const publishedAtOf = (catId: string) =>
    tournament?.categories.find((c) => c.id === catId)?.schedulePublishedAt ?? null;
  const forcedLock = useForcedGroupsLock(publishedAtOf, `${bracketCatId}|${cuadroCatId}`);
  const lockOpts = (catId: string) => ({ forceLocked: forcedLock.isForced(catId) });
  const isPublishedDraw = (catId: string) =>
    !!publishedAtOf(catId) && bracketMatches.some((m: any) => m.categoryId === catId);
  /** Bloqueada y sin forzar: los cambios de grupos se deshabilitan. */
  const groupsLocked = (catId: string) => isPublishedDraw(catId) && !forcedLock.isForced(catId);
  /** Lo que mandan las peticiones de grupos: forzado solo esa vez, o el del aviso. */
  const lockFor = (catId: string, forceLocked?: boolean) =>
    forceLocked ? { forceLocked: true } : lockOpts(catId);

  const {
    data: tournamentStatus, isLoading: loadingStatus, refetch: refetchStatus,
  } = useQuery({
    queryKey: ["tournament-status", id],
    queryFn:  () => adminService.tournaments.status(id),
    enabled:  tab === "mas" && masView === "estado",
    staleTime: 30_000,
  });

  const { data: auditLog = [], isLoading: loadingAudit } = useQuery({
    queryKey: ["tournament-audit", id],
    queryFn:  () => adminService.tournaments.auditLog(id, 150),
    enabled:  tab === "mas" && masView === "historial",
    staleTime: 60_000,
  });

  // Standings — carga todas las categorías que hayan pasado por grupos
  const { data: allStandings = {} } = useQuery({
    queryKey: ["standings", id],
    queryFn:  async () => {
      if (!tournament) return {};
      // Todas las categorías (en cualquier fase) pueden tener grupos
      const results = await Promise.all(
        tournament.categories.map((c) =>
          adminService.tournaments.groups(id, c.id)
            .then((data) => ({ catId: c.id, data }))
            .catch(() => ({ catId: c.id, data: [] }))
        )
      );
      return Object.fromEntries(results.map(({ catId, data }) => [catId, data]));
    },
    enabled: !!tournament,
  });

  // ── Mutations ─────────────────────────────────────────────────────────────
  const bulkStatus = useMutation({
    mutationFn: ({ ids, status, force }: { ids: string[]; status: string; force?: boolean }) =>
      adminService.registrations.bulkStatus(ids, status, force),
    onSuccess: (res: any, { ids }) => {
      invalidateRegistrations(qc, id);
      setSelectedKeys(new Set());
      setUpdatingIds(new Set());
      const updated = res?.count ?? res?.updated ?? ids.length;
      toast.success(`${updated} inscripción(es) actualizadas`);
      // Cancelar con el sorteo hecho deja partidos sin jugar
      const left = leftMatchesNotice(res?.leftMatches);
      if (left) toast.warning(left, { duration: 20_000 });
    },
    onError: (err: Error, vars) => {
      setUpdatingIds(new Set());
      // Llena o con cola: se pregunta antes de pasarla por encima (como el alta manual)
      if (needsForce(err) && !vars.force) {
        setForcePrompt({ ids: vars.ids, status: vars.status, message: err.message });
        return;
      }
      toast.error(err.message);
    },
  });

  const duplicate = useMutation({
    mutationFn: () => adminService.tournaments.duplicate(id),
    onSuccess:  (t) => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(league ? "Liga duplicada" : "Torneo duplicado");
      router.push(`${base}/${t.id}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Borrar es lógico: AMT lo puede deshacer (aquí mismo o desde Torneos →
  // Eliminados); un club no, se lo pide a AMT (D12)
  const canRestore = role === "admin";
  const restoreTournament = useRestoreTournament();

  const deleteTournament = useMutation({
    mutationFn: (force?: boolean) => adminService.tournaments.delete(id, force),
    onSuccess:  () => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(league ? "Liga eliminada" : "Torneo eliminado", canRestore
        ? { action: { label: "Deshacer", onClick: () => restoreTournament.mutate(id) }, duration: 10_000 }
        : undefined);
      router.push(base);
    },
    onError: (err: Error, force) => {
      const msg: string = err?.message ?? "";
      // Con cobros no se borra, ni forzándolo: se dice qué hacer, sin «¿Eliminarlo de todas formas?»
      if (isDeleteBlockedByPayments(err)) {
        setShowDeleteModal(false);
        setDeleteBlocked(msg);
        return;
      }
      // "Confirma para…" → torneo en curso/finalizado o con inscripciones (soft-delete, recuperable).
      if (!force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Eliminarlo de todas formas?`)) {
        deleteTournament.mutate(true);
        return;
      }
      toast.error(msg || "No se pudo eliminar el torneo");
    },
  });

  /** Vuelve a cargar el torneo y sus partidos, sin cambiar de pestaña. */
  const refreshBracket = () => {
    qc.invalidateQueries({ queryKey: ["tournament", id] });
    qc.invalidateQueries({ queryKey: ["matches", id] });
    qc.invalidateQueries({ queryKey: ["bracket", id] });
    qc.invalidateQueries({ queryKey: ["standings", id] });
    refetchTournament();
  };

  const invalidateBracket = () => {
    refreshBracket();
    setTab("cuadro");
  };

  const generateBracket = useMutation({
    mutationFn: (customGroups?: string[][]) =>
      adminService.tournaments.generateBracket(id, bracketCatId, customGroups, bracketFormat || undefined),
    onSuccess:  (res: any) => {
      if (res?.scheduleWarning) {
        toast.success("Cuadro generado correctamente");
        toast.warning(res.scheduleWarning, { duration: 6000 });
      } else if (res?.scheduled) {
        toast.success("Cuadro generado y horarios programados automáticamente");
      } else {
        toast.success("Cuadro generado correctamente");
      }
      setBracketPreview(null);
      setBracketCatId("");
      setBracketFormat("");
      invalidateBracket();
    },
    onError: (err: Error) => { toast.error(err.message); setBracketPreview(null); },
  });

  const regenerateBracket = useMutation({
    mutationFn: ({ categoryId, forceLocked }: { categoryId: string; forceLocked?: boolean }) =>
      adminService.tournaments.regenerateBracket(id, categoryId, undefined, undefined, lockFor(categoryId, forceLocked)),
    onSuccess:  () => {
      toast.success("Cuadro regenerado correctamente");
      setRegenCatId(null);
      setRegenForceLocked(false);
      invalidateBracket();
    },
    onError: (err: Error, vars) => {
      setRegenCatId(null);
      setRegenForceLocked(false);
      if (
        !vars.forceLocked &&
        lockedPrompt.onError(err, vars.categoryId, () => regenerateBracket.mutate({ ...vars, forceLocked: true }))
      )
        return;
      toast.error(err.message);
    },
  });

  const regenerateElimination = useMutation({
    mutationFn: ({ categoryId, force }: { categoryId: string; force?: boolean }) =>
      adminService.tournaments.regenerateElimination(id, categoryId, force ? { force: true } : undefined),
    onSuccess:  () => {
      toast.success("Eliminatorias regeneradas correctamente");
      setRegenElimCatId(null);
      invalidateBracket();
    },
    onError: (err: Error, variables) => {
      const msg: string = err?.message ?? "";
      if (!variables.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        regenerateElimination.mutate({ ...variables, force: true });
        return;
      }
      toast.error(msg || "Error al regenerar"); setRegenElimCatId(null);
    },
  });

  const saveResult = async (
    sets1: number[],
    sets2: number[],
    opts?: { walkover?: boolean; walkoverWinnerTeam?: 1 | 2 },
    force = false,
  ) => {
    if (!resultMatch) return;
    setSavingResultId(resultMatch.id);
    try {
      const saved = await adminService.matches.setResult(
        resultMatch.id,
        sets1,
        sets2,
        opts?.walkover,
        opts?.walkoverWinnerTeam,
        force,
      );
      toast.success(
        saved.spaRecalcScheduled
          ? "Resultado corregido. El SPA se actualizará esta noche."
          : opts?.walkover ? "Walkover registrado" : "Resultado guardado",
      );
      setResultMatch(null);
      setResultCorrection(false);
      qc.invalidateQueries({ queryKey: ["matches", id] });
      qc.invalidateQueries({ queryKey: ["bracket", id] });
      qc.invalidateQueries({ queryKey: ["standings", id] });
      qc.invalidateQueries({ queryKey: ["tournament", id] });
    } catch (err: any) {
      // El backend usa la convención "Confirma para…" en los errores que el admin
      // (dueño del torneo) puede forzar bajo su riesgo: torneo no ONGOING, o corregir
      // un resultado cuya siguiente ronda ya se jugó. Ofrecemos forzar y reintentar.
      const msg: string = err?.message ?? "";
      if (!force && /Confirma para/i.test(msg)) {
        setForceResultAsk({ message: msg, retry: () => void saveResult(sets1, sets2, opts, true) });
        return;
      }
      toast.error(msg || "Error al guardar resultado");
    } finally {
      setSavingResultId(null);
    }
  };

  const handlePreviewBracket = async () => {
    if (!bracketCatId) return;
    setLoadingPreview(true);
    try {
      const preview = await adminService.tournaments.previewBracket(id, bracketCatId, bracketFormat || undefined) as any;
      setBracketPreview({ groups: preview.groups, totalMatches: preview.totalMatches, isGroups: preview.isGroups });
    } catch (err: any) {
      toast.error(err.message ?? "Error al generar la previsualización");
    } finally {
      setLoadingPreview(false);
    }
  };

  const [scheduleWarnings, setScheduleWarnings] = useState<{ pair: string; phase: string; category: string }[]>([]);

  const autoSchedule = useMutation({
    mutationFn: (force?: boolean) => adminService.tournaments.autoSchedule(id, force),
    onSuccess:  (res) => {
      const unscheduled = res.unscheduledPlayers ?? [];
      setScheduleWarnings(unscheduled);
      if (unscheduled.length > 0) {
        toast.warning(`${res.count} partidos programados. ${unscheduled.length} partido(s) sin hueco — ver aviso en el calendario.`);
      } else {
        toast.success(`Se han asignado horarios a ${res.count} partidos`);
      }
      qc.invalidateQueries({ queryKey: ["matches", id] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handlePairStatus = (pair: PairReg, status: string) => {
    if (status === "CANCELLED") {
      setConfirmCancel({ ids: pair.ids, name: pair.primary.user.name });
      return;
    }
    setUpdatingIds(new Set(pair.ids));
    bulkStatus.mutate({ ids: pair.ids, status });
  };

  const moveCategory = useMutation({
    mutationFn: ({ registrationId, newCategoryId }: { registrationId: string; newCategoryId: string }) =>
      adminService.registrations.moveCategory(registrationId, newCategoryId),
    onSuccess: () => {
      invalidateRegistrations(qc, id);
      toast.success("Inscripción movida a la nueva categoría");
      setMovePair(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveRoundFormats = useMutation({
    mutationFn: ({ catId, formats }: { catId: string; formats: Record<string, string> | null }) =>
      adminService.categories.updateRoundFormats(id, catId, formats),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Formatos de puntuación guardados");
      setShowRoundFmtCatId(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const initManualBracket = useMutation({
    mutationFn: ({ catId, numGroups }: { catId: string; numGroups?: number }) =>
      adminService.tournaments.initBracketManual(id, catId, numGroups),
    onSuccess: () => {
      toast.success("Grupos creados. Asigna las parejas a cada grupo.");
      qc.invalidateQueries({ queryKey: ["standings", id] });
      setManualGroupEdits({});
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Mejora QA #3 — reparto GLOBAL de grupos (modo edición, atómico)
  const saveAllGroups = useMutation({
    mutationFn: ({ catId, groups, force, forceLocked }: { catId: string; groups: { groupId: string; members: { userId: string; partnerId?: string | null }[] }[]; force?: boolean; forceLocked?: boolean }) =>
      adminService.tournaments.updateAllGroupMembers(id, catId, groups, force, lockFor(catId, forceLocked)),
    onSuccess: () => {
      toast.success("Reparto de grupos guardado");
      setManualGroupEdits({});
      setGroupEditMode(false);
      qc.invalidateQueries({ queryKey: ["standings", id] });
      qc.invalidateQueries({ queryKey: ["bracket", id] });
    },
    onError: (err: unknown, variables: { catId: string; groups: { groupId: string; members: { userId: string; partnerId?: string | null }[] }[]; force?: boolean; forceLocked?: boolean }) => {
      if (
        !variables.forceLocked &&
        lockedPrompt.onError(err, variables.catId, () => saveAllGroups.mutate({ ...variables, forceLocked: true }))
      )
        return;
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? (err as Error)?.message ?? "No se pudo guardar el reparto";
      if (!variables.force && /jugad|resultad/i.test(msg)) {
        if (window.confirm(`${msg}\n\n¿Continuar y regenerar los partidos afectados?`)) {
          saveAllGroups.mutate({ ...variables, force: true });
        }
        return;
      }
      toast.error(msg);
    },
  });

  // Bloque 4 — swap parejas en bracket elim
  const swapMatchPairMut = useMutation({
    mutationFn: ({ matchAId, matchBId, force }: { matchAId: string; matchBId: string; force?: boolean }) =>
      adminService.tournaments.swapMatchPair(matchAId, matchBId, force),
    onSuccess: () => {
      toast.success("Parejas intercambiadas");
      setSwapSourceMatchId(null);
      qc.invalidateQueries({ queryKey: ["bracket", id] });
      qc.invalidateQueries({ queryKey: ["matches", id] });
    },
    onError: (err: unknown, variables) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ?? "Error al hacer swap";
      if (!variables.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        swapMatchPairMut.mutate({ ...variables, force: true });
        return;
      }
      toast.error(msg);
    },
  });

  // Mini-Bloque 5: añadir/borrar grupos individuales
  const addEmptyGroupMut = useMutation({
    mutationFn: ({ catId, forceLocked }: { catId: string; forceLocked?: boolean }) =>
      adminService.tournaments.addEmptyGroup(id, catId, lockFor(catId, forceLocked)),
    onSuccess: () => {
      toast.success("Grupo vacío añadido");
      qc.invalidateQueries({ queryKey: ["standings", id] });
    },
    onError: (err: Error, vars) => {
      if (
        !vars.forceLocked &&
        lockedPrompt.onError(err, vars.catId, () => addEmptyGroupMut.mutate({ ...vars, forceLocked: true }))
      )
        return;
      toast.error(err.message);
    },
  });

  const renameGroupMut = useMutation({
    mutationFn: ({ catId, groupId, name }: { catId: string; groupId: string; name: string }) =>
      adminService.tournaments.renameGroup(id, catId, groupId, name),
    onSuccess: () => {
      toast.success("Grupo renombrado");
      qc.invalidateQueries({ queryKey: ["standings", id] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteGroupMut = useMutation({
    mutationFn: ({ catId, groupId, force, forceLocked }: { catId: string; groupId: string; force?: boolean; forceLocked?: boolean }) =>
      adminService.tournaments.deleteGroup(id, catId, groupId, force, lockFor(catId, forceLocked)),
    onSuccess: (_data, variables) => {
      toast.success("Grupo borrado");
      qc.invalidateQueries({ queryKey: ["standings", id] });
      qc.invalidateQueries({ queryKey: ["bracket", id] });
      setManualGroupEdits((prev) => {
        const next = { ...prev };
        delete next[variables.groupId];
        return next;
      });
    },
    onError: (err: Error, variables) => {
      if (
        !variables.forceLocked &&
        lockedPrompt.onError(err, variables.catId, () => deleteGroupMut.mutate({ ...variables, forceLocked: true }))
      )
        return;
      const msg: string = err?.message ?? "";
      if (!variables.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        deleteGroupMut.mutate({ ...variables, force: true });
        return;
      }
      toast.error(msg || "Error al borrar el grupo");
    },
  });

  // Bloque 5 completo: reestructurar grupos (cambiar nº y redistribuir)
  const restructureGroupsMut = useMutation({
    mutationFn: ({
      catId,
      numGroups,
      force,
      forceLocked,
    }: {
      catId: string;
      numGroups: number;
      force: boolean;
      forceLocked?: boolean;
    }) =>
      adminService.tournaments.restructureGroups(id, catId, {
        numGroups,
        force,
        ...lockFor(catId, forceLocked),
      }),
    onSuccess: (data) => {
      // H3 — feedback detallado sobre preservación de horarios
      const baseMsg = `Grupos reestructurados: ${data.fromNumGroups} → ${data.toNumGroups} (${data.matchesCreated} partidos)`;
      const slotsLine = (data.slotsPreserved ?? 0) > 0
        ? ` · ${data.slotsPreserved} horarios preservados`
        : "";
      toast.success(baseMsg + slotsLine);

      // Aviso secundario si quedaron matches sin hora
      if ((data.slotsNeeded ?? 0) > 0) {
        if (data.autoScheduled) {
          toast.success(`${data.slotsNeeded} partidos nuevos programados automáticamente`);
        } else if (data.scheduleWarning) {
          toast(data.scheduleWarning, { icon: "⚠️" });
        }
      }
      qc.invalidateQueries({ queryKey: ["standings", id] });
      qc.invalidateQueries({ queryKey: ["bracket", id] });
      qc.invalidateQueries({ queryKey: ["matches", id] });
      setManualGroupEdits({});
    },
    onError: (err: Error, variables) => {
      if (
        !variables.forceLocked &&
        lockedPrompt.onError(err, variables.catId, () =>
          restructureGroupsMut.mutate({ ...variables, forceLocked: true }, { onSuccess: () => setRestructureOpen(false) }),
        )
      )
        return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        err?.message ?? "Error al reestructurar grupos";
      toast.error(msg);
    },
  });

  const updatePrizesMut = useMutation({
    mutationFn: ({ catId, prizes }: { catId: string; prizes: typeof prizesForm }) =>
      adminService.categories.updatePrizes(id, catId, prizes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Premios actualizados");
      setEditPrizesCatId(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateCatMut = useMutation({
    mutationFn: ({ catId, data }: { catId: string; data: { totalSpots: number; price: number; scoringFormat?: ScoringFormat; force?: boolean } }) =>
      adminService.categories.update(id, catId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Categoría actualizada");
      setEditCatId(null);
    },
    onError: (err: Error, variables) => {
      // Convención "Confirma para…": el admin puede forzar (p.ej. reducir plazas
      // por debajo de las parejas confirmadas → sobrecupo) bajo su propio riesgo.
      const msg: string = err?.message ?? "";
      if (!variables.data.force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Continuar de todas formas?`)) {
        updateCatMut.mutate({ catId: variables.catId, data: { ...variables.data, force: true } });
        return;
      }
      toast.error(msg || "Error al actualizar la categoría");
    },
  });

  const addCatMut = useMutation({
    mutationFn: (data: typeof addCatForm) =>
      adminService.categories.add(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Categoría añadida");
      setAddCatOpen(false);
      setAddCatForm({ gender: "M", level: "3a", totalSpots: 16, price: 25, scoringFormat: DEFAULT_SCORING_FORMAT });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteCatMut = useMutation({
    mutationFn: ({ catId, force }: { catId: string; force?: boolean }) => adminService.categories.remove(id, catId, force),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      qc.invalidateQueries({ queryKey: ["matches", id] });
      qc.invalidateQueries({ queryKey: ["standings", id] });
      toast.success("Categoría eliminada");
      setDeleteCatId(null);
      setCascadeCat(null);
    },
    onError: (err: Error, variables) => {
      const msg: string = err?.message ?? "";
      // Con cobros no se borra, ni forzándola: se dice qué hacer, sin «Borrar todo»
      if (isDeleteBlockedByPayments(err)) {
        setDeleteCatId(null);
        setCascadeCat(null);
        setDeleteBlocked(msg);
        return;
      }
      // "Confirma para…" → la categoría tiene inscripciones/partidos: se
      // pregunta en el panel qué se borra con ella (antes, un confirm del
      // navegador detrás de un modal que decía que no se podía)
      if (!variables.force && /Confirma para/i.test(msg)) {
        setDeleteCatId(null);
        setCascadeCat({ catId: variables.catId, message: msg });
        return;
      }
      toast.error(msg || "No se pudo eliminar la categoría");
    },
  });

  // ── Derived state ─────────────────────────────────────────────────────────
  const pairs = useMemo(() => groupByPair(registrations), [registrations]);

  const filteredPairs = useMemo(() =>
    pairs
      .filter((p) => regFilter === "all" || (regFilter === "UNPAID" ? isUnpaidPair(p) : p.status === regFilter))
      .filter((p) => regCatFilter === "all" || p.primary.categoryId === regCatFilter)
      .filter((p) => {
        if (!regSearch.trim()) return true;
        const q = regSearch.toLowerCase();
        return p.primary.user.name.toLowerCase().includes(q) ||
               (p.primary.partner?.name ?? "").toLowerCase().includes(q);
      }),
  [pairs, regFilter, regCatFilter, regSearch]);

  const totalPages = Math.ceil(filteredPairs.length / PAGE_SIZE);
  const pagedPairs = filteredPairs.slice(regPage * PAGE_SIZE, (regPage + 1) * PAGE_SIZE);

  const regCounts = useMemo(() => ({
    all:       pairs.length,
    confirmed: pairs.filter((p) => p.status === "CONFIRMED").length,
    pending:   pairs.filter((p) => p.status === "PENDING").length,
    waitlist:  pairs.filter((p) => p.status === "WAITLIST").length,
    unpaid:    pairs.filter(isUnpaidPair).length,
  }), [pairs]);

  const allPageSelected = pagedPairs.length > 0 && pagedPairs.every((p) => selectedKeys.has(p.pairKey));

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pagedPairs.forEach((p) => next.delete(p.pairKey));
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pagedPairs.forEach((p) => next.add(p.pairKey));
        return next;
      });
    }
  };

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  };

  const handleBulkAction = (status: string) => {
    const allIds = pairs.filter((p) => selectedKeys.has(p.pairKey)).flatMap((p) => p.ids);
    if (allIds.length === 0) return;
    setConfirmBulk({ ids: allIds, status, count: selectedKeys.size });
  };

  // Reset page when filter/search changes
  const handleFilterChange = (f: RegFilter) => {
    setRegFilter(f);
    setRegPage(0);
    setSelectedKeys(new Set());
  };
  const handleSearchChange = (v: string) => {
    setRegSearch(v);
    setRegPage(0);
    setSelectedKeys(new Set());
  };

  // ── Loading / error states ────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title={pathname.startsWith("/ligas") ? "Liga" : "Torneo"} />
        <div className="flex-1 p-6 space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-16 rounded-lg bg-card animate-pulse border border-border" />
          ))}
        </div>
      </div>
    );
  }

  if (isErrorTournament || !tournament) {
    return (
      <div className="flex flex-col min-h-full">
        <Header title={pathname.startsWith("/ligas") ? "Liga" : "Torneo"} />
        <ErrorState
          message={pathname.startsWith("/ligas") ? "No se pudo cargar la liga." : "No se pudo cargar el torneo."}
          onRetry={refetchTournament}
        />
      </div>
    );
  }

  const totalSpots      = tournament.categories.reduce((s, c) => s + c.totalSpots, 0);
  // Las que ocupan plaza (pendientes y confirmadas); la espera va aparte
  const totalRegistered = tournament.categories.reduce((s, c) => s + c.occupiedCount, 0);
  const totalWaitlist   = tournament.categories.reduce((s, c) => s + c.waitlistCount, 0);
  const fillPct         = totalSpots > 0 ? Math.round((totalRegistered / totalSpots) * 100) : 0;
  const tierDisplay     = resolveTier(tournament.spaTier, tournament.tier);

  const catOptions = [
    { value: "", label: "Seleccionar categoría..." },
    ...tournament.categories.map((cat) => ({
      value: cat.id,
      label: categoryLabel(cat),
    })),
  ];

  return (
    <>
    <div className="flex flex-col min-h-full">
      <Header title={tournament.name} />

      <div className="flex-1 p-6 space-y-5 max-[1024px]:p-4 max-[1024px]:space-y-3">

        {/* Breadcrumb (en tablet sobra: el título y el menú ya dicen dónde estás) */}
        <div className="flex items-center gap-2 text-sm max-[1024px]:hidden text-muted-foreground">
          <Link href={base} className="hover:text-foreground transition-colors flex items-center gap-1">
            <ChevronLeft size={14} /> {league ? "Ligas" : "Torneos"}
          </Link>
          <span>/</span>
          <span className="text-foreground">{tournament.name}</span>
        </div>

        {/* Tournament header card */}
        <div className="bg-card border border-border rounded-lg p-4 sm:p-5 max-[1024px]:p-3">
          <div className="flex flex-col gap-4 max-[1024px]:gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2 max-[1024px]:space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading text-xl text-foreground">{tournament.name}</h2>
                {league && (
                  <span className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border text-[#D4AF37] bg-[#D4AF37]/10 border-[#D4AF37]/40">
                    LIGA
                  </span>
                )}
                <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${TOURNAMENT_STATUS_COLOR[tournament.status as TournamentStatus]}`}>
                  {TOURNAMENT_STATUS_LABEL[tournament.status as TournamentStatus]}
                </span>
                {tierDisplay && (
                  <span
                    className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border"
                    style={{ color: tierDisplay.color, backgroundColor: tierDisplay.color + "22", borderColor: tierDisplay.color + "55" }}
                  >
                    {tierDisplay.label.toUpperCase()}
                  </span>
                )}
                {tournament.registrationDeadline && (() => {
                  const closed = new Date() > new Date(tournament.registrationDeadline);
                  const label  = formatInTimeZone(tournament.registrationDeadline, tournamentTimeZone(tournament), {
                    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                  });
                  return (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                      closed
                        ? "text-destructive bg-destructive/10 border-destructive/30"
                        : "text-yellow-400 bg-yellow-400/10 border-yellow-400/30"
                    }`}>
                      <Lock size={9} />
                      {closed ? `Insc. cerradas · ${label}` : `Cierre · ${label}`}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm text-muted-foreground flex-wrap">
                <span className="flex items-center gap-1.5">
                  <Calendar size={14} className="text-[#D4AF37]" />
                  {formatDateRange(tournament.startDate, tournament.endDate)}
                </span>
                {league && tournament.groupsEndDate && (
                  <span className="flex items-center gap-1.5">
                    Grupos hasta el {formatDayKey(dateOnlyKey(tournament.groupsEndDate), { day: "numeric", month: "short" })}
                  </span>
                )}
                <span className="flex items-center gap-1.5 min-w-0">
                  <MapPin size={14} className="text-[#D4AF37] shrink-0" />
                  <span className="truncate">{tournament.club?.name ?? ""}</span>
                </span>
                {tournament.prize && (
                  <span className="flex items-center gap-1.5">
                    <Trophy size={14} className="text-[#D4AF37]" />
                    {tournament.prize}
                  </span>
                )}
              </div>
            </div>

            {/* Action group — sm: inline / mobile: full-width row */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
              {canEdit && (
                <>
                  <button
                    onClick={() => duplicate.mutate()}
                    disabled={duplicate.isPending}
                    title={`Duplicar ${word}`}
                    aria-label={`Duplicar ${word}`}
                    className="p-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-50 transition-colors"
                  >
                    {duplicate.isPending ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />}
                  </button>
                  <button
                    onClick={() => setShowDeleteModal(true)}
                    title={`Eliminar ${word}`}
                    aria-label={`Eliminar ${word}`}
                    className="p-2 rounded-md border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/5 transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              )}
              <PublicViewerActions
                tournamentId={id}
                isDraft={tournament.status === "DRAFT"}
                onShare={() => setShowShare(true)}
              />
              {canEdit && (
                <Link
                  href={`${base}/${id}/editar`}
                  aria-label={`Editar ${word}`}
                  className="flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-md border border-border text-sm text-foreground hover:bg-secondary transition-colors ml-auto sm:ml-0"
                >
                  <Pencil size={14} className="sm:hidden" />
                  <span className="hidden sm:inline">Editar</span>
                </Link>
              )}
            </div>
          </div>

          {/* Quick stats */}
          <div className="mt-4 pt-4 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-4 max-[1024px]:mt-2 max-[1024px]:pt-2 max-[1024px]:gap-2 max-[1024px]:[&_p.font-heading]:text-lg max-[1024px]:[&_p.font-heading]:leading-tight max-[1024px]:[&_.h-1]:hidden">
            <div className="text-center">
              <p className="text-2xl font-heading text-[#D4AF37]">{totalRegistered}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Parejas inscritas</p>
              {totalWaitlist > 0 && (
                <p className="text-[10px] text-blue-400 mt-0.5">+{totalWaitlist} en espera</p>
              )}
            </div>
            <div className="text-center">
              <p className="text-2xl font-heading text-foreground">{totalSpots}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Plazas (parejas)</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-heading text-foreground">{tournament.categories.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Categorías</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-heading text-foreground">{fillPct}%</p>
              <p className="text-xs text-muted-foreground mt-0.5">Ocupación</p>
              <div className="mt-1.5 h-1 bg-secondary rounded-full overflow-hidden">
                <div className="h-full bg-[#D4AF37] rounded-full" style={{ width: `${fillPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="overflow-x-auto no-scrollbar scroll-mask-x border-b border-border">
          <div className="flex items-center gap-0 w-max min-w-full">
            {([
              { key: "resumen",       label: "Resumen"        },
              // En una liga, el sorteo de los grupos; y tras él, las jornadas y la clasificación
              { key: "cuadro",        label: league ? "Grupos" : "Cuadro" },
              ...(league
                ? [
                    { key: "jornadas",      label: "Jornadas"      },
                    { key: "calendario",    label: "Calendario"    },
                    { key: "clasificacion", label: "Clasificación" },
                  ]
                : []),
              { key: "inscripciones", label: `Inscripciones (${pairs.length || registrations.length || "…"})` },
              // Una liga no tiene fecha ni pista por partido: solo la disponibilidad de los jugadores
              { key: "horarios",      label: league ? "Disponibilidad" : "Horarios" },
              { key: "mas",           label: "Más"            },
            ] as { key: Tab; label: string }[]).map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`whitespace-nowrap px-5 py-3 text-sm font-medium border-b-2 transition-colors -mb-px ${
                  tab === key
                    ? "border-[#D4AF37] text-[#D4AF37]"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-navegación de Horarios (Lista / Tablero) */}
        {tab === "horarios" && !league && (
          <div className="flex flex-wrap items-center gap-2 py-3">
            {([
              { key: "lista", label: "Lista / Calendario" },
              { key: "tablero", label: "Tablero por pista" },
              { key: "disponibilidad", label: "Disponibilidad" },
            ] as { key: "lista" | "tablero" | "disponibilidad"; label: string }[]).map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setHorariosView(key)}
                className={`text-xs font-medium rounded-md px-3 py-1.5 border transition-colors ${
                  horariosView === key
                    ? "border-[#D4AF37] text-[#D4AF37] bg-[#D4AF37]/10"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Sub-navegación de Más (Estado / Mensajes / Historial) */}
        {tab === "mas" && (
          <div className="flex flex-wrap items-center gap-2 py-3">
            {([
              { key: "estado", label: "Estado del torneo" },
              { key: "mensajes", label: "Mensajes a inscritos" },
              { key: "historial", label: "Historial" },
            ] as { key: "estado" | "mensajes" | "historial"; label: string }[]).map(({ key, label }) => {
              // Mandar mensajes a los inscritos es cambiar algo: sin permiso, no sale
              if (key === "mensajes" && !canEdit) return null;
              // En borrador no se puede mandar: los jugadores aún no ven el torneo
              const off = key === "mensajes" && tournament?.status === "DRAFT";
              return (
                <button
                  key={key}
                  onClick={() => setMasView(key)}
                  disabled={off}
                  title={off ? DRAFT_MESSAGES_HINT : undefined}
                  className={`text-xs font-medium rounded-md px-3 py-1.5 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    masView === key
                      ? "border-[#D4AF37] text-[#D4AF37] bg-[#D4AF37]/10"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              );
            })}
            {tournament?.status === "DRAFT" && (
              <p className="text-[11px] text-muted-foreground">{DRAFT_MESSAGES_HINT}</p>
            )}
          </div>
        )}

        {/* ── RESUMEN TAB ── */}
        {tab === "resumen" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="lg:col-span-2 empty:hidden">
              <TournamentPreparationChecklist tournamentId={id} base={base} onNavigate={setTab} timeZone={tournamentTimeZone(tournament)} readOnly={!canEdit} />
            </div>
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">Categorías</h3>
                {!addCatOpen && canEdit && (
                  <button
                    onClick={() => setAddCatOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[rgba(212,175,55,0.1)] border border-[rgba(212,175,55,0.3)] text-xs text-[#D4AF37] font-semibold hover:bg-[rgba(212,175,55,0.2)] transition-colors"
                  >
                    <Plus size={12} /> Añadir
                  </button>
                )}
              </div>

              {addCatOpen && (
                <div className="px-4 py-3 border-b border-border bg-[rgba(212,175,55,0.04)] space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#D4AF37]">Nueva categoría</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <select
                      value={addCatForm.gender}
                      onChange={(e) => setAddCatForm((f) => ({ ...f, gender: e.target.value as CategoryGender }))}
                      className="h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    >
                      {CATEGORY_GENDER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <select
                      value={addCatForm.level}
                      onChange={(e) => setAddCatForm((f) => ({ ...f, level: e.target.value as CategoryLevel }))}
                      className="h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    >
                      {LEVELS.map((l) => <option key={l} value={l}>{CATEGORY_LABEL_SHORT[l]}</option>)}
                    </select>
                    <select
                      title="Formato de puntuación base"
                      value={addCatForm.scoringFormat}
                      onChange={(e) => setAddCatForm((f) => ({ ...f, scoringFormat: e.target.value as ScoringFormat }))}
                      className="h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    >
                      {SCORING_FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <input
                      type="number" min={1} step={1} placeholder="Plazas"
                      value={addCatForm.totalSpots}
                      onChange={(e) => setAddCatForm((f) => ({ ...f, totalSpots: Number(e.target.value) }))}
                      className="h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                    <input
                      type="number" min={0} step={1} placeholder="Precio €"
                      value={addCatForm.price}
                      onChange={(e) => setAddCatForm((f) => ({ ...f, price: Number(e.target.value) }))}
                      className="h-8 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={() => setAddCatOpen(false)}
                      className="px-3 py-1 text-xs rounded-md border border-border text-muted-foreground hover:text-foreground"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => {
                        const issue = categoryNumbersIssue(addCatForm);
                        if (issue) { toast.error(issue); return; }
                        addCatMut.mutate(addCatForm);
                      }}
                      disabled={addCatMut.isPending || addCatForm.totalSpots < 1}
                      className="flex items-center gap-1.5 px-3 py-1 text-xs rounded-md bg-[#D4AF37] text-[#0C0C0C] font-semibold hover:bg-[#C9A227] disabled:opacity-50"
                    >
                      {addCatMut.isPending && <Loader2 size={11} className="animate-spin" />} Crear
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border bg-secondary/50">
                    {["Categoría", "Plazas", "Precio", "Inscritas", "Ocupación", ""].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tournament.categories.map((cat) => {
                    const pairSpots = cat.totalSpots;
                    // Ocupan plaza las pendientes y las confirmadas (la espera, aparte)
                    const pairCount = cat.occupiedCount;
                    const pct = pairSpots > 0 ? Math.round((pairCount / pairSpots) * 100) : 0;
                    const isEditing = editCatId === cat.id;
                    return (
                      <tr key={cat.id} className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                        <td className="px-4 py-3 text-sm font-medium text-foreground">
                          {categoryLabel(cat)}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {isEditing ? (
                            <input
                              type="number" min={pairCount} step={1}
                              value={editCatForm.totalSpots}
                              onChange={(e) => setEditCatForm((f) => ({ ...f, totalSpots: Number(e.target.value) }))}
                              className="w-16 h-7 px-2 rounded bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                            />
                          ) : <span className="text-muted-foreground">{pairSpots}</span>}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {isEditing ? (
                            <div className="flex flex-col gap-1">
                              <input
                                type="number" min={0} step={1}
                                value={editCatForm.price}
                                onChange={(e) => setEditCatForm((f) => ({ ...f, price: Number(e.target.value) }))}
                                className="w-16 h-7 px-2 rounded bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                              />
                              <select
                                title="Formato base"
                                value={editCatForm.scoringFormat}
                                onChange={(e) => setEditCatForm((f) => ({ ...f, scoringFormat: e.target.value as ScoringFormat }))}
                                className="h-7 px-1 rounded bg-secondary border border-border text-[11px] text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                              >
                                {SCORING_FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                              </select>
                            </div>
                          ) : <span className="text-muted-foreground">{cat.price ?? 0}€</span>}
                        </td>
                        <td className="px-4 py-3 text-sm text-foreground">
                          {pairCount}
                          {cat.waitlistCount > 0 && (
                            <span className="block text-[10px] text-blue-400">+{cat.waitlistCount} en espera</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 min-w-[60px] h-1.5 bg-secondary rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pct >= 90 ? "bg-destructive" : "bg-[#D4AF37]"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground w-8 text-right">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            {isEditing ? (
                              <>
                                <button
                                  onClick={() => {
                                    const issue = categoryNumbersIssue(editCatForm);
                                    if (issue) { toast.error(issue); return; }
                                    updateCatMut.mutate({ catId: cat.id, data: editCatForm });
                                  }}
                                  disabled={updateCatMut.isPending}
                                  className="p-1.5 rounded hover:bg-[rgba(212,175,55,0.15)] text-[#D4AF37] disabled:opacity-50"
                                  title="Guardar"
                                >
                                  {updateCatMut.isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                </button>
                                <button
                                  onClick={() => setEditCatId(null)}
                                  className="p-1.5 rounded hover:bg-secondary text-muted-foreground"
                                  title="Cancelar"
                                >
                                  <X size={12} />
                                </button>
                              </>
                            ) : canEdit ? (
                              <>
                                <button
                                  onClick={() => {
                                    setEditCatId(cat.id);
                                    setEditCatForm({ totalSpots: cat.totalSpots, price: cat.price ?? 0, scoringFormat: cat.scoringFormat ?? DEFAULT_SCORING_FORMAT });
                                  }}
                                  className="p-2 sm:p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground"
                                  title="Editar plazas y precio"
                                  aria-label="Editar categoría"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  onClick={() => setDeleteCatId(cat.id)}
                                  disabled={cat.confirmedCount > 0}
                                  className="p-2 sm:p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive disabled:opacity-30 disabled:cursor-not-allowed"
                                  title={cat.confirmedCount > 0 ? "No se puede eliminar: hay parejas confirmadas" : "Eliminar categoría"}
                                  aria-label="Eliminar categoría"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-5">
              <h3 className="text-sm font-semibold text-foreground mb-4">Fase actual por categoría</h3>
              <div className="space-y-2">
                {tournament.categories.map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-secondary/40">
                    <span className="text-xs text-muted-foreground truncate">
                      {categoryLabel(cat)}
                    </span>
                    <span className="inline-flex shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[rgba(212,175,55,0.3)] bg-[rgba(212,175,55,0.08)] text-[#D4AF37]">
                      {cat.currentPhaseLabel ?? phaseLabel(cat.currentPhase)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2">
              <CategoryLevelBands tournamentId={id} />
            </div>

            {/* ── Premios por categoría ── */}
            <div className="lg:col-span-2 bg-card border border-border rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-border flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Trophy size={14} className="text-[#D4AF37]" />
                  Premios por categoría
                </h3>
              </div>
              <div className="divide-y divide-border">
                {tournament.categories.map((cat: any) => {
                  const catLabel = categoryLabel(cat);
                  const isEditing = editPrizesCatId === cat.id;
                  const hasPrizes = cat.prizeChampion || cat.prizeRunnerUp || (cat.hasConsolation && cat.prizeConsolation);

                  return (
                    <div key={cat.id} className="px-5 py-4">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-medium text-foreground">{catLabel}</span>
                        {!isEditing ? (!canEdit ? null : (
                          <button
                            onClick={() => {
                              setEditPrizesCatId(cat.id);
                              setPrizesForm({
                                prizeChampion:    cat.prizeChampion    ?? "",
                                prizeRunnerUp:    cat.prizeRunnerUp    ?? "",
                                prizeConsolation: cat.prizeConsolation ?? "",
                                hasConsolation:   cat.hasConsolation   ?? false,
                              });
                            }}
                            className="text-xs text-[#D4AF37] hover:underline"
                          >
                            Editar
                          </button>
                        )) : (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => updatePrizesMut.mutate({ catId: cat.id, prizes: prizesForm })}
                              disabled={updatePrizesMut.isPending}
                              className="text-xs bg-[#D4AF37] text-black font-semibold px-3 py-1 rounded hover:bg-[#c9a227] disabled:opacity-50"
                            >
                              {updatePrizesMut.isPending ? "Guardando…" : "Guardar"}
                            </button>
                            <button
                              onClick={() => setEditPrizesCatId(null)}
                              className="text-xs text-muted-foreground hover:text-foreground px-2 py-1"
                            >
                              Cancelar
                            </button>
                          </div>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">🥇 Campeón</label>
                            <input
                              value={prizesForm.prizeChampion}
                              onChange={(e) => setPrizesForm((f) => ({ ...f, prizeChampion: e.target.value }))}
                              placeholder="ej: 200€, Copa + camiseta…"
                              className="mt-1 w-full h-8 px-3 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">🥈 Subcampeón</label>
                            <input
                              value={prizesForm.prizeRunnerUp}
                              onChange={(e) => setPrizesForm((f) => ({ ...f, prizeRunnerUp: e.target.value }))}
                              placeholder="ej: 100€, Medalla…"
                              className="mt-1 w-full h-8 px-3 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-2">
                            <label htmlFor={`hc-${cat.id}`} className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                              <input
                                type="checkbox"
                                id={`hc-${cat.id}`}
                                checked={prizesForm.hasConsolation}
                                onChange={(e) => setPrizesForm((f) => ({ ...f, hasConsolation: e.target.checked }))}
                                className="accent-[#D4AF37]"
                              />
                              Hay partido de consolación
                            </label>
                            {prizesForm.hasConsolation && (
                              <input
                                value={prizesForm.prizeConsolation}
                                onChange={(e) => setPrizesForm((f) => ({ ...f, prizeConsolation: e.target.value }))}
                                placeholder="🏅 Premio consolación"
                                className="w-full h-8 px-3 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                              />
                            )}
                          </div>
                        </div>
                      ) : hasPrizes ? (
                        <div className="flex flex-wrap gap-4 text-sm">
                          {cat.prizeChampion   && <span className="text-foreground">🥇 <span className="text-[#D4AF37] font-medium">{cat.prizeChampion}</span></span>}
                          {cat.prizeRunnerUp   && <span className="text-foreground">🥈 <span className="text-[#D4AF37] font-medium">{cat.prizeRunnerUp}</span></span>}
                          {cat.hasConsolation && cat.prizeConsolation && <span className="text-foreground">🏅 <span className="text-[#D4AF37] font-medium">{cat.prizeConsolation}</span></span>}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">Sin premios configurados. Pulsa &quot;Editar&quot; para añadirlos.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── INSCRIPCIONES TAB ── */}
        {tab === "inscripciones" && (
          <div className="space-y-4">
            {/* Section header */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  {/* Como el resumen de arriba: las que ocupan plaza, y aparte
                      las que esperan (contaba todas juntas y salían 18 frente
                      a «17 (+1 en espera)») y las canceladas */}
                  {pairsSummary(pairs)}
                </p>
                <PaymentTotals pairs={pairs} />
              </div>
              {canEdit && (tournament.status === "DRAFT" || tournament.status === "OPEN" || tournament.status === "SCHEDULED") && (
                <button
                  onClick={() => setEnrollOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#D4AF37] hover:bg-[#c09b2a] text-black text-xs font-semibold transition-colors"
                >
                  <UserPlus size={13} />
                  Inscribir pareja
                </button>
              )}
            </div>

            {/* Filters + search */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              {/* flex-wrap: con «Sin cobrar» son cinco y en el móvil no caben en una línea */}
              <div className="flex items-center flex-wrap gap-1.5 bg-secondary rounded-lg p-1">
                {([
                  { key: "all",        label: `Todos (${regCounts.all})`            },
                  { key: "CONFIRMED",  label: `Confirmados (${regCounts.confirmed})` },
                  { key: "PENDING",    label: `Pendientes (${regCounts.pending})`    },
                  { key: "WAITLIST",   label: `En espera (${regCounts.waitlist})`    },
                  { key: "UNPAID",     label: `Sin cobrar (${regCounts.unpaid})`      },
                ] as { key: RegFilter; label: string }[]).map((f) => (
                  <button
                    key={f.key}
                    onClick={() => handleFilterChange(f.key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      regFilter === f.key
                        ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37] border border-[rgba(212,175,55,0.3)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                {tournament.categories.length > 1 && (
                  <select
                    value={regCatFilter}
                    onChange={(e) => { setRegCatFilter(e.target.value); setRegPage(0); }}
                    className="h-9 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  >
                    <option value="all">Todas las categorías</option>
                    {tournament.categories.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary border border-border">
                  <Search size={14} className="text-muted-foreground shrink-0" />
                  <input
                    value={regSearch}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Buscar pareja o jugador..."
                    className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none w-48"
                  />
                </div>
                <button
                  onClick={() => {
                    const rows = filteredPairs.map((p) => ({
                      Jugador1:   p.primary.user.name,
                      "Email J1": p.primary.user.email ?? "",
                      "Nivel J1": p.primary.user.categoryLevel ?? "",
                      "SPA J1":   p.primary.user.spaPoints ?? "",
                      Jugador2:   p.primary.partner?.name ?? "",
                      "Email J2": p.primary.partner?.email ?? "",
                      "Nivel J2": p.primary.partner?.categoryLevel ?? "",
                      "SPA J2":   p.primary.partner?.spaPoints ?? "",
                      Categoría:  categoryLabel(p.primary.category),
                      // Por su nombre: salía el código («WAITLIST»)
                      Estado:     REGISTRATION_STATUS_CONFIG[p.status]?.label ?? p.status,
                      ...paymentCsvColumns(p.primary),
                      Fecha:      p.primary.createdAt,
                    }));
                    downloadCsv(`inscripciones-${id}`, rows);
                  }}
                  disabled={filteredPairs.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[#D4AF37] transition-colors disabled:opacity-40"
                >
                  <Download size={13} />
                  CSV
                </button>
                <button
                  onClick={() => tournament && printRegistrations(tournament, pairs)}
                  disabled={pairs.length === 0}
                  title="Abrir lista de impresión en nueva pestaña"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[#D4AF37] transition-colors disabled:opacity-40"
                >
                  <Printer size={13} />
                  Imprimir
                </button>
              </div>
            </div>

            {/* Bulk action bar */}
            {canEdit && selectedKeys.size > 0 && (
              <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[rgba(212,175,55,0.08)] border border-[rgba(212,175,55,0.25)]">
                <span className="text-xs font-medium text-[#D4AF37]">{selectedKeys.size} pareja(s) seleccionada(s)</span>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    onClick={() => handleBulkAction("CONFIRMED")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-green-400/10 border border-green-400/30 text-xs text-green-400 font-medium hover:bg-green-400/20 transition-colors disabled:opacity-50"
                  >
                    {bulkStatus.isPending ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                    Confirmar
                  </button>
                  <button
                    onClick={() => handleBulkAction("WAITLIST")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-400/10 border border-blue-400/30 text-xs text-blue-400 font-medium hover:bg-blue-400/20 transition-colors disabled:opacity-50"
                  >
                    <Clock size={11} /> En espera
                  </button>
                  <button
                    onClick={() => handleBulkAction("CANCELLED")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-destructive/10 border border-destructive/30 text-xs text-destructive font-medium hover:bg-destructive/20 transition-colors disabled:opacity-50"
                  >
                    <X size={11} /> Rechazar
                  </button>
                  <button
                    onClick={() => setSelectedKeys(new Set())}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {/* Table */}
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              {loadingRegs ? (
                <div className="space-y-0">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="flex gap-4 px-5 py-4 border-b border-border">
                      <div className="h-4 w-40 rounded bg-secondary animate-pulse" />
                      <div className="h-4 w-24 rounded bg-secondary animate-pulse" />
                      <div className="h-4 w-20 rounded bg-secondary animate-pulse ml-auto" />
                    </div>
                  ))}
                </div>
              ) : isErrorRegs ? (
                <ErrorState message="No se pudieron cargar las inscripciones." onRetry={refetchRegs} />
              ) : (
                <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-secondary/50">
                      {canEdit && (
                        <th className="px-4 py-3 w-10">
                          <button onClick={toggleSelectAll} className="text-muted-foreground hover:text-foreground transition-colors">
                            {allPageSelected
                              ? <CheckSquare size={15} className="text-[#D4AF37]" />
                              : <Square size={15} />
                            }
                          </button>
                        </th>
                      )}
                      {["Pareja / Jugador", "Nivel SPA", "Categoría", "Estado", "Pago", "Acciones"].map((h) => (
                        <th key={h} className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPairs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-10 text-sm text-muted-foreground">
                          No hay inscripciones
                        </td>
                      </tr>
                    ) : pagedPairs.map((pair) => {
                      const reg        = pair.primary;
                      const isSelected = selectedKeys.has(pair.pairKey);
                      const isUpdating = pair.ids.some((id) => updatingIds.has(id));
                      const inviteLabel = pendingInviteLabel(reg);
                      return (
                        <tr
                          key={pair.pairKey}
                          className={`border-b border-border last:border-0 transition-colors ${isSelected ? "bg-[rgba(212,175,55,0.04)]" : "hover:bg-secondary/30"}`}
                        >
                          {canEdit && (
                            <td className="px-4 py-3.5">
                              <button onClick={() => toggleSelect(pair.pairKey)} className="text-muted-foreground hover:text-foreground transition-colors">
                                {isSelected
                                  ? <CheckSquare size={15} className="text-[#D4AF37]" />
                                  : <Square size={15} />
                                }
                              </button>
                            </td>
                          )}
                          <td className="px-5 py-3.5">
                            <p className="text-sm font-medium text-foreground">{reg.user.name}</p>
                            {reg.partner?.name
                              ? <p className="text-xs text-muted-foreground">{reg.partner.name}</p>
                              : <p className="text-xs text-muted-foreground italic">Sin pareja</p>
                            }
                            {inviteLabel && <p className="text-[10px] text-yellow-400">{inviteLabel}</p>}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-foreground">{reg.user.categoryLevel ?? "—"}</span>
                                {reg.user.spaPoints != null && (
                                  <span className="text-[10px] text-muted-foreground">({Math.round(Number(reg.user.spaPoints))} SPA)</span>
                                )}
                              </div>
                              {reg.partner && (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs text-muted-foreground">{reg.partner.categoryLevel ?? "—"}</span>
                                  {reg.partner.spaPoints != null && (
                                    <span className="text-[10px] text-muted-foreground">({Math.round(Number(reg.partner.spaPoints))} SPA)</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className="text-xs text-muted-foreground">{categoryLabel(reg.category)}</span>
                          </td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={pair.status} />
                          </td>
                          <td className="px-5 py-3.5">
                            <PairPayment
                              registration={reg}
                              onEdit={(player) => setPaymentOf({ reg, player })}
                              withNames
                              readOnly={!canCash}
                            />
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-1">
                              {canCash && pair.status !== "CANCELLED" && (
                                <button
                                  onClick={() => setPayPairOf(reg)}
                                  disabled={isUpdating}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md text-xs transition-colors disabled:opacity-50 ${
                                    isFreeRegistration(reg)
                                      ? "border border-border font-medium text-muted-foreground hover:text-foreground hover:bg-secondary"
                                      : "bg-[#D4AF37] font-semibold text-[#0C0C0C] hover:bg-[#C49F2A]"
                                  }`}
                                >
                                  <CreditCard size={13} /> Cobrar pareja
                                </button>
                              )}
                              <button
                                onClick={() => setAvailRegId(pair.primary.id)}
                                title="Ver disponibilidad"
                                className="p-2 sm:p-1.5 rounded-md hover:bg-[rgba(212,175,55,0.1)] text-muted-foreground hover:text-[#D4AF37] transition-colors"
                              >
                                <CalendarDays size={14} />
                              </button>
                              {canEdit && pair.status !== "CONFIRMED" && (
                                <button
                                  onClick={() => handlePairStatus(pair, "CONFIRMED")}
                                  disabled={isUpdating}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md border border-green-400/40 text-green-400 text-xs font-semibold hover:bg-green-400/10 transition-colors disabled:opacity-50"
                                  title="Confirmar pareja"
                                >
                                  <Check size={13} /> Confirmar
                                </button>
                              )}
                              {canEdit && pair.status !== "WAITLIST" && (
                                <button
                                  onClick={() => handlePairStatus(pair, "WAITLIST")}
                                  disabled={isUpdating}
                                  className="p-2 sm:p-1.5 rounded-md hover:bg-blue-400/10 text-muted-foreground hover:text-blue-400 transition-colors disabled:opacity-50"
                                  title="Mover a espera"
                                >
                                  <Clock size={14} />
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  onClick={() => setMovePair(pair)}
                                  disabled={isUpdating}
                                  title="Cambiar categoría"
                                  className="p-2 sm:p-1.5 rounded-md hover:bg-[rgba(212,175,55,0.1)] text-muted-foreground hover:text-[#D4AF37] transition-colors disabled:opacity-50"
                                >
                                  <ArrowLeftRight size={14} />
                                </button>
                              )}
                              {canEdit && reg.partnerId && (
                                <button
                                  onClick={() => setReplaceReg(reg)}
                                  disabled={isUpdating}
                                  title="Cambiar pareja"
                                  className="p-2 sm:p-1.5 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 transition-colors disabled:opacity-50"
                                >
                                  <Users size={14} />
                                </button>
                              )}
                              {canEdit && !reg.partnerId && pair.status !== "CANCELLED" && (
                                <button
                                  onClick={() => setReplaceReg(reg)}
                                  disabled={isUpdating}
                                  title="Poner pareja"
                                  className="p-2 sm:p-1.5 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 transition-colors disabled:opacity-50"
                                >
                                  <UserPlus size={14} />
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  onClick={() => handlePairStatus(pair, "CANCELLED")}
                                  disabled={isUpdating}
                                  className="p-2 sm:p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
                                  title="Cancelar pareja"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{filteredPairs.length} parejas · página {regPage + 1} de {totalPages}</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setRegPage((p) => p - 1)}
                    disabled={regPage === 0}
                    className="p-1.5 rounded-md border border-border hover:bg-secondary disabled:opacity-30 transition-colors"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    onClick={() => setRegPage((p) => p + 1)}
                    disabled={regPage >= totalPages - 1}
                    className="p-1.5 rounded-md border border-border hover:bg-secondary disabled:opacity-30 transition-colors"
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── CALENDARIO TAB ── */}
        {tab === "horarios" && !league && horariosView === "lista" && (
          <CalendarTab
            matches={matches}
            loading={loadingMatches}
            isError={isErrorMatches}
            refetch={refetchMatches}
            autoSchedule={autoSchedule}
            onMatchClick={setResultMatch}
            onCorrectClick={(m) => { setResultMatch(m); setResultCorrection(true); }}
            onEditPairs={(m) => setEditPairsMatch(m)}
            tournament={tournament}
            tournamentId={id}
            scheduleWarnings={scheduleWarnings}
            onClearWarnings={() => setScheduleWarnings([])}
            canEdit={canEdit}
            canResults={canResults}
            onCreateAt={(target) => {
              const cats = tournament.categories;
              if (cats.length === 1) {
                setCreateAt(target);
                setCreateMatchCatId(cats[0].id);
              } else {
                setPickCatFor(target);
              }
            }}
          />
        )}

        {/* ── CUADRO TAB ── */}
        {tab === "cuadro" && (
          <div className="space-y-4">
            {(tournament.status === "OPEN" || tournament.status === "DRAW" || (league && tournament.status === "DRAFT")) && (() => {
              const st = tournament.status;
              // En DRAW las inscripciones siempre están cerradas
              const deadlinePassed = st === "DRAW"
                ? true
                : tournament.registrationDeadline
                  ? new Date() > new Date(tournament.registrationDeadline)
                  : false;
              const deadlineLabel = tournament.registrationDeadline
                ? formatInTimeZone(tournament.registrationDeadline, tournamentTimeZone(tournament), {
                    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                  })
                : null;

              const alreadyGenerated = bracketCatId
                ? bracketMatches.some((m: any) => m.categoryId === bracketCatId)
                : false;

              const selectedCat = bracketCatId
                ? tournament.categories.find((c) => c.id === bracketCatId)
                : null;

              const confirmedPairs = selectedCat?.confirmedCount ?? null;

              // Default format selector value: param > category.format > tournament.format
              const defaultFormat = bracketFormat || selectedCat?.format || tournament.format || "";

              const FORMAT_OPTIONS = [
                { value: "grupos+eliminatoria",     label: "Grupos + Eliminatoria" },
                { value: "eliminatoria",            label: "Eliminatoria directa" },
                { value: "eliminatoria+consolacion",label: "Eliminatoria + Consolación" },
              ];

              // El dialog (Bloque 2) maneja todos los casos internamente:
              // - "ya generado": banner ámbar o rojo según resultados
              // - "inscripciones abiertas": modo read-only con motivo
              // El botón siempre se puede pulsar para abrir el dialog.
              const prepName = league ? "Preparación de la liga" : "Preparación del torneo";
              const blockedReason = st === "DRAFT"
                ? `La liga es un borrador. Publícala y cierra las inscripciones en «${prepName}» (pestaña Resumen) para sortear los grupos.`
                : !deadlinePassed
                  ? `Las inscripciones siguen abiertas${deadlineLabel ? ` hasta el ${deadlineLabel}` : ""}. Ciérralas en «${prepName}» (pestaña Resumen) para ${league ? "sortear los grupos" : "generar el cuadro"}.`
                  : null;

              return (
                <div className="bg-card border border-border rounded-lg p-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Generar cuadro automático</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {blockedReason
                          ? <span className="text-yellow-400">{blockedReason}</span>
                          : confirmedPairs !== null
                          ? <span><span className="text-[#D4AF37] font-semibold">{confirmedPairs} parejas confirmadas</span> — elige formato y genera el cuadro.</span>
                          : "Inscripciones cerradas. Selecciona una categoría y genera el cuadro."
                        }
                      </p>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="w-56">
                        <CustomSelect
                          options={catOptions}
                          value={bracketCatId}
                          onChange={(v) => { setBracketCatId(v); setBracketFormat(""); }}
                        />
                      </div>
                      {canEdit && (
                        <button
                          onClick={() => setShowGenerateDialog(true)}
                          disabled={!bracketCatId}
                          className="flex items-center gap-2 px-4 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <GitBranch size={14} />
                          Generar cuadro…
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* El aviso solo sirve para poder cambiar los grupos: sin permiso, no sale */}
            {canEdit && bracketCatId && (
              <GroupsLockBanner
                tournamentId={id}
                categoryId={bracketCatId}
                categoryLabel={catOptions.find((c) => c.value === bracketCatId)?.label ?? "la categoría"}
                published={isPublishedDraw(bracketCatId)}
                forced={forcedLock.isForced(bracketCatId)}
                onForcedChange={(f) => (f ? forcedLock.force(bracketCatId) : forcedLock.release())}
              />
            )}

            {/* ── EDITOR DE GRUPOS (Bloque 3 — siempre visible) ── */}
            <div className="bg-card border border-border rounded-lg p-5">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Editor de grupos</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Reorganiza las parejas en cada grupo. Para regenerar todo
                    desde cero usa &quot;Generar cuadro…&quot; de arriba.
                  </p>
                </div>
                {canEdit && bracketCatId && ((allStandings as any)[bracketCatId]?.length ?? 0) > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    {!groupEditMode ? (
                      <>
                        <button
                          onClick={() => setGroupEditMode(true)}
                          disabled={groupsLocked(bracketCatId)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground bg-secondary hover:bg-secondary/70 border border-border rounded-md px-3 py-1.5 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                          title={groupsLocked(bracketCatId) ? "Cuadro publicado: ocúltalo o fuerza la edición (aviso de arriba)" : "Reorganizar parejas entre grupos y guardar todo de una vez"}
                        >
                          <Pencil size={12} /> Editar reparto
                        </button>
                        <button
                          onClick={() => {
                            const current = ((allStandings as any)[bracketCatId]?.length ?? 3);
                            setRestructureNumGroups(current);
                            setRestructureConfirm("");
                            setRestructureOpen(true);
                          }}
                          disabled={groupsLocked(bracketCatId)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF37] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 border border-[#D4AF37]/40 hover:border-[#D4AF37] rounded-md px-3 py-1.5 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                          title={groupsLocked(bracketCatId) ? "Cuadro publicado: ocúltalo o fuerza la edición (aviso de arriba)" : "Cambiar nº de grupos y redistribuir parejas"}
                        >
                          ⇄ Reestructurar grupos…
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => { setManualGroupEdits({}); setGroupEditMode(false); }}
                          disabled={saveAllGroups.isPending}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground bg-secondary hover:bg-secondary/70 border border-border rounded-md px-3 py-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={() => {
                            const cats = (allStandings as any)[bracketCatId] ?? [];
                            const groups = cats.map((grp: any) => ({
                              groupId: grp.id,
                              members: (manualGroupEdits[grp.id] ??
                                (grp.rows ?? [])
                                  .filter((r: any) => r.userId)
                                  .map((r: any) => ({ userId: r.userId, partnerId: r.partnerId ?? null }))),
                            }));
                            saveAllGroups.mutate({ catId: bracketCatId, groups });
                          }}
                          disabled={saveAllGroups.isPending}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C0C0C] bg-[#D4AF37] hover:bg-[#C49F2A] rounded-md px-3 py-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          {saveAllGroups.isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                          Guardar cambios
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {manualMode && (
                <div className="space-y-4">
                  <div className="w-56">
                    <CustomSelect
                      options={catOptions}
                      value={bracketCatId}
                      onChange={(v) => { setBracketCatId(v); setBracketFormat(""); setManualGroupEdits({}); }}
                    />
                  </div>

                  {bracketCatId && (() => {
                    const catGroups: any[] = (allStandings as any)[bracketCatId] ?? [];
                    const confirmedPairs = groupByPair(
                      registrations.filter((r: any) => r.categoryId === bracketCatId && r.status === "CONFIRMED")
                    );

                    if (catGroups.length === 0) {
                      return (
                        <div className="rounded-md border border-dashed border-border bg-background/50 p-6 text-center">
                          <p className="text-xs text-muted-foreground">
                            Sin grupos creados todavía. Usa el botón{" "}
                            <span className="text-[#D4AF37] font-semibold">&quot;Generar cuadro…&quot;</span>
                            {" "}de arriba — elige <span className="text-foreground">&quot;Crear grupos vacíos y asignar a mano&quot;</span> para empezar a configurar manualmente.
                          </p>
                        </div>
                      );
                    }

                    if (loadingRegs) {
                      return (
                        <div className="flex justify-center py-8">
                          <Loader2 size={18} className="animate-spin text-muted-foreground" />
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-3">
                        <p className="text-xs text-muted-foreground">
                          {catGroups.length} grupos · {confirmedPairs.length} parejas confirmadas disponibles.{" "}
                          <span className="text-yellow-400">Guardar reemplaza todos los miembros del grupo y regenera sus partidos.</span>
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {catGroups.map((grp: any) => {
                            // Hidratamos desde el backend si no hay edits locales aún:
                            // grp.rows contiene los miembros actuales del grupo
                            // (cada row = 1 pareja, con userId/partnerId).
                            const hydratedMembers = (grp.rows ?? [])
                              .filter((r: any) => r.userId)
                              .map((r: any) => ({
                                userId: r.userId,
                                partnerId: r.partnerId ?? null,
                              }));
                            const groupEdit = manualGroupEdits[grp.id] ?? hydratedMembers;
                            // Excluye parejas asignadas a OTROS grupos (estado local o BD).
                            // Acumulamos AMBOS userId + partnerId de cada miembro para
                            // poder comparar contra cualquier lado de la pareja en
                            // confirmedPairs (que viene con orden distinto de groupByPair).
                            const assignedToOtherGroups = new Set<string>();
                            for (const otherGrp of catGroups) {
                              if (otherGrp.id === grp.id) continue;
                              const otherMembers =
                                manualGroupEdits[otherGrp.id] ??
                                (otherGrp.rows ?? [])
                                  .filter((r: any) => r.userId)
                                  .map((r: any) => ({ userId: r.userId, partnerId: r.partnerId ?? null }));
                              for (const m of otherMembers) {
                                assignedToOtherGroups.add(m.userId);
                                if (m.partnerId) assignedToOtherGroups.add(m.partnerId);
                              }
                            }
                            // También excluye parejas ya en ESTE grupo (evita duplicados)
                            const inThisGroup = new Set<string>();
                            for (const m of groupEdit) {
                              inThisGroup.add(m.userId);
                              if (m.partnerId) inThisGroup.add(m.partnerId);
                            }
                            const availablePairs = confirmedPairs.filter((p) => {
                              const a = p.primary.userId;
                              const b = p.primary.partnerId ?? "";
                              return (
                                !assignedToOtherGroups.has(a) &&
                                !assignedToOtherGroups.has(b) &&
                                !inThisGroup.has(a) &&
                                !inThisGroup.has(b)
                              );
                            });

                            return (
                              <div key={grp.id} className="bg-secondary/30 border border-border rounded-md p-3 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-[#D4AF37]">{grp.label}</p>
                                  {canEdit && <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => {
                                        const name = window.prompt("Nuevo nombre del grupo:", grp.label);
                                        if (name && name.trim() && name.trim() !== grp.label) {
                                          renameGroupMut.mutate({ catId: bracketCatId, groupId: grp.id, name: name.trim() });
                                        }
                                      }}
                                      disabled={renameGroupMut.isPending}
                                      className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                                      title="Renombrar este grupo"
                                    >
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`¿Borrar "${grp.label}"? Solo se puede si no tiene partidos jugados.`)) {
                                          deleteGroupMut.mutate({ catId: bracketCatId, groupId: grp.id });
                                        }
                                      }}
                                      disabled={deleteGroupMut.isPending || groupsLocked(bracketCatId)}
                                      className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                      title={groupsLocked(bracketCatId) ? "Cuadro publicado: ocúltalo o fuerza la edición (aviso de arriba)" : "Borrar este grupo"}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>}
                                </div>

                                {groupEdit.length === 0 && (
                                  <p className="text-[10px] text-muted-foreground/60 italic">Sin parejas asignadas aún</p>
                                )}

                                {groupEdit.map((member) => {
                                  // Match contra userId Y partnerId (cualquiera de los 2 lados)
                                  // porque tras guardar el backend normaliza el orden
                                  // (userId siempre menor), que puede no coincidir con
                                  // pair.primary.userId del groupByPair.
                                  const pair = confirmedPairs.find(
                                    (p) =>
                                      p.primary.userId === member.userId ||
                                      p.primary.partnerId === member.userId,
                                  );
                                  return (
                                    <div key={member.userId} className="flex items-center gap-1.5">
                                      <span className="flex-1 text-xs text-foreground truncate">
                                        {pair ? (
                                          <>
                                            {pair.primary.user.name}
                                            {pair.primary.partner && (
                                              <span className="text-muted-foreground"> / {pair.primary.partner.name}</span>
                                            )}
                                          </>
                                        ) : member.userId}
                                      </span>
                                      {groupEditMode && (
                                        <button
                                          onClick={() =>
                                            setManualGroupEdits((prev) => ({
                                              ...prev,
                                              [grp.id]: (prev[grp.id] ?? hydratedMembers).filter((m) => m.userId !== member.userId),
                                            }))
                                          }
                                          className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                                        >
                                          <X size={10} />
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}

                                {groupEditMode && availablePairs.length > 0 && (
                                  <select
                                    value=""
                                    onChange={(e) => {
                                      const pair = confirmedPairs.find((p) => p.primary.userId === e.target.value);
                                      if (!pair) return;
                                      setManualGroupEdits((prev) => ({
                                        ...prev,
                                        [grp.id]: [
                                          ...(prev[grp.id] ?? hydratedMembers),
                                          { userId: pair.primary.userId, partnerId: pair.primary.partnerId ?? null },
                                        ],
                                      }));
                                    }}
                                    className="w-full h-8 rounded-md border border-dashed border-[rgba(212,175,55,0.3)] bg-background px-2 text-[11px] text-muted-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                                  >
                                    <option value="">+ Añadir pareja…</option>
                                    {availablePairs.map((p) => (
                                      <option key={p.primary.userId} value={p.primary.userId}>
                                        {p.primary.user.name}
                                        {p.primary.partner ? ` / ${p.primary.partner.name}` : ""}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {groupEditMode && groupEdit.length < 2 && (
                                  <p className="text-[10px] text-amber-400/80 text-center">Mínimo 2 parejas por grupo</p>
                                )}
                              </div>
                            );
                          })}

                          {/* Botón "+ Nuevo grupo" — mini-Bloque 5 */}
                          {canEdit && <button
                            onClick={() => addEmptyGroupMut.mutate({ catId: bracketCatId })}
                            disabled={addEmptyGroupMut.isPending || catGroups.length >= 16 || groupsLocked(bracketCatId)}
                            className="flex flex-col items-center justify-center gap-2 min-h-[120px] rounded-md border-2 border-dashed border-border bg-background/30 text-muted-foreground hover:text-[#D4AF37] hover:border-[rgba(212,175,55,0.4)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title={groupsLocked(bracketCatId) ? "Cuadro publicado: ocúltalo o fuerza la edición (aviso de arriba)" : catGroups.length >= 16 ? "Máximo 16 grupos" : "Añadir un grupo vacío"}
                          >
                            {addEmptyGroupMut.isPending ? (
                              <Loader2 size={20} className="animate-spin" />
                            ) : (
                              <>
                                <span className="text-2xl leading-none">+</span>
                                <span className="text-xs">Nuevo grupo</span>
                              </>
                            )}
                          </button>}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {tournament.categories.length > 1 && (
              <div className="flex flex-wrap gap-1.5 mb-4">
                {tournament.categories.map((cat) => {
                  const active = (cuadroCatId || tournament.categories[0]?.id) === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => setCuadroCatId(cat.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        active
                          ? "border-[#D4AF37] bg-[rgba(212,175,55,0.1)] text-[#D4AF37]"
                          : "border-border text-muted-foreground hover:text-foreground hover:border-[rgba(212,175,55,0.4)]"
                      }`}
                    >
                      {categoryLabel(cat)}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-4">
              {tournament.categories
                .filter((cat) => (cuadroCatId || tournament.categories[0]?.id) === cat.id)
                .map((cat) => {
                const allCatMatches = bracketMatches.filter((m: any) => m.categoryId === cat.id);
                const catMatches    = allCatMatches.filter((m: any) => m.phase === "GROUPS");
                const elimMatches   = allCatMatches.filter((m: any) => m.phase !== "GROUPS");
                const groupNames    = [...new Set(catMatches.map((m: any) => m.group ?? "Grupo"))];
                const hasGroups     = catMatches.length > 0;
                const hasElim       = elimMatches.length > 0;

                // Agrupar eliminatoria por fase
                const PHASE_LABEL: Record<string, string> = { R32: "Dieciseisavos", R16: "Octavos", QF: "Cuartos", SF: "Semifinales", FINAL: "Final", CONSOLATION: "Consolación" };
                const elimPhases = [...new Set(elimMatches.map((m: any) => m.phase))]
                  .sort((a, b) => {
                    const order: Record<string, number> = { R32: 0, R16: 1, QF: 2, SF: 3, FINAL: 4, CONSOLATION: 5 };
                    return (order[a] ?? 99) - (order[b] ?? 99);
                  });
                const roundFmtOpen = showRoundFmtCatId === cat.id;
                const ROUND_PHASES = [
                  { key: "GROUPS",      label: "Grupos"        },
                  { key: "R32",         label: "Dieciseisavos" },
                  { key: "R16",         label: "Octavos"       },
                  { key: "QF",          label: "Cuartos"       },
                  { key: "SF",          label: "Semifinales"   },
                  { key: "FINAL",       label: "Final"         },
                  { key: "CONSOLATION", label: "Consolación"   },
                ] as const;
                const baseFormat = cat.scoringFormat ?? DEFAULT_SCORING_FORMAT;
                return (
                  <div key={cat.id} className="bg-card border border-border rounded-lg overflow-hidden">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-4 py-3 sm:px-5 border-b border-border">
                      <div className="flex items-center gap-3 min-w-0">
                        <h4 className="text-sm font-semibold text-foreground truncate">
                          {categoryLabel(cat)}
                        </h4>
                        <span className="text-xs text-[#D4AF37] truncate">{cat.currentPhaseLabel ?? phaseLabel(cat.currentPhase)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap">
                        {/* Validar conflictos de horario */}
                        <button
                          onClick={async () => {
                            if (showConflictsCatId === cat.id) {
                              setShowConflictsCatId(null);
                              return;
                            }
                            setValidatingCatId(cat.id);
                            setShowConflictsCatId(cat.id);
                            try {
                              const conflicts = await adminService.schedule.validate(id, cat.id);
                              setConflictsByCat((prev) => ({ ...prev, [cat.id]: conflicts }));
                            } catch {
                              toast.error("Error al validar el horario");
                              setShowConflictsCatId(null);
                            } finally {
                              setValidatingCatId(null);
                            }
                          }}
                          className={`flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border text-xs transition-colors ${
                            showConflictsCatId === cat.id
                              ? (conflictsByCat[cat.id]?.length ?? 0) > 0
                                ? "border-red-400/40 text-red-400 bg-red-400/10"
                                : "border-green-400/40 text-green-400 bg-green-400/10"
                              : "border-border text-muted-foreground hover:text-foreground hover:border-orange-400/40"
                          }`}
                          title="Validar conflictos de horario"
                          aria-label="Validar conflictos"
                        >
                          {validatingCatId === cat.id
                            ? <Loader2 size={13} className="animate-spin" />
                            : <ShieldAlert size={13} />
                          }
                          <span className="hidden sm:inline">Validar</span>
                        </button>

                        {/* Formatos de puntuación por fase */}
                        {canEdit && <button
                          onClick={() => {
                            if (roundFmtOpen) {
                              setShowRoundFmtCatId(null);
                            } else {
                              setShowRoundFmtCatId(cat.id);
                              setEditRoundFormats({ ...(cat.roundFormats ?? {}) });
                            }
                          }}
                          className={`flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border text-xs transition-colors ${
                            roundFmtOpen
                              ? "border-purple-400/40 text-purple-400 bg-purple-400/10"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                          title="Configurar formato de puntuación por fase"
                          aria-label="Formatos de puntuación"
                        >
                          <Star size={13} />
                          <span className="hidden sm:inline">Formatos</span>
                        </button>}
                        {hasGroups && (
                          <>
                            {/* En eliminatoria: botón para ver/ocultar clasificación de grupos */}
                            {cat.currentPhase !== "GROUPS" && (
                              <button
                                onClick={() => setShowStandingsCatId((p) => p === cat.id ? null : cat.id)}
                                className={`flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border text-xs transition-colors ${
                                  showStandingsCatId === cat.id
                                    ? "border-[rgba(212,175,55,0.4)] text-[#D4AF37] bg-[rgba(212,175,55,0.08)]"
                                    : "border-border text-muted-foreground hover:text-foreground hover:border-[rgba(212,175,55,0.3)]"
                                }`}
                                title={showStandingsCatId === cat.id ? "Ocultar clasificación de grupos" : "Ver clasificación de grupos"}
                                aria-label={showStandingsCatId === cat.id ? "Ocultar grupos" : "Ver grupos"}
                              >
                                <Trophy size={13} />
                                <span className="hidden sm:inline">{showStandingsCatId === cat.id ? "Ocultar grupos" : "Ver grupos"}</span>
                              </button>
                            )}
                            {canEdit && cat.currentPhase !== "GROUPS" && (
                              <button
                                onClick={() => setRegenElimCatId(cat.id)}
                                className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-blue-400/50 transition-colors"
                                title="Regenerar eliminatorias"
                                aria-label="Regenerar eliminatorias"
                              >
                                <RefreshCw size={13} />
                                <span className="hidden sm:inline">Regen. eliminatorias</span>
                              </button>
                            )}
                            {canEdit && ((allStandings as any)[cat.id]?.length ?? 0) > 0 && (
                              <button
                                onClick={() => setManualCrossCatId(cat.id)}
                                className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[rgba(212,175,55,0.5)] transition-colors"
                                title="Definir el cruce de eliminatoria a mano (1ºA vs 2ºC…)"
                                aria-label="Cruce manual"
                              >
                                <GitBranch size={13} />
                                <span className="hidden sm:inline">Cruce manual</span>
                              </button>
                            )}
                            {canEdit && (
                              <button
                                onClick={() => setCreateMatchCatId(cat.id)}
                                className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-green-400/50 transition-colors"
                                title="Crear un partido a mano"
                                aria-label="Crear partido"
                              >
                                <Plus size={13} />
                                <span className="hidden sm:inline">Crear partido</span>
                              </button>
                            )}
                            {groupsLocked(cat.id) && (
                              <span
                                className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border border-amber-400/40 bg-amber-400/5 text-xs text-amber-400"
                                title="Cuadro publicado: sus grupos están bloqueados. Ocúltalo o fuerza la edición para cambiarlo"
                              >
                                <Lock size={13} aria-hidden />
                                <span className="sr-only sm:not-sr-only">Publicado · bloqueado</span>
                              </span>
                            )}
                            {canEdit && <button
                              // Con el cuadro publicado, primero se explica cómo desbloquearlo;
                              // «Forzar» lleva a la confirmación, forzado solo esa vez
                              onClick={() =>
                                groupsLocked(cat.id)
                                  ? lockedPrompt.open(cat.id, () => {
                                      setRegenForceLocked(true);
                                      setRegenCatId(cat.id);
                                    })
                                  : setRegenCatId(cat.id)
                              }
                              className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-yellow-400/50 transition-colors"
                              title={groupsLocked(cat.id) ? "Cuadro publicado: ocúltalo o fuerza la edición para regenerarlo" : "Regenerar cuadro completo"}
                              aria-label="Regenerar todo"
                            >
                              <RefreshCw size={13} />
                              <span className="hidden sm:inline">Regenerar todo</span>
                            </button>}
                          </>
                        )}
                      </div>
                    </div>

                    {/* ── Panel de conflictos de horario ── */}
                    {showConflictsCatId === cat.id && conflictsByCat[cat.id] !== undefined && (
                      <div className={`border-b border-border px-5 py-3 ${conflictsByCat[cat.id].length === 0 ? "bg-green-400/5" : "bg-red-400/5"}`}>
                        {conflictsByCat[cat.id].length === 0 ? (
                          <div className="flex items-center gap-2 text-green-400 text-xs">
                            <ShieldCheck size={13} />
                            <span className="font-medium">Sin conflictos — el horario es válido</span>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-red-400 text-xs font-semibold">
                              <ShieldAlert size={13} />
                              {conflictsByCat[cat.id].length} conflicto{conflictsByCat[cat.id].length !== 1 ? "s" : ""} detectado{conflictsByCat[cat.id].length !== 1 ? "s" : ""}
                            </div>
                            {conflictsByCat[cat.id].map((c, i) => {
                              const style = conflictStyle(c.type);
                              return (
                                <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                                  <span className={`mt-0.5 shrink-0 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase border ${style.chip}`}>
                                    {style.label}
                                  </span>
                                  <span>{c.description}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── Formato por fase (collapsible) ── */}
                    {roundFmtOpen && (
                      <div className="border-b border-border bg-secondary/20 px-5 py-4 space-y-3">
                        <p className="text-xs text-muted-foreground">
                          Formato base de la categoría: <span className="text-foreground font-medium">{scoringFormatLabel(baseFormat)}</span>. Configura un formato diferente por fase si lo necesitas.
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {ROUND_PHASES.map(({ key, label }) => (
                            <div key={key} className="flex flex-col gap-1">
                              <label className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</label>
                              <select
                                value={editRoundFormats[key] ?? ""}
                                onChange={(e) => setEditRoundFormats((prev) => {
                                  const next = { ...prev };
                                  if (e.target.value === "") delete next[key];
                                  else next[key] = e.target.value;
                                  return next;
                                })}
                                className="h-8 rounded-md border border-border bg-background text-foreground text-xs px-2 focus:outline-none focus:ring-1 focus:ring-purple-400"
                              >
                                <option value="">Auto ({scoringFormatLabel(baseFormat)})</option>
                                {SCORING_FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                              </select>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-end gap-3 pt-1">
                          <button
                            onClick={() => {
                              saveRoundFormats.mutate({ catId: cat.id, formats: Object.keys(editRoundFormats).length > 0 ? editRoundFormats : null });
                            }}
                            disabled={saveRoundFormats.isPending}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-purple-500/10 border border-purple-400/30 text-xs text-purple-400 hover:bg-purple-500/20 disabled:opacity-50 transition-colors"
                          >
                            {saveRoundFormats.isPending ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
                            Guardar formatos
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Grupos: siempre visible. Eliminatoria: solo si botón activo */}
                    {(cat.currentPhase === "GROUPS" || showStandingsCatId === cat.id) && (
                      <div className="border-b border-border p-4 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {!(allStandings as any)[cat.id] && (
                            <p className="text-xs text-muted-foreground col-span-3 py-2">Cargando clasificación...</p>
                          )}
                          {((allStandings as any)[cat.id] ?? []).map((grp: any) => (
                            <div key={grp.id} className="bg-secondary/30 rounded-md overflow-hidden border border-border">
                              <div className="px-3 py-2 bg-secondary/60 border-b border-border">
                                <p className="text-xs font-semibold text-[#D4AF37]">{grp.label}</p>
                              </div>
                              <table className="w-full text-[11px]">
                                <thead>
                                  <tr className="border-b border-border text-muted-foreground">
                                    <th className="px-2 py-1.5 text-left font-medium w-5">#</th>
                                    <th className="px-2 py-1.5 text-left font-medium">Pareja</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-6" title="Partidos jugados">PJ</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-6" title="Partidos ganados">PG</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Sets ganados">S+</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Sets perdidos">S-</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Diferencia de sets">DS</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Juegos ganados">J+</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Juegos perdidos">J-</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-8" title="Diferencia de juegos">DJ</th>
                                    <th className="px-2 py-1.5 text-center font-medium w-7" title="Puntos">Pts</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {grp.rows.map((row: any) => {
                                    const qualifies = row.pos <= (grp.qualifyCount ?? 1);
                                    return (
                                      <tr key={row.pos} className={`border-b border-border last:border-0 ${qualifies ? "bg-[rgba(212,175,55,0.05)]" : ""}`}>
                                        <td className="px-2 py-1.5">
                                          <span className={`font-bold ${qualifies ? "text-[#D4AF37]" : "text-muted-foreground"}`}>{row.pos}</span>
                                        </td>
                                        <td className="px-2 py-1.5 text-foreground max-w-[140px]">
                                          <div className="flex items-center gap-1">
                                            <span className="truncate">{row.name}</span>
                                            {canEdit && <button
                                              onClick={() => setEditStatsTarget({
                                                categoryId: cat.id,
                                                groupId: grp.id,
                                                userId: row.userId,
                                                pairLabel: row.name,
                                                initial: {
                                                  played: row.played, wins: row.wins, points: row.points,
                                                  setsWon: row.setsWon, setsLost: row.setsLost,
                                                  gamesWon: row.gamesWon, gamesLost: row.gamesLost,
                                                },
                                              })}
                                              className="text-muted-foreground hover:text-[#D4AF37] shrink-0"
                                              title="Editar estadísticas (sanción/ajuste)"
                                            >
                                              <Pencil size={10} />
                                            </button>}
                                          </div>
                                        </td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.played}</td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.wins}</td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.setsWon}</td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.setsLost}</td>
                                        <td className={`px-2 py-1.5 text-center font-semibold ${row.setDiff > 0 ? "text-green-400" : row.setDiff < 0 ? "text-red-400" : "text-muted-foreground"}`}>
                                          {row.setDiff > 0 ? `+${row.setDiff}` : row.setDiff}
                                        </td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.gamesWon}</td>
                                        <td className="px-2 py-1.5 text-center text-muted-foreground">{row.gamesLost}</td>
                                        <td className={`px-2 py-1.5 text-center font-semibold ${row.gameDiff > 0 ? "text-green-400" : row.gameDiff < 0 ? "text-red-400" : "text-muted-foreground"}`}>
                                          {row.gameDiff > 0 ? `+${row.gameDiff}` : row.gameDiff}
                                        </td>
                                        <td className="px-2 py-1.5 text-center font-bold text-foreground">{row.points}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Partidos de eliminatoria */}
                    {hasElim && (
                      <div className="border-b border-border p-4 space-y-4">
                        {swapSourceMatchId && elimMatches.some((m: any) => m.id === swapSourceMatchId) && (
                          <div className="flex items-center justify-between gap-3 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2">
                            <p className="text-xs text-[#D4AF37]">
                              <span className="font-semibold">Modo intercambio activo.</span>{" "}
                              Selecciona otro partido de la misma fase para mover la pareja.
                            </p>
                            <button
                              onClick={() => setSwapSourceMatchId(null)}
                              className="text-[10px] text-[#D4AF37] hover:text-foreground underline whitespace-nowrap"
                            >
                              Cancelar
                            </button>
                          </div>
                        )}
                        {elimPhases.map((phase) => {
                          const phaseMatches = elimMatches.filter((m: any) => m.phase === phase);
                          return (
                            <div key={phase}>
                              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                                {PHASE_LABEL[phase] ?? phase}
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {phaseMatches.map((m: any) => {
                                  const matchTime = m.date ? formatInTimeZone(m.date, tournamentTimeZone(tournament), { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null;
                                  // Bloque 4 — swap states
                                  const isSwapSource = swapSourceMatchId === m.id;
                                  const canBeSwapTarget =
                                    !!swapSourceMatchId &&
                                    swapSourceMatchId !== m.id &&
                                    !m.isResult &&
                                    (m.team1?.length ?? 0) > 0;
                                  const canInitSwap =
                                    canEdit &&
                                    !swapSourceMatchId &&
                                    !m.isResult &&
                                    (m.team1?.length ?? 0) > 0;
                                  return (
                                    <div
                                      key={m.id}
                                      className={`relative bg-secondary/40 border rounded-md px-3 py-2 space-y-0.5 transition-all ${
                                        isSwapSource
                                          ? "border-[#D4AF37] ring-2 ring-[#D4AF37]/40 shadow-[0_0_12px_rgba(212,175,55,0.25)]"
                                          : canBeSwapTarget
                                            ? "border-[#D4AF37]/60 cursor-pointer bg-[#D4AF37]/5 hover:bg-[#D4AF37]/15 hover:border-[#D4AF37] hover:scale-[1.01]"
                                            : m.isResult
                                              ? "border-[rgba(212,175,55,0.3)]"
                                              : "border-border"
                                      }`}
                                      onClick={() => {
                                        if (canBeSwapTarget) {
                                          if (window.confirm(`¿Intercambiar pareja entre estos 2 partidos?`)) {
                                            swapMatchPairMut.mutate({
                                              matchAId: swapSourceMatchId!,
                                              matchBId: m.id,
                                            });
                                          }
                                        }
                                      }}
                                    >
                                      {canBeSwapTarget && (
                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none rounded-md bg-[#D4AF37]/0 hover:bg-[#D4AF37]/10">
                                          <span className="text-[10px] font-semibold text-[#D4AF37] bg-background/90 px-2 py-0.5 rounded shadow-sm border border-[#D4AF37]/40">
                                            Click para intercambiar
                                          </span>
                                        </div>
                                      )}
                                      <div className="flex flex-col sm:grid text-xs sm:items-center gap-0.5 sm:gap-1" style={{ gridTemplateColumns: "1fr auto 1fr" }}>
                                        <span className={`truncate sm:text-left ${m.winner === "team1" ? "text-[#D4AF37] font-semibold" : "text-muted-foreground"}`}>
                                          {m.team1?.join(" / ") || "Por definir"}
                                        </span>
                                        <span className="text-[10px] font-mono text-foreground text-center whitespace-nowrap sm:px-1">
                                          {m.isWalkover
                                            ? "W.O."
                                            : m.isResult && m.sets1 && m.sets2
                                            ? m.sets1.map((s: number, i: number) => `${s}-${m.sets2![i]}`).join(" / ")
                                            : "vs"}
                                        </span>
                                        <span className={`truncate sm:text-right ${m.winner === "team2" ? "text-[#D4AF37] font-semibold" : "text-muted-foreground"}`}>
                                          {m.team2?.join(" / ") || "Por definir"}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between">
                                        {(matchTime || m.court || m.isWalkover) ? (
                                          <div className="flex items-center gap-2">
                                            {m.isWalkover && (
                                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-1.5 py-0">
                                                WO
                                              </span>
                                            )}
                                            {matchTime && <span className="text-[10px] text-[#D4AF37]/70">🕐 {matchTime}</span>}
                                            {m.court && <span className="text-[10px] text-muted-foreground/60">{m.court}</span>}
                                          </div>
                                        ) : <span />}
                                        <div className="flex items-center gap-2">
                                          {/* Bloque 4 — chip swap */}
                                          {canInitSwap && (
                                            <button
                                              onClick={(e) => { e.stopPropagation(); setSwapSourceMatchId(m.id); }}
                                              className="inline-flex items-center gap-1 text-[10px] font-medium text-[#D4AF37] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 border border-[#D4AF37]/40 hover:border-[#D4AF37] rounded-full px-2 py-0.5 transition-colors"
                                              title="Selecciona otro partido de la misma fase para intercambiar parejas"
                                            >
                                              <span aria-hidden>⇄</span> Mover pareja
                                            </button>
                                          )}
                                          {isSwapSource && (
                                            <button
                                              onClick={(e) => { e.stopPropagation(); setSwapSourceMatchId(null); }}
                                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-background bg-[#D4AF37] hover:bg-[#D4AF37]/80 rounded-full px-2 py-0.5 transition-colors"
                                              title="Cancelar swap"
                                            >
                                              <span aria-hidden>✕</span> Cancelar swap
                                            </button>
                                          )}
                                          {canResults && !m.isResult && (m.team1?.length ?? 0) > 0 && (m.team2?.length ?? 0) > 0 && (
                                            <button
                                              onClick={(e) => { e.stopPropagation(); setResultMatch(m); setResultCorrection(false); }}
                                              className="inline-flex items-center gap-1 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[10px] font-medium text-[#D4AF37] hover:bg-[#D4AF37]/20 hover:border-[#D4AF37] transition-colors"
                                              title="Introducir resultado"
                                            >
                                              <CheckCircle size={10} /> Meter resultado
                                            </button>
                                          )}
                                          {canResults && m.isResult && (
                                            <button
                                              onClick={(e) => { e.stopPropagation(); setResultMatch(m); setResultCorrection(true); }}
                                              className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-amber-400 transition-colors"
                                              title="Corregir resultado"
                                            >
                                              <RotateCcw size={9} /> Corregir
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {!hasGroups && !hasElim ? (
                      <p className="text-xs text-muted-foreground text-center py-6">Sin partidos generados</p>
                    ) : hasGroups ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
                        {groupNames.map((grp) => {
                          const grpMatches = catMatches.filter((m: any) => (m.group ?? "Grupo") === grp);
                          return (
                            <div key={grp} className="bg-secondary/40 border border-border rounded-md p-3 space-y-2">
                              <p className="text-xs font-semibold text-[#D4AF37]">{grp}</p>
                              {grpMatches.map((m: any) => {
                                const matchTime = m.date ? formatInTimeZone(m.date, tournamentTimeZone(tournament), { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null;
                                return (
                                  <div key={m.id} className="space-y-0.5">
                                    <div className="flex flex-col sm:grid text-xs text-muted-foreground sm:items-center gap-0.5 sm:gap-1" style={{ gridTemplateColumns: "1fr auto 1fr" }}>
                                      <span className="truncate sm:text-left">{m.team1?.join(" / ") ?? "—"}</span>
                                      <span className="text-[10px] font-mono text-foreground text-center whitespace-nowrap sm:px-1">
                                        {m.isWalkover
                                          ? "W.O."
                                          : m.isResult && m.sets1 && m.sets2
                                          ? m.sets1.map((s: number, i: number) => `${s}-${m.sets2![i]}`).join(" / ")
                                          : "vs"}
                                      </span>
                                      <span className="truncate sm:text-right">{m.team2?.join(" / ") ?? "—"}</span>
                                    </div>
                                    <div className="flex items-center justify-between pl-0.5">
                                      {(matchTime || m.court || m.isWalkover) ? (
                                        <div className="flex items-center gap-2">
                                          {m.isWalkover && (
                                            <span className="inline-flex items-center text-[10px] font-semibold text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-1.5 py-0">
                                              WO
                                            </span>
                                          )}
                                          {matchTime && <span className="text-[10px] text-[#D4AF37]/70">🕐 {matchTime}</span>}
                                          {m.court && <span className="text-[10px] text-muted-foreground/60">{m.court}</span>}
                                        </div>
                                      ) : <span />}
                                      {canResults && !m.isResult && !m.isWalkover && (m.team1?.length ?? 0) > 0 && (m.team2?.length ?? 0) > 0 && (
                                        <button
                                          onClick={() => { setResultMatch(m); setResultCorrection(false); }}
                                          className="flex items-center gap-1 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[10px] font-medium text-[#D4AF37] hover:bg-[#D4AF37]/20 hover:border-[#D4AF37] transition-colors"
                                          title="Introducir resultado"
                                        >
                                          <CheckCircle size={10} /> Meter resultado
                                        </button>
                                      )}
                                      {canResults && m.isResult && (
                                        <button
                                          onClick={() => { setResultMatch(m); setResultCorrection(true); }}
                                          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-amber-400 transition-colors"
                                          title="Corregir resultado"
                                        >
                                          <RotateCcw size={9} /> Corregir
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── ESTADO TAB ── */}
        {tab === "mas" && masView === "estado" && (
          <StatusTab status={tournamentStatus} loading={loadingStatus} onRefresh={refetchStatus} timeZone={tournamentTimeZone(tournament)} />
        )}

        {tab === "mas" && masView === "mensajes" && (
          <TournamentPushPanel
            tournamentId={id}
            categories={tournament?.categories ?? []}
            isDraft={tournament?.status === "DRAFT"}
          />
        )}

        {/* ── PISTAS TAB ── */}
        {tab === "horarios" && !league && horariosView === "tablero" && (
          <PistasTab tournamentId={id} categories={tournament?.categories ?? []} timeZone={tournamentTimeZone(tournament)} canWrite={canEdit} />
        )}

        {tab === "horarios" && (league || horariosView === "disponibilidad") && (
          <AvailabilityHeatmap tournamentId={id} categories={tournament.categories} />
        )}

        {/* ── JORNADAS TAB (liga) ── */}
        {tab === "jornadas" && league && (
          <LeagueRoundsTab
            startDate={dateOnlyKey(tournament.startDate)}
            categories={tournament.categories}
            matches={bracketMatches}
            standings={allStandings as Record<string, LeagueStandingsGroup[] | undefined>}
            onEnterResult={(m) => { setResultMatch(m); setResultCorrection(false); }}
            onCorrectResult={(m) => { setResultMatch(m); setResultCorrection(true); }}
            canWrite={canResults}
          />
        )}

        {/* ── CALENDARIO TAB (liga): fecha, hora y pista de cada partido ── */}
        {tab === "calendario" && league && (
          <LeagueCalendarTab
            tournamentId={id}
            tournament={tournament}
            matches={bracketMatches}
            canWrite={canEdit}
            onCorrectResult={canResults ? (m) => { setResultMatch(m); setResultCorrection(true); } : undefined}
          />
        )}

        {/* ── CLASIFICACIÓN TAB (liga) ── */}
        {tab === "clasificacion" && league && (
          <div className="space-y-6">
            <LeagueStandingsTab
              categories={tournament.categories}
              standings={allStandings as Record<string, LeagueStandingsGroup[] | undefined>}
            />
            <LeagueFinalPanel
              tournamentId={id}
              categories={tournament.categories}
              matches={bracketMatches}
              standings={allStandings as Record<string, LeagueStandingsGroup[] | undefined>}
              canWrite={canEdit}
            />
          </div>
        )}

        {/* ── HISTORIAL TAB ── */}
        {tab === "mas" && masView === "historial" && (
          <div className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-foreground">Historial de cambios</h3>
              <span className="text-xs text-muted-foreground">{auditLog.length} registros</span>
            </div>
            {loadingAudit ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-foreground" />
              </div>
            ) : auditLog.length === 0 ? (
              <p className="text-center text-muted-foreground text-sm py-12">Sin registros de auditoría todavía</p>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b border-border">
                      <th className="text-left px-3 py-2 font-medium text-muted-foreground w-36">Fecha</th>
                      <th className="text-left px-3 py-2 font-medium text-muted-foreground w-28">Admin</th>
                      <th className="text-left px-3 py-2 font-medium text-muted-foreground">Acción</th>
                      <th className="text-left px-3 py-2 font-medium text-muted-foreground">Detalles / Cambio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLog.map((entry: AuditLogEntry, i: number) => (
                      <tr key={entry.id} className={`border-b border-border last:border-0 ${i % 2 === 0 ? "" : "bg-muted/20"}`}>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                          {formatInTimeZone(entry.createdAt, tournamentTimeZone(tournament), { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="px-3 py-2 font-medium truncate max-w-[7rem]">{entry.adminName}</td>
                        <td className="px-3 py-2">
                          <AuditActionBadge action={entry.action} resource={entry.resource} />
                        </td>
                        <td className="px-3 py-2">
                          {entry.oldValue || entry.newValue ? (
                            <div className="flex items-start gap-1.5 flex-wrap">
                              {entry.oldValue && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] bg-red-500/10 text-red-400 border border-red-500/20 rounded px-1.5 py-0.5">
                                  {Object.entries(entry.oldValue)
                                    .map(([k, v]) => `${k}: ${String(v ?? "—")}`)
                                    .join(", ")}
                                </span>
                              )}
                              {entry.oldValue && entry.newValue && (
                                <span className="text-muted-foreground/50 text-[10px] self-center">→</span>
                              )}
                              {entry.newValue && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] bg-green-500/10 text-green-400 border border-green-500/20 rounded px-1.5 py-0.5">
                                  {Object.entries(entry.newValue)
                                    .map(([k, v]) => `${k}: ${String(v ?? "—")}`)
                                    .join(", ")}
                                </span>
                              )}
                            </div>
                          ) : entry.details ? (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {Object.entries(entry.details as Record<string, unknown>)
                                .filter(([k]) => !["force"].includes(k))
                                .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                                .join(" · ")}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

      </div>
    </div>

    {bracketPreview && (
      <BracketEditor
        groups={bracketPreview.groups}
        totalMatches={bracketPreview.totalMatches}
        isGroups={bracketPreview.isGroups}
        saving={generateBracket.isPending}
        onConfirm={(customGroups) => generateBracket.mutate(customGroups)}
        onCancel={() => setBracketPreview(null)}
      />
    )}

    {showGenerateDialog && bracketCatId && tournament && (
      <GenerateBracketDialog
        open={showGenerateDialog}
        onClose={() => setShowGenerateDialog(false)}
        tournamentId={id}
        categoryId={bracketCatId}
        categoryLabel={
          (catOptions.find((c) => c.value === bracketCatId)?.label) ?? "Categoría"
        }
        totalConfirmedPairs={
          tournament.categories.find((c) => c.id === bracketCatId)
            ?.confirmedCount ?? 0
        }
        league={league}
        alreadyHasBracket={bracketMatches.some(
          (m: any) => m.categoryId === bracketCatId,
        )}
        currentFormat={
          tournament.categories.find((c) => c.id === bracketCatId)?.format ??
          tournament.format ??
          null
        }
        registrationsOpenReason={
          tournament.status === "OPEN" &&
          (!tournament.registrationDeadline ||
            new Date() <= new Date(tournament.registrationDeadline))
            ? `Las inscripciones siguen abiertas${tournament.registrationDeadline ? ` hasta ${formatInTimeZone(tournament.registrationDeadline, tournamentTimeZone(tournament), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}.`
            : null
        }
        lock={lockOpts(bracketCatId)}
        onGroupsLocked={(retry) => lockedPrompt.open(bracketCatId, retry)}
        onGenerated={() => invalidateBracket()}
      />
    )}

    {/* Frente 3 — Dialog Cruce manual de eliminatoria */}
    {manualCrossCatId && tournament && (
      <ManualCrossDialog
        open={!!manualCrossCatId}
        onClose={() => setManualCrossCatId(null)}
        tournamentId={id}
        categoryId={manualCrossCatId}
        categoryLabel={
          (catOptions.find((c) => c.value === manualCrossCatId)?.label) ?? "Categoría"
        }
        groups={((allStandings as any)[manualCrossCatId] ?? []).map((grp: any) => ({
          label: grp.label,
          size: grp.rows?.length ?? 0,
        }))}
        onGenerated={() => invalidateBracket()}
      />
    )}

    {/* Selector de categoría al crear desde un hueco de la rejilla */}
    {pickCatFor && tournament && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setPickCatFor(null)}>
        <div className="bg-card border border-border rounded-lg p-5 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
          <p className="text-sm font-semibold text-foreground">¿Para qué categoría?</p>
          <div className="grid grid-cols-1 gap-2">
            {tournament.categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => { setCreateAt(pickCatFor); setCreateMatchCatId(cat.id); setPickCatFor(null); }}
                className="text-left px-3 py-2 rounded-md border border-border text-sm text-foreground hover:border-[rgba(212,175,55,0.4)] hover:bg-secondary/40 transition-colors"
              >
                {catOptions.find((c) => c.value === cat.id)?.label ?? cat.id}
              </button>
            ))}
          </div>
          <button onClick={() => setPickCatFor(null)} className="text-xs text-muted-foreground hover:text-foreground">Cancelar</button>
        </div>
      </div>
    )}

    {/* Frente 2 — Dialog Crear partido a mano */}
    {createMatchCatId && tournament && (
      <MatchCreateDialog
        open={!!createMatchCatId}
        onClose={() => { setCreateMatchCatId(null); setCreateAt(null); }}
        tournamentId={id}
        categoryId={createMatchCatId}
        initialDate={createAt?.date}
        initialCourt={createAt?.court}
        timeZone={tournamentTimeZone(tournament)}
        league={league}
        categoryLabel={
          (catOptions.find((c) => c.value === createMatchCatId)?.label) ?? "Categoría"
        }
        groups={((allStandings as any)[createMatchCatId] ?? []).map((grp: any) => ({
          id: grp.id,
          label: grp.label,
        }))}
        pairs={groupByPair(
          registrations.filter(
            (r: any) => r.categoryId === createMatchCatId && r.status === "CONFIRMED",
          ),
        ).map((p) => ({
          userId: p.primary.userId,
          partnerId: p.primary.partnerId ?? null,
          label: p.primary.partner
            ? `${p.primary.user.name} / ${p.primary.partner.name}`
            : p.primary.user.name,
        }))}
        schedule={tournament.schedule}
        durations={tournament}
        lock={lockOpts(createMatchCatId)}
        onGroupsLocked={(retry) => lockedPrompt.open(createMatchCatId, retry)}
        // Sin cambiar de pestaña: desde Horarios saltaba al Cuadro
        onCreated={() => refreshBracket()}
      />
    )}

    {editPairsMatch && tournament && (
      <MatchEditPairsDialog
        key={editPairsMatch.id}
        open={!!editPairsMatch}
        onClose={() => setEditPairsMatch(null)}
        matchId={editPairsMatch.id}
        categoryLabel={
          (catOptions.find((c) => c.value === editPairsMatch.categoryId)?.label) ?? "Categoría"
        }
        pairs={groupByPair(
          registrations.filter(
            (r: any) => r.categoryId === editPairsMatch.categoryId && r.status === "CONFIRMED",
          ),
        ).map((p) => ({
          userId: p.primary.userId,
          partnerId: p.primary.partnerId ?? null,
          label: p.primary.partner
            ? `${p.primary.user.name} / ${p.primary.partner.name}`
            : p.primary.user.name,
        }))}
        team1UserIds={(editPairsMatch.players ?? []).filter((p: any) => p.team === 1).map((p: any) => p.userId)}
        team2UserIds={(editPairsMatch.players ?? []).filter((p: any) => p.team === 2).map((p: any) => p.userId)}
        lock={editPairsMatch.categoryId ? lockOpts(editPairsMatch.categoryId) : undefined}
        onGroupsLocked={editPairsMatch.categoryId ? (retry) => lockedPrompt.open(editPairsMatch.categoryId, retry) : undefined}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["matches", id] });
          qc.invalidateQueries({ queryKey: ["bracket", id] });
          qc.invalidateQueries({ queryKey: ["standings", id] });
        }}
      />
    )}

    <GroupsLockedPrompt
      tournamentId={id}
      categoryId={lockedPrompt.categoryId}
      categoryLabel={catOptions.find((c) => c.value === lockedPrompt.categoryId)?.label ?? "la categoría"}
      onClose={lockedPrompt.close}
      onForce={lockedPrompt.force}
    />

    {editStatsTarget && (
      <GroupMemberStatsDialog
        key={`${editStatsTarget.groupId}-${editStatsTarget.userId}`}
        open={!!editStatsTarget}
        onClose={() => setEditStatsTarget(null)}
        tournamentId={id}
        categoryId={editStatsTarget.categoryId}
        groupId={editStatsTarget.groupId}
        userId={editStatsTarget.userId}
        pairLabel={editStatsTarget.pairLabel}
        initial={editStatsTarget.initial}
        onSaved={() => qc.invalidateQueries({ queryKey: ["standings", id] })}
      />
    )}

    {/* Bloque 5 — Dialog Reestructurar grupos */}
    {restructureOpen && bracketCatId && tournament && (() => {
      const cat = tournament.categories.find((c) => c.id === bracketCatId);
      const totalPairs = cat?.confirmedCount ?? 0;
      const currentGroups = ((allStandings as any)[bracketCatId]?.length ?? 0);
      const finishedInGroups = bracketMatches.filter(
        (m: any) => m.categoryId === bracketCatId && m.phase === "GROUPS" && m.isResult,
      ).length;
      const requiresForce = finishedInGroups > 0;
      const confirmOk = !requiresForce || restructureConfirm === "REESTRUCTURAR";
      const groupSizesValid = restructureNumGroups >= 1 && restructureNumGroups <= 16 && totalPairs >= restructureNumGroups * 3;

      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setRestructureOpen(false)}>
          <div className="bg-card border border-border rounded-lg max-w-md w-full p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="text-base font-semibold text-foreground">Reestructurar grupos</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {cat ? categoryLabel(cat, "full") : ""} — {totalPairs} parejas confirmadas
              </p>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1">Nuevo nº de grupos</label>
              <div className="grid grid-cols-6 gap-2">
                {[3, 4, 5, 6, 7, 8].map((n) => {
                  const disabled = totalPairs < n * 3;
                  const isActive = restructureNumGroups === n;
                  return (
                    <button
                      key={n}
                      onClick={() => setRestructureNumGroups(n)}
                      disabled={disabled}
                      className={`py-2 rounded-md text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-[#D4AF37] text-background"
                          : "bg-secondary/50 text-foreground hover:bg-secondary"
                      } ${disabled ? "opacity-30 cursor-not-allowed" : ""}`}
                      title={disabled ? `Necesitas ≥ ${n * 3} parejas` : ""}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Actual: {currentGroups} grupos. Reparto: serpentine por SPA si el torneo usa semillas, aleatorio si no.
              </p>
            </div>

            {requiresForce && (
              <div className="rounded-md border border-red-500/40 bg-red-500/5 p-3 space-y-2">
                <p className="text-xs text-red-400">
                  <span className="font-semibold">⚠️ Acción destructiva.</span> Hay {finishedInGroups} partido{finishedInGroups > 1 ? "s" : ""} con resultado en la fase de grupos. Reestructurar los borrará permanentemente.
                </p>
                <p className="text-[10px] text-muted-foreground">
                  La fase eliminatoria NO se toca. Escribe <code className="font-mono text-red-400">REESTRUCTURAR</code> para confirmar:
                </p>
                <input
                  type="text"
                  value={restructureConfirm}
                  onChange={(e) => setRestructureConfirm(e.target.value)}
                  className="w-full rounded-md border border-red-500/40 bg-background px-2 py-1 text-xs text-foreground"
                  placeholder="REESTRUCTURAR"
                />
              </div>
            )}

            {!groupSizesValid && (
              <p className="text-xs text-amber-400">
                No es posible distribuir {totalPairs} parejas en {restructureNumGroups} grupos (mínimo 3 parejas/grupo).
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setRestructureOpen(false)}
                className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                disabled={restructureGroupsMut.isPending}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  restructureGroupsMut.mutate(
                    {
                      catId: bracketCatId,
                      numGroups: restructureNumGroups,
                      force: requiresForce,
                    },
                    { onSuccess: () => setRestructureOpen(false) },
                  );
                }}
                disabled={
                  !confirmOk ||
                  !groupSizesValid ||
                  restructureNumGroups === currentGroups ||
                  restructureGroupsMut.isPending
                }
                className="px-3 py-1.5 text-xs font-semibold text-background bg-[#D4AF37] hover:bg-[#D4AF37]/80 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors"
              >
                {restructureGroupsMut.isPending ? "Reestructurando…" : "Reestructurar"}
              </button>
            </div>
          </div>
        </div>
      );
    })()}

      <ConfirmModal
        open={!!forceResultAsk}
        title="¿Registrar el resultado igualmente?"
        description={`${forceResultAsk?.message ?? ""} Recalculará clasificación y avance.`}
        confirmLabel="Registrar igualmente"
        onClose={() => setForceResultAsk(null)}
        onConfirm={() => { const retry = forceResultAsk?.retry; setForceResultAsk(null); retry?.(); }}
      />

    <ConfirmModal
      open={showDeleteModal}
      title={`Eliminar ${word}`}
      // Decía «no se puede deshacer» y luego «se puede restaurar» (D12)
      description={canRestore
        ? `¿Eliminar «${tournament?.name}»? Dejará de verse en el panel y en la app. Podrás restaurarlo desde Torneos → Eliminados.`
        : `¿Eliminar «${tournament?.name}»? Dejará de verse en el panel y en la app. Solo AMT puede restaurarlo: pídeselo si lo necesitas.`}
      confirmLabel="Eliminar"
      danger
      loading={deleteTournament.isPending}
      onClose={() => setShowDeleteModal(false)}
      onConfirm={() => deleteTournament.mutate(undefined)}
    />

    {availRegId && (
      <AvailabilityModal registrationId={availRegId} onClose={() => setAvailRegId(null)} canEdit={canEdit} />
    )}

    {enrollOpen && tournament && (
      <EnrollTeamModal
        tournament={tournament}
        onEnrolled={(regId) => { setAvailRegId(regId); }}
        onClose={() => setEnrollOpen(false)}
      />
    )}

    {movePair && tournament && (
      <MoveCategoryModal
        pair={movePair}
        categories={tournament.categories}
        saving={moveCategory.isPending}
        onSave={(newCategoryId) =>
          moveCategory.mutate({ registrationId: movePair.primary.id, newCategoryId })
        }
        onClose={() => setMovePair(null)}
      />
    )}

    {replaceReg && (
      <ReplacePartnerModal
        registration={replaceReg}
        tournamentId={id}
        timeZone={tournamentTimeZone(tournament)}
        onClose={() => setReplaceReg(null)}
      />
    )}

    {paymentOf && (
      <PaymentModal
        registration={paymentOf.reg}
        player={paymentOf.player}
        tournamentId={id}
        clubId={tournament?.club?.id}
        timeZone={tournamentTimeZone(tournament)}
        onClose={() => setPaymentOf(null)}
      />
    )}

    {payPairOf && (
      <PayPairModal
        registration={payPairOf}
        tournamentId={id}
        clubId={tournament?.club?.id}
        timeZone={tournamentTimeZone(tournament)}
        onClose={() => setPayPairOf(null)}
      />
    )}

    {resultMatch && (
      <ResultModal
        match={resultMatch}
        onClose={() => { setResultMatch(null); setResultCorrection(false); }}
        onSave={saveResult}
        saving={savingResultId === resultMatch.id}
        isCorrection={resultCorrection}
      />
    )}

    <ShareViewerModal
      open={showShare}
      onClose={() => setShowShare(false)}
      tournamentId={id}
      tournamentName={tournament?.name}
    />

    <ConfirmModal
      open={!!regenCatId}
      title="Regenerar cuadro completo"
      description={
        "Esto borrará todos los partidos no jugados de esta categoría y regenerará los grupos desde cero. Si hay partidos jugados se mostrará un error." +
        (regenCatId && isPublishedDraw(regenCatId)
          ? " El cuadro está publicado: al regenerarlo queda sin publicar, y hay que volver a publicarlo (en Horarios o en la preparación) para avisar a los inscritos de sus partidos."
          : "")
      }
      confirmLabel="Regenerar cuadro"
      focusCancel
      loading={regenerateBracket.isPending}
      onClose={() => { setRegenCatId(null); setRegenForceLocked(false); }}
      onConfirm={() => regenCatId && regenerateBracket.mutate({ categoryId: regenCatId, forceLocked: regenForceLocked })}
    />

    <ConfirmModal
      open={!!regenElimCatId}
      title="Regenerar eliminatorias"
      description="Borrará los partidos de eliminatoria no jugados y recalculará los emparejamientos según la clasificación de grupos actual. Los partidos de grupos y sus resultados no se tocan."
      confirmLabel="Regenerar eliminatorias"
      focusCancel
      loading={regenerateElimination.isPending}
      onClose={() => setRegenElimCatId(null)}
      onConfirm={() => regenElimCatId && regenerateElimination.mutate({ categoryId: regenElimCatId })}
    />

    <ConfirmModal
      open={!!confirmCancel}
      title="Cancelar inscripción"
      description={`¿Cancelar la inscripción de ${confirmCancel?.name ?? ""}? Esta acción notificará al siguiente en lista de espera.`}
      confirmLabel="Sí, cancelar"
      danger
      onConfirm={() => {
        if (confirmCancel) {
          setUpdatingIds(new Set(confirmCancel.ids));
          bulkStatus.mutate({ ids: confirmCancel.ids, status: "CANCELLED" });
        }
        setConfirmCancel(null);
      }}
      onClose={() => setConfirmCancel(null)}
    />

    <ConfirmModal
      open={!!confirmBulk}
      title={`Cambiar estado en bloque (${confirmBulk?.count ?? 0} parejas)`}
      description={`¿Confirmas cambiar el estado de ${confirmBulk?.count ?? 0} inscripción(es) a «${registrationStatusLabel(confirmBulk?.status ?? "")}»? Esta acción no se puede deshacer.`}
      confirmLabel="Sí, confirmar"
      danger={confirmBulk?.status === "CANCELLED" || confirmBulk?.status === "REJECTED"}
      onConfirm={() => {
        if (confirmBulk) {
          bulkStatus.mutate({ ids: confirmBulk.ids, status: confirmBulk.status });
        }
        setConfirmBulk(null);
      }}
      onClose={() => setConfirmBulk(null)}
    />

    <ConfirmModal
      open={!!forcePrompt}
      title="¿Forzar el cambio?"
      description={forcePrompt?.message ?? ""}
      confirmLabel="Forzar"
      onConfirm={() => {
        if (forcePrompt) {
          setUpdatingIds(new Set(forcePrompt.ids));
          bulkStatus.mutate({ ids: forcePrompt.ids, status: forcePrompt.status, force: true });
        }
        setForcePrompt(null);
      }}
      onClose={() => setForcePrompt(null)}
    />

    <ConfirmModal
      open={!!deleteCatId}
      title="Eliminar categoría"
      description="No se puede deshacer. Si la categoría ya tiene inscripciones o partidos, antes de borrar nada te diremos qué se elimina con ella."
      confirmLabel="Sí, eliminar"
      danger
      loading={deleteCatMut.isPending}
      onClose={() => setDeleteCatId(null)}
      onConfirm={() => { if (deleteCatId) deleteCatMut.mutate({ catId: deleteCatId }); }}
    />

    <ConfirmModal
      open={deleteBlocked !== null}
      title="No se puede eliminar"
      description={deleteBlocked ?? ""}
      cancelLabel="Entendido"
      hideConfirm
      onClose={() => setDeleteBlocked(null)}
      onConfirm={() => setDeleteBlocked(null)}
    />

    <ConfirmModal
      open={!!cascadeCat}
      title="La categoría tiene datos"
      description={cascadeCat?.message ?? ""}
      confirmLabel="Borrar todo"
      danger
      loading={deleteCatMut.isPending}
      onClose={() => setCascadeCat(null)}
      // Se cierra al borrar (onSuccess): mientras, enseña la carga
      onConfirm={() => { if (cascadeCat) deleteCatMut.mutate({ catId: cascadeCat.catId, force: true }); }}
    />


    </>
  );
}
