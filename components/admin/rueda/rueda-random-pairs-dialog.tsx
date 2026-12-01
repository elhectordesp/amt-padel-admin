"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Shuffle, X } from "lucide-react";
import {
  proposeRandomPairs,
  swapInProposal,
  type PairingProposal,
  type ProposalSlot,
} from "@/lib/utils/rueda-pairing";
import type { AdminRegistration } from "@/types";

interface Props {
  /** Los sueltos que se pueden juntar (vivos y sin compañero). */
  solos:     AdminRegistration[];
  /** Categoría mixta: cada pareja, un jugador y una jugadora. */
  mixed:     boolean;
  /** Se está juntando (la llamada en curso). */
  saving:    boolean;
  /** Lo que dijo el back de la última vez (`RUEDA_JOIN_INVALID` dice qué pareja falla). */
  error:     string | null;
  onConfirm: (pairs: [string, string][]) => void;
  onClose:   () => void;
}

const propose = (solos: AdminRegistration[], mixed: boolean): PairingProposal =>
  proposeRandomPairs(solos.map((s) => ({ id: s.id, gender: s.user.gender })), { mixed });

/**
 * «Emparejar al azar»: el panel propone las parejas entre los sueltos, el
 * trabajador las retoca (cambiando a alguien de sitio con el desplegable: el
 * que estaba ahí pasa al suyo) y confirma. Una sola llamada junta todas, o
 * ninguna si el back rechaza alguna (el mensaje dice cuál).
 */
export function RuedaRandomPairsDialog({ solos, mixed, saving, error, onConfirm, onClose }: Props) {
  const [proposal, setProposal] = useState<PairingProposal>(() => propose(solos, mixed));
  const byId = new Map(solos.map((s) => [s.id, s]));
  const nameOf = (id: string) => byId.get(id)?.user.name ?? id;
  const genderOf = (id: string) => byId.get(id)?.user.gender ?? null;

  const picker = (slot: ProposalSlot, current: string, label: string) => (
    <select
      aria-label={label}
      value={current}
      disabled={saving}
      onChange={(e) => setProposal((p) => swapInProposal(p, slot, e.target.value))}
      className="h-9 min-w-0 flex-1 px-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-50"
    >
      {solos.map((s) => <option key={s.id} value={s.id}>{s.user.name}</option>)}
    </select>
  );

  // En la mixta, una pareja del mismo género (o de quien no lo tiene en su ficha) la rechazará el back
  const mixedProblem = (a: string, b: string): boolean => {
    if (!mixed) return false;
    const ga = genderOf(a);
    const gb = genderOf(b);
    return !ga || !gb || ga === gb;
  };

  const canConfirm = proposal.pairs.length > 0 && !saving;
  const close = () => { if (!saving) onClose(); };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} />
      <div role="dialog" aria-modal="true" aria-labelledby="rueda-random-title" className="relative w-full max-w-xl bg-card border border-border rounded-xl shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border">
          <div className="min-w-0">
            <h2 id="rueda-random-title" className="font-heading text-lg text-foreground">Emparejar al azar</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Es una propuesta: cambia a quien quieras de sitio y confirma. Se juntan todas las parejas de una vez, o ninguna.
            </p>
          </div>
          <button onClick={close} disabled={saving} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground disabled:opacity-40">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          {mixed && (
            <p className="text-xs text-muted-foreground">
              Categoría mixta: cada pareja es un jugador y una jugadora. Quien sobra de un género, o no lo tiene en su ficha, se queda sin pareja.
            </p>
          )}

          {proposal.pairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No se puede formar ninguna pareja con los sueltos que hay.</p>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {proposal.pairs.map(([a, b], i) => (
                <li key={i} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="w-16 shrink-0 text-xs font-semibold text-muted-foreground">Pareja {i + 1}</span>
                    {picker({ kind: "pair", pair: i, side: 0 }, a, `Pareja ${i + 1}, primer jugador`)}
                    {picker({ kind: "pair", pair: i, side: 1 }, b, `Pareja ${i + 1}, segundo jugador`)}
                  </div>
                  {mixedProblem(a, b) && (
                    <p className="ml-[4.5rem] text-[11px] text-yellow-400">
                      {nameOf(a)} y {nameOf(b)}: en la mixta tiene que ser un jugador y una jugadora.
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}

          {proposal.left.length > 0 && (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-secondary/40 p-3">
              <p className="text-xs font-semibold text-muted-foreground">Se quedan sin pareja</p>
              {proposal.left.map((id, i) => (
                <div key={id} className="flex items-center gap-2">
                  {picker({ kind: "left", index: i }, id, `Sin pareja ${i + 1}`)}
                </div>
              ))}
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 bg-destructive/10 border border-destructive/30 rounded-md px-3 py-2.5">
              <AlertTriangle size={14} className="text-destructive mt-0.5 shrink-0" />
              <p className="text-xs text-destructive">{error}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-border">
          <button
            onClick={() => setProposal(propose(solos, mixed))}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-40"
          >
            <Shuffle size={14} /> Barajar de nuevo
          </button>
          <div className="flex items-center gap-3">
            <button onClick={close} disabled={saving} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40">
              Cancelar
            </button>
            <button
              onClick={() => onConfirm(proposal.pairs)}
              disabled={!canConfirm}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              {proposal.pairs.length === 1 ? "Juntar la pareja" : `Juntar las ${proposal.pairs.length} parejas`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
