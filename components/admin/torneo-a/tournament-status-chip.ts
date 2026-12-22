import { tournamentStatusLabel } from "@/lib/constants";
import type { StatusTone } from "@/lib/status";
import type { Tournament, TournamentStatus } from "@/types";

/** El tono de cada estado: el color no dice nada solo, el chip lleva siempre su texto. */
const STATUS_TONE: Record<TournamentStatus, StatusTone> = {
  DRAFT: "neutral",
  OPEN: "success",
  DRAW: "info",
  SCHEDULED: "info",
  ONGOING: "warning",
  FINISHED: "neutral",
  CANCELLED: "danger",
};

/** El estado de un torneo, una liga o una rueda como chip: su texto de siempre (el de la rueda, en femenino) y un tono. */
export function tournamentStatusChip(
  status: TournamentStatus,
  kind?: Tournament["kind"],
): { tone: StatusTone; label: string } {
  return { tone: STATUS_TONE[status] ?? "neutral", label: tournamentStatusLabel(status, kind) };
}
