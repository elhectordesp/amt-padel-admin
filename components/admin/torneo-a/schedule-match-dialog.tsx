"use client";

import { useId, useState } from "react";
import { conflictStyle } from "@/components/admin/torneo-a/schedule-conflicts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import type { ScheduleConflict } from "@/lib/services/admin";
import { toZonedDateTimeInput, zonedDateTimeToIso } from "@/lib/utils/time-zone";
import type { MatchResult } from "@/types";

/** Lo que se manda al back al cambiar un partido: sin fecha o sin pista, no se toca. */
export interface ScheduleMatchChange {
  date?: string;
  court?: string;
  referee: string | null;
  force?: boolean;
}

/**
 * Cambiar la fecha, la hora, la pista y el árbitro de un partido (R3 E3b). La
 * hora escrita es la de la zona del torneo. Si hay choques (pista ocupada, un
 * jugador con otro partido, fuera de la jornada…) el back no guarda y dice
 * cuáles: se enseñan aquí, sin cerrar, y se puede guardar igualmente.
 *
 * `onSave` hace la petición y avisa con los choques que devuelve (vacío:
 * guardado); lo que falle lo cuenta quien la hace.
 */
export function ScheduleMatchDialog({
  match,
  timeZone,
  courts,
  saving,
  onSave,
  onClose,
}: {
  match: MatchResult;
  timeZone: string;
  /** Nombres de las pistas del torneo. */
  courts: readonly string[];
  saving: boolean;
  onSave: (change: ScheduleMatchChange, onResult: (conflicts: ScheduleConflict[]) => void) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const initial = {
    when: toZonedDateTimeInput(match.date, timeZone),
    court: match.court ?? "",
    referee: match.referee ?? "",
  };
  const [when, setWhen] = useState(initial.when);
  const [court, setCourt] = useState(initial.court);
  const [referee, setReferee] = useState(initial.referee);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);

  const iso = zonedDateTimeToIso(when, timeZone);
  const invalidWhen = when !== "" && !iso;
  const dirty = when !== initial.when || court !== initial.court || referee !== initial.referee;
  // La pista que ya tiene el partido, aunque el torneo la haya quitado de la lista
  const courtOptions = court && !courts.includes(court) ? [...courts, court] : courts;

  const submit = (force: boolean) => {
    if (saving || invalidWhen) return;
    onSave({ date: iso, court: court.trim() || undefined, referee: referee.trim() || null, ...(force ? { force: true } : {}) }, (found) => {
      if (found.length > 0 && !force) setConflicts(found);
      else onClose();
    });
  };

  const title = `${match.team1.join(" / ") || "Por definir"} vs ${match.team2.join(" / ") || "Por definir"}`;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Editar fecha y pista"
      description={title}
      busy={saving}
      dirty={dirty}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
          }
          primary={
            <Button type="submit" form={formId} size="md" loading={saving} loadingLabel="Guardando…">
              {conflicts.length > 0 ? "Guardar igualmente" : "Guardar"}
            </Button>
          }
        />
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit(conflicts.length > 0);
        }}
      >
        <Field label="Fecha y hora" error={invalidWhen ? "La fecha y la hora no son válidas." : undefined}>
          <Input
            type="datetime-local"
            value={when}
            onChange={(e) => {
              setWhen(e.target.value);
              setConflicts([]);
            }}
          />
        </Field>
        <Field label="Pista">
          <Select
            value={court}
            onChange={(e) => {
              setCourt(e.target.value);
              setConflicts([]);
            }}
          >
            <option value="">Sin pista</option>
            {courtOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Árbitro" optional>
          <Input value={referee} onChange={(e) => setReferee(e.target.value)} autoComplete="off" />
        </Field>

        {conflicts.length > 0 && (
          <Banner tone="warning" title="Hay conflictos con este horario">
            <ul className="mt-1 space-y-1.5">
              {conflicts.map((c, i) => {
                const style = conflictStyle(c.type);
                return (
                  <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <StatusChip tone={style.tone}>{style.label}</StatusChip>
                    <span>{c.description}</span>
                  </li>
                );
              })}
            </ul>
          </Banner>
        )}
      </form>
    </Modal>
  );
}
