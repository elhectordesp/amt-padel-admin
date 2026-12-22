import type { StatusTone } from "@/lib/status";
import type { ConflictType } from "@/lib/services/admin";

/**
 * Los conflictos de horario con su nombre y tono, una sola tabla para el aviso
 * de publicar y para «Validar horario» (antes eran dos, con nombres distintos).
 */
const CONFLICT: Record<ConflictType, { label: string; tone: StatusTone }> = {
  MISSING_ASSIGNMENT:     { label: "Sin horario",      tone: "warning" },
  COURT_OVERLAP:          { label: "Pista ocupada",    tone: "warning" },
  PLAYER_DOUBLE_BOOKED:   { label: "Jugador doblado",  tone: "danger" },
  AVAILABILITY_VIOLATION: { label: "Disponibilidad",   tone: "info" },
  OUTSIDE_SCHEDULE:       { label: "Fuera de jornada", tone: "danger" },
  PHASE_ORDER:            { label: "Orden de rondas",  tone: "danger" },
  BYE_SCHEDULED:          { label: "Bye con pista",    tone: "info" },
};

const UNKNOWN = { label: "Conflicto", tone: "warning" as StatusTone };

export const conflictStyle = (type: ConflictType): { label: string; tone: StatusTone } => CONFLICT[type] ?? UNKNOWN;
