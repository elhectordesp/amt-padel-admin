"use client";

import { useState, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  useReactTable, getCoreRowModel, getSortedRowModel,
  getPaginationRowModel, flexRender,
  type ColumnDef, type SortingState,
} from "@tanstack/react-table";
import { Plus, Search, ArrowUpDown, ArrowUp, ArrowDown, ChevronRight, Copy } from "lucide-react";
import Link from "next/link";
import { Header } from "@/components/admin/header";
import { adminService } from "@/lib/services/admin";
import { tournamentStatusLabel, TOURNAMENT_STATUS_COLOR, resolveTier } from "@/lib/constants";
import type { Tournament, TournamentKind, TournamentStatus } from "@/types";
import { formatDateRange } from "@/lib/utils/formatDateRange";
import { ruedaDayText } from "@/lib/utils/rueda-ficha";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import { matchesSearch } from "@/lib/utils/search";
import { clampPage } from "@/lib/utils/pagination";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { DeletedTournaments } from "@/components/admin/deleted-tournaments";
import { useRole } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import { kindWord, tournamentsBase, useRouteKind } from "@/lib/league";
import { RuedaCloneDialog } from "@/components/admin/rueda/rueda-clone-dialog";

type FilterStatus = "all" | TournamentStatus;

/** Los textos de cada tipo en el listado y en el diálogo de clonar. */
const KIND_TEXT: Record<TournamentKind, {
  title:   string; // la cabecera
  column:  string; // la columna del nombre
  plural:  string;
  create:  string; // el botón de crear
  /** Tras la raíz, la pantalla de crear (la de una rueda es femenina: «nueva»). */
  newPath: "nuevo" | "nueva";
  the:     string;
  theNew:  string;
  nameOf:  string;
  /** Lo que se cuenta en «Inscritos»: parejas, salvo en una rueda (jugadores). */
  unit:    string;
}> = {
  TOURNAMENT: { title: "Torneos", column: "Torneo", plural: "torneos", create: "Nuevo torneo", newPath: "nuevo", the: "el torneo", theNew: "el nuevo torneo", nameOf: "Nombre del torneo", unit: "parejas" },
  LEAGUE:     { title: "Ligas",   column: "Liga",   plural: "ligas",   create: "Nueva liga",   newPath: "nuevo", the: "la liga",   theNew: "la nueva liga",   nameOf: "Nombre de la liga", unit: "parejas" },
  RUEDA:      { title: "Ruedas",  column: "Rueda",  plural: "ruedas",  create: "Nueva rueda",  newPath: "nueva", the: "la rueda",  theNew: "la nueva rueda",  nameOf: "Nombre de la rueda", unit: "jugadores" },
};

/** Las fechas en el listado: una rueda es de un solo día; un torneo o una liga, un rango. */
function datesText(t: Tournament): string {
  return t.kind === "RUEDA"
    ? ruedaDayText(t.startDate, tournamentTimeZone(t))
    : formatDateRange(t.startDate, t.endDate);
}

function SortIcon({ column }: { column: { getIsSorted: () => false | "asc" | "desc" } }) {
  const sorted = column.getIsSorted();
  if (sorted === "asc")  return <ArrowUp size={13} className="text-[#D4AF37]" />;
  if (sorted === "desc") return <ArrowDown size={13} className="text-[#D4AF37]" />;
  return <ArrowUpDown size={13} className="text-muted-foreground" />;
}

function CloneTournamentModal({
  tournament,
  onClose,
}: {
  tournament: Tournament;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const word = kindWord(tournament.kind);
  const text = KIND_TEXT[tournament.kind ?? "TOURNAMENT"];
  const base = tournamentsBase(tournament.kind);
  const nameRef      = useRef<HTMLInputElement>(null);
  const startDateRef = useRef<HTMLInputElement>(null);
  const endDateRef   = useRef<HTMLInputElement>(null);

  const { mutate, isPending, error } = useMutation({
    mutationFn: (body: { name?: string; startDate?: string; endDate?: string }) =>
      adminService.tournaments.duplicate(tournament.id, body),
    onSuccess: (cloned) => {
      queryClient.invalidateQueries({ queryKey: ["tournaments"] });
      onClose();
      router.push(`${base}/${cloned.id}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name      = nameRef.current?.value.trim() || undefined;
    const startDate = startDateRef.current?.value || undefined;
    const endDate   = endDateRef.current?.value || undefined;
    mutate({ name, startDate, endDate });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-foreground">Clonar {word}</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Clonando: <span className="text-foreground font-medium">{tournament.name}</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Nombre de {text.theNew}</label>
            <input
              ref={nameRef}
              defaultValue={`${tournament.name} (Copia)`}
              placeholder={text.nameOf}
              className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:border-[#D4AF37] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Fecha inicio</label>
              <input
                ref={startDateRef}
                type="date"
                className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:border-[#D4AF37] transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Fecha fin</label>
              <input
                ref={endDateRef}
                type="date"
                className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:border-[#D4AF37] transition-colors"
              />
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Si no indicas fechas, se aplicará un desplazamiento de +1 año.
          </p>

          {error && (
            <p className="text-xs text-red-400">{(error as Error).message ?? `Error al clonar ${text.the}`}</p>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="flex-1 px-4 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex-1 px-4 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] transition-colors disabled:opacity-60"
            >
              {isPending ? "Clonando..." : "Clonar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// También es la pantalla de Ligas (`/ligas`) y la de Ruedas (`/ruedas`), que la
// reexportan: la ruta decide el tipo
export default function TorneosPage() {
  const router = useRouter();
  const kind = useRouteKind();
  const base = tournamentsBase(kind);
  const word = kindWord(kind);
  const text = KIND_TEXT[kind];
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [cloning, setCloning] = useState<Tournament | null>(null);
  const { role } = useRole();
  // Crear y clonar son de quien escribe «tournaments»; el resto del equipo solo lo ve
  const canEdit = useClubAccess().can("tournaments", "write");

  // Cada pantalla pide lo suyo: el back, sin tipo, solo devuelve torneos
  const { data: all = [], isLoading } = useQuery({
    queryKey: kind === "RUEDA" ? ["tournaments", "ruedas"] : kind === "LEAGUE" ? ["tournaments", "leagues"] : ["tournaments"],
    queryFn:  kind === "RUEDA"
      ? adminService.tournaments.listRuedas
      : kind === "LEAGUE" ? adminService.tournaments.listLeagues : adminService.tournaments.list,
  });

  // El buscador mira el nombre, la sede y su ciudad, sin tildes (P3-4, P3-6):
  // el filtro global de la tabla solo miraba las columnas con accessorKey, y
  // la sede no lo era
  const data = useMemo(
    () => all
      .filter((t) => statusFilter === "all" || t.status === statusFilter)
      .filter((t) => matchesSearch(search, t.name, t.club?.name, t.club?.city)),
    [all, statusFilter, search],
  );

  const columns: ColumnDef<Tournament>[] = [
    {
      accessorKey: "name",
      header:      ({ column }) => (
        <button
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          {text.column} <SortIcon column={column} />
        </button>
      ),
      cell: ({ row }) => {
        // Una rueda no puntúa en el circuito: su nivel (el del alta) no se enseña
        const tierDisplay = row.original.kind === "RUEDA" ? null : resolveTier(row.original.spaTier, row.original.tier);
        return (
          <div>
            <div className="flex items-center gap-2">
              <p className="font-semibold text-sm text-foreground">{row.original.name}</p>
              {tierDisplay && (
                <span
                  className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold border"
                  style={{ color: tierDisplay.color, backgroundColor: tierDisplay.color + "22", borderColor: tierDisplay.color + "55" }}
                >
                  {tierDisplay.label.toUpperCase()}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{row.original.club?.name ?? ""}</p>
          </div>
        );
      },
    },
    {
      // Antes `accessorKey: "dates"`, que no existe en los datos: la columna
      // salía vacía (P3-3). Ordena por la fecha de inicio.
      id:         "dates",
      accessorFn: (t) => t.startDate,
      header: ({ column }) => (
        <button
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          Fechas <SortIcon column={column} />
        </button>
      ),
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {datesText(row.original)}
        </span>
      ),
    },
    // Una rueda tiene una sola categoría, la del alta: no se cuenta
    ...(kind === "RUEDA" ? [] : [{
      id:     "categories",
      header: () => (
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Categorías</span>
      ),
      cell: ({ row }) => (
        <span className="text-sm text-foreground">{row.original.categories.length}</span>
      ),
    } satisfies ColumnDef<Tournament>]),
    {
      id:     "spots",
      header: () => (
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Inscritos</span>
      ),
      cell: ({ row }) => {
        const total = row.original.categories.reduce((s, c) => s + c.totalSpots, 0);
        const reg   = row.original.categories.reduce((s, c) => s + c.occupiedCount, 0);
        const pct   = total > 0 ? Math.round((reg / total) * 100) : 0;
        return (
          <div className="space-y-1 w-24">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{reg}/{total}</span>
              <span>{pct}%</span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-[#D4AF37] rounded-full"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: () => (
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estado</span>
      ),
      cell: ({ getValue }) => {
        const s = getValue() as TournamentStatus;
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${TOURNAMENT_STATUS_COLOR[s]}`}>
            {tournamentStatusLabel(s, kind)}
          </span>
        );
      },
    },
    {
      id:   "actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          {canEdit && (
            <button
              onClick={(e) => { e.stopPropagation(); setCloning(row.original); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              title={`Clonar ${word}`}
            >
              <Copy size={13} />
            </button>
          )}
          <Link
            href={`${base}/${row.original.id}`}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1 text-xs text-[#D4AF37] hover:underline"
          >
            Ver <ChevronRight size={13} />
          </Link>
        </div>
      ),
    },
  ];

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state:              { sorting, pagination: { pageIndex: clampPage(page, data.length, pageSize) - 1, pageSize } },
    onSortingChange:    setSorting,
    getCoreRowModel:    getCoreRowModel(),
    getSortedRowModel:  getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    // La página la lleva usePagination (vuelve a la 1 al buscar o filtrar)
    autoResetPageIndex: false,
  });

  const count = (status: TournamentStatus) => all.filter((t) => t.status === status).length;
  // Una rueda no se sortea ni se programa, y sus estados van en femenino
  const FILTERS: { key: FilterStatus; label: string }[] = kind === "RUEDA"
    ? [
        { key: "all",       label: `Todas (${all.length})` },
        { key: "DRAFT",     label: `Borrador (${count("DRAFT")})` },
        { key: "OPEN",      label: `Abiertas (${count("OPEN")})` },
        { key: "SCHEDULED", label: `Empezadas (${count("SCHEDULED")})` },
        { key: "ONGOING",   label: `En juego (${count("ONGOING")})` },
        { key: "FINISHED",  label: `Terminadas (${count("FINISHED")})` },
        { key: "CANCELLED", label: `Canceladas (${count("CANCELLED")})` },
      ]
    : [
        { key: "all",       label: `Todos (${all.length})` },
        { key: "DRAFT",     label: `Borrador (${count("DRAFT")})` },
        { key: "OPEN",      label: `Abiertos (${count("OPEN")})` },
        { key: "DRAW",      label: `Sorteo (${count("DRAW")})` },
        { key: "SCHEDULED", label: `Programado (${count("SCHEDULED")})` },
        { key: "ONGOING",   label: `En curso (${count("ONGOING")})` },
        { key: "FINISHED",  label: `Finalizados (${count("FINISHED")})` },
        { key: "CANCELLED", label: `Cancelados (${count("CANCELLED")})` },
      ];

  return (
    <div className="flex flex-col min-h-full">
      <Header title={text.title} />

      <div className="flex-1 p-4 sm:p-6 space-y-4 sm:space-y-5">
        {/* Top bar */}
        <div className="flex flex-col gap-3">
          {/* Filters: select on mobile, pills on desktop */}
          <div className="flex items-center gap-3">
            {/* Mobile select */}
            <div className="sm:hidden flex-1">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as FilterStatus); setPage(1); }}
                className="w-full px-3 py-2 rounded-md bg-secondary border border-border text-sm text-foreground outline-none appearance-none cursor-pointer"
              >
                {FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
            </div>

            {/* Desktop pills */}
            <div className="hidden sm:flex items-center gap-1.5 bg-secondary rounded-lg p-1 flex-1 overflow-x-auto no-scrollbar">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => { setStatusFilter(f.key); setPage(1); }}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    statusFilter === f.key
                      ? "bg-[rgba(212,175,55,0.15)] text-[#D4AF37] border border-[rgba(212,175,55,0.3)]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Create button — visible para quien puede crear */}
            {canEdit && (
              <Link
                href={`${base}/${text.newPath}`}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] transition-colors shrink-0"
              >
                <Plus size={15} />
                <span className="hidden sm:inline">{text.create}</span>
                <span className="sm:hidden">Nuevo</span>
              </Link>
            )}
          </div>

          {/* Search */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary border border-border">
            <Search size={14} className="text-muted-foreground shrink-0" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={`Buscar ${word} o sede...`}
              className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none w-full"
            />
          </div>
        </div>

        {/* Loading skeleton */}
        {isLoading && (
          <div className="bg-card border border-border rounded-lg overflow-hidden space-y-0">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 border-b border-border">
                <div className="h-4 w-48 rounded bg-secondary animate-pulse" />
                <div className="h-4 w-24 rounded bg-secondary animate-pulse" />
                <div className="h-4 w-16 rounded bg-secondary animate-pulse ml-auto" />
              </div>
            ))}
          </div>
        )}

        {!isLoading && (
          <>
            {/* Mobile: card list */}
            <div className="sm:hidden space-y-2">
              {table.getRowModel().rows.length === 0 ? (
                <div className="text-center py-12 text-sm text-muted-foreground bg-card border border-border rounded-lg">
                  No se encontraron {text.plural}
                </div>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const t = row.original;
                  const tierDisplay = t.kind === "RUEDA" ? null : resolveTier(t.spaTier, t.tier);
                  const total = t.categories.reduce((s, c) => s + c.totalSpots, 0);
                  const reg   = t.categories.reduce((s, c) => s + c.occupiedCount, 0);
                  const pct   = total > 0 ? Math.round((reg / total) * 100) : 0;
                  return (
                    <div
                      key={row.id}
                      className="w-full text-left bg-card border border-border rounded-lg px-4 py-3.5 hover:bg-secondary/30 transition-colors cursor-pointer"
                      onClick={() => router.push(`${base}/${t.id}`)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-foreground truncate">{t.name}</span>
                            {tierDisplay && (
                              <span
                                className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0"
                                style={{ color: tierDisplay.color, backgroundColor: tierDisplay.color + "22", borderColor: tierDisplay.color + "55" }}
                              >
                                {tierDisplay.label.toUpperCase()}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{t.club?.name ?? ""}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canEdit && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setCloning(t); }}
                              className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                              title={`Clonar ${word}`}
                            >
                              <Copy size={13} />
                            </button>
                          )}
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${TOURNAMENT_STATUS_COLOR[t.status]}`}>
                            {tournamentStatusLabel(t.status, kind)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between mt-2.5 text-xs text-muted-foreground">
                        <span>{datesText(t)}</span>
                        <div className="flex items-center gap-2">
                          <span>{reg}/{total} {text.unit}</span>
                          <div className="w-16 h-1.5 bg-secondary rounded-full overflow-hidden">
                            <div className="h-full bg-[#D4AF37] rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop: table */}
            <div className="hidden sm:block bg-card border border-border rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id} className="border-b border-border bg-secondary/50">
                        {hg.headers.map((header) => (
                          <th key={header.id} className="px-5 py-3 text-left">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {table.getRowModel().rows.length === 0 ? (
                      <tr>
                        <td colSpan={columns.length} className="text-center py-12 text-sm text-muted-foreground">
                          No se encontraron {text.plural}
                        </td>
                      </tr>
                    ) : (
                      table.getRowModel().rows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => router.push(`${base}/${row.original.id}`)}
                          className="border-b border-border last:border-0 hover:bg-secondary/30 transition-colors cursor-pointer"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-5 py-4">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={data.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel={text.plural}
            />
          </>
        )}

        {/* Restaurar lo borrado: solo AMT puede (D12) */}
        {role === "admin" && kind === "TOURNAMENT" && <DeletedTournaments />}
      </div>

      {/* Una rueda se duplica con su diálogo (el día es obligatorio); torneos y ligas, con las fechas de siempre */}
      {cloning && (cloning.kind === "RUEDA"
        ? <RuedaCloneDialog tournament={cloning} onClose={() => setCloning(null)} />
        : <CloneTournamentModal tournament={cloning} onClose={() => setCloning(null)} />)}
    </div>
  );
}
