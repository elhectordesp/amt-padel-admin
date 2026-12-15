"use client";

import { Pencil } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import type { LeagueStandingsGroup } from "@/components/admin/league-tabs";

/** Lo que el diálogo de «Editar estadísticas» necesita de una fila. */
export interface StatsTarget {
  categoryId: string;
  groupId: string;
  userId: string;
  pairLabel: string;
  initial: { played: number; wins: number; points: number; setsWon: number; setsLost: number; gamesWon: number; gamesLost: number };
}

const diff = (n: number) => (n > 0 ? `+${n}` : String(n));
const diffTone = (n: number) => (n > 0 ? "text-success" : n < 0 ? "text-danger" : "text-muted-foreground");

const COLUMNS: { key: string; label: string; title: string }[] = [
  { key: "played", label: "PJ", title: "Partidos jugados" },
  { key: "wins", label: "PG", title: "Partidos ganados" },
  { key: "setsWon", label: "S+", title: "Sets ganados" },
  { key: "setsLost", label: "S-", title: "Sets perdidos" },
  { key: "setDiff", label: "DS", title: "Diferencia de sets" },
  { key: "gamesWon", label: "J+", title: "Juegos ganados" },
  { key: "gamesLost", label: "J-", title: "Juegos perdidos" },
  { key: "gameDiff", label: "DJ", title: "Diferencia de juegos" },
  { key: "points", label: "Pts", title: "Puntos" },
];

/**
 * La clasificación de los grupos de una categoría (R3 E3): una tabla por grupo
 * con los que pasan a la eliminatoria marcados con su posición en negrita y el
 * texto «Pasa» (no solo con el color), y, con permiso, «Editar estadísticas»
 * de cada pareja (sanción o ajuste a mano).
 */
export function DrawStandings({
  groups,
  canEdit,
  categoryId,
  onEditStats,
}: {
  groups: readonly LeagueStandingsGroup[] | undefined;
  canEdit: boolean;
  categoryId: string;
  onEditStats: (target: StatsTarget) => void;
}) {
  if (!groups) return <p className="py-2 text-sm text-muted-foreground">Cargando clasificación…</p>;
  if (groups.length === 0) return <p className="py-2 text-sm text-muted-foreground">Sin grupos todavía.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map((grp) => (
        <section key={grp.id} aria-label={`Clasificación de ${grp.label}`} className="overflow-hidden rounded-md border border-border bg-card">
          <h4 className="border-b border-border bg-surface-muted px-3 py-2 text-sm font-semibold text-foreground">{grp.label}</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="w-6 px-2 py-1.5 text-left font-medium">#</th>
                  <th scope="col" className="px-2 py-1.5 text-left font-medium">Pareja</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} scope="col" title={c.title} className="px-1.5 py-1.5 text-center font-medium">
                      <abbr title={c.title} className="no-underline">{c.label}</abbr>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grp.rows.map((row) => {
                  const qualifies = row.pos <= (grp.qualifyCount ?? 1);
                  return (
                    <tr key={row.pos} className={`border-b border-border last:border-0 ${qualifies ? "bg-primary-soft" : ""}`}>
                      <td className={`px-2 py-1.5 ${qualifies ? "font-bold text-foreground" : "text-muted-foreground"}`}>{row.pos}</td>
                      <td className="max-w-40 px-2 py-1.5 text-foreground">
                        <span className="flex items-center gap-1">
                          <span className="truncate">{row.name}</span>
                          {qualifies && <span className="shrink-0 text-xs font-semibold text-primary-strong">Pasa</span>}
                          {canEdit && row.userId && (
                            <IconButton
                              label={`Editar estadísticas de ${row.name}`}
                              icon={Pencil}
                              size="sm"
                              onClick={() =>
                                onEditStats({
                                  categoryId,
                                  groupId: grp.id,
                                  userId: row.userId,
                                  pairLabel: row.name,
                                  initial: {
                                    played: row.played, wins: row.wins, points: row.points,
                                    setsWon: row.setsWon, setsLost: row.setsLost,
                                    gamesWon: row.gamesWon, gamesLost: row.gamesLost,
                                  },
                                })
                              }
                            />
                          )}
                        </span>
                      </td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.played}</td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.wins}</td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.setsWon}</td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.setsLost}</td>
                      <td className={`px-1.5 py-1.5 text-center font-semibold ${diffTone(row.setDiff)}`}>{diff(row.setDiff)}</td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.gamesWon}</td>
                      <td className="px-1.5 py-1.5 text-center text-muted-foreground">{row.gamesLost}</td>
                      <td className={`px-1.5 py-1.5 text-center font-semibold ${diffTone(row.gameDiff)}`}>{diff(row.gameDiff)}</td>
                      <td className="px-1.5 py-1.5 text-center font-bold text-foreground">{row.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
