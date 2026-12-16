"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Send, UserPlus } from "lucide-react";
import { DeletedAccounts } from "@/components/admin/amt-a/deleted-accounts";
import { JugadorCreateDialog } from "@/components/admin/amt-a/jugador-create-dialog";
import {
  ACTIVATION_FILTER_ITEMS, DEFAULT_SORT, GENDER_FILTER_ITEMS,
  type ActivationFilter, type JugadoresSort, type JugadoresSortId,
} from "@/components/admin/amt-a/jugadores-model";
import { JugadoresTable } from "@/components/admin/amt-a/jugadores-table";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange, usePagination } from "@/components/admin/pagination";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORY_LABEL_SHORT as CATEGORY_LABEL, LEVELS, levelLabel, playerGenderLabel } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { downloadCsv } from "@/lib/utils/csv";
import { useRole } from "@/lib/use-role";
import type { CategoryLevel, Gender } from "@/types";

/**
 * /jugadores en A (T2, R5 E2): los jugadores del circuito con sus filtros, el
 * orden y la paginación en el back, «Nuevo jugador», «Invitar pendientes», la
 * exportación de la página a CSV y, solo para AMT, «Cuentas borradas».
 */
export function JugadoresList() {
  const qc = useQueryClient();
  const { role } = useRole();
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [genderFilter, setGenderFilter] = useState<"all" | Gender>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | CategoryLevel>("all");
  const [activationFilter, setActivationFilter] = useState<ActivationFilter>("all");
  const [sort, setSort] = useState<JugadoresSort>(DEFAULT_SORT);
  const [showCreate, setShowCreate] = useState(false);

  // Cada filtro y cada orden vuelven a la primera página
  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const toggleSort = (id: JugadoresSortId) => {
    setSort((prev) => ({ id, dir: prev.id === id && prev.dir === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  // Búsqueda de texto: 300 ms sin escribir y a la primera página
  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, setPage]);

  const { data: result, isLoading, isFetching, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ["admin-players", page, pageSize, genderFilter, levelFilter, activationFilter, search, sort.id, sort.dir],
    queryFn: () => adminService.players.list({
      page,
      pageSize,
      gender:           genderFilter     !== "all" ? genderFilter     : undefined,
      level:            levelFilter      !== "all" ? levelFilter      : undefined,
      activationStatus: activationFilter !== "all" ? activationFilter : undefined,
      q:        search || undefined,
      sortBy:   sort.id,
      sortDir:  sort.dir,
    }),
    placeholderData: (prev) => prev,
  });

  const { data: pendingResult } = useQuery({
    queryKey: ["players-pending-count"],
    queryFn: () => adminService.players.list({ activationStatus: "unactivated", pageSize: 1 }),
    staleTime: 60_000,
  });
  const pendingCount = pendingResult?.total ?? 0;

  const players = result?.data ?? [];
  const total = result?.total ?? 0;
  // Si baja el total y la página ya no existe, a la última que haya
  useKeepPageInRange(page, setPage, pageSize, isPlaceholderData ? undefined : result?.total);

  const bulkInvite = useMutation({
    mutationFn: () => adminService.players.bulkInvite(),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin-players"] });
      qc.invalidateQueries({ queryKey: ["players-pending-count"] });
      toast.success(`Invitaciones enviadas: ${res.sent} de ${res.total}`);
    },
    onError: (err: Error) => toast.error(err.message ?? "Error al enviar invitaciones"),
  });

  const firstRank = (page - 1) * pageSize + 1;
  const exportCsv = () =>
    downloadCsv(
      `jugadores-p${page}`,
      players.map((p, i) => ({
        "#":           firstRank + i,
        Jugador:       p.name,
        Compañero:     p.partner ?? "",
        Género:        playerGenderLabel(p, "full"),
        Categoría:     levelLabel(p.level, CATEGORY_LABEL),
        Puntos:        p.points,
        "SPA Pts":     p.spa?.spaPoints?.toFixed(0) ?? "",
        "SPA Nivel":   p.spa ? CATEGORY_LABEL[p.spa.spaLevel] : "",
        PJ:            p.played,
        Victorias:     p.wins,
        "% Victorias": p.played > 0 ? Math.round((p.wins / p.played) * 100) + "%" : "0%",
      })),
    );

  const filtered = genderFilter !== "all" || levelFilter !== "all" || activationFilter !== "all" || search !== "";
  const clearFilters = () => {
    setGenderFilter("all");
    setLevelFilter("all");
    setActivationFilter("all");
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  return (
    <PageContainer width="full">
      <PageHeader
        title="Jugadores"
        subtitle={result ? formatCount(total, "jugador", "jugadores") : undefined}
        primaryAction={{ label: "Nuevo jugador", icon: UserPlus, onSelect: () => setShowCreate(true) }}
        actions={[
          ...(pendingCount > 0
            ? [{
                label: `Invitar pendientes (${pendingCount})`,
                icon: Send,
                onSelect: () => bulkInvite.mutate(),
                disabled: bulkInvite.isPending,
              }]
            : []),
          { label: "Exportar CSV", icon: Download, onSelect: exportCsv },
        ]}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Segmented label="Filtrar por género" value={genderFilter} onValueChange={filter(setGenderFilter)} items={GENDER_FILTER_ITEMS} />
        <div className="sm:w-56">
          <label htmlFor="jugadores-categoria" className="sr-only">Categoría</label>
          <Select
            id="jugadores-categoria"
            value={levelFilter}
            onChange={(e) => filter(setLevelFilter)(e.target.value as "all" | CategoryLevel)}
          >
            <option value="all">Todas las categorías</option>
            {LEVELS.map((l) => <option key={l} value={l}>{CATEGORY_LABEL[l]}</option>)}
          </Select>
        </div>
        <Segmented
          label="Filtrar por acceso a la app"
          value={activationFilter}
          onValueChange={filter(setActivationFilter)}
          items={ACTIVATION_FILTER_ITEMS}
        />
        <SearchInput
          label="Buscar jugadores"
          value={searchInput}
          onValueChange={setSearchInput}
          placeholder="Buscar por nombre, email o teléfono..."
          className="sm:max-w-xs sm:flex-1"
        />
      </div>

      {isLoading ? (
        <Skeleton variant="table" rows={8} />
      ) : isError ? (
        <ErrorState title="Error al cargar los jugadores" message="Comprueba la conexión y vuelve a intentarlo." onRetry={() => void refetch()} />
      ) : players.length === 0 ? (
        <EmptyState
          kind={filtered ? "no-results" : "first-use"}
          title="No se encontraron jugadores"
          description={filtered ? "Ningún jugador coincide con los filtros." : "Cuando se registren jugadores, saldrán aquí."}
          action={filtered ? <Button variant="secondary" size="md" onClick={clearFilters}>Quitar filtros</Button> : undefined}
        />
      ) : (
        <JugadoresTable players={players} firstRank={firstRank} sort={sort} onSort={toggleSort} />
      )}

      {!isLoading && (
        <div className="mt-4">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            itemLabel="jugadores"
            busy={isFetching}
          />
        </div>
      )}

      {/* Anonimizar a petición de la persona: solo AMT */}
      {role === "admin" && (
        <div className="mt-6">
          <DeletedAccounts />
        </div>
      )}

      {showCreate && <JugadorCreateDialog onClose={() => setShowCreate(false)} />}
    </PageContainer>
  );
}
