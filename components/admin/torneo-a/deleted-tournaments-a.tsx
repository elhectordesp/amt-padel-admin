"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, RotateCcw, Trash2 } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { DELETED_TOURNAMENTS_QK } from "@/components/admin/deleted-tournaments";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { kindWord } from "@/lib/league";
import { adminService } from "@/lib/services/admin";
import { useRestoreTournament } from "@/lib/use-restore-tournament";
import { tournamentStatusLabel } from "@/lib/constants";
import { tournamentDatesText } from "@/lib/utils/rueda-ficha";
import { DEFAULT_TIME_ZONE, formatInTimeZone } from "@/lib/utils/time-zone";

/**
 * Los torneos eliminados con «Restaurar» en el diseño nuevo (decisión D12:
 * borrar es lógico y solo AMT restaura). La sección sale cerrada y pide los
 * datos al abrirla, como la de hoy; la lógica es la misma (`useRestoreTournament`).
 */
export function DeletedTournamentsA() {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: DELETED_TOURNAMENTS_QK,
    queryFn: adminService.tournaments.deleted,
    enabled: open,
  });
  const restore = useRestoreTournament();
  const data = query.data ?? [];

  return (
    <section aria-label="Torneos eliminados" className="mt-8">
      <Button
        variant="ghost"
        size="md"
        iconStart={Trash2}
        iconEnd={ChevronDown}
        aria-expanded={open}
        aria-controls="eliminados-contenido"
        onClick={() => setOpen((v) => !v)}
      >
        Eliminados
      </Button>
      {open && (
        <div id="eliminados-contenido" className="mt-3">
          {query.isError ? (
            <Card>
              <ErrorState message="No se pudieron cargar los torneos eliminados." onRetry={() => void query.refetch()} />
            </Card>
          ) : query.isLoading ? (
            <Skeleton variant="table" rows={3} />
          ) : data.length === 0 ? (
            <Card>
              <EmptyState kind="first-use" icon={Trash2} title="No hay torneos eliminados" />
            </Card>
          ) : (
            <Table label="Torneos eliminados">
              <Table.Head>
                <Table.Col primary>Nombre</Table.Col>
                <Table.Col>Fechas</Table.Col>
                <Table.Col>Estado</Table.Col>
                <Table.Col>Eliminado el</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {data.map((t) => (
                <Table.Row key={t.id}>
                  <Table.Cell>
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t.club.name}
                      {t.kind && t.kind !== "TOURNAMENT" ? ` · ${kindWord(t.kind)}` : ""}
                    </span>
                  </Table.Cell>
                  <Table.Cell>{tournamentDatesText(t)}</Table.Cell>
                  <Table.Cell>{tournamentStatusLabel(t.status, t.kind)}</Table.Cell>
                  <Table.Cell>
                    {/* El instante del borrado, en hora de España como el resto del historial */}
                    {formatInTimeZone(t.deletedAt, DEFAULT_TIME_ZONE, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      variant="secondary"
                      size="sm"
                      iconStart={RotateCcw}
                      aria-label={`Restaurar ${t.name}`}
                      loading={restore.isPending && restore.variables === t.id}
                      disabled={restore.isPending}
                      onClick={() => restore.mutate(t.id)}
                    >
                      Restaurar
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table>
          )}
        </div>
      )}
    </section>
  );
}
