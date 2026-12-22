"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { absentText } from "@/components/admin/escuela-a/attendance-model";
import { formatCount, formatTimeRange } from "@/lib/format";
import { schoolQK, schoolService } from "@/lib/services/school";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { zonedDayKey } from "@/lib/utils/time-zone";
import type { SchoolSessionListItem } from "@/types/school";

/** La clase en la escuela, con la miga de vuelta a Hoy (`classCrumbs` la lee de `?volver=`). */
export function classHref(sessionId: string): string {
  return `/mi-club/escuela/clases/${sessionId}?volver=/dashboard`;
}

/**
 * Cómo va la lista de una clase, o null si aún no se ha pasado. `attendanceCount`
 * no cuenta las ausencias avisadas por adelantado, así que «lista pasada» es que
 * haya algún apunte; los ausentes son los apuntes que no son presentes (una
 * ausencia justificada en la propia clase cuenta como ausente: el listado no la
 * separa).
 */
export function attendanceText(
  session: Pick<SchoolSessionListItem, "attendanceCount" | "presentCount">,
): string | null {
  if (session.attendanceCount <= 0) return null;
  const parts = [formatCount(session.presentCount, "presente", "presentes")];
  const absent = session.attendanceCount - session.presentCount;
  if (absent > 0) parts.push(absentText(absent));
  return `Lista pasada · ${parts.join(", ")}`;
}

/**
 * «Clases de hoy» en Hoy: las del día en la zona del club, con «Pasar lista» a
 * un toque. Es de quien lee la escuela (también recepción y el entrenador, que
 * solo recibe las suyas: lo filtra el back). Una sola petición para todas las
 * clases, no una por grupo.
 *
 * Sin clases hoy, mientras carga y sin el área, no pinta nada ni deja hueco. Si
 * no llega, el resto de Hoy sigue y aquí queda un aviso discreto con
 * «Reintentar»: no se vuelve a pedir solo al montarse (`retryOnMount`), para no
 * entrar en bucle si el back está caído.
 */
export function TodayClasses({ clubId }: { clubId: string }) {
  const access = useClubAccess();
  const allowed = access.known && access.can("school");
  const zone = useClubTimeZone(clubId, allowed);
  const day = zone.timeZone ? zonedDayKey(new Date(), zone.timeZone) : null;

  const sessionsQ = useQuery({
    queryKey: schoolQK.sessions(clubId, day ?? "", day ?? ""),
    queryFn: () => schoolService.sessions.list(clubId, day!, day!),
    enabled: allowed && !!day,
    retryOnMount: false,
  });

  if (!allowed) return null;

  if (zone.isError || sessionsQ.isLoadingError) {
    const retry = () => {
      if (zone.isError) void zone.refetch();
      else void sessionsQ.refetch();
    };
    return (
      <Banner
        tone="neutral"
        action={
          <Button variant="secondary" size="sm" onClick={retry}>
            Reintentar
          </Button>
        }
      >
        No se pudieron cargar las clases de hoy
      </Banner>
    );
  }

  const classes = sessionsQ.data ?? [];
  if (!zone.timeZone || classes.length === 0) return null;

  return (
    <Table label="Clases de hoy" title="Clases de hoy">
      <Table.Head>
        <Table.Col>Hora</Table.Col>
        <Table.Col primary>Grupo</Table.Col>
        <Table.Col>Entrenador</Table.Col>
        <Table.Col>Pista</Table.Col>
        <Table.Col>Alumnos</Table.Col>
        <Table.Col status>Lista</Table.Col>
        <Table.Col actions>Acciones</Table.Col>
      </Table.Head>
      {classes.map((c) => {
        const cancelled = c.status === "CANCELLED";
        const done = attendanceText(c);
        return (
          <Table.Row key={c.id}>
            <Table.Cell className={cancelled ? "text-muted-foreground line-through" : "font-semibold tabular-nums"}>
              {formatTimeRange(c.startsAt, c.endsAt, zone.timeZone!)}
            </Table.Cell>
            <Table.Cell>
              <span className={cancelled ? "font-semibold text-muted-foreground line-through" : "font-semibold"}>
                {c.groupName}
              </span>
            </Table.Cell>
            <Table.Cell>{c.coach?.name ?? <span className="text-muted-foreground">Sin entrenador</span>}</Table.Cell>
            <Table.Cell>{c.courtName ?? <span className="text-muted-foreground">Sin pista</span>}</Table.Cell>
            <Table.Cell>{formatCount(c.activeStudents, "alumno", "alumnos")}</Table.Cell>
            <Table.Cell>
              {cancelled ? (
                <StatusChip tone="neutral">Cancelada</StatusChip>
              ) : (
                done && (
                  <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Check aria-hidden className="size-4 shrink-0" />
                    {done}
                  </span>
                )
              )}
            </Table.Cell>
            {/* Una clase cancelada no pasa lista, pero su fila lleva la celda de acciones: la tabla tiene tantas celdas como columnas */}
            <Table.Cell>
              {!cancelled && (
                <Link
                  href={classHref(c.id)}
                  data-slot="button"
                  className={buttonVariants({ variant: done ? "secondary" : "primary", size: "sm", className: "max-sm:flex-1" })}
                >
                  {done ? "Ver lista" : "Pasar lista"}
                </Link>
              )}
            </Table.Cell>
          </Table.Row>
        );
      })}
    </Table>
  );
}
