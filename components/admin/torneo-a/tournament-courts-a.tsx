"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, RefreshCw } from "lucide-react";
import { CourtBoardA } from "@/components/admin/torneo-a/court-board-a";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import type { TournamentCourt } from "@/types";

/**
 * Las pistas de un torneo en A (R3 E3b): el tablero del día y las pistas del
 * torneo, con «Sincronizar con el club» (las que el club tiene activas ahora)
 * para quien cambia torneos. Sin pistas, la pantalla lo dice y ofrece
 * sincronizarlas.
 */
export function TournamentCourtsA({
  tournamentId,
  categories,
  timeZone,
  canWrite,
}: {
  tournamentId: string;
  categories: { id: string; gender: string; level: string }[];
  timeZone: string;
  /** Sincronizar las pistas y cambiar la de un partido: área «tournaments». */
  canWrite: boolean;
}) {
  const qc = useQueryClient();

  const { data: courts = [], isLoading } = useQuery<TournamentCourt[]>({
    queryKey: ["tournament-courts", tournamentId],
    queryFn: () => adminService.tournamentCourts.list(tournamentId),
  });

  const sync = useMutation({
    mutationFn: () => adminService.tournamentCourts.sync(tournamentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["tournament-courts", tournamentId] });
      toast.success("Pistas sincronizadas con el club");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton variant="block" />;

  const syncButton = (variant: "primary" | "secondary") =>
    canWrite ? (
      <Button variant={variant} iconStart={RefreshCw} loading={sync.isPending} onClick={() => sync.mutate()}>
        Sincronizar con el club
      </Button>
    ) : undefined;

  if (courts.length === 0) {
    return (
      <EmptyState
        kind="first-use"
        icon={LayoutGrid}
        title="Este torneo no tiene pistas"
        description="Las pistas del torneo son las del club. Sincronízalas para poder asignarles partidos."
        action={syncButton("primary")}
      />
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="tablero-del-dia" className="space-y-3">
        <h3 id="tablero-del-dia" className="text-base font-semibold text-foreground">
          Tablero del día
        </h3>
        <CourtBoardA tournamentId={tournamentId} categories={categories} timeZone={timeZone} canWrite={canWrite} />
      </section>

      <section aria-labelledby="pistas-del-torneo" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="pistas-del-torneo" className="text-base font-semibold text-foreground">
              Pistas del torneo
            </h3>
            <p className="text-sm text-muted-foreground">
              {courts.length} pista{courts.length === 1 ? "" : "s"} · Los bloqueos se gestionan desde el panel del club
            </p>
          </div>
          {syncButton("secondary")}
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courts.map((tc) => (
            <li key={tc.id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 truncate text-sm font-semibold text-foreground">{tc.court.name}</p>
                  {tc.court.isCentral && <StatusChip tone="primary">Central</StatusChip>}
                  {tc.court.isIndoor && <StatusChip tone="neutral">Cubierta</StatusChip>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
