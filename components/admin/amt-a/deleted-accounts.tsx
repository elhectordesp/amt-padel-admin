"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Eraser, UserX } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Pagination, useKeepPageInRange, usePagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { DEFAULT_TIME_ZONE, dateOnlyKey, formatDayKey, formatInTimeZone } from "@/lib/utils/time-zone";
import type { DeletedPlayer } from "@/types";

// Bajo «admin-players»: al borrar a un jugador desde su ficha se recarga también
const DELETED_PLAYERS_QK = ["admin-players", "deleted"] as const;

const DATE_SHORT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * Las cuentas que borró un admin conservando el nombre, con «Anonimizar»
 * (decisión 30-10): caso por caso y a petición de la persona, quita su nombre
 * como la supresión. Nunca en masa. Solo AMT (el back no deja a un club).
 * Se cargan al abrir la sección.
 */
export function DeletedAccounts() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { page, setPage, pageSize, setPageSize } = usePagination();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<DeletedPlayer | null>(null);

  // Como el buscador de Jugadores: 300 ms sin escribir y a la primera página
  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, setPage]);

  const { data: result, isLoading, isFetching, isError, isPlaceholderData, refetch } = useQuery({
    queryKey:        [...DELETED_PLAYERS_QK, page, pageSize, search],
    queryFn:         () => adminService.players.deleted({ page, pageSize, q: search || undefined }),
    enabled:         open,
    placeholderData: (prev) => prev,
  });
  const accounts = result?.data ?? [];
  const total    = result?.total ?? 0;
  // Al anonimizar la última de una página, a la anterior
  useKeepPageInRange(page, setPage, pageSize, isPlaceholderData ? undefined : result?.total);

  // Es definitivo: un doble clic en «Anonimizar» no debe mandar dos (el
  // segundo daría «no encontrado»). isPending llega tarde; el candado es síncrono
  const anonymizingRef = useRef(false);
  const anonymize = useMutation({
    mutationFn: (id: string) => adminService.players.anonymize(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DELETED_PLAYERS_QK });
      toast.success("Cuenta anonimizada");
      setTarget(null);
    },
    onError: (err: Error) => {
      // Ya no está para anonimizar (otro admin lo hizo entretanto): cada
      // reintento fallaría igual, así que se cierra y se recarga la lista
      if (err instanceof ApiError && err.code === "PLAYER_NOT_FOUND") {
        toast.error("Esta cuenta ya no se puede anonimizar (quizá ya se hizo). Se ha recargado la lista.");
        qc.invalidateQueries({ queryKey: DELETED_PLAYERS_QK });
        setTarget(null);
        return;
      }
      toast.error(err.message || "No se pudo anonimizar la cuenta");
    },
    onSettled: () => { anonymizingRef.current = false; },
  });
  const confirmAnonymize = () => {
    if (!target || anonymizingRef.current) return;
    anonymizingRef.current = true;
    anonymize.mutate(target.id);
  };

  return (
    <>
      <details
        className="group rounded-lg border border-border bg-card"
        onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary className="flex min-h-(--target-min) cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
          <UserX aria-hidden className="size-4 text-muted-foreground" />
          Cuentas borradas
          <ChevronDown aria-hidden className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-border p-4">
          <p className="text-sm text-muted-foreground">
            Cuentas que se borraron conservando el nombre en los cuadros y resultados. Si la persona pide que se quite, anonimízala.
          </p>
          <SearchInput
            label="Buscar cuentas borradas por nombre"
            value={searchInput}
            onValueChange={setSearchInput}
            placeholder="Buscar por nombre..."
            className="sm:max-w-xs"
          />

          {isLoading && <Skeleton variant="table" rows={3} />}
          {isError && <ErrorState message="No se pudieron cargar las cuentas borradas." onRetry={() => void refetch()} />}
          {!isLoading && !isError && result && accounts.length === 0 && (
            <EmptyState
              kind={search ? "no-results" : "first-use"}
              icon={UserX}
              title={search ? "Ninguna cuenta borrada con ese nombre." : "No hay cuentas borradas que conserven el nombre."}
            />
          )}
          {!isError && accounts.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {accounts.map((a) => (
                <li key={a.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{a.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {/* El instante de la baja, en hora de España como el resto del historial */}
                      Baja el {formatInTimeZone(a.deletedAt, DEFAULT_TIME_ZONE, DATE_SHORT)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.lastTournament
                        ? `Último torneo: ${a.lastTournament.name} (${formatDayKey(dateOnlyKey(a.lastTournament.startDate), DATE_SHORT)})`
                        : "Sin torneos"}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    iconStart={Eraser}
                    aria-label={`Anonimizar a ${a.name}`}
                    onClick={() => setTarget(a)}
                    className="self-start sm:self-auto"
                  >
                    Anonimizar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {!isLoading && !isError && (
            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              itemLabel="cuentas"
              busy={isFetching}
            />
          )}
        </div>
      </details>

      <ConfirmModal
        open={target !== null}
        danger
        title="Anonimizar cuenta"
        description={`Se quitará el nombre de ${target?.name ?? ""} y es definitivo: no se puede deshacer. Los cuadros y resultados en los que jugó mostrarán «Usuario eliminado» en vez de su nombre, y se borrarán sus mensajes de soporte. Antes, comprueba que quien lo pide es esta persona (por ejemplo, que te diga torneos y parejas con los que jugó).`}
        confirmLabel="Anonimizar"
        loading={anonymize.isPending}
        onClose={() => { if (!anonymize.isPending) setTarget(null); }}
        onConfirm={confirmAnonymize}
      />
    </>
  );
}
