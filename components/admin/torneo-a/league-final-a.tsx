"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GitBranch } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import type { LeagueStandingsGroup } from "@/components/admin/league-tabs";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { categoryLabel } from "@/lib/category-gender";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { leagueFinalBlocker, leagueFinalState, maxQualifiersPerGroup } from "@/lib/utils/league-final";
import type { MatchResult, TournamentCategory } from "@/types";

type CategoryRef = Pick<TournamentCategory, "id" | "gender" | "level">;

function FinalCard({
  tournamentId,
  category,
  matches,
  groups,
  canWrite,
}: {
  tournamentId: string;
  category: CategoryRef;
  matches: readonly MatchResult[];
  groups: LeagueStandingsGroup[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const state = leagueFinalState(matches, category.id);
  const blocker = leagueFinalBlocker(state);
  const [redoAsk, setRedoAsk] = useState(false);

  // Cuántos pasan de cada grupo: lo que tengan los grupos (2 por defecto) sin pasar del grupo más pequeño
  const max = maxQualifiersPerGroup(groups.map((g) => g.rows.length));
  const [picked, setPicked] = useState<number | null>(null);
  const topN = Math.min(max, Math.max(1, picked ?? groups[0]?.qualifyCount ?? 2));
  const qualifiers = groups.reduce((sum, g) => sum + Math.min(topN, g.rows.length), 0);

  const generate = useMutation({
    mutationFn: () => adminService.tournaments.generateLeagueFinal(tournamentId, category.id, topN),
    onSuccess: (res) => {
      toast.success(`Cuadro final generado con ${res.qualifiers} parejas`);
      for (const key of ["bracket", "standings", "matches", "tournament"])
        void qc.invalidateQueries({ queryKey: [key, tournamentId] });
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "No se pudo generar el cuadro final"),
  });

  const label = categoryLabel(category);

  return (
    <Card
      title={label}
      actions={
        canWrite && state.hasGroups ? (
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Pasan de cada grupo
              <Select
                className="w-24"
                aria-label={`Pasan de cada grupo (${label})`}
                value={String(topN)}
                onChange={(e) => setPicked(Number(e.target.value))}
                disabled={generate.isPending}
                options={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
              />
            </label>
            <Button
              variant="primary"
              size="md"
              iconStart={GitBranch}
              loading={generate.isPending}
              disabled={!!blocker}
              onClick={() => (state.hasFinal ? setRedoAsk(true) : generate.mutate())}
            >
              {state.hasFinal ? "Rehacer cuadro final" : "Generar cuadro final"}
            </Button>
          </>
        ) : undefined
      }
    >
      <p className="text-sm text-muted-foreground">
        {state.hasFinal ? "El cuadro final ya está generado (pestaña «Grupos»)." : "Todavía sin cuadro final."}
      </p>
      {blocker ? (
        <Banner tone="warning" blocking>
          {blocker}
        </Banner>
      ) : (
        canWrite && (
          <p className="mt-1 text-sm text-muted-foreground">
            Pasan los {topN} primeros de cada grupo: {qualifiers} parejas al cuadro.
          </p>
        )
      )}

      <ConfirmModal
        open={redoAsk}
        title="Rehacer el cuadro final"
        description="Se rehace el cuadro final con la clasificación de ahora. Los partidos conservan su fecha y su pista según su ronda y su posición en el cuadro."
        confirmLabel="Rehacer cuadro final"
        focusCancel
        loading={generate.isPending}
        onClose={() => setRedoAsk(false)}
        onConfirm={() => {
          setRedoAsk(false);
          generate.mutate();
        }}
      />
    </Card>
  );
}

/**
 * El cuadro final de una liga, en A (R3 E3): la eliminatoria con los N primeros
 * de cada grupo, según la clasificación. Nunca sale solo: lo pide el gestor,
 * categoría a categoría, cuando los grupos han acabado. Mientras quede algún
 * partido de grupos sin resultado el botón está apagado y el motivo, a la vista.
 * Rehacer uno ya generado se pregunta con `ConfirmModal`.
 */
export function LeagueFinalA({
  tournamentId,
  categories,
  matches,
  standings,
  canWrite,
}: {
  tournamentId: string;
  categories: readonly CategoryRef[];
  /** Todos los partidos de la liga. */
  matches: readonly MatchResult[];
  /** La clasificación de los grupos de cada categoría (por id). */
  standings: Record<string, LeagueStandingsGroup[] | undefined>;
  /** Sin permiso para cambiar los torneos, solo se ve cómo va. */
  canWrite: boolean;
}) {
  if (categories.length === 0) return null;
  return (
    <section aria-label="Cuadro final" className="space-y-3">
      <div>
        <h3 className="text-base font-semibold text-foreground">Cuadro final</h3>
        <p className="text-sm text-muted-foreground">
          La eliminatoria con los primeros de cada grupo según esta clasificación. No sale sola: se genera cuando acaban los grupos.
        </p>
      </div>
      {categories.map((c) => (
        <FinalCard
          key={c.id}
          tournamentId={tournamentId}
          category={c}
          matches={matches}
          groups={standings[c.id] ?? []}
          canWrite={canWrite}
        />
      ))}
    </section>
  );
}
