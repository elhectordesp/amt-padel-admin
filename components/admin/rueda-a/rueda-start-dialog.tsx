"use client";

import { useMutation } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import {
  activeCourtIds,
  courtsUsedAtStart,
  emptyDraft,
  playingPairIds,
  proposeFirstRound,
  ruedaWriteKey,
  unusedCourtsNotice,
} from "@/lib/utils/rueda-rounds";
import type { RuedaRoundMatchInput, RuedaView, Tournament } from "@/types";
import { RuedaRoundDialog } from "./rueda-round-dialog";
import { RuedaStartBlockers } from "./rueda-start-blockers";

interface Props {
  tournament: Tournament;
  view: RuedaView;
  /** Lleva a las inscripciones que impiden empezar (cierra este diálogo). */
  onShowRegistrations: (registrationIds: string[]) => void;
  onClose: () => void;
}

/**
 * Empezar la rueda, en A (R3 E5). Con algo que lo impide (sueltos, pendientes,
 * menos de dos parejas, sin pistas) enseña los bloqueos y no deja seguir. Si no,
 * según las reglas: la americana automática monta sola todas las rondas y solo
 * se confirma; el pozo automático propone la ronda 1 al azar y se retoca antes de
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
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        size="lg"
        title="Todavía no se puede empezar"
        description={
          view.start.blockers.length > 0
            ? "Resuelve esto y vuelve a empezar la rueda."
            : "La rueda no cumple lo necesario para empezar."
        }
        footer={
          <ModalFooter
            secondary={
              <Button variant="secondary" size="md" onClick={onClose}>
                Cerrar
              </Button>
            }
          />
        }
      >
        <RuedaStartBlockers
          view={view}
          onShowRegistrations={(ids) => {
            onClose();
            onShowRegistrations(ids);
          }}
        />
      </Modal>
    );
  }

  if (roundsMode === "AUTO" && format === "AMERICANA") {
    const courts = courtsUsedAtStart(courtIds.length, pairIds.length);
    return (
      <ConfirmModal
        open
        title="Empezar la rueda"
        description={
          `Se montan solas las ${view.maxRounds} rondas que caben, con ${pairIds.length} parejas en ${courts} ${courts === 1 ? "pista" : "pistas"}, ` +
          "sin repetir rival mientras se pueda. Al empezar, las inscripciones ya no cambian."
        }
        confirmLabel="Empezar"
        focusCancel
        loading={startMut.isPending}
        onClose={onClose}
        onConfirm={() => startMut.mutate(undefined)}
      >
        {unusedCourts && <Banner tone="warning">{unusedCourts}</Banner>}
        {error && <Banner tone="danger">{error}</Banner>}
      </ConfirmModal>
    );
  }

  const auto = roundsMode === "AUTO";
  return (
    <RuedaRoundDialog
      title="Empezar la rueda: ronda 1"
      hint={
        auto
          ? "Esta es la ronda 1 al azar: cambia a quien quieras de pista y confirma. Las demás parejas esperan en la cola y las siguientes rondas se montan solas. Al empezar, las inscripciones ya no cambian."
          : "Pon las parejas de cada pista en la ronda 1. Las siguientes las montas tú. Al empezar, las inscripciones ya no cambian."
      }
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
