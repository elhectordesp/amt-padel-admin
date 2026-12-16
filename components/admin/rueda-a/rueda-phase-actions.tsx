"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag, Play, RotateCcw } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import type { PageAction } from "@/components/shell/page-header";
import { RuedaFranjaClashesDialog } from "@/components/admin/torneo-a/rueda-franja-clashes-dialog";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import { franjaClashesOf, type FranjaClashes } from "@/lib/utils/rueda-franja-clashes";
import { finishRuedaMessage, matchesWithoutResult, ruedaWriteKey } from "@/lib/utils/rueda-rounds";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { RuedaView, Tournament } from "@/types";
import { RuedaStartDialog } from "./rueda-start-dialog";

interface Options {
  tournament: Tournament;
  view: RuedaView;
  /** Puede cambiar la rueda: empezar, terminar y reabrir son del área de torneos. */
  canEdit: boolean;
  /** Lleva a las inscripciones que impiden empezar. */
  onShowRegistrations: (registrationIds: string[]) => void;
}

type Dialog = "start" | "finish" | "reopen";

/**
 * Las acciones de la rueda que dependen de su fase, para la cabecera de A
 * (R3 E5): «Empezar» antes de empezar (con las inscripciones abiertas o
 * cerradas), «Terminar» en juego y «Reabrir» terminada, las dos con
 * confirmación. Una rueda cancelada no cambia de fase.
 *
 * Devuelve la acción (para `PageHeader`; ninguna sin permiso o sin fase que
 * cambiar) y sus diálogos, que quien la usa pinta una vez en la pantalla.
 */
export function useRuedaPhaseActions({ tournament, view, canEdit, onShowRegistrations }: Options): {
  action: PageAction | undefined;
  dialogs: React.ReactNode;
} {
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

  const { status } = tournament;
  const canStart = view.phase === "REGISTRATION" && (status === "OPEN" || status === "DRAW");
  const canFinish = view.phase === "RUEDA" && status !== "CANCELLED";
  const canReopen = view.phase === "FINISHED" && status !== "CANCELLED";
  const unplayed = matchesWithoutResult(view);

  const action: PageAction | undefined = !canEdit
    ? undefined
    : canStart
      ? { label: "Empezar", icon: Play, onSelect: () => setDialog("start") }
      : canFinish
        ? { label: "Terminar", icon: Flag, onSelect: () => setDialog("finish") }
        : canReopen
          ? { label: "Reabrir", icon: RotateCcw, onSelect: () => setDialog("reopen") }
          : undefined;

  const dialogs = canEdit ? (
    <>
      {dialog === "start" && (
        <RuedaStartDialog tournament={tournament} view={view} onShowRegistrations={onShowRegistrations} onClose={() => setDialog(null)} />
      )}
      <ConfirmModal
        open={dialog === "finish"}
        title="Terminar la rueda"
        description={finishRuedaMessage(unplayed)}
        confirmLabel="Terminar"
        focusCancel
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
  ) : null;

  return { action, dialogs };
}
