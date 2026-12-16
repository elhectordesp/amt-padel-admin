"use client";

import { useState } from "react";
import { useIsMutating, useMutation } from "@tanstack/react-query";
import { Check, Eraser } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import {
  matchHasResult,
  rebuildsNextRound,
  ruedaAutomaticEvent,
  ruedaPairNamer,
  ruedaScoreUnit,
  ruedaWriteKey,
  validateRuedaScore,
} from "@/lib/utils/rueda-rounds";
import type { RuedaMatch, RuedaView } from "@/types";

interface Props {
  tournamentId: string;
  view: RuedaView;
  /** El número de su ronda. */
  round: number;
  match: RuedaMatch;
  /** Puede apuntar y corregir el resultado: permiso, rueda en juego y no cancelada. */
  editable: boolean;
}

const asText = (score: number | null) => (score === null ? "" : String(score));

/** Las casillas del marcador, grandes: se apuntan de pie, en la pista, con una tablet o el móvil. */
const SCORE_BOX = "h-14 w-20 text-center text-2xl font-semibold tabular-nums";

/**
 * Un partido de una ronda, en A (R3 E5): su pista, las dos parejas «una contra
 * otra» y dos casillas grandes para el marcador con su botón de guardar,
 * pensado para apuntarlo de pie, en la pista, con una tablet. Valida con las
 * reglas de la rueda antes de enviar y enseña lo que responda el back. Al
 * guardar, la ficha se repinta con la vista que devuelve, sin recargar. Con el
 * resultado apuntado se puede corregir (otro marcador) o borrar.
 *
 * Para que sus casillas vuelvan a ser las del marcador guardado cuando este
 * cambia, quien lo pinta le pone de `key` el partido y su marcador.
 */
export function RuedaMatchRow({ tournamentId, view, round, match, editable }: Props) {
  const sync = useRuedaSync(tournamentId);
  // Mientras se guarda cualquier cosa de la rueda no sale otra: dos respuestas a la vez podrían repintar con la vista vieja
  const writing = useIsMutating({ mutationKey: ruedaWriteKey(tournamentId) }) > 0;
  const [score1, setScore1] = useState(asText(match.score1));
  const [score2, setScore2] = useState(asText(match.score2));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const nameOf = ruedaPairNamer(view);
  const court = view.courts.find((c) => c.courtId === match.courtId);
  const played = matchHasResult(match);
  const unit = ruedaScoreUnit(view.config);

  const saveMut = useMutation({
    mutationKey: ruedaWriteKey(tournamentId),
    mutationFn: ({ s1, s2 }: { s1: number; s2: number }) => adminService.rueda.setResult(match.id, s1, s2),
    onSuccess: (next) => {
      const prev = sync.apply(next);
      // Lo que el back hace solo (montar la ronda siguiente del pozo, terminar la rueda) se dice
      const event = prev ? ruedaAutomaticEvent(prev, next) : null;
      if (event) toast.success(event);
    },
    onError: (err: Error) => sync.failed(err),
  });
  const clearMut = useMutation({
    mutationKey: ruedaWriteKey(tournamentId),
    mutationFn: () => adminService.rueda.clearResult(match.id),
    onSuccess: (next) => {
      sync.apply(next);
      setConfirmClear(false);
    },
    onError: (err: Error) => {
      sync.failed(err);
      setConfirmClear(false);
    },
  });

  const dirty = score1.trim() !== asText(match.score1) || score2.trim() !== asText(match.score2);
  const error = problem ?? saveMut.error?.message ?? clearMut.error?.message ?? null;
  const saving = saveMut.isPending;

  const edit = (set: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setProblem(null);
    saveMut.reset();
    clearMut.reset();
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateRuedaScore(view.config, score1, score2);
    if (!check.ok) {
      setProblem(check.message);
      return;
    }
    saveMut.mutate({ s1: check.score1, s2: check.score2 });
  };

  const team = (id: string, winner: boolean) => (
    <p className={`min-w-0 text-base leading-snug text-foreground ${winner ? "font-semibold" : ""}`}>
      {nameOf(id)}
      {winner && <Check aria-label="Ganan" className="ml-1.5 inline size-4 text-success" />}
    </p>
  );
  const scoreBox = (value: string, setValue: (v: string) => void, id: string, shown: number | null) =>
    editable ? (
      <Input
        aria-label={`Marcador de ${nameOf(id)}`}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoComplete="off"
        enterKeyHint="done"
        value={value}
        readOnly={saving}
        onChange={edit(setValue)}
        onFocus={(e) => e.currentTarget.select()}
        className={SCORE_BOX}
      />
    ) : (
      <span className={`${SCORE_BOX} flex items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground`}>
        <span className="sr-only">Marcador de {nameOf(id)}: </span>
        {shown ?? "–"}
      </span>
    );

  const status =
    match.status === "CANCELLED"
      ? { tone: "neutral" as const, label: "Sin jugar" }
      : played
        ? { tone: "success" as const, label: "Jugado" }
        : { tone: "neutral" as const, label: "Por jugar" };

  return (
    <>
      <form onSubmit={submit} className="space-y-3 rounded-lg border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-semibold text-muted-foreground">{court?.name ?? `Pista ${match.courtPosition}`}</p>
          <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </div>

        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
          {team(match.team1, match.winner === 1)}
          {scoreBox(score1, setScore1, match.team1, match.score1)}
          <p className="col-span-2 text-sm text-muted-foreground">contra</p>
          {team(match.team2, match.winner === 2)}
          {scoreBox(score2, setScore2, match.team2, match.score2)}
        </div>

        {error && <Banner tone="danger">{error}</Banner>}

        {editable && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-sm text-muted-foreground">
              {played && rebuildsNextRound(view, round)
                ? "Corregirlo vuelve a montar la ronda siguiente."
                : `Marcador en ${unit}.`}
            </p>
            <div className="flex items-center gap-2">
              {played && (
                <Button type="button" variant="secondary" size="lg" iconStart={Eraser} disabled={writing} onClick={() => setConfirmClear(true)}>
                  Borrar resultado
                </Button>
              )}
              <Button type="submit" variant="primary" size="lg" loading={saving} disabled={!dirty || writing} className="min-w-28">
                Guardar
              </Button>
            </div>
          </div>
        )}
      </form>
      {/* Fuera del formulario: sus botones no son de «Guardar» */}
      <ConfirmModal
        open={confirmClear}
        title="Borrar el resultado"
        description={
          rebuildsNextRound(view, round)
            ? "El partido vuelve a quedar por jugar. La ronda siguiente del pozo depende de este resultado: se borra y se vuelve a montar cuando esta ronda esté completa."
            : "El partido vuelve a quedar por jugar."
        }
        confirmLabel="Borrar"
        danger
        loading={clearMut.isPending}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => clearMut.mutate()}
      />
    </>
  );
}
