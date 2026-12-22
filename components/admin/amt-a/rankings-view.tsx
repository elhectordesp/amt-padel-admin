"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { RankingsPodium } from "@/components/admin/amt-a/rankings-podium";
import { RankingsTable } from "@/components/admin/amt-a/rankings-table";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORY_LABEL_SHORT as CATEGORY_LABEL, levelLabel } from "@/lib/constants";
import { RANKING_GENDER_LABEL, keepRankingGender, rankingGendersFor } from "@/lib/ranking-gender";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { downloadCsv } from "@/lib/utils/csv";
import { clampPage, paginate } from "@/lib/utils/pagination";
import type { CategoryLevel, Player, RankingGender, RankingType } from "@/types";

const ALL_LEVELS: CategoryLevel[] = ["1a", "2a", "3a", "4a", "5a", "6a", "iniciacion"];

const CURRENT_YEAR = new Date().getFullYear();

type CatFilter = "global" | CategoryLevel;

/**
 * /rankings en A (T2, R5 E2): el ranking de circuito (con el Mixto) o el de nivel SPA, por
 * género y categoría, con su podio, la tabla paginada, «Exportar CSV» y «Recalcular ranking»
 * (que pide confirmación: rehace los puntos de todos los jugadores).
 */
export function RankingsView() {
  const qc = useQueryClient();
  const [gender, setGender] = useState<RankingGender>("M");
  const [rankType, setRankType] = useState<RankingType>("circuit");
  const [catFilter, setCatFilter] = useState<CatFilter>("global");
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [showRecalcConfirm, setShowRecalcConfirm] = useState(false);
  // El ranking que se pide y se enseña: con el SPA, nunca el Mixto (el back responde 400 a MX)
  const shownGender = keepRankingGender(rankType, gender);

  // Siempre se pide todo el ranking global (sin filtro de categoría) para tener los puestos correctos
  const { data: allPlayers = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["ranking-admin", shownGender, rankType],
    queryFn: () => adminService.rankings.list(
      shownGender,
      rankType,
      rankType === "circuit" ? CURRENT_YEAR : undefined,
    ),
  });

  // Solo las categorías que tengan al menos un jugador
  const availableLevels = ALL_LEVELS.filter((lvl) => allPlayers.some((p: Player) => p.level === lvl));

  const displayPlayers: Player[] = catFilter === "global"
    ? allPlayers
    : allPlayers.filter((p: Player) => p.level === catFilter);

  const current = clampPage(page, displayPlayers.length, pageSize);
  const pagedPlayers = paginate(displayPlayers, current, pageSize);

  const handleCatChange = (cat: CatFilter) => { setCatFilter(cat); setPage(1); };
  // El Mixto solo existe en el de circuito: al pasar al SPA vuelve al Masculino y sigue en él al volver
  const handleTypeChange = (t: RankingType) => { setRankType(t); setGender(keepRankingGender(t, gender)); setCatFilter("global"); setPage(1); };
  const handleGenderChange = (g: RankingGender) => { setGender(g); setCatFilter("global"); setPage(1); };

  const recalculate = useMutation({
    mutationFn: adminService.rankings.recalculate,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ranking-admin"] });
      toast.success("Ranking recalculado correctamente");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const exportCsv = () =>
    downloadCsv(`ranking-${shownGender}-${catFilter}`, displayPlayers.map((p: Player, i: number) => ({
      "#Global": p.globalRank ?? i + 1,
      "#Categoría": p.categoryRank ?? "—",
      Jugador: p.name,
      Categoría: levelLabel(p.level, CATEGORY_LABEL),
      Puntos: p.points,
      "% Victorias": p.played > 0 ? Math.round((p.wins / p.played) * 100) + "%" : "0%",
      Tendencia: p.trend,
    })));

  const heading = catFilter === "global"
    ? `Ranking global — ${RANKING_GENDER_LABEL[shownGender]}`
    : `Ranking ${CATEGORY_LABEL[catFilter]} — ${RANKING_GENDER_LABEL[shownGender]}`;

  return (
    <PageContainer width="full">
      <PageHeader
        title="Rankings"
        primaryAction={{
          label: recalculate.isPending ? "Recalculando..." : "Recalcular ranking",
          icon: RefreshCw,
          onSelect: () => setShowRecalcConfirm(true),
          disabled: recalculate.isPending,
        }}
        actions={[{ label: "Exportar CSV", icon: Download, onSelect: exportCsv }]}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<RankingType>
          label="Tipo de ranking"
          value={rankType}
          onValueChange={handleTypeChange}
          items={[
            { value: "circuit", label: `Circuito ${CURRENT_YEAR}` },
            { value: "spa", label: "Nivel SPA" },
          ]}
        />
        <Segmented<RankingGender>
          label="Género del ranking"
          value={shownGender}
          onValueChange={handleGenderChange}
          items={rankingGendersFor(rankType).map((g) => ({ value: g, label: RANKING_GENDER_LABEL[g] }))}
        />
        <Segmented<CatFilter>
          label="Filtrar por categoría"
          value={catFilter}
          onValueChange={handleCatChange}
          items={[
            { value: "global", label: "Global" },
            ...availableLevels.map((l) => ({
              value: l,
              label: CATEGORY_LABEL[l],
              count: allPlayers.filter((p: Player) => p.level === l).length,
            })),
          ]}
        />
      </div>

      <div className="mb-3">
        <h2 className="text-base font-semibold">{heading}</h2>
        <p className="text-sm text-muted-foreground">
          {displayPlayers.length} jugadores{catFilter !== "global" ? " · puesto en su categoría" : ""}
        </p>
      </div>

      {isLoading ? (
        <Skeleton variant="table" rows={10} />
      ) : isError ? (
        <ErrorState title="Error al cargar el ranking" message="Comprueba la conexión y vuelve a intentarlo." onRetry={() => void refetch()} />
      ) : (
        <>
          {displayPlayers.length >= 2 && <RankingsPodium top3={displayPlayers.slice(0, 3)} rankType={rankType} />}
          {pagedPlayers.length === 0 ? (
            <EmptyState
              kind="first-use"
              title={catFilter === "global" ? "Todavía no hay jugadores en este ranking" : "Sin jugadores en esta categoría"}
            />
          ) : (
            <RankingsTable
              players={pagedPlayers}
              firstIndex={(current - 1) * pageSize}
              rankType={rankType}
              byCategory={catFilter !== "global"}
            />
          )}
          <div className="mt-4">
            <Pagination
              page={page}
              pageSize={pageSize}
              total={displayPlayers.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="jugadores"
            />
          </div>
        </>
      )}

      <ConfirmModal
        open={showRecalcConfirm}
        title="Recalcular ranking"
        description="Esta operación recalcula los puntos de circuito y SPA para todos los jugadores. Puede tardar unos segundos. ¿Continuar?"
        confirmLabel="Recalcular"
        focusCancel
        onClose={() => setShowRecalcConfirm(false)}
        onConfirm={() => { setShowRecalcConfirm(false); recalculate.mutate(); }}
        loading={recalculate.isPending}
      />
    </PageContainer>
  );
}
