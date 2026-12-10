"use client";

import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { RuedaRoundDialog } from "@/components/admin/rueda/rueda-round-dialog";
import { RuedaStartBlockers } from "@/components/admin/rueda/rueda-start-blockers";
import { useRuedaSync } from "@/components/admin/rueda/use-rueda-sync";
import { adminService } from "@/lib/services/admin";
import {
  activeCourtIds,
  courtsUsedAtStart,
  emptyDraft,
  playingPairIds,
  proposeFirstRound,
  ruedaWriteKey,
  unusedCourtsNotice,
} from "@/lib/utils/rueda-rounds";
import type { RuedaRoundMatchInput, Tournament, RuedaView } from "@/types";

interface Props {
  tournament: Tournament;
  view:       RuedaView;
  /** Lleva a las inscripciones que impiden empezar (cierra este diálogo). */
  onShowRegistrations: (registrationIds: string[]) => void;
  onClose:    () => void;
}

/**
 * Empezar la rueda. Con algo que lo impide (sueltos, pendientes, menos de dos
 * parejas, sin pistas) enseña los bloqueos y no deja seguir. Si no, según las
 * reglas: la americana automática monta sola todas las rondas y solo se
 * confirma; el pozo automático propone la ronda 1 al azar y se retoca antes de
 * confirmar; con las rondas a mano se pone la ronda 1.
 */
export function RuedaStartDialog({ tournament, view, onShowRegistrations, onClose }: Props) {
  const id = tournament.id;
  const sync = useRuedaSync(id);

  const startMut = useMutation({
    mutationKey: ruedaWriteKey(id),
    mutationFn: (firstRound?: RuedaRoundMatchInput[]) => adminService.rueda.start(id, firstRound),
    onSuccess: (next) => {
      sync.apply(next);
      toast.success("La rueda ha empezado");
      onClose();
    },
    onError: (err: Error) => sync.failed(err),
  });
  const error = startMut.error?.message ?? null;

  const { format, roundsMode } = view.config;
  const courtIds = activeCourtIds(view);
  const pairIds = playingPairIds(view);
  // Con pocas parejas sobran pistas: se quedan bloqueadas en el calendario sin usarse
  const unusedCourts = unusedCourtsNotice(view);

  if (!view.start.canStart) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <div role="dialog" aria-modal="true" aria-labelledby="rueda-start-blocked-title" className="relative w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="rueda-start-blocked-title" className="font-heading text-lg text-foreground">Todavía no se puede empezar</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {view.start.blockers.length > 0
                  ? "Resuelve esto y vuelve a empezar la rueda."
                  : "La rueda no cumple lo necesario para empezar."}
              </p>
            </div>
            <button onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground">
              <X size={15} />
            </button>
          </div>
          <RuedaStartBlockers
            view={view}
            onShowRegistrations={(ids) => { onClose(); onShowRegistrations(ids); }}
          />
          <div className="flex justify-end">
            <button onClick={onClose} className="px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:bg-secondary transition-colors">
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (roundsMode === "AUTO" && format === "AMERICANA") {
    const courts = courtsUsedAtStart(courtIds.length, pairIds.length);
    return (
      <ConfirmModal
        open
        title="Empezar la rueda"
        description={
          `Se montan solas las ${view.maxRounds} rondas que caben, con ${pairIds.length} parejas en ${courts} ${courts === 1 ? "pista" : "pistas"}, `
          + "sin repetir rival mientras se pueda. Al empezar, las inscripciones ya no cambian."
        }
        confirmLabel="Empezar"
        focusCancel
        loading={startMut.isPending}
        onClose={onClose}
        onConfirm={() => startMut.mutate(undefined)}
      >
        {unusedCourts && <p className="text-xs text-yellow-400">{unusedCourts}</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </ConfirmModal>
    );
  }

  const auto = roundsMode === "AUTO";
  return (
    <RuedaRoundDialog
      title="Empezar la rueda: ronda 1"
      hint={auto
        ? "Esta es la ronda 1 al azar: cambia a quien quieras de pista y confirma. Las demás parejas esperan en la cola y las siguientes rondas se montan solas. Al empezar, las inscripciones ya no cambian."
        : "Pon las parejas de cada pista en la ronda 1. Las siguientes las montas tú. Al empezar, las inscripciones ya no cambian."}
      view={view}
      initial={() => (auto ? proposeFirstRound(courtIds, pairIds) : emptyDraft(courtIds))}
      confirmLabel="Empezar con esta ronda"
      saving={startMut.isPending}
      error={error}
      notice={unusedCourts}
      onShuffle={auto ? () => proposeFirstRound(courtIds, pairIds) : undefined}
      onConfirm={(matches) => startMut.mutate(matches)}
      onClose={onClose}
    />
  );
}
