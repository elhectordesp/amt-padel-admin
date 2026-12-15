"use client";

import { useQuery } from "@tanstack/react-query";

import { adminService } from "@/lib/services/admin";
import type { Tournament } from "@/types";

/**
 * Las clasificaciones de un torneo: los grupos de todas las categorías (en
 * cualquier fase puede haberlos), por id de categoría. Una categoría cuyos
 * grupos no se pueden pedir sale con la lista vacía.
 *
 * `skipDraft`: un borrador no tiene grupos que enseñar y el endpoint público
 * de grupos responde 404 mientras no se publica, así que con `skipDraft` no
 * se piden (O3). Sin él se piden siempre, como siempre ha hecho la ficha.
 */
export function useTournamentStandings(
  tournamentId: string,
  tournament: Tournament | null | undefined,
  { skipDraft = false }: { skipDraft?: boolean } = {},
) {
  const { data: allStandings = {} } = useQuery({
    queryKey: ["standings", tournamentId],
    queryFn:  async () => {
      if (!tournament) return {};
      // Todas las categorías (en cualquier fase) pueden tener grupos
      const results = await Promise.all(
        tournament.categories.map((c) =>
          adminService.tournaments.groups(tournamentId, c.id)
            .then((data) => ({ catId: c.id, data }))
            .catch(() => ({ catId: c.id, data: [] }))
        )
      );
      return Object.fromEntries(results.map(({ catId, data }) => [catId, data]));
    },
    enabled: !!tournament && !(skipDraft && tournament.status === "DRAFT"),
  });
  return { allStandings };
}
