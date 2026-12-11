"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Ban, Copy, Globe, Loader2, MapPin, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { RuedaCloneDialog } from "@/components/admin/rueda/rueda-clone-dialog";
import { TOURNAMENT_STATUS_COLOR, tournamentStatusLabel } from "@/lib/constants";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { isDeleteBlockedByPayments } from "@/lib/utils/delete-blocked";
import { formatPlayerPrice } from "@/lib/utils/rueda";
import { ruedaRulesSummary, ruedaWhenText } from "@/lib/utils/rueda-ficha";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import { useRestoreTournament } from "@/lib/use-restore-tournament";
import { useRole } from "@/lib/use-role";
import type { RuedaView, Tournament } from "@/types";

interface Props {
  tournament: Tournament;
  view:       RuedaView;
  /** Puede cambiar la rueda (publicarla, cancelarla, duplicarla, borrarla). */
  canEdit:    boolean;
  /**
   * Las acciones de la rueda que van con las de siempre: empezar, terminar y
   * reabrir (según su fase). Salen primero, a la izquierda de publicar.
   */
  actions?:   React.ReactNode;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-sm text-foreground">{children}</div>
    </div>
  );
}

/**
 * La cabecera de la ficha: nombre, estado, cuándo y dónde, las cifras de la
 * rueda y sus acciones: publicar (un borrador), cancelar, duplicar y eliminar.
 * Las que dependen de la fase de la rueda (empezar, terminar y reabrir) entran
 * por `actions`.
 */
export function RuedaHeader({ tournament, view, canEdit, actions }: Props) {
  const qc = useQueryClient();
  const router = useRouter();
  const { role } = useRole();
  const restoreTournament = useRestoreTournament();
  const id = tournament.id;
  const timeZone = tournamentTimeZone(tournament);
  const category = tournament.categories[0];

  const [confirm, setConfirm] = useState<"publish" | "cancel" | "delete" | null>(null);
  const [cloning, setCloning] = useState(false);
  // «Confirma para…» del back al borrar una rueda en curso o con inscripciones: se pregunta una vez más
  const [forceDelete, setForceDelete] = useState<string | null>(null);
  // Borrar una rueda con cobros: el mensaje del back, en un aviso que no se va solo
  const [deleteBlocked, setDeleteBlocked] = useState<string | null>(null);

  const publishMut = useMutation({
    mutationFn: () => adminService.tournaments.publish(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      qc.invalidateQueries({ queryKey: ruedaViewQK(id), exact: true });
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success("Rueda publicada: inscripciones abiertas");
      setConfirm(null);
    },
    onError: (err: Error) => {
      setConfirm(null);
      toast.error(err.message || "No se pudo publicar la rueda");
    },
  });

  // Se cancela desde aquí (Editar lleva a la ficha), también con la rueda empezada;
  // una ya cancelada o terminada no
  const canCancel = canEdit && tournament.status !== "CANCELLED" && tournament.status !== "FINISHED";
  const cancelMut = useMutation({
    mutationFn: () => adminService.tournaments.update(id, { status: "CANCELLED" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", id] });
      qc.invalidateQueries({ queryKey: ruedaViewQK(id), exact: true });
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success("Rueda cancelada");
      setConfirm(null);
    },
    onError: (err: Error) => {
      setConfirm(null);
      toast.error(err.message || "No se pudo cancelar la rueda");
    },
  });

  // Borrar es lógico: AMT lo puede deshacer; un club no, se lo pide a AMT
  const canRestore = role === "admin";
  const deleteMut = useMutation({
    mutationFn: (force?: boolean) => adminService.tournaments.delete(id, force),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success("Rueda eliminada", canRestore
        ? { action: { label: "Deshacer", onClick: () => restoreTournament.mutate(id) }, duration: 10_000 }
        : undefined);
      router.push("/ruedas");
    },
    onError: (err: Error, force) => {
      setConfirm(null);
      // Con cobros no se borra, ni forzándolo: se dice qué hacer, sin «¿Eliminar igualmente?»
      if (isDeleteBlockedByPayments(err)) {
        setForceDelete(null);
        setDeleteBlocked(err.message);
        return;
      }
      if (!force && /Confirma para/i.test(err.message)) {
        setForceDelete(err.message);
        return;
      }
      setForceDelete(null);
      toast.error(err.message || "No se pudo eliminar la rueda");
    },
  });

  const players = category ? `${category.occupiedCount} de ${category.totalSpots}` : "—";
  const rounds = view.rounds.length > 0
    ? `${view.rounds.length} de ${view.maxRounds}`
    : `Caben ${view.maxRounds}`;

  return (
    <div className="bg-card border border-border rounded-lg p-4 sm:p-5 max-[1024px]:p-3">
      <div className="flex flex-col gap-4 max-[1024px]:gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-heading text-xl text-foreground">{tournament.name}</h2>
            <span className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border text-[#D4AF37] bg-[#D4AF37]/10 border-[#D4AF37]/40">
              RUEDA
            </span>
            <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${TOURNAMENT_STATUS_COLOR[tournament.status]}`}>
              {tournamentStatusLabel(tournament.status, "RUEDA")}
            </span>
          </div>
          <div className="flex items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-muted-foreground flex-wrap">
            <span>{ruedaWhenText(tournament.startDate, tournament.endDate, timeZone)}</span>
            <span className="flex items-center gap-1.5 min-w-0">
              <MapPin size={14} className="text-[#D4AF37] shrink-0" />
              <span className="truncate">{tournament.club?.name ?? ""}</span>
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{ruedaRulesSummary(view.config)}</p>
        </div>

        {/* En el móvil, las cuatro acciones caben en una fila (`Cancelar rueda` se queda en `Cancelar`): sin ella, la última baja sola a otra línea */}
        <div className="flex items-center gap-2 max-sm:gap-1.5 flex-wrap sm:flex-nowrap shrink-0">
          {actions}
          {canEdit && tournament.status === "DRAFT" && (
            <button
              onClick={() => setConfirm("publish")}
              disabled={publishMut.isPending}
              className="inline-flex items-center gap-1.5 px-3 max-sm:px-2.5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-60 text-[#0C0C0C] text-sm font-semibold transition-colors"
            >
              {publishMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
              Publicar
            </button>
          )}
          {canCancel && (
            <button
              onClick={() => setConfirm("cancel")}
              disabled={cancelMut.isPending}
              aria-label="Cancelar rueda"
              className="inline-flex items-center gap-1.5 px-3 max-sm:px-2.5 py-2 rounded-md border border-border text-sm font-medium text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/5 disabled:opacity-60 transition-colors"
            >
              {cancelMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />}
              Cancelar<span className="max-sm:hidden"> rueda</span>
            </button>
          )}
          {canEdit && (
            <>
              <button
                onClick={() => setCloning(true)}
                title="Duplicar la rueda"
                aria-label="Duplicar la rueda"
                className="p-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              >
                <Copy size={15} />
              </button>
              <button
                onClick={() => setConfirm("delete")}
                title="Eliminar la rueda"
                aria-label="Eliminar la rueda"
                className="p-2 rounded-md border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/5 transition-colors"
              >
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-4 max-[1024px]:mt-2 max-[1024px]:pt-2 max-[1024px]:gap-2">
        <Stat label="Jugadores">{players}</Stat>
        <Stat label="Precio">{category ? `${formatPlayerPrice(category.price ?? 0)} por jugador` : "—"}</Stat>
        <Stat label="Ronda">{view.roundMinutes} min</Stat>
        <Stat label="Rondas">{rounds}</Stat>
      </div>

      <ConfirmModal
        open={confirm === "publish"}
        title="Publicar la rueda"
        description={`Se abren las inscripciones de «${tournament.name}». No se avisa a los jugadores.`}
        confirmLabel="Publicar"
        loading={publishMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => publishMut.mutate()}
      />
      <ConfirmModal
        open={confirm === "cancel"}
        title="Cancelar la rueda"
        description={`¿Cancelar «${tournament.name}»? No se puede deshacer. Los partidos que no tengan resultado se quedan sin jugar y los cobros no se tocan.`}
        confirmLabel="Cancelar rueda"
        cancelLabel="No cancelar"
        danger
        loading={cancelMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => cancelMut.mutate()}
      />
      <ConfirmModal
        open={confirm === "delete"}
        title="Eliminar la rueda"
        description={canRestore
          ? `¿Eliminar «${tournament.name}»? Dejará de verse en el panel. Podrás restaurarla desde Torneos → Eliminados.`
          : `¿Eliminar «${tournament.name}»? Dejará de verse en el panel. Solo AMT puede restaurarla: pídeselo si lo necesitas.`}
        confirmLabel="Eliminar"
        danger
        loading={deleteMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => deleteMut.mutate(undefined)}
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
        open={forceDelete !== null}
        title="¿Eliminar igualmente?"
        description={forceDelete ?? ""}
        confirmLabel="Eliminar igualmente"
        danger
        loading={deleteMut.isPending}
        onClose={() => setForceDelete(null)}
        onConfirm={() => deleteMut.mutate(true)}
      />
      {cloning && <RuedaCloneDialog tournament={tournament} onClose={() => setCloning(false)} />}
    </div>
  );
}
