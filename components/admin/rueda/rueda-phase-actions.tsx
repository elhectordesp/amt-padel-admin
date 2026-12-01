"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { RuedaFranjaClashesDialog } from "@/components/admin/rueda/rueda-franja-clashes";
import { RuedaStartDialog } from "@/components/admin/rueda/rueda-start-dialog";
import { useRuedaSync } from "@/components/admin/rueda/use-rueda-sync";
import { adminService } from "@/lib/services/admin";
import { franjaClashesOf, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";
import { matchesWithoutResult, ruedaWriteKey } from "@/lib/utils/rueda-rounds";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { RuedaView, Tournament } from "@/types";

interface Props {
  tournament: Tournament;
  view:       RuedaView;
  /** Puede cambiar la rueda: empezar, terminar y reabrir son del área de torneos. */
  canEdit:    boolean;
  /** Lleva a las inscripciones que impiden empezar. */
  onShowRegistrations: (registrationIds: string[]) => void;
}

type Dialog = "start" | "finish" | "reopen";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Las acciones de la rueda que dependen de su fase, para la cabecera:
 * «Empezar» antes de empezar (con las inscripciones abiertas o cerradas),
 * «Terminar» en juego y «Reabrir» terminada, las dos con confirmación. Una
 * rueda cancelada no cambia de fase.
 */
export function RuedaPhaseActions({ tournament, view, canEdit, onShowRegistrations }: Props) {
  const id = tournament.id;
  const sync = useRuedaSync(id);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // Al reabrir, lo que ya ocupa sus pistas (el 409 lo lista): en un diálogo que no se va solo
  const [clashes, setClashes] = useState<{ message: string; list: FranjaClashes } | null>(null);

  const finishMut = useMutation({
    mutationKey: ruedaWriteKey(id),
    mutationFn: () => adminService.rueda.finish(id),
    onSuccess: (next) => {
      sync.apply(next);
      setDialog(null);
      toast.success("Rueda terminada");
    },
    onError: (err: Error) => {
      sync.failed(err);
      setDialog(null);
      toast.error(err.message || "No se pudo terminar la rueda");
    },
  });

  const reopenMut = useMutation({
    mutationKey: ruedaWriteKey(id),
    mutationFn: () => adminService.rueda.reopen(id),
    onSuccess: (next) => {
      sync.apply(next);
      setDialog(null);
      toast.success("Rueda reabierta");
    },
    onError: (err: Error) => {
      sync.failed(err);
      setDialog(null);
      const list = franjaClashesOf(err);
      if (list) setClashes({ message: err.message, list });
      else toast.error(err.message || "No se pudo reabrir la rueda");
    },
  });

  if (!canEdit) return null;
  const { status } = tournament;
  const canStart  = view.phase === "REGISTRATION" && (status === "OPEN" || status === "DRAW");
  const canFinish = view.phase === "RUEDA" && status !== "CANCELLED";
  const canReopen = view.phase === "FINISHED" && status !== "CANCELLED";
  const unplayed  = matchesWithoutResult(view);

  const button = "inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-semibold transition-colors";
  return (
    <>
      {canStart && (
        <button onClick={() => setDialog("start")} className={`${button} bg-[#D4AF37] hover:bg-[#C49F2A] text-[#0C0C0C]`}>
          <Play size={14} /> Empezar
        </button>
      )}
      {canFinish && (
        <button onClick={() => setDialog("finish")} className={`${button} border border-border text-foreground hover:bg-secondary`}>
          <Flag size={14} /> Terminar
        </button>
      )}
      {canReopen && (
        <button onClick={() => setDialog("reopen")} className={`${button} border border-border text-foreground hover:bg-secondary`}>
          <RotateCcw size={14} /> Reabrir
        </button>
      )}

      {dialog === "start" && (
        <RuedaStartDialog
          tournament={tournament}
          view={view}
          onShowRegistrations={onShowRegistrations}
          onClose={() => setDialog(null)}
        />
      )}
      <ConfirmModal
        open={dialog === "finish"}
        title="Terminar la rueda"
        description={unplayed > 0
          ? `Hay ${plural(unplayed, "partido sin resultado", "partidos sin resultado")}: al terminar se cancelan y dejan de ocupar la pista. Podrás reabrir la rueda para corregirla.`
          : "Todos los partidos tienen resultado. Podrás reabrir la rueda para corregirla."}
        confirmLabel="Terminar"
        loading={finishMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={() => finishMut.mutate()}
      />
      <ConfirmModal
        open={dialog === "reopen"}
        title="Reabrir la rueda"
        description="Vuelve a estar en juego: los partidos que se cancelaron al terminarla quedan por jugar y los resultados se pueden corregir."
        confirmLabel="Reabrir"
        loading={reopenMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={() => reopenMut.mutate()}
      />
      {clashes && (
        <RuedaFranjaClashesDialog
          message={clashes.message}
          clashes={clashes.list}
          courtNames={new Map(view.courts.map((c) => [c.courtId, c.name]))}
          timeZone={tournamentTimeZone(tournament)}
          onClose={() => setClashes(null)}
        />
      )}
    </>
  );
}
