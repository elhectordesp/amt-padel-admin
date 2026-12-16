"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { formatInTimeZone } from "@/lib/utils/time-zone";
import type { MatchResult } from "@/types";

const hasTeams = (m: MatchResult) => (m.team1?.length ?? 0) > 0 && (m.team2?.length ?? 0) > 0;

/** El marcador de un partido: sus sets, «W. O.» o «vs» si aún no se ha jugado. */
export function matchScore(m: MatchResult): string {
  if (m.isWalkover) return "W. O.";
  if (m.isResult && m.sets1 && m.sets2) return m.sets1.map((s, i) => `${s}-${m.sets2?.[i]}`).join(" / ");
  return "vs";
}

/**
 * Un partido en el cuadro o en los grupos: las dos parejas con su marcador, la
 * hora y la pista si las tiene, «W. O.» si lo fue y, con permiso de resultados,
 * «Meter resultado» o «Corregir». `children` son otras acciones (mover pareja,
 * intercambiar).
 */
export function DrawMatchLine({
  match,
  timeZone,
  canResults,
  onEnterResult,
  onCorrectResult,
  highlight,
  children,
}: {
  match: MatchResult;
  timeZone: string;
  canResults: boolean;
  onEnterResult: (match: MatchResult) => void;
  onCorrectResult: (match: MatchResult) => void;
  /** El partido que se está moviendo (intercambio de parejas). */
  highlight?: boolean;
  children?: React.ReactNode;
}) {
  const time = match.date
    ? formatInTimeZone(match.date, timeZone, { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
  const team = (names: string[] | undefined, winner: boolean) => (
    <span className={cn("min-w-0 truncate", winner ? "font-semibold text-foreground" : "text-muted-foreground")}>
      {names?.join(" / ") || "Por definir"}
    </span>
  );
  return (
    <div className={cn("space-y-1.5 rounded-md border bg-card px-3 py-2", highlight ? "border-primary ring-2 ring-primary/30" : "border-border")}>
      <div className="grid items-center gap-x-2 text-sm sm:grid-cols-[1fr_auto_1fr]">
        {team(match.team1, match.winner === "team1")}
        <span className="text-xs font-semibold tabular-nums text-foreground sm:px-1 sm:text-center">{matchScore(match)}</span>
        <span className="min-w-0 sm:text-right">{team(match.team2, match.winner === "team2")}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {match.isWalkover && <StatusChip tone="warning">Walkover</StatusChip>}
          {time && <span>{time}</span>}
          {match.court && <span>{match.court}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {children}
          {canResults && !match.isResult && !match.isWalkover && hasTeams(match) && (
            <Button variant="secondary" size="sm" onClick={() => onEnterResult(match)}>
              Meter resultado
            </Button>
          )}
          {canResults && match.isResult && (
            <Button variant="ghost" size="sm" onClick={() => onCorrectResult(match)}>
              Corregir resultado
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

