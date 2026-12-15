"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/lib/toast";
import { useRole } from "@/lib/use-role";
import { useRestoreTournament } from "@/lib/use-restore-tournament";
import { adminService, type ScheduleConflict } from "@/lib/services/admin";
import { isDeleteBlockedByPayments } from "@/lib/utils/delete-blocked";

/**
 * El ciclo de vida de un torneo o una liga desde su ficha: duplicarlo y
 * borrarlo. Borrar es lógico: AMT lo puede deshacer (aquí mismo o desde
 * Torneos → Eliminados); un club no, se lo pide a AMT (D12). `base` es la
 * ruta de su listado (`/torneos` o `/ligas`), a la que se vuelve al borrar y
 * donde está la copia al duplicar.
 *
 * `deleteBlocked` es el mensaje del back cuando no se puede borrar por tener
 * cobros: lo comparte con el borrado de una categoría, que pasa por el mismo
 * aviso.
 */
export function useTournamentLifecycle(
  tournamentId: string,
  league: boolean,
  base: string,
  /**
   * El diálogo propio para el «Confirma para…» del back (torneo en curso o con
   * inscripciones): recibe el mensaje y cómo repetir el borrado forzado. Sin
   * él, la pregunta es la del navegador, como siempre (las pantallas de hoy).
   */
  { onNeedsForce }: { onNeedsForce?: (message: string, retryForced: () => void) => void } = {},
) {
  const router = useRouter();
  const qc = useQueryClient();
  const { role } = useRole();

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  // Borrar un torneo o una categoría con cobros: el mensaje del back, en un aviso que no se va solo
  const [deleteBlocked, setDeleteBlocked] = useState<string | null>(null);

  const duplicate = useMutation({
    mutationFn: () => adminService.tournaments.duplicate(tournamentId),
    onSuccess:  (t) => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(league ? "Liga duplicada" : "Torneo duplicado");
      router.push(`${base}/${t.id}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const canRestore = role === "admin";
  const restoreTournament = useRestoreTournament();

  const deleteTournament = useMutation({
    mutationFn: (force?: boolean) => adminService.tournaments.delete(tournamentId, force),
    onSuccess:  () => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(league ? "Liga eliminada" : "Torneo eliminado", canRestore
        ? { action: { label: "Deshacer", onClick: () => restoreTournament.mutate(tournamentId) }, duration: 10_000 }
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
      if (!force && /Confirma para/i.test(msg) && onNeedsForce) {
        setShowDeleteModal(false);
        onNeedsForce(msg, () => deleteTournament.mutate(true));
        return;
      }
      if (!force && /Confirma para/i.test(msg) &&
          typeof window !== "undefined" &&
          window.confirm(`${msg}\n\n¿Eliminarlo de todas formas?`)) {
        deleteTournament.mutate(true);
        return;
      }
      toast.error(msg || "No se pudo eliminar el torneo");
    },
  });

  return {
    duplicate, deleteTournament, canRestore,
    showDeleteModal, setShowDeleteModal, deleteBlocked, setDeleteBlocked,
  };
}

/**
 * El estado del torneo (Más → Estado): lo que falta para empezar y cómo va.
 * Solo se pide cuando se enseña (`enabled`).
 */
export function useTournamentStatus(tournamentId: string, enabled: boolean) {
  const {
    data: tournamentStatus, isLoading: loadingStatus, refetch: refetchStatus,
  } = useQuery({
    queryKey: ["tournament-status", tournamentId],
    queryFn:  () => adminService.tournaments.status(tournamentId),
    enabled,
    staleTime: 30_000,
  });
  return { tournamentStatus, loadingStatus, refetchStatus };
}

/**
 * Publicar el horario del torneo por categorías (o todas de golpe) y ocultarlo.
 * Publicar con conflictos no publica: los guarda en `pendingConflicts` y abre
 * el aviso (`showConflicts`), desde el que se puede forzar la categoría
 * `publishCatId`.
 */
export function useSchedulePublishing(tournamentId: string) {
  const qc = useQueryClient();

  const [publishCatId,     setPublishCatId]     = useState<string | null>(null);
  const [pendingConflicts, setPendingConflicts] = useState<ScheduleConflict[]>([]);
  const [showConflicts,    setShowConflicts]    = useState(false);
  const [unpublishCatId,   setUnpublishCatId]   = useState<string | null>(null);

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

  return {
    publishMut, publishAllMut, unpublishMut,
    publishCatId, setPublishCatId, pendingConflicts, showConflicts, setShowConflicts,
    unpublishCatId, setUnpublishCatId,
  };
}
