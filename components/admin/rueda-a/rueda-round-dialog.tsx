"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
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
  title: string;
  /** Qué se está haciendo, en una frase. */
  hint: string;
  view: RuedaView;
  /** La ronda con la que se abre (se pide una sola vez): la propuesta, la que ya está montada o una vacía. */
  initial: () => RoundDraft;
  confirmLabel: string;
  /** Se está guardando (la llamada en curso). */
  saving: boolean;
  /** Lo que dijo el back de la última vez. */
  error: string | null;
  /** Un aviso que no impide guardar (p. ej. las pistas que no se usarán al empezar). */
  notice?: string | null;
  /** Si lo hay, ofrece «Barajar de nuevo»: da otra propuesta al azar. */
  onShuffle?: () => RoundDraft;
  onConfirm: (matches: RuedaRoundMatchInput[]) => void;
  onClose: () => void;
}

/**
 * Una ronda puesta a mano, en A (R3 E5): cada pista, de arriba abajo, con sus
 * dos parejas elegidas entre las confirmadas. Elegir a una pareja que ya juega
 * en otra pista las cambia de sitio (nadie se repite ni se pierde); las que no
 * están puestas descansan (o esperan en la cola, en el pozo). Sirve para la
 * ronda 1 al empezar (la propuesta al azar del pozo, o la que se pone a mano),
 * para editar una ronda y para montar la siguiente con las rondas a mano.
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

  const picker = (court: number, side: 0 | 1, label: string) => {
    const current = draft[court][side === 0 ? "team1" : "team2"];
    // Una pareja puesta aquí que ya no juega (se canceló) sigue saliendo, marcada, solo en su sitio:
    // para verla y quitarla, nunca para ponerla en otra pista
    const options = current && !valid.has(current) ? [...pairIds, current] : pairIds;
    return (
      <Select
        aria-label={label}
        value={current}
        disabled={saving}
        onChange={(e) => setDraft((d) => placeInDraft(d, { court, side }, e.target.value))}
        className="min-w-0 flex-1"
      >
        <option value="">Sin poner</option>
        {options.map((id) => (
          <option key={id} value={id}>
            {nameOf(id)}
            {valid.has(id) ? "" : " (ya no juega)"}
          </option>
        ))}
      </Select>
    );
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      busy={saving}
      size="lg"
      title={title}
      description={hint}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onShuffle ? (
            <Button variant="secondary" size="md" iconStart={Shuffle} disabled={saving} onClick={() => setDraft(onShuffle())}>
              Barajar de nuevo
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" size="md" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" size="md" loading={saving} disabled={problem !== null} onClick={() => onConfirm(draftMatches(draft))}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      }
    >
      <ol className="flex flex-col gap-4">
        {draft.map((court, i) => (
          <li key={court.courtId} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold text-muted-foreground tabular-nums"
              >
                {i + 1}
              </span>
              <span className="truncate text-sm font-medium text-foreground">{courtName(court.courtId)}</span>
              {i === 0 && view.config.format === "POZO" && <span className="text-xs text-muted-foreground">La de arriba</span>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:pl-8">
              {picker(i, 0, `${courtName(court.courtId)}, primera pareja`)}
              <span className="text-center text-sm text-muted-foreground sm:px-1">contra</span>
              {picker(i, 1, `${courtName(court.courtId)}, segunda pareja`)}
            </div>
          </li>
        ))}
      </ol>

      <div className="rounded-lg border border-border bg-surface-muted p-3">
        <p className="text-sm font-semibold text-muted-foreground">{restingLabel}</p>
        <p className="mt-1 text-sm text-foreground">{resting.length > 0 ? resting.map(nameOf).join(", ") : "Nadie"}</p>
      </div>

      {notice && <Banner tone="warning">{notice}</Banner>}
      {problem && <Banner tone="warning">{problem}</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}
    </Modal>
  );
}
