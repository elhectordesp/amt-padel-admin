"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Shuffle, X } from "lucide-react";
import {
  draftMatches,
  draftProblem,
  placeInDraft,
  playingPairIds,
  restingFromDraft,
  ruedaPairNamer,
  type RoundDraft,
} from "@/lib/utils/rueda-rounds";
import type { RuedaRoundMatchInput, RuedaView } from "@/types";

interface Props {
  title:        string;
  /** Qué se está haciendo, en una frase. */
  hint:         string;
  view:         RuedaView;
  /** La ronda con la que se abre (se pide una sola vez): la propuesta, la que ya está montada o una vacía. */
  initial:      () => RoundDraft;
  confirmLabel: string;
  /** Se está guardando (la llamada en curso). */
  saving:       boolean;
  /** Lo que dijo el back de la última vez. */
  error:        string | null;
  /** Un aviso que no impide guardar (p. ej. las pistas que no se usarán al empezar). */
  notice?:      string | null;
  /** Si lo hay, ofrece «Barajar de nuevo»: da otra propuesta al azar. */
  onShuffle?:   () => RoundDraft;
  onConfirm:    (matches: RuedaRoundMatchInput[]) => void;
  onClose:      () => void;
}

/**
 * Una ronda puesta a mano: cada pista, de arriba abajo, con sus dos parejas
 * elegidas entre las confirmadas. Elegir a una pareja que ya juega en otra pista
 * las cambia de sitio (nadie se repite ni se pierde); las que no están puestas
 * descansan (o esperan en la cola, en el pozo). Sirve para la ronda 1 al empezar
 * (la propuesta al azar del pozo, o la que se pone a mano), para editar una
 * ronda y para montar la siguiente con las rondas a mano.
 */
export function RuedaRoundDialog({ title, hint, view, initial, confirmLabel, saving, error, notice, onShuffle, onConfirm, onClose }: Props) {
  const [draft, setDraft] = useState<RoundDraft>(initial);
  const pairIds = playingPairIds(view);
  const nameOf = ruedaPairNamer(view);
  const courtById = new Map(view.courts.map((c) => [c.courtId, c]));
  const courtName = (courtId: string) => courtById.get(courtId)?.name ?? courtId;
  const valid = new Set(pairIds);

  const problem = draftProblem(draft, { valid, courtName, pairName: nameOf });
  const resting = restingFromDraft(draft, pairIds);
  const restingLabel = view.config.format === "POZO" ? "Esperan en la cola" : "Descansan";
  const close = () => { if (!saving) onClose(); };

  const picker = (court: number, side: 0 | 1, label: string) => {
    const current = draft[court][side === 0 ? "team1" : "team2"];
    // Una pareja puesta aquí que ya no juega (se anuló) sigue saliendo, marcada, solo en su sitio:
    // para verla y quitarla, nunca para ponerla en otra pista
    const options = current && !valid.has(current) ? [...pairIds, current] : pairIds;
    return (
      <select
        aria-label={label}
        value={current}
        disabled={saving}
        onChange={(e) => setDraft((d) => placeInDraft(d, { court, side }, e.target.value))}
        className="h-11 min-w-0 flex-1 px-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-50"
      >
        <option value="">Sin poner</option>
        {options.map((id) => (
          <option key={id} value={id}>{nameOf(id)}{valid.has(id) ? "" : " (ya no juega)"}</option>
        ))}
      </select>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} />
      <div role="dialog" aria-modal="true" aria-labelledby="rueda-round-title" className="relative w-full max-w-2xl bg-card border border-border rounded-xl shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border">
          <div className="min-w-0">
            <h2 id="rueda-round-title" className="font-heading text-lg text-foreground">{title}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
          </div>
          <button onClick={close} disabled={saving} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground disabled:opacity-40">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          <ol className="flex flex-col gap-3">
            {draft.map((court, i) => (
              <li key={court.courtId} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[rgba(212,175,55,0.12)] border border-[rgba(212,175,55,0.3)] flex items-center justify-center text-[11px] font-bold text-[#D4AF37] shrink-0">
                    {i + 1}
                  </span>
                  <span className="text-sm font-medium text-foreground truncate">{courtName(court.courtId)}</span>
                  {i === 0 && view.config.format === "POZO" && <span className="text-[11px] text-muted-foreground">La de arriba</span>}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 pl-8">
                  {picker(i, 0, `${courtName(court.courtId)}, primera pareja`)}
                  <span className="text-xs text-muted-foreground text-center sm:px-1">contra</span>
                  {picker(i, 1, `${courtName(court.courtId)}, segunda pareja`)}
                </div>
              </li>
            ))}
          </ol>

          <div className="rounded-md border border-border bg-secondary/40 p-3">
            <p className="text-xs font-semibold text-muted-foreground">{restingLabel}</p>
            <p className="text-sm text-foreground mt-1">{resting.length > 0 ? resting.map(nameOf).join(", ") : "Nadie"}</p>
          </div>

          {notice && <p className="text-xs text-yellow-400">{notice}</p>}
          {problem && <p className="text-xs text-yellow-400">{problem}</p>}
          {error && (
            <div role="alert" className="flex items-start gap-2 bg-destructive/10 border border-destructive/30 rounded-md px-3 py-2.5">
              <AlertTriangle size={14} className="text-destructive mt-0.5 shrink-0" />
              <p className="text-xs text-destructive">{error}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-border">
          {onShuffle
            ? (
              <button
                onClick={() => setDraft(onShuffle())}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-40"
              >
                <Shuffle size={14} /> Barajar de nuevo
              </button>
            )
            : <span />}
          <div className="flex items-center gap-3">
            <button onClick={close} disabled={saving} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40">
              Cancelar
            </button>
            <button
              onClick={() => onConfirm(draftMatches(draft))}
              disabled={problem !== null || saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
