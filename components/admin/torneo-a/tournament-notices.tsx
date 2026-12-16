"use client";

import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { kindWord } from "@/lib/league";
import { formatInTimeZone, tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Tournament } from "@/types";
import type { TournamentTab } from "@/components/admin/torneo-a/tournament-tabs";

/**
 * Los avisos de la ficha, bajo la cabecera y sobre las pestañas (R3 E3): lo
 * que condiciona todo lo demás y cómo salir de ello. Cancelado: no admite
 * nada más. Con plazo de inscripción: si sigue abierto, hasta cuándo; si ha
 * terminado, que las inscripciones desde la app están cerradas (a mano se
 * inscribe siempre).
 *
 * Los bloqueos de una pestaña (cuadro sin poder sortear, grupos publicados)
 * salen en su pestaña, con la instrucción para desbloquearlos.
 */
export function TournamentNotices({
  tournament,
  onGoTo,
}: {
  tournament: Tournament;
  onGoTo: (tab: TournamentTab) => void;
}) {
  const feminine = tournament.kind !== "TOURNAMENT";
  const deadline = tournament.registrationDeadline;
  const closed = !!deadline && new Date() > new Date(deadline);
  const label = deadline
    ? formatInTimeZone(deadline, tournamentTimeZone(tournament), {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const registering = tournament.status === "DRAFT" || tournament.status === "OPEN";

  return (
    <>
      {tournament.status === "CANCELLED" && (
        <Banner tone="danger" title={feminine ? `Esta ${kindWord(tournament.kind)} está cancelada` : "Este torneo está cancelado"}>
          No admite más cambios de estado. Para quitar{feminine ? "la" : "lo"} del panel, elimín{feminine ? "ala" : "alo"} desde «⋯».
        </Banner>
      )}
      {registering && deadline && (
        <Banner
          tone={closed ? "warning" : "info"}
          title={closed ? `Inscripciones cerradas desde el ${label}` : `Las inscripciones cierran el ${label}`}
          action={
            closed && tournament.status === "OPEN" ? (
              <Button variant="secondary" size="sm" onClick={() => onGoTo("resumen")}>
                Ir a la preparación
              </Button>
            ) : undefined
          }
        >
          {closed
            ? "Desde la app ya no se puede inscribir nadie; a mano, con «Inscribir pareja», sí."
            : "Pasada esa hora, desde la app ya no se puede inscribir nadie."}
        </Banner>
      )}
    </>
  );
}
