"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents, formatCount } from "@/lib/format";
import { schoolQK, schoolService } from "@/lib/services/school";
import { useMe } from "@/lib/use-me";
import { slotsSummary } from "@/lib/utils/school";
import { formatDayKey } from "@/lib/utils/time-zone";
import type { SchoolGroupListItem } from "@/types/school";

const SEASON_FMT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** Una tabla de grupos (tarjetas en el móvil): el nombre abre la ficha del grupo. */
function GroupsTable({ label, groups }: { label: string; groups: readonly SchoolGroupListItem[] }) {
  return (
    <Table label={label}>
      <Table.Head>
        <Table.Col primary>Grupo</Table.Col>
        <Table.Col>Horario</Table.Col>
        <Table.Col>Alumnos</Table.Col>
        <Table.Col priority={2}>Entrenador</Table.Col>
        <Table.Col priority={2}>Clases</Table.Col>
        <Table.Col priority={3}>Cuota</Table.Col>
        <Table.Col priority={3}>Temporada</Table.Col>
      </Table.Head>
      {groups.map((g) => (
        <Table.Row key={g.id}>
          <Table.Cell>
            <Table.Link href={`/mi-club/escuela/grupos/${g.id}`}>{g.name}</Table.Link>
            {g.level && <span className="ml-2 text-xs font-normal text-muted-foreground">{g.level}</span>}
            {g.archivedAt && (
              <StatusChip tone="neutral" icon={null} className="ml-2">
                Archivado
              </StatusChip>
            )}
          </Table.Cell>
          <Table.Cell>{slotsSummary(g.slots)}</Table.Cell>
          <Table.Cell className="tabular-nums">
            {g.activeStudents} de {g.maxStudents}
          </Table.Cell>
          <Table.Cell>{g.coach?.name ?? "Sin entrenador"}</Table.Cell>
          <Table.Cell>
            {!g.archivedAt && <span>{formatCount(g.upcomingSessions, "clase próxima", "clases próximas")}</span>}
            {g.upcomingWithoutCourt > 0 && (
              <StatusChip tone="warning" className="ml-2">
                {g.upcomingWithoutCourt} sin pista
              </StatusChip>
            )}
          </Table.Cell>
          <Table.Cell>{g.monthlyFeeCents === null ? "Sin cuota" : `${formatAmountCents(g.monthlyFeeCents)} al mes`}</Table.Cell>
          <Table.Cell>
            {formatDayKey(g.startDate, SEASON_FMT)} – {formatDayKey(g.endDate, SEASON_FMT)}
          </Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}

/**
 * La pestaña «Grupos» de la Escuela en A (R4 E1): los grupos con su horario, sus
 * plazas, su entrenador y las clases que quedan (con las que aún no tienen pista
 * avisadas). Los que lleva quien mira salen primero, como «Mis grupos»; un
 * entrenador solo recibe los suyos. Quien gestiona la escuela puede ver solo
 * los archivados y crear el primero desde aquí.
 */
export function GroupsList({
  clubId,
  canWrite,
  onCreate,
}: {
  clubId: string;
  canWrite: boolean;
  onCreate: () => void;
}) {
  // «Mis grupos» depende de quién es: sin saberlo no se reparten (así no saltan de sitio)
  const { data: me, isLoading: meLoading } = useMe();
  const [showArchived, setShowArchived] = useState(false);

  const groups = useQuery({
    queryKey: schoolQK.groups(clubId, showArchived),
    queryFn: () => schoolService.groups.list(clubId, showArchived),
  });

  if (groups.isLoading || meLoading) return <Skeleton variant="table" rows={4} />;
  if (groups.isError) return <ErrorState onRetry={() => void groups.refetch()} />;

  const list = groups.data ?? [];
  const mine = me ? list.filter((g) => g.coach?.userId === me.id) : [];
  const others = list.filter((g) => !mine.includes(g));

  return (
    <div className="space-y-5">
      {mine.length > 0 && (
        <section aria-label="Mis grupos" className="space-y-2">
          <h2 className="text-base font-semibold">Mis grupos</h2>
          <GroupsTable label="Mis grupos" groups={mine} />
        </section>
      )}

      {(others.length > 0 || mine.length === 0) && (
        <section aria-label={mine.length > 0 ? "Resto de grupos" : "Grupos"} className="space-y-2">
          {mine.length > 0 && <h2 className="text-base font-semibold">Resto de grupos</h2>}
          {others.length === 0 ? (
            canWrite ? (
              showArchived ? (
                <EmptyState kind="no-results" icon={GraduationCap} title="No hay grupos archivados" />
              ) : (
                <EmptyState
                  kind="first-use"
                  icon={GraduationCap}
                  title="Aún no hay grupos"
                  description="Crea el primero con su horario semanal: el sistema reserva la pista de cada clase."
                  action={<Button onClick={onCreate}>Nuevo grupo</Button>}
                />
              )
            ) : (
              <EmptyState kind="first-use" icon={GraduationCap} title="Todavía no llevas ningún grupo" />
            )
          ) : (
            <GroupsTable label={mine.length > 0 ? "Resto de grupos" : "Grupos"} groups={others} />
          )}
        </section>
      )}

      {canWrite && <Checkbox label="Ver solo los archivados" checked={showArchived} onCheckedChange={setShowArchived} />}
    </div>
  );
}
