"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, Globe, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { DuplicateDialog } from "@/components/admin/torneo-a/duplicate-dialog";
import { useForceConfirm } from "@/components/admin/torneo-a/force-confirm";
import { tournamentStatusChip } from "@/components/admin/torneo-a/tournament-status-chip";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import type { MenuItem } from "@/components/ui/menu";
import { Stat } from "@/components/ui/stat";
import { adminService, ruedaViewQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRestoreTournament } from "@/lib/use-restore-tournament";
import { useRole } from "@/lib/use-role";
import { isDeleteBlockedByPayments } from "@/lib/utils/delete-blocked";
import { formatPlayerPrice } from "@/lib/utils/rueda";
import { ruedaRulesSummary, ruedaWhenText } from "@/lib/utils/rueda-ficha";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { RuedaView, Tournament } from "@/types";

interface Props {
  tournament: Tournament;
  view: RuedaView;
  /** Puede cambiar la rueda (publicarla, cancelarla, duplicarla, eliminarla). */
  canEdit: boolean;
  /**
   * La acción de fase de la rueda (empezar, terminar o reabrir, según su fase):
   * es la principal de la cabecera; sin ella, la principal es «Publicar» en un borrador.
   */
  phaseAction?: PageAction;
}

/**
 * La cabecera de la ficha de una rueda en A (R3 E5): nombre con su estado,
 * cuándo y dónde, las reglas en una línea, la acción principal (la de fase de la
 * rueda o «Publicar» en un borrador), «⋯» con duplicar, cancelar y eliminar, y
 * las cifras de la rueda debajo. Cada acción de «⋯» pide su confirmación; el
 * «Confirma para…» del back al eliminar se pregunta con un diálogo del panel.
 */
export function RuedaHeader({ tournament, view, canEdit, phaseAction }: Props) {
  const qc = useQueryClient();
  const router = useRouter();
  const force = useForceConfirm();
  const { role } = useRole();
  const restoreTournament = useRestoreTournament();
  const id = tournament.id;
  const timeZone = tournamentTimeZone(tournament);
  const category = tournament.categories[0];

  const [confirm, setConfirm] = useState<"publish" | "cancel" | "delete" | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  // Eliminar una rueda con cobros: el mensaje del back, en un aviso que no se va solo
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

  // Se cancela desde aquí, también con la rueda empezada; una ya cancelada o terminada no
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

  // Eliminar es lógico: AMT lo puede deshacer; un club no, se lo pide a AMT
  const canRestore = role === "admin";
  const deleteMut = useMutation({
    mutationFn: (forced?: boolean) => adminService.tournaments.delete(id, forced),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(
        "Rueda eliminada",
        canRestore ? { action: { label: "Deshacer", onClick: () => restoreTournament.mutate(id) }, duration: 10_000 } : undefined,
      );
      router.push("/ruedas");
    },
    onError: (err: Error, forced) => {
      setConfirm(null);
      // Con cobros no se elimina, ni forzándolo: se dice qué hacer, sin «¿Eliminar igualmente?»
      if (isDeleteBlockedByPayments(err)) {
        setDeleteBlocked(err.message);
        return;
      }
      if (!forced && /Confirma para/i.test(err.message)) {
        force.ask(err.message, () => deleteMut.mutate(true), { title: "¿Eliminar igualmente?", confirmLabel: "Eliminar igualmente" });
        return;
      }
      toast.error(err.message || "No se pudo eliminar la rueda");
    },
  });

  const status = [tournamentStatusChip(tournament.status, "RUEDA"), { tone: "event" as const, label: "Rueda" }];
  const players = category ? `${category.occupiedCount} de ${category.totalSpots}` : "—";
  const rounds = view.rounds.length > 0 ? `${view.rounds.length} de ${view.maxRounds}` : `Caben ${view.maxRounds}`;

  const publishAction: PageAction | undefined =
    canEdit && tournament.status === "DRAFT" ? { label: "Publicar", icon: Globe, onSelect: () => setConfirm("publish") } : undefined;

  const menu: MenuItem[] = canEdit
    ? [
        { label: "Duplicar la rueda", icon: Copy, onSelect: () => setDuplicating(true) },
        ...(canCancel ? [{ label: "Cancelar rueda", icon: Ban, onSelect: () => setConfirm("cancel") } satisfies MenuItem] : []),
        { label: "Eliminar la rueda", icon: Trash2, danger: true, onSelect: () => setConfirm("delete") },
      ]
    : [];

  return (
    <>
      <PageHeader
        title={tournament.name}
        subtitle={
          <>
            {ruedaWhenText(tournament.startDate, tournament.endDate, timeZone)}
            {tournament.club?.name && ` · ${tournament.club.name}`}
            <span className="mt-0.5 block">{ruedaRulesSummary(view.config)}</span>
          </>
        }
        breadcrumbs={[{ label: "Ruedas", href: "/ruedas" }]}
        status={status}
        primaryAction={phaseAction ?? publishAction}
        menu={menu}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Jugadores" value={players} />
        <Stat label="Precio" value={category ? `${formatPlayerPrice(category.price ?? 0)} por jugador` : "—"} />
        <Stat label="Ronda" value={`${view.roundMinutes} min`} />
        <Stat label="Rondas" value={rounds} />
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
        description={
          canRestore
            ? `¿Eliminar «${tournament.name}»? Dejará de verse en el panel. Podrás restaurarla desde Torneos → Eliminados.`
            : `¿Eliminar «${tournament.name}»? Dejará de verse en el panel. Solo AMT puede restaurarla: pídeselo si lo necesitas.`
        }
        confirmLabel="Eliminar"
        danger
        loading={deleteMut.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => deleteMut.mutate(undefined)}
      />
      {/* Con cobros no se elimina, ni forzándolo: se dice qué hacer */}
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
      {duplicating && <DuplicateDialog tournament={tournament} onClose={() => setDuplicating(false)} />}
    </>
  );
}
