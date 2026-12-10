"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import { toast } from "@/lib/toast";
import { RuedaMatchRow } from "@/components/admin/rueda/rueda-match-row";
import { RuedaRoundDialog } from "@/components/admin/rueda/rueda-round-dialog";
import { RuedaStartBlockers } from "@/components/admin/rueda/rueda-start-blockers";
import { useRuedaSync } from "@/components/admin/rueda/use-rueda-sync";
import { adminService } from "@/lib/services/admin";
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

interface Props {
  tournament: Tournament;
  view:       RuedaView;
  /** Puede cambiar la rueda: montar y editar rondas. */
  canEdit:    boolean;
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
 * Las rondas de la rueda: una tarjeta por ronda con su hora, cada pista en su
 * orden (la de arriba, primero) con el partido «pareja contra pareja» y su
 * marcador, y las parejas que descansan. Salen abiertas las sin completar cuya
 * hora ya ha llegado (o, si no hay ninguna, la primera que falta) y recogidas
 * las demás (con un clic se abren); la que toca jugar, marcada. «Editar ronda»
 * donde lo permite B2.6 y, con las rondas a mano, «Ronda siguiente». Antes de
 * empezar, dice qué falta.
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
      <section className="bg-card border border-border rounded-lg p-5 space-y-3">
        <h3 className="font-heading text-base text-foreground">Aún no hay rondas</h3>
        <p className="text-sm text-muted-foreground">
          Las rondas se montan al empezar la rueda.
          {!startable && tournament.status === "DRAFT" && " Publícala para abrir las inscripciones."}
        </p>
        {view.start.blockers.length > 0
          ? <RuedaStartBlockers view={view} onShowRegistrations={onShowRegistrations} />
          : startable && canEdit && <p className="text-sm text-foreground">Todo listo: pulsa «Empezar», arriba.</p>}
      </section>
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
        <p className="text-sm text-foreground">
          {view.rounds.length} de {view.maxRounds} {view.maxRounds === 1 ? "ronda" : "rondas"}
          {view.config.roundsMode === "MANUAL" ? " · las montas tú" : " · automáticas"}
        </p>
        {next !== null && (
          <button
            onClick={() => { setRoundMut.reset(); setEditing({ round: next, isNew: true }); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] text-[#0C0C0C] text-sm font-semibold transition-colors"
          >
            <Plus size={14} /> Ronda siguiente
          </button>
        )}
      </div>

      {view.phase === "FINISHED" && (
        <p className="text-xs text-muted-foreground bg-secondary/60 border border-border rounded-md px-3 py-2">
          La rueda está terminada: los resultados no cambian. Para corregir alguno, reábrela.
        </p>
      )}

      {!over && view.queue.length > 0 && (
        <div className="bg-card border border-border rounded-lg px-4 py-3">
          <h3 className="text-xs font-semibold text-muted-foreground">Cola del pozo</h3>
          <p className="text-[11px] text-muted-foreground">La primera entra en la próxima ronda.</p>
          <ol className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            {view.queue.map((reg, i) => (
              <li key={reg} className="text-sm text-foreground">
                <span className="text-muted-foreground">{i + 1}.</span> {nameOf(reg)}
              </li>
            ))}
          </ol>
        </div>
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
          onEdit={canEdit && live && canEditRound(view, round)
            ? () => { setRoundMut.reset(); setEditing({ round: round.round, isNew: false }); }
            : undefined}
        />
      ))}

      {view.config.roundsMode === "MANUAL" && live && canEdit && next === null && (
        <p className="text-xs text-muted-foreground">Ya están todas las rondas que caben en el horario.</p>
      )}

      {editing && (
        <RuedaRoundDialog
          key={`${editing.round}:${editing.isNew}`}
          title={editing.isNew ? `Ronda ${editing.round}` : `Editar la ronda ${editing.round}`}
          hint={editing.isNew
            ? "Pon las parejas de cada pista. Las que no pongas, descansan."
            : "Cambia las parejas de cada pista. Solo se puede mientras la ronda no tenga resultados."}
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
  tournament:      Tournament;
  view:            RuedaView;
  round:           RuedaRound;
  hours:           string;
  /** La ronda que toca jugar. */
  current:         boolean;
  /** Puede apuntar resultados en esta ronda. */
  editableResults: boolean;
  /** Si se puede editar la ronda, lo que abre el editor. */
  onEdit?:         () => void;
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
      className={`bg-card border rounded-lg overflow-hidden ${current ? "border-[#D4AF37]/60" : "border-border"}`}
    >
      {/* Con «Editar ronda» a la derecha, en el móvil el título se quedaba con unos 170 px y cada dato se
          partía en su propia columna («Ronda / 2», «En / juego»): ahora cada dato va entero (sin partirse) y,
          si no caben todos, pasan a otra línea; el botón de editar baja a la suya en vez de apretar al título */}
      <div className="flex flex-wrap items-center gap-x-2 px-4 py-2.5">
        <h3 className="min-w-0 grow basis-56 font-heading text-base text-foreground">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex w-full min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
          >
            <ChevronDown size={16} className={`shrink-0 text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`} />
            <span className="whitespace-nowrap">Ronda {round.round}</span>
            <span className="whitespace-nowrap text-sm font-normal text-muted-foreground">{hours}</span>
            {current && (
              <span className="inline-flex whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-bold border text-[#D4AF37] bg-[#D4AF37]/10 border-[#D4AF37]/40">
                En juego
              </span>
            )}
            <span className="ml-auto whitespace-nowrap text-xs font-normal text-muted-foreground">
              {played} de {round.matches.length} {round.matches.length === 1 ? "resultado" : "resultados"}
            </span>
          </button>
        </h3>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 h-11 px-3 rounded-md border border-border text-sm text-foreground hover:bg-secondary transition-colors"
          >
            <Pencil size={14} /> Editar ronda
          </button>
        )}
      </div>

      {open && (
        <div className="border-t border-border p-4 space-y-3">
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
              <span className="font-semibold">{view.config.format === "POZO" ? "En la cola:" : "Descansan:"}</span> {round.resting.map(nameOf).join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
