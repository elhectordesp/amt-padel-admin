"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trophy } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented, type SegmentedItem } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { resolveTier } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { kindWord, tournamentsBase } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { useRole } from "@/lib/use-role";
import { paginate } from "@/lib/utils/pagination";
import { tournamentDatesText } from "@/lib/utils/rueda-ficha";
import { matchesSearch } from "@/lib/utils/search";
import type { Tournament, TournamentKind, TournamentStatus } from "@/types";
import { DeletedTournamentsA } from "./deleted-tournaments-a";
import { DuplicateDialog } from "./duplicate-dialog";
import { tournamentStatusChip } from "./tournament-status-chip";

type FilterStatus = "all" | TournamentStatus;

/** Los textos de cada tipo: la cabecera, la columna del nombre, el botón de crear y lo que se cuenta en «Inscritos». */
const KIND_TEXT: Record<
  TournamentKind,
  {
    title: string;
    column: string;
    plural: string;
    create: string;
    /** Tras la raíz, la pantalla de crear (la de una rueda es femenina: «nueva»). */
    newPath: "nuevo" | "nueva";
    /** Lo que se cuenta en «Inscritos»: parejas, salvo en una rueda (jugadores). */
    unit: [one: string, many: string];
    firstUse: string;
  }
> = {
  TOURNAMENT: {
    title: "Torneos",
    column: "Torneo",
    plural: "torneos",
    create: "Nuevo torneo",
    newPath: "nuevo",
    unit: ["pareja", "parejas"],
    firstUse: "Crea el primero para abrir las inscripciones.",
  },
  LEAGUE: {
    title: "Ligas",
    column: "Liga",
    plural: "ligas",
    create: "Nueva liga",
    newPath: "nuevo",
    unit: ["pareja", "parejas"],
    firstUse: "Crea la primera para abrir las inscripciones.",
  },
  RUEDA: {
    title: "Ruedas",
    column: "Rueda",
    plural: "ruedas",
    create: "Nueva rueda",
    newPath: "nueva",
    unit: ["jugador", "jugadores"],
    firstUse: "Crea la primera para abrir las inscripciones.",
  },
};

/** Los estados que se filtran; una rueda no se sortea ni se programa, y sus estados van en femenino. */
const STATUS_FILTERS: Record<"TOURNAMENT" | "RUEDA", readonly { value: FilterStatus; label: string }[]> = {
  TOURNAMENT: [
    { value: "all", label: "Todos" },
    { value: "DRAFT", label: "Borrador" },
    { value: "OPEN", label: "Abiertos" },
    { value: "DRAW", label: "Sorteo" },
    { value: "SCHEDULED", label: "Programado" },
    { value: "ONGOING", label: "En curso" },
    { value: "FINISHED", label: "Finalizados" },
    { value: "CANCELLED", label: "Cancelados" },
  ],
  RUEDA: [
    { value: "all", label: "Todas" },
    { value: "DRAFT", label: "Borrador" },
    { value: "OPEN", label: "Abiertas" },
    { value: "SCHEDULED", label: "Empezadas" },
    { value: "ONGOING", label: "En juego" },
    { value: "FINISHED", label: "Terminadas" },
    { value: "CANCELLED", label: "Canceladas" },
  ],
};

/** Cada pantalla pide lo suyo: el back, sin tipo, solo devuelve torneos. */
function queryOf(kind: TournamentKind) {
  if (kind === "RUEDA") return { queryKey: ["tournaments", "ruedas"], queryFn: adminService.tournaments.listRuedas };
  if (kind === "LEAGUE") return { queryKey: ["tournaments", "leagues"], queryFn: adminService.tournaments.listLeagues };
  return { queryKey: ["tournaments"], queryFn: adminService.tournaments.list };
}

/**
 * La lista de torneos, de ligas o de ruedas en el diseño nuevo (R3 E4, T2). Es
 * la misma pantalla para los tres tipos, que pasa `kind` (la ruta decide: las
 * páginas de `ui-a/torneos`, `ligas` y `ruedas`):
 * - búsqueda por nombre, sede y ciudad, sin tildes, y filtro de estado con su número;
 * - la tabla, que en el móvil se lee como tarjetas; el nombre lleva a la ficha y
 *   «⋯» tiene Editar (la rueda se edita en su ficha) y Duplicar, solo para quien escribe «tournaments» (el resto
 *   del equipo lo ve, sin «Nuevo» ni «⋯»);
 * - AMT, además, ve «Eliminados» para restaurar (solo en torneos).
 */
export function TournamentList({ kind }: { kind: TournamentKind }) {
  const text = KIND_TEXT[kind];
  const base = tournamentsBase(kind);
  const word = kindWord(kind);
  const rueda = kind === "RUEDA";
  const { role } = useRole();
  // Crear, editar y duplicar son de quien escribe «tournaments»; el resto del equipo solo lo ve
  const canWrite = useClubAccess().can("tournaments", "write");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<FilterStatus>("all");
  const [duplicating, setDuplicating] = useState<Tournament | null>(null);
  const { page, setPage, pageSize, setPageSize } = usePagination();

  const query = useQuery(queryOf(kind));
  const all = useMemo(() => query.data ?? [], [query.data]);

  // El buscador mira el nombre, la sede y su ciudad, sin tildes
  const filtered = useMemo(
    () =>
      all
        .filter((t) => status === "all" || t.status === status)
        .filter((t) => matchesSearch(search, t.name, t.club?.name, t.club?.city)),
    [all, status, search],
  );

  if (role === null) {
    return (
      <PageContainer width="full">
        <PageHeader title={text.title} sections="auto" />
        <Skeleton variant="table" rows={6} />
      </PageContainer>
    );
  }

  const filters: SegmentedItem<FilterStatus>[] = STATUS_FILTERS[rueda ? "RUEDA" : "TOURNAMENT"].map((f) => ({
    ...f,
    count: query.data
      ? f.value === "all" ? all.length : all.filter((t) => t.status === f.value).length
      : undefined,
  }));

  const create: PageAction = { label: text.create, icon: Plus, href: `${base}/${text.newPath}` };
  const filtering = search.trim() !== "" || status !== "all";
  const rows = paginate(filtered, page, pageSize);

  const clearFilters = () => {
    setSearch("");
    setStatus("all");
    setPage(1);
  };

  return (
    <PageContainer width="full">
      <PageHeader title={text.title} primaryAction={canWrite ? create : undefined} sections="auto" />

      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented
            label={`Filtrar ${text.plural} por estado`}
            value={status}
            onValueChange={(next) => {
              setStatus(next);
              setPage(1);
            }}
            items={filters}
            className="sm:w-64 lg:shrink-0"
          />
          <SearchInput
            label={`Buscar ${word} o sede`}
            placeholder={`Buscar ${word} o sede`}
            value={search}
            onValueChange={(next) => {
              setSearch(next);
              setPage(1);
            }}
            className="lg:max-w-sm"
          />
        </div>

        {query.isError ? (
          <Card>
            <ErrorState message={`No se pudieron cargar ${rueda || kind === "LEAGUE" ? "las" : "los"} ${text.plural}.`} onRetry={() => void query.refetch()} />
          </Card>
        ) : query.isLoading ? (
          <Skeleton variant="table" rows={6} />
        ) : all.length === 0 ? (
          <Card>
            <EmptyState
              kind="first-use"
              icon={Trophy}
              title={`Todavía no hay ${text.plural}`}
              description={text.firstUse}
              action={
                canWrite ? (
                  <Link href={create.href!} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    {text.create}
                  </Link>
                ) : undefined
              }
            />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              kind="no-results"
              title={`No se encontraron ${text.plural}`}
              description={filtering ? "Prueba con otra búsqueda o con otro estado." : undefined}
              action={
                filtering ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Quitar filtros
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <Table label={text.title}>
              <Table.Head>
                <Table.Col primary>{text.column}</Table.Col>
                <Table.Col>Fechas</Table.Col>
                {/* Una rueda tiene una sola categoría, la del alta: no se cuenta */}
                {!rueda && <Table.Col priority={2}>Categorías</Table.Col>}
                <Table.Col>Inscritos</Table.Col>
                <Table.Col status>Estado</Table.Col>
                {canWrite && <Table.Col actions>Acciones</Table.Col>}
              </Table.Head>
              {rows.map((t) => (
                <TournamentRow
                  key={t.id}
                  tournament={t}
                  kind={kind}
                  canWrite={canWrite}
                  onDuplicate={() => setDuplicating(t)}
                />
              ))}
            </Table>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel={text.plural}
            />
          </>
        )}
      </div>

      {/* Restaurar lo borrado: solo AMT puede (D12) */}
      {role === "admin" && kind === "TOURNAMENT" && <DeletedTournamentsA />}

      {duplicating && <DuplicateDialog tournament={duplicating} onClose={() => setDuplicating(null)} />}
    </PageContainer>
  );
}

function TournamentRow({
  tournament: t,
  kind,
  canWrite,
  onDuplicate,
}: {
  tournament: Tournament;
  kind: TournamentKind;
  canWrite: boolean;
  onDuplicate: () => void;
}) {
  const base = tournamentsBase(kind);
  const text = KIND_TEXT[kind];
  const rueda = kind === "RUEDA";
  const chip = tournamentStatusChip(t.status, t.kind ?? kind);
  // Una rueda no puntúa en el circuito: su nivel (el del alta) no se enseña
  const tier = rueda ? null : resolveTier(t.spaTier, t.tier);
  const total = t.categories.reduce((sum, c) => sum + c.totalSpots, 0);
  const registered = t.categories.reduce((sum, c) => sum + c.occupiedCount, 0);
  const percent = total > 0 ? Math.round((registered / total) * 100) : 0;

  return (
    <Table.Row>
      <Table.Cell>
        <Table.Link href={`${base}/${t.id}`}>{t.name}</Table.Link>
        <span className="block truncate text-xs text-muted-foreground">
          {[t.club?.name, tier ? `Nivel ${tier.label}` : null].filter(Boolean).join(" · ")}
        </span>
      </Table.Cell>
      <Table.Cell>
        <span className="whitespace-nowrap">{tournamentDatesText(t)}</span>
      </Table.Cell>
      {!rueda && <Table.Cell>{t.categories.length}</Table.Cell>}
      <Table.Cell>
        <span className="block whitespace-nowrap">
          {total > 0 ? `${registered}/${total} ${text.unit[1]}` : formatCount(registered, text.unit[0], text.unit[1])}
        </span>
        {total > 0 && (
          <span aria-hidden className="mt-1 block h-1.5 w-24 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </span>
        )}
      </Table.Cell>
      <Table.Cell>
        <StatusChip tone={chip.tone}>{chip.label}</StatusChip>
      </Table.Cell>
      {canWrite && (
        <Table.Cell>
          <RowActions
            menuLabel={`Más acciones de ${t.name}`}
            items={[
              // Una rueda se edita en su ficha: no tiene pantalla de editar
              ...(rueda ? [] : [{ label: "Editar", href: `${base}/${t.id}/editar` }]),
              { label: "Duplicar", onSelect: onDuplicate },
            ]}
          />
        </Table.Cell>
      )}
    </Table.Row>
  );
}
