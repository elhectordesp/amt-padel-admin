"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRuedaSync } from "@/lib/use-rueda-sync";
import {
  activeCourtIds,
  canEditRound,
  currentRound,
  draftFromRound,
  emptyDraft,
  matchHasResult,
  nextManualRound,
  roundsOpenOnLoad,
  ruedaPairNamer,
  ruedaWriteKey,
} from "@/lib/utils/rueda-rounds";
import { tournamentTimeZone, zonedTime } from "@/lib/utils/time-zone";
import type { RuedaRound, RuedaRoundMatchInput, RuedaView, Tournament } from "@/types";
import { RuedaMatchRow } from "./rueda-match-row";
import { RuedaRoundDialog } from "./rueda-round-dialog";
import { RuedaStartBlockers } from "./rueda-start-blockers";

interface Props {
  tournament: Tournament;
  view: RuedaView;
  /** Puede cambiar la rueda: montar y editar rondas. */
  canEdit: boolean;
  /** Puede apuntar y corregir resultados. */
  canResults: boolean;
  /** Lleva a las inscripciones que impiden empezar. */
  onShowRegistrations: (registrationIds: string[]) => void;
}

/** La ronda que se está montando o editando: su número y si es una nueva (la siguiente, a mano). */
interface Editing {
  round: number;
  isNew: boolean;
}

/** La hora de la ronda: «18:20 – 18:40». */
function roundHours(round: RuedaRound, minutes: number, timeZone: string): string {
  const end = new Date(new Date(round.startsAt).getTime() + minutes * 60_000);
  return `${zonedTime(round.startsAt, timeZone)} – ${zonedTime(end, timeZone)}`;
}

/**
 * Las rondas de la rueda en A (R3 E5): una tarjeta por ronda con su hora, cada
 * pista en su orden (la de arriba, primero) con el partido «pareja contra
 * pareja» y su marcador, y las parejas que descansan. Salen abiertas las sin
 * completar cuya hora ya ha llegado (o, si no hay ninguna, la primera que
 * falta) y recogidas las demás (con un toque se abren); la que toca jugar,
 * marcada. «Editar ronda» donde lo permite el back y, con las rondas a mano,
 * «Ronda siguiente». Antes de empezar, dice qué falta.
 */
export function RuedaRounds({ tournament, view, canEdit, canResults, onShowRegistrations }: Props) {
  const id = tournament.id;
  const sync = useRuedaSync(id);
  const [editing, setEditing] = useState<Editing | null>(null);

  const setRoundMut = useMutation({
    mutationKey: ruedaWriteKey(id),
    mutationFn: ({ round, matches }: { round: number; matches: RuedaRoundMatchInput[] }) =>
      adminService.rueda.setRound(id, round, matches),
    onSuccess: (next, { round }) => {
      sync.apply(next);
      setEditing(null);
      toast.success(`Ronda ${round} guardada`);
    },
    onError: (err: Error) => sync.failed(err),
  });

  const nameOf = ruedaPairNamer(view);
  const timeZone = tournamentTimeZone(tournament);
  const cancelled = tournament.status === "CANCELLED";

  if (view.phase === "REGISTRATION") {
    const startable = tournament.status === "OPEN" || tournament.status === "DRAW";
    return (
      <Card title="Aún no hay rondas">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Las rondas se montan al empezar la rueda.
            {!startable && tournament.status === "DRAFT" && " Publícala para abrir las inscripciones."}
          </p>
          {view.start.blockers.length > 0 ? (
            <RuedaStartBlockers view={view} onShowRegistrations={onShowRegistrations} />
          ) : (
            startable && canEdit && <p className="text-sm text-foreground">Todo listo: pulsa «Empezar», arriba.</p>
          )}
        </div>
      </Card>
    );
  }

  const live = view.phase === "RUEDA" && !cancelled;
  // Terminada o cancelada: nadie va a entrar en una próxima ronda, y la cola ya no tiene sentido
  const over = cancelled || tournament.status === "FINISHED" || view.phase === "FINISHED";
  const current = currentRound(view);
  const courtIds = activeCourtIds(view);
  const next = canEdit && live ? nextManualRound(view) : null;
  const closeEditor = () => setEditing(null);
  const editingRound = editing && !editing.isNew ? view.rounds.find((r) => r.round === editing.round) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-foreground">
          {view.rounds.length} de {view.maxRounds} {view.maxRounds === 1 ? "ronda" : "rondas"}
          {view.config.roundsMode === "MANUAL" ? " · las montas tú" : " · automáticas"}
        </p>
        {next !== null && (
          <Button
            variant="primary"
            size="md"
            iconStart={Plus}
            onClick={() => {
              setRoundMut.reset();
              setEditing({ round: next, isNew: true });
            }}
          >
            Ronda siguiente
          </Button>
        )}
      </div>

      {view.phase === "FINISHED" && (
        <Banner tone="info">La rueda está terminada: los resultados no cambian. Para corregir alguno, reábrela.</Banner>
      )}

      {!over && view.queue.length > 0 && (
        <Card title="Cola del pozo">
          <p className="text-sm text-muted-foreground">La primera entra en la próxima ronda.</p>
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {view.queue.map((reg, i) => (
              <li key={reg} className="text-sm text-foreground">
                <span className="text-muted-foreground">{i + 1}.</span> {nameOf(reg)}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {view.rounds.map((round) => (
        <RoundCard
          key={round.round}
          tournament={tournament}
          view={view}
          round={round}
          hours={roundHours(round, view.roundMinutes, timeZone)}
          current={round.round === current}
          editableResults={canResults && live}
          onEdit={
            canEdit && live && canEditRound(view, round)
              ? () => {
                  setRoundMut.reset();
                  setEditing({ round: round.round, isNew: false });
                }
              : undefined
          }
        />
      ))}

      {view.config.roundsMode === "MANUAL" && live && canEdit && next === null && (
        <p className="text-sm text-muted-foreground">Ya están todas las rondas que caben en el horario.</p>
      )}

      {editing && (
        <RuedaRoundDialog
          key={`${editing.round}:${editing.isNew}`}
          title={editing.isNew ? `Ronda ${editing.round}` : `Editar la ronda ${editing.round}`}
          hint={
            editing.isNew
              ? "Pon las parejas de cada pista. Las que no pongas, descansan."
              : "Cambia las parejas de cada pista. Solo se puede mientras la ronda no tenga resultados."
          }
          view={view}
          initial={() => (editingRound ? draftFromRound(courtIds, editingRound) : emptyDraft(courtIds))}
          confirmLabel="Guardar la ronda"
          saving={setRoundMut.isPending}
          error={setRoundMut.error?.message ?? null}
          onConfirm={(matches) => setRoundMut.mutate({ round: editing.round, matches })}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}

interface CardProps {
  tournament: Tournament;
  view: RuedaView;
  round: RuedaRound;
  hours: string;
  /** La ronda que toca jugar. */
  current: boolean;
  /** Puede apuntar resultados en esta ronda. */
  editableResults: boolean;
  /** Si se puede editar la ronda, lo que abre el editor. */
  onEdit?: () => void;
}

function RoundCard({ tournament, view, round, hours, current, editableResults, onEdit }: CardProps) {
  // Salen abiertas las que ya tocan jugar (o la primera que falta); una que se completa
  // al apuntar su último resultado sigue abierta: el estado solo se calcula al pintarla
  const [open, setOpen] = useState(() => roundsOpenOnLoad(view.rounds, Date.now()).has(round.round));
  const nameOf = ruedaPairNamer(view);
  const played = round.matches.filter(matchHasResult).length;

  return (
    <section
      aria-label={`Ronda ${round.round}`}
      className={`overflow-hidden rounded-lg border bg-card ${current ? "border-primary" : "border-border"}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 px-4 py-1">
        <h3 className="min-w-0 grow basis-56 text-base font-semibold text-foreground">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
          >
            <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`} />
            <span className="whitespace-nowrap">Ronda {round.round}</span>
            <span className="whitespace-nowrap text-sm font-normal text-muted-foreground tabular-nums">{hours}</span>
            {current && <StatusChip tone="primary" icon={null}>En juego</StatusChip>}
            <span className="ml-auto whitespace-nowrap text-sm font-normal text-muted-foreground">
              {played} de {round.matches.length} {round.matches.length === 1 ? "resultado" : "resultados"}
            </span>
          </button>
        </h3>
        {onEdit && (
          <Button variant="secondary" size="md" iconStart={Pencil} className="ml-auto" onClick={onEdit}>
            Editar ronda
          </Button>
        )}
      </div>

      {open && (
        <div className="space-y-3 border-t border-border p-4">
          <div className="grid gap-3 lg:grid-cols-2">
            {round.matches.map((match) => (
              <RuedaMatchRow
                key={`${match.id}:${match.score1}:${match.score2}`}
                tournamentId={tournament.id}
                view={view}
                round={round.round}
                match={match}
                editable={editableResults}
              />
            ))}
          </div>
          {round.resting.length > 0 && (
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold">{view.config.format === "POZO" ? "En la cola:" : "Descansan:"}</span>{" "}
              {round.resting.map(nameOf).join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
