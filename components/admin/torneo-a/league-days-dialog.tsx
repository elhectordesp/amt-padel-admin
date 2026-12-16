"use client";

/**
 * «Editar días de juego» de una liga en el diseño nuevo (R3 E4), desde
 * «Editar»: sus días son de la semana (no hay una jornada por fecha como en un
 * torneo). Reemplaza todos los días y solo se puede durante el montaje (el back
 * lo impide con la liga empezada). La misma petición (`updateSchedule` con
 * `leagueDaysPayload`) y las mismas reglas (`leagueDaysIssue`) que la ventana
 * de hoy (`components/admin/league-days-dialog.tsx`).
 */

import { useState } from "react";
import { slotsToBlocks } from "@/components/admin/schedule-editor-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { leagueDaysIssue, leagueDaysPayload, sortLeagueDays, type LeagueDayForm } from "@/lib/utils/league-days";
import { DEFAULT_TOURNAMENT_DEFAULTS } from "@/lib/utils/tournament-options";
import type { TournamentScheduleDay } from "@/types";
import { LeagueDaysFields } from "./schedule-fields";

/** Los días guardados que son de la semana (los de un torneo, con fecha, se ignoran). */
function daysFrom(initialDays: readonly Pick<TournamentScheduleDay, "weekday" | "slots" | "maxUnavailableHours">[]) {
  return sortLeagueDays(
    initialDays
      .filter((d): d is typeof d & { weekday: number } => typeof d.weekday === "number")
      .map((d) => ({
        weekday: d.weekday,
        blocks: slotsToBlocks(d.slots),
        maxUnavailableSlots: d.maxUnavailableHours ?? 0,
      })),
  );
}

export function LeagueDaysDialog({
  open,
  onClose,
  tournamentId,
  initialDays,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  tournamentId: string;
  /** Los días guardados de la liga (los que no son semanales se ignoran). */
  initialDays: readonly Pick<TournamentScheduleDay, "weekday" | "slots" | "maxUnavailableHours">[];
  onSaved?: () => void;
}) {
  const [initial] = useState(() => daysFrom(initialDays));
  const [days, setDays] = useState<LeagueDayForm[]>(initial);
  const [saving, setSaving] = useState(false);

  const error = leagueDaysIssue(days);
  const dirty = JSON.stringify(days) !== JSON.stringify(initial);

  const submit = async () => {
    if (error || saving) return;
    setSaving(true);
    try {
      await adminService.tournaments.updateSchedule(tournamentId, leagueDaysPayload(days));
      toast.success("Días de juego actualizados");
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "No se pudieron actualizar los días de juego");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Días de juego de la liga"
      description="Elige los días de la semana en que se juega y a qué horas. Solo se puede editar mientras la liga no haya empezado. Al guardar se borra la disponibilidad que los jugadores hubieran indicado."
      size="lg"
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
            <Button size="md" loading={saving} loadingLabel="Guardando…" disabled={!!error} onClick={() => void submit()}>
              Guardar días
            </Button>
          }
        />
      }
    >
      <LeagueDaysFields
        days={days}
        onChange={setDays}
        // La franja de un día recién elegido: la de siempre de los torneos
        newDayBlock={() => ({
          start: DEFAULT_TOURNAMENT_DEFAULTS.dayStartTime,
          end: DEFAULT_TOURNAMENT_DEFAULTS.dayEndTime,
        })}
      />

      {error && (
        <Banner tone="warning" blocking>
          {error}
        </Banner>
      )}
    </Modal>
  );
}
