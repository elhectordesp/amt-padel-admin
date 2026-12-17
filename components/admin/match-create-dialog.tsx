/**
 * MatchCreateDialog — Crear un partido A MANO (Frente 2).
 *
 * Permite al admin crear un partido dentro de un grupo (fase GROUPS) o suelto
 * en una fase de eliminatoria, eligiendo opcionalmente las dos parejas, la hora
 * y la pista. Llama a createManualMatch.
 */

"use client";

import { useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { adminService } from "@/lib/services/admin";
import { zonedDateTimeToIso } from "@/lib/utils/time-zone";
import {
  hhmmToMinutes,
  outsideScheduleIssue,
  phaseDuration,
  type MatchDurations,
  type ScheduleDayLike,
} from "@/lib/utils/schedule-windows";
import { isGroupsLocked } from "@/lib/utils/groups-lock";
import type { GroupsLockOptions } from "@/types/preparation";

export interface MatchCreateGroup {
  id: string;
  label: string;
}
export interface MatchCreatePair {
  userId: string;
  partnerId: string | null;
  label: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  tournamentId: string;
  categoryId: string;
  categoryLabel: string;
  groups: MatchCreateGroup[];
  pairs: MatchCreatePair[];
  onCreated?: () => void;
  /** Prefill al crear desde un hueco de la rejilla ("YYYY-MM-DDTHH:MM" en la zona del torneo y nombre de pista). */
  initialDate?: string;
  initialCourt?: string;
  /** Zona del torneo: la hora escrita es de esa zona. */
  timeZone: string;
  /** Jornadas del torneo y duración de sus partidos: para avisar si la hora cae fuera de los tramos. */
  schedule?: ScheduleDayLike[] | null;
  durations?: MatchDurations | null;
  /** «Cambiar sin avisar» el bloqueo del cuadro publicado (un partido de grupos). */
  lock?: GroupsLockOptions;
  /**
   * El back lo ha rechazado por el cuadro publicado (409 GROUPS_LOCKED): la
   * ficha ofrece ocultarlo o forzar, y su «Cambiar sin avisar» llama a `retryForced`, que
   * repite esta petición una vez con forceLocked.
   */
  onGroupsLocked?: (retryForced: () => void) => void;
  /**
   * Una liga: en un grupo se elige la jornada (cada partido de grupos lleva la
   * suya) y no se pone fecha ni pista, que van por el calendario de la liga.
   */
  league?: boolean;
}

const PHASES = [
  { value: "R32", label: "Dieciseisavos (R32)" },
  { value: "R16", label: "Octavos (R16)" },
  { value: "QF", label: "Cuartos" },
  { value: "SF", label: "Semifinal" },
  { value: "FINAL", label: "Final" },
  { value: "CONSOLATION", label: "Consolación" },
];

export function MatchCreateDialog({
  open,
  onClose,
  tournamentId,
  categoryId,
  categoryLabel,
  groups,
  pairs,
  onCreated,
  initialDate,
  initialCourt,
  timeZone,
  schedule,
  durations,
  lock,
  onGroupsLocked,
  league,
}: Props) {
  const [target, setTarget] = useState<string>(groups[0]?.id ?? "free"); // groupId | "free"
  const [phase, setPhase] = useState("QF");
  const [team1, setTeam1] = useState("");
  const [team2, setTeam2] = useState("");
  const [date, setDate] = useState(initialDate ?? "");
  const [court, setCourt] = useState(initialCourt ?? "");
  const [round, setRound] = useState("1");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const pairBy = (uid: string) => pairs.find((p) => p.userId === uid) ?? null;
  const sameTeam = team1 && team2 && team1 === team2;
  // La jornada solo se elige en un partido de un grupo de una liga
  const pickRound = !!league && target !== "free";
  const roundNumber = Number(round);
  const invalidRound = pickRound && (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 99);
  // Fuera de los tramos de la jornada se puede crear (el admin manda), pero
  // avisando: antes se creaba sin decir nada (p. ej. en el hueco de las 22:00)
  const when = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(date);
  const startMin = when ? hhmmToMinutes(when[2]) : null;
  const scheduleIssue = when && startMin != null
    ? outsideScheduleIssue(schedule, when[1], startMin, phaseDuration(durations, target === "free" ? phase : "GROUPS"))
    : null;

  // forceLocked: solo esta vez, desde el «Cambiar sin avisar» del diálogo de la ficha
  const save = async (forceLocked: boolean) => {
    if (sameTeam || invalidRound) return;
    setSaving(true);
    try {
      const t1 = pairBy(team1);
      const t2 = pairBy(team2);
      await adminService.tournaments.createManualMatch(tournamentId, {
        categoryId,
        ...(target === "free" ? { phase } : { groupId: target }),
        ...(t1 ? { team1: { userId: t1.userId, partnerId: t1.partnerId } } : {}),
        ...(t2 ? { team2: { userId: t2.userId, partnerId: t2.partnerId } } : {}),
        // Lo escrito es hora del torneo (con new Date() era la del navegador).
        // Una liga no pide fecha ni pista aquí: van por su calendario
        ...(!league && date ? { date: zonedDateTimeToIso(date, timeZone) } : {}),
        ...(!league && court.trim() ? { court: court.trim() } : {}),
        ...(pickRound ? { round: roundNumber } : {}),
      }, forceLocked ? { forceLocked: true } : lock);
      toast.success("Partido creado");
      onCreated?.();
      onClose();
    } catch (e: any) {
      // Cuadro publicado: se ofrece ocultarlo o forzar (sin cerrar el diálogo).
      // El mensaje del back viene en el ApiError (con e.response.data.message
      // salía siempre el genérico)
      if (isGroupsLocked(e) && onGroupsLocked && !forceLocked) onGroupsLocked(() => void save(true));
      else toast.error(e instanceof Error && e.message ? e.message : "No se pudo crear el partido");
    } finally {
      setSaving(false);
    }
  };
  const submit = () => save(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-card border border-border rounded-xl shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-foreground" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Crear partido a mano</h2>
              <p className="text-xs text-muted-foreground">{categoryLabel}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground" aria-label="Cerrar">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <label className="block">
            <span className="text-xs text-muted-foreground">Ubicación</span>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.label} (fase de grupos)</option>
              ))}
              <option value="free">Suelto (eliminatoria)</option>
            </select>
          </label>

          {target === "free" && (
            <label className="block">
              <span className="text-xs text-muted-foreground">Fase</span>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
              >
                {PHASES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-1 gap-2">
            <label className="block">
              <span className="text-xs text-muted-foreground">Pareja 1 (opcional)</span>
              <select value={team1} onChange={(e) => setTeam1(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground">
                <option value="">— sin asignar —</option>
                {pairs.map((p) => (
                  <option key={p.userId} value={p.userId}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">Pareja 2 (opcional)</span>
              <select value={team2} onChange={(e) => setTeam2(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground">
                <option value="">— sin asignar —</option>
                {pairs.map((p) => (
                  <option key={p.userId} value={p.userId}>{p.label}</option>
                ))}
              </select>
            </label>
          </div>

          {pickRound && (
            <label className="block">
              <span className="text-xs text-muted-foreground">Jornada</span>
              <input
                type="number"
                min={1}
                max={99}
                step={1}
                value={round}
                onChange={(e) => setRound(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
              />
            </label>
          )}

          {league ? (
            <p className="text-[11px] text-muted-foreground">
              La fecha, la hora y la pista se ponen después, desde el «Calendario» de la liga.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs text-muted-foreground">Hora (opcional)</span>
                <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-foreground">Pista (opcional)</span>
                <input type="text" value={court} onChange={(e) => setCourt(e.target.value)} placeholder="Pista 1" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
              </label>
            </div>
          )}

          {invalidRound && (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
              La jornada es un número entre 1 y 99.
            </div>
          )}

          {!league && scheduleIssue && (
            <div role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs text-amber-400">
              Fuera del horario del torneo: {scheduleIssue} Puedes crearlo igualmente.
            </div>
          )}

          {sameTeam && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
              Las dos parejas no pueden ser la misma.
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button size="sm" onClick={submit} disabled={saving || !!sameTeam || invalidRound}>
            {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
            Crear partido
          </Button>
        </div>
      </div>
    </div>
  );
}
