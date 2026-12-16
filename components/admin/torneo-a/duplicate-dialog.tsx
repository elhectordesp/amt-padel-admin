"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { ApiError } from "@/lib/api";
import { kindWord, tournamentsBase } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { ruedaCloneDates } from "@/lib/utils/rueda";
import { franjaClashesOf } from "@/lib/utils/rueda-franja-clashes";
import { duplicateDatesIssue, duplicateStartDay } from "@/lib/utils/tournament-duplicate";
import { formatDayKey, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Tournament } from "@/types";
import { FranjaClashesList } from "./franja-clashes-list";
import { FormDateField } from "./tournament-form-fields";

/** Lo que de verdad se copia, según lo que sea (el back: `duplicateTournament`). */
const COPY_TEXT = {
  TOURNAMENT: "La copia nace como borrador, con las categorías y las jornadas del original, sin inscripciones.",
  LEAGUE: "La copia nace como borrador, con las categorías y los días de juego del original, sin inscripciones.",
  RUEDA:
    "La copia lleva las reglas y el orden de las pistas, con la hora de inicio y de fin de la original. Sin inscripciones ni rondas.",
} as const;

const DONE_TEXT = { TOURNAMENT: "Torneo duplicado", LEAGUE: "Liga duplicada", RUEDA: "Rueda duplicada" } as const;

/**
 * «Duplicar» un torneo, una liga o una rueda (R3 E4). Lo usan la lista y,
 * desde su «⋯», la ficha. Autónomo: recibe lo que se duplica y avisa al
 * terminar.
 *
 * - **Torneo y liga:** nombre y, si se quiere, inicio y fin de la copia (sin
 *   fechas, el back la desplaza un año). Se valida «fin ≥ inicio» antes de
 *   enviar, con el mismo texto del 400 del back (`TOURNAMENT_END_BEFORE_START`),
 *   que también se enseña en su sitio si llegara.
 * - **Rueda:** nombre y el día de la nueva (obligatorio: una rueda se juega en
 *   un solo día, con la hora de la original). Si algo ya ocupa las pistas ese
 *   día (409), se enseña qué es, sin cerrar.
 *
 * `onDone` recibe la copia; sin él, se abre su ficha. Cierra por sí sola al
 * terminar (llama a `onClose`).
 */
export function DuplicateDialog({
  tournament,
  onClose,
  onDone,
}: {
  tournament: Tournament;
  onClose: () => void;
  onDone?: (copy: Tournament) => void;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const formId = useId();
  const kind = tournament.kind ?? "TOURNAMENT";
  const rueda = kind === "RUEDA";
  const word = kindWord(kind);
  // «la liga», «la rueda»; «el torneo»
  const article = kind === "TOURNAMENT" ? "el" : "la";

  const [name, setName] = useState(`${tournament.name} (Copia)`);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // El día de una rueda copiada
  const [day, setDay] = useState("");
  // Lo que impide enviar, tras pulsar «Duplicar»
  const [submitted, setSubmitted] = useState(false);

  const ruedaDates = rueda && day ? ruedaCloneDates(tournament, day) : null;
  const clientIssue = rueda
    ? (!ruedaDates ? `Elige el día de la nueva rueda.` : null)
    : duplicateDatesIssue(tournament, startDate, endDate);

  const duplicate = useMutation({
    mutationFn: () =>
      adminService.tournaments.duplicate(tournament.id, {
        name: name.trim() || undefined,
        ...(rueda ? ruedaDates : { startDate: startDate || undefined, endDate: endDate || undefined }),
      }),
    onSuccess: (copy) => {
      void qc.invalidateQueries({ queryKey: ["tournaments"] });
      toast.success(DONE_TEXT[kind]);
      onClose();
      if (onDone) onDone(copy);
      else router.push(`${tournamentsBase(copy.kind ?? kind)}/${copy.id}`);
    },
  });

  // Si algo ya ocupa las pistas ese día (el 409 lo lista), se enseña qué es; las pistas, por su nombre
  const clashes = franjaClashesOf(duplicate.error);
  const clubId = tournament.club?.id;
  const courtsQuery = useQuery({
    queryKey: ["admin-courts", clubId],
    queryFn: () => adminService.courts.list(clubId!),
    enabled: !!clashes && !!clubId,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicate.isPending) return;
    setSubmitted(true);
    if (clientIssue) return;
    duplicate.mutate();
  };

  const error = duplicate.error;
  const endBeforeStart = error instanceof ApiError && error.code === "TOURNAMENT_END_BEFORE_START";
  const shownIssue = submitted ? clientIssue : null;
  // Sin inicio, la copia empieza un año después: se dice cuándo, para que el fin se escriba sabiéndolo
  const impliedStart = !rueda && !startDate && endDate ? duplicateStartDay(tournament, "") : "";

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Duplicar ${article} ${word}`}
      description={
        <>
          Duplicando: <span className="font-medium text-foreground">{tournament.name}</span>. {COPY_TEXT[kind]}
        </>
      }
      busy={duplicate.isPending}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={duplicate.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={formId} size="md" loading={duplicate.isPending} loadingLabel="Duplicando…">
              Duplicar
            </Button>
          }
        />
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <Field label={`Nombre ${kind === "TOURNAMENT" ? "del nuevo" : "de la nueva"} ${word}`}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>

        {rueda ? (
          <FormDateField
            label="Día de la nueva rueda"
            value={day}
            onChange={setDay}
            error={shownIssue ?? undefined}
          />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormDateField
                label="Fecha de inicio (opcional)"
                value={startDate}
                onChange={setStartDate}
                hint={
                  impliedStart
                    ? `Sin inicio, la copia empieza el ${formatDayKey(impliedStart, { day: "numeric", month: "long", year: "numeric" })}.`
                    : undefined
                }
              />
              <FormDateField
                label="Fecha de fin (opcional)"
                value={endDate}
                onChange={setEndDate}
                min={startDate || undefined}
                error={shownIssue ?? (endBeforeStart ? error.message : undefined)}
              />
            </div>
            <p className="text-sm text-muted-foreground">Si no indicas fechas, se desplaza un año.</p>
          </>
        )}

        {error && !endBeforeStart && (
          <Banner tone="danger" blocking>
            {error.message || `No se ha podido duplicar ${article} ${word}.`}
          </Banner>
        )}
        {clashes && (
          <FranjaClashesList
            clashes={clashes}
            courtNames={new Map((courtsQuery.data ?? []).map((c) => [c.id, c.name]))}
            timeZone={tournamentTimeZone(tournament)}
          />
        )}
      </form>
    </Modal>
  );
}
