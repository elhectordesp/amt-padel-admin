import { Card } from "@/components/ui/card";
import { CATEGORY_LABEL_SHORT, levelLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Player, RankingType } from "@/types";

/** El podio de la vista de ahora: plata, oro y bronce, de izquierda a derecha. */
const PODIUM_ORDER = [
  { index: 1, position: 2 },
  { index: 0, position: 1 },
  { index: 2, position: 3 },
] as const;

/** Los tres primeros de la vista actual (global o de la categoría elegida). */
export function RankingsPodium({ top3, rankType }: { top3: readonly Player[]; rankType: RankingType }) {
  return (
    <div role="group" aria-label="Podio" className="mb-4 grid grid-cols-3 gap-3">
      {PODIUM_ORDER.map(({ index, position }) => {
        const player = top3[index];
        if (!player) return <div key={position} />;
        const points = rankType === "spa"
          ? `${(player.spa?.spaPoints ?? player.points).toFixed(0)} SPA`
          : `${player.points.toLocaleString()} pts`;
        return (
          <Card
            key={player.id}
            className={cn("flex flex-col items-center gap-1 text-center", position === 1 && "border-primary bg-primary-soft")}
          >
            <span className="text-2xl font-bold tabular-nums">#{position}</span>
            <p className="max-w-full truncate text-sm font-semibold">{player.name.split(" ")[0]}</p>
            <p className="text-xs text-muted-foreground">{levelLabel(player.level, CATEGORY_LABEL_SHORT)}</p>
            <p className="text-xs font-medium tabular-nums">{points}</p>
          </Card>
        );
      })}
    </div>
  );
}
