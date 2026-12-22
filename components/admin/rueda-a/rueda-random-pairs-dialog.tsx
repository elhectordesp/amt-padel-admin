"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import {
  proposeRandomPairs,
  swapInProposal,
  type PairingProposal,
  type ProposalSlot,
} from "@/lib/utils/rueda-pairing";
import type { AdminRegistration } from "@/types";

interface Props {
  /** Los sueltos que se pueden juntar (vivos y sin compañero). */
  solos: AdminRegistration[];
  /** Categoría mixta: cada pareja, un jugador y una jugadora. */
  mixed: boolean;
  /** Se está juntando (la llamada en curso). */
  saving: boolean;
  /** Lo que dijo el back de la última vez (`RUEDA_JOIN_INVALID` dice qué pareja falla). */
  error: string | null;
  onConfirm: (pairs: [string, string][]) => void;
  onClose: () => void;
}

const propose = (solos: AdminRegistration[], mixed: boolean): PairingProposal =>
  proposeRandomPairs(solos.map((s) => ({ id: s.id, gender: s.user.gender })), { mixed });

/**
 * «Emparejar al azar» en A (R3 E5): el panel propone las parejas entre los
 * sueltos, quien lleva el club las retoca (cambiando a alguien de sitio con el
 * desplegable: el que estaba ahí pasa al suyo) y confirma. Una sola llamada
 * junta todas, o ninguna si el back rechaza alguna (el mensaje dice cuál, y se
 * queda en el diálogo junto a las parejas que hay que retocar).
 */
export function RuedaRandomPairsDialog({ solos, mixed, saving, error, onConfirm, onClose }: Props) {
  const [proposal, setProposal] = useState<PairingProposal>(() => propose(solos, mixed));
  const byId = new Map(solos.map((s) => [s.id, s]));
  const nameOf = (id: string) => byId.get(id)?.user.name ?? id;
  const genderOf = (id: string) => byId.get(id)?.user.gender ?? null;

  const picker = (slot: ProposalSlot, current: string, label: string) => (
    <Select
      aria-label={label}
      value={current}
      disabled={saving}
      onChange={(e) => setProposal((p) => swapInProposal(p, slot, e.target.value))}
      className="min-w-0 flex-1"
    >
      {solos.map((s) => (
        <option key={s.id} value={s.id}>
          {s.user.name}
        </option>
      ))}
    </Select>
  );

  // En la mixta, una pareja del mismo género (o de quien no lo tiene en su ficha) la rechazará el back
  const mixedProblem = (a: string, b: string): boolean => {
    if (!mixed) return false;
    const ga = genderOf(a);
    const gb = genderOf(b);
    return !ga || !gb || ga === gb;
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      busy={saving}
      size="lg"
      title="Emparejar al azar"
      description="Es una propuesta: cambia a quien quieras de sitio y confirma. Se juntan todas las parejas de una vez, o ninguna."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="secondary" size="md" iconStart={Shuffle} disabled={saving} onClick={() => setProposal(propose(solos, mixed))}>
            Barajar de nuevo
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" size="md" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={saving}
              disabled={proposal.pairs.length === 0}
              onClick={() => onConfirm(proposal.pairs)}
            >
              {proposal.pairs.length === 1 ? "Juntar la pareja" : `Juntar las ${proposal.pairs.length} parejas`}
            </Button>
          </div>
        </div>
      }
    >
      {mixed && (
        <p className="text-sm text-muted-foreground">
          Categoría mixta: cada pareja es un jugador y una jugadora. Quien sobra de un género, o no lo tiene en su ficha, se queda sin pareja.
        </p>
      )}

      {proposal.pairs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No se puede formar ninguna pareja con los sueltos que hay.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {proposal.pairs.map(([a, b], i) => (
            <li key={i} className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">Pareja {i + 1}</span>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {picker({ kind: "pair", pair: i, side: 0 }, a, `Pareja ${i + 1}, primer jugador`)}
                {picker({ kind: "pair", pair: i, side: 1 }, b, `Pareja ${i + 1}, segundo jugador`)}
              </div>
              {mixedProblem(a, b) && (
                <p className="text-sm text-warning">
                  {nameOf(a)} y {nameOf(b)}: en la mixta tiene que ser un jugador y una jugadora.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      {proposal.left.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted p-3">
          <p className="text-sm font-semibold text-muted-foreground">Se quedan sin pareja</p>
          {proposal.left.map((id, i) => (
            <div key={id} className="flex items-center gap-2">
              {picker({ kind: "left", index: i }, id, `Sin pareja ${i + 1}`)}
            </div>
          ))}
        </div>
      )}

      {error && <Banner tone="danger">{error}</Banner>}
    </Modal>
  );
}
