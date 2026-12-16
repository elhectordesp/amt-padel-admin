"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { useGroupsLockedPrompt } from "@/lib/use-groups-locked-prompt";

const FORCE_CONFIRM = /Confirma para/i;

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? (err as Error)?.message ?? fallback;

/** Cómo pregunta la pantalla un «Confirma para…» o un choque que se puede confirmar (`useForceConfirm().ask`). */
type AskForce = (
  message: string,
  retry: () => void,
  options?: { title?: string; confirmLabel?: string; consequences?: string[] },
) => void;

/**
 * Lo que se hace con los partidos desde Horarios de un torneo (R3 E3b): cambiar
 * su fecha y pista, moverlos por la rejilla, borrarlos, reabrirlos y asignar los
 * horarios solos. Cada aviso del back que se puede confirmar («Confirma para…»,
 * un choque de pista u hora) se pregunta con `askForce` y se repite forzado; el
 * 409 de los grupos bloqueados (cuadro publicado) lo atiende `lockedPrompt`.
 * Publicar y despublicar son de `useSchedulePublishing`.
 *
 * Los partidos de la ficha son la consulta `["bracket", id]`: lo que cambia aquí
 * la invalida (y la clasificación o el torneo cuando el cambio los afecta).
 */
export function useScheduleMatchActions(
  tournamentId: string,
  { askForce, lockedPrompt }: { askForce: AskForce; lockedPrompt: ReturnType<typeof useGroupsLockedPrompt> },
) {
  const qc = useQueryClient();
  const [warnings, setWarnings] = useState<{ pair: string; phase: string; category: string }[]>([]);

  const refreshMatches = () => {
    for (const key of ["matches", "bracket"]) void qc.invalidateQueries({ queryKey: [key, tournamentId] });
  };
  const refreshResults = () => {
    refreshMatches();
    void qc.invalidateQueries({ queryKey: ["standings", tournamentId] });
  };

  /**
   * Fecha, pista y árbitro de un partido. Con choques y sin forzar, el back no
   * guarda y devuelve cuáles son: quien llama los enseña y repite con `force`.
   */
  const patchMatch = useMutation({
    mutationFn: ({ matchId, data }: { matchId: string; data: { date?: string; court?: string; referee?: string | null; force?: boolean } }) =>
      adminService.schedule.patchMatch(matchId, data),
    onSuccess: (res, { data }) => {
      if (res.conflicts?.length > 0 && !data.force) return;
      toast.success("Partido actualizado");
      refreshMatches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Mover un partido por la rejilla: con choques, se pregunta si moverlo igualmente. */
  const moveMatch = useMutation({
    mutationFn: ({ matchId, data }: { matchId: string; data: { date?: string; court?: string; force?: boolean } }) =>
      adminService.schedule.patchMatch(matchId, data),
    onSuccess: (res, { matchId, data }) => {
      if (res.conflicts?.length > 0 && !data.force) {
        askForce("Al mover el partido ahí hay choques.", () => moveMatch.mutate({ matchId, data: { ...data, force: true } }), {
          title: "¿Mover el partido igualmente?",
          confirmLabel: "Mover igualmente",
          consequences: res.conflicts.map((c) => c.description),
        });
        return;
      }
      toast.success("Partido movido");
      refreshMatches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  type DeleteVars = { matchId: string; force?: boolean; categoryId?: string; forceLocked?: boolean };
  /** Borrar un partido a mano; uno de grupos con el cuadro publicado da 409 y se ofrece ocultarlo o forzar. */
  const deleteMatch = useMutation({
    mutationFn: ({ matchId, force, forceLocked }: DeleteVars) =>
      adminService.tournaments.deleteMatch(matchId, force, { forceLocked }),
    onSuccess: () => {
      toast.success("Partido borrado");
      refreshResults();
    },
    onError: (e: unknown, vars) => {
      if (vars.categoryId && !vars.forceLocked && lockedPrompt.onError(e, vars.categoryId, () => deleteMatch.mutate({ ...vars, forceLocked: true })))
        return;
      toast.error(errorMessage(e, "No se pudo borrar el partido"));
    },
  });

  /** Reabrir un partido: deshace su resultado y lo deja por jugar (reabrir una final reabre el torneo). */
  const reopenMatch = useMutation({
    mutationFn: ({ matchId, force }: { matchId: string; force?: boolean }) => adminService.tournaments.unfinishMatch(matchId, force),
    onSuccess: (saved) => {
      toast.success(
        saved.spaRecalcScheduled
          ? "Partido reabierto (resultado deshecho). El SPA se actualizará esta noche."
          : "Partido reabierto (resultado deshecho)",
      );
      refreshResults();
      void qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
    },
    onError: (e: unknown, vars) => {
      const msg = errorMessage(e, "No se pudo reabrir el partido");
      // «Confirma para…»: la ronda siguiente ya se jugó o la eliminatoria ya está generada
      if (!vars.force && FORCE_CONFIRM.test(msg)) {
        askForce(msg, () => reopenMatch.mutate({ ...vars, force: true }), {
          title: "¿Reabrir el partido igualmente?",
          confirmLabel: "Reabrir igualmente",
        });
        return;
      }
      toast.error(msg);
    },
  });

  /** Asignar los horarios solos; con `force`, borra los no jugados y los recalcula desde cero. */
  const autoSchedule = useMutation({
    mutationFn: (force?: boolean) => adminService.tournaments.autoSchedule(tournamentId, force),
    onSuccess: (res) => {
      const unscheduled = res.unscheduledPlayers ?? [];
      setWarnings(unscheduled);
      if (unscheduled.length > 0) {
        toast.warning(`${res.count} partidos programados. ${unscheduled.length} partido(s) sin hueco: mira el aviso del calendario.`);
      } else {
        toast.success(`Se han asignado horarios a ${res.count} partidos`);
      }
      refreshMatches();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return {
    patchMatch,
    moveMatch,
    deleteMatch,
    reopenMatch,
    autoSchedule,
    /** Los partidos que el último «Asignar horarios» no pudo colocar. */
    warnings,
    clearWarnings: () => setWarnings([]),
  };
}
