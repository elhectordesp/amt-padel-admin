"use client";

import { CategoryLevelBands } from "@/components/admin/category-level-bands";
import { TournamentCategoriesCard } from "@/components/admin/torneo-a/tournament-categories-card";
import { TournamentPreparationChecklist } from "@/components/admin/torneo-a/tournament-preparation-checklist";
import { TournamentPrizesCard } from "@/components/admin/torneo-a/tournament-prizes-card";
import type { TournamentTab } from "@/components/admin/torneo-a/tournament-tabs";
import { Stat } from "@/components/ui/stat";
import type { tournamentsBase } from "@/lib/league";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Tournament } from "@/types";

/**
 * La pestaña Resumen (R3 E3): la lista de preparación con lo que falta para
 * empezar, las cifras del torneo, las categorías, el nivel de cada una y los
 * premios. `onGoTo` lleva a la pestaña donde se hace el paso de la lista.
 */
export function TournamentSummaryTab({
  tournament,
  base,
  canEdit,
  onGoTo,
  onDeleteBlocked,
}: {
  tournament: Tournament;
  base: ReturnType<typeof tournamentsBase>;
  canEdit: boolean;
  onGoTo: (tab: TournamentTab) => void;
  onDeleteBlocked: (message: string) => void;
}) {
  const totalSpots = tournament.categories.reduce((s, c) => s + c.totalSpots, 0);
  // Las que ocupan plaza (pendientes y confirmadas); la espera va aparte
  const registered = tournament.categories.reduce((s, c) => s + c.occupiedCount, 0);
  const waitlist = tournament.categories.reduce((s, c) => s + c.waitlistCount, 0);
  const fill = totalSpots > 0 ? Math.round((registered / totalSpots) * 100) : 0;

  return (
    <div className="space-y-4">
      <TournamentPreparationChecklist
        tournamentId={tournament.id}
        base={base}
        onNavigate={onGoTo}
        timeZone={tournamentTimeZone(tournament)}
        readOnly={!canEdit}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Parejas inscritas" value={registered} hint={waitlist > 0 ? `+${waitlist} en espera` : undefined} />
        <Stat label="Plazas (parejas)" value={totalSpots} />
        <Stat label="Categorías" value={tournament.categories.length} />
        <Stat label="Ocupación" value={`${fill} %`} />
      </div>
      <TournamentCategoriesCard tournament={tournament} canEdit={canEdit} onDeleteBlocked={onDeleteBlocked} />
      <CategoryLevelBands tournamentId={tournament.id} />
      <TournamentPrizesCard tournament={tournament} canEdit={canEdit} />
    </div>
  );
}
