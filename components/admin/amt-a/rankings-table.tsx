import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { CATEGORY_LABEL_SHORT, levelLabel, trendLabel } from "@/lib/constants";
import type { Player, RankingType } from "@/types";

const TREND_ICON = { up: TrendingUp, down: TrendingDown, stable: Minus } as const;
const TREND_COLOR = { up: "text-success", down: "text-danger", stable: "text-muted-foreground" } as const;

/** La barra de progresión SPA (de 0 a 10): decorativa, el número va al lado. */
function Progression({ value }: { value: number }) {
  const pct = Math.min(100, Math.max(0, (value / 10) * 100));
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs tabular-nums text-muted-foreground">{value.toFixed(1)}</span>
    </span>
  );
}

/**
 * El ranking como tabla (T2): primero el puesto de la vista (el de la categoría si hay una
 * elegida, el global si no) y después el otro; la fila entera lleva a la ficha del jugador.
 * `firstIndex` es la posición (desde 0) de la primera fila de la página en la lista.
 */
export function RankingsTable({
  players, firstIndex, rankType, byCategory,
}: {
  players: readonly Player[];
  firstIndex: number;
  rankType: RankingType;
  byCategory: boolean;
}) {
  const primaryLabel = byCategory ? "Puesto en categoría" : "Puesto global";
  const secondaryLabel = byCategory ? "Puesto global" : "Puesto en categoría";
  return (
    <Table label={byCategory ? "Ranking de la categoría" : "Ranking global"}>
      <Table.Head>
        <Table.Col>{primaryLabel}</Table.Col>
        <Table.Col priority={3}>{secondaryLabel}</Table.Col>
        <Table.Col primary>Jugador</Table.Col>
        {rankType === "spa" ? (
          <>
            <Table.Col priority={2}>Nivel SPA</Table.Col>
            <Table.Col numeric>Puntos SPA</Table.Col>
            <Table.Col priority={2}>Progresión</Table.Col>
          </>
        ) : (
          <>
            <Table.Col priority={2}>Categoría</Table.Col>
            <Table.Col numeric>Puntos</Table.Col>
            <Table.Col priority={2}>Tendencia</Table.Col>
          </>
        )}
      </Table.Head>
      {players.map((player, idx) => {
        const position = firstIndex + idx + 1;
        const primary = byCategory ? (player.categoryRank ?? position) : (player.globalRank ?? position);
        const secondary = byCategory ? (player.globalRank ?? "—") : (player.categoryRank ?? "—");
        const trend = player.trend in TREND_ICON ? (player.trend as keyof typeof TREND_ICON) : "stable";
        const TrendIcon = TREND_ICON[trend];
        return (
          <Table.Row key={player.id}>
            <Table.Cell className="font-semibold tabular-nums">#{primary}</Table.Cell>
            <Table.Cell className="text-muted-foreground tabular-nums">#{secondary}</Table.Cell>
            <Table.Cell>
              <Table.Link href={`/jugadores/${player.id}`}>{player.name}</Table.Link>
              {player.partner && <p className="text-xs text-muted-foreground">c/ {player.partner}</p>}
            </Table.Cell>
            {rankType === "spa" ? (
              <>
                <Table.Cell>
                  {player.spa ? <StatusChip tone="neutral">{CATEGORY_LABEL_SHORT[player.spa.spaLevel]}</StatusChip> : "—"}
                </Table.Cell>
                <Table.Cell>{player.spa ? player.spa.spaPoints.toFixed(0) : "—"}</Table.Cell>
                <Table.Cell>{player.spa ? <Progression value={player.spa.spaProgression} /> : "—"}</Table.Cell>
              </>
            ) : (
              <>
                <Table.Cell>
                  <StatusChip tone="neutral">{levelLabel(player.level, CATEGORY_LABEL_SHORT)}</StatusChip>
                </Table.Cell>
                <Table.Cell>{(player.points ?? 0).toLocaleString()}</Table.Cell>
                <Table.Cell>
                  <span className="inline-flex items-center gap-1.5">
                    <TrendIcon aria-hidden className={`size-4 ${TREND_COLOR[trend]}`} />
                    <span className="sr-only">{trendLabel(player.trend)}</span>
                  </span>
                </Table.Cell>
              </>
            )}
          </Table.Row>
        );
      })}
    </Table>
  );
}
