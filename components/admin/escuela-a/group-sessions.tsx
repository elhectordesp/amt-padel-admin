"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, CalendarClock, Pencil, RefreshCw } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { SchoolCancelSessionModal } from "@/components/admin/school-cancel-session-modal";
import { SchoolSessionDialog } from "@/components/admin/school-session-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatCount } from "@/lib/format";
import { invalidateSchool, schoolService } from "@/lib/services/school";
import { toast } from "@/lib/toast";
import { canTakeAttendance, generateSummaryText, sessionLabel } from "@/lib/utils/school";
import type { SchoolGroupDetail, SchoolGroupSession } from "@/types/school";

type Filter = "upcoming" | "past";

/**
 * Las clases de un grupo en A (R4 E1): las de toda la temporada con su pista (o
 * «Sin pista»), generar o regenerar desde el horario semanal, cambiar pista, día u
 * hora, cancelar y pasar lista. La pista de cada clase la reserva el sistema: es un
 * bloqueo que el calendario y las reservas ya ven. La clase abre su hoja
 * (`/mi-club/escuela/clases/[id]`): «Pasar lista» (o «Ver lista» si ya hay), y
 * «Abrir clase» la de un día que aún no ha llegado (para avisar una ausencia o
 * apuntar una recuperación).
 */
export function GroupSessions({
  clubId,
  group,
  timeZone,
  canWrite,
}: {
  clubId: string;
  group: SchoolGroupDetail;
  timeZone: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [now] = useState(() => new Date());
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [editing, setEditing] = useState<SchoolGroupSession | null>(null);
  const [toCancel, setToCancel] = useState<SchoolGroupSession | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const editable = canWrite && !group.archivedAt;
  const isUpcoming = (s: SchoolGroupSession) => new Date(s.endsAt) > now;
  const upcoming = group.sessions.filter(isUpcoming);
  const past = group.sessions.filter((s) => !isUpcoming(s)).reverse();
  const withoutCourt = upcoming.filter((s) => s.status === "SCHEDULED" && !s.court).length;
  const shown = filter === "upcoming" ? upcoming : past;
  const hasSessions = group.sessions.length > 0;

  const generate = useMutation({
    mutationFn: () => schoolService.sessions.generate(clubId, group.id),
    onSuccess: (result) => {
      invalidateSchool(qc, clubId);
      const text = generateSummaryText(result);
      if (result.withoutCourt > 0) toast.warning(text);
      else toast.success(text);
      setConfirmRegenerate(false);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setConfirmRegenerate(false);
    },
  });

  return (
    <section aria-label="Clases" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          Clases{" "}
          <span className="text-sm font-normal text-muted-foreground">
            {upcoming.length} {upcoming.length === 1 ? "próxima" : "próximas"}
          </span>
          {withoutCourt > 0 && (
            <StatusChip tone="warning" className="ml-2">
              {withoutCourt} sin pista
            </StatusChip>
          )}
        </h2>
        {editable && hasSessions && (
          <Button
            variant="secondary"
            iconStart={RefreshCw}
            loading={generate.isPending}
            onClick={() => setConfirmRegenerate(true)}
          >
            Regenerar clases
          </Button>
        )}
      </div>

      {!hasSessions ? (
        <Card>
          <EmptyState
            kind="first-use"
            icon={CalendarClock}
            title="Aún no hay clases"
            description={editable ? "Genera las de la temporada y el sistema reserva la pista de cada una." : undefined}
            action={
              editable ? (
                <Button iconStart={CalendarClock} loading={generate.isPending} onClick={() => generate.mutate()}>
                  Generar clases de la temporada
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <Segmented
            label="Clases próximas o pasadas"
            value={filter}
            onValueChange={setFilter}
            items={[
              { value: "upcoming", label: "Próximas", count: upcoming.length },
              { value: "past", label: "Pasadas", count: past.length },
            ]}
          />

          {shown.length === 0 ? (
            <Card>
              <EmptyState
                kind="no-results"
                title={filter === "upcoming" ? "No quedan clases por dar" : "Aún no hay clases pasadas"}
              />
            </Card>
          ) : (
            <Table label={filter === "upcoming" ? "Clases próximas" : "Clases pasadas"}>
              <Table.Head>
                <Table.Col primary>Clase</Table.Col>
                <Table.Col>Pista</Table.Col>
                <Table.Col priority={2}>Lista</Table.Col>
                <Table.Col actions>Acciones</Table.Col>
              </Table.Head>
              {shown.map((s) => {
                const cancelled = s.status === "CANCELLED";
                const canList = canTakeAttendance(s, now, timeZone);
                const label = sessionLabel(s, timeZone);
                const href = `/mi-club/escuela/clases/${s.id}`;
                const items = [
                  ...(editable && !cancelled
                    ? [{ label: "Cambiar pista, día u hora", icon: Pencil, onSelect: () => setEditing(s) }]
                    : []),
                  ...(editable && !cancelled && s.attendanceCount === 0
                    ? [{ label: "Cancelar clase", icon: Ban, danger: true, onSelect: () => setToCancel(s) }]
                    : []),
                ];
                return (
                  <Table.Row key={s.id}>
                    <Table.Cell>
                      <span className={cancelled ? "font-semibold text-muted-foreground line-through" : "font-semibold"}>
                        {label}
                      </span>
                      {cancelled && (
                        <StatusChip tone="neutral" icon={null} className="ml-2">
                          Cancelada{s.cancelReason ? `: ${s.cancelReason}` : ""}
                        </StatusChip>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      {cancelled ? (
                        "—"
                      ) : s.court ? (
                        s.court.name
                      ) : (
                        <StatusChip tone="warning">Sin pista</StatusChip>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      {s.attendanceCount > 0 ? formatCount(s.attendanceCount, "apuntado", "apuntados") : "—"}
                    </Table.Cell>
                    <Table.Cell>
                      <RowActions
                        menuLabel={`Más acciones de la clase del ${label}`}
                        primary={
                          cancelled ? undefined : (
                            // De un día que aún no ha llegado no se pasa lista, pero sí se abre la ficha:
                            // avisar una ausencia o apuntar una recuperación
                            <Link
                              href={href}
                              data-slot="button"
                              className={buttonVariants({ variant: "secondary", size: "sm" })}
                              aria-label={`${canList ? (s.attendanceCount > 0 ? "Ver lista" : "Pasar lista") : "Abrir clase"} del ${label}`}
                            >
                              {canList ? (s.attendanceCount > 0 ? "Ver lista" : "Pasar lista") : "Abrir clase"}
                            </Link>
                          )
                        }
                        items={items}
                      />
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table>
          )}
        </>
      )}

      {editing && (
        <SchoolSessionDialog clubId={clubId} session={editing} timeZone={timeZone} onClose={() => setEditing(null)} />
      )}
      {toCancel && (
        <SchoolCancelSessionModal clubId={clubId} session={toCancel} timeZone={timeZone} onClose={() => setToCancel(null)} />
      )}

      <ConfirmModal
        open={confirmRegenerate}
        title="Regenerar las clases"
        description="Se rehacen las clases futuras que siguen programadas y no tienen asistencia, con el horario y las fechas actuales del grupo. No se tocan las pasadas, las canceladas, las que hayas movido o cambiado de pista a mano ni las que ya tienen asistencia, recuperaciones o solicitudes pendientes."
        confirmLabel="Regenerar clases"
        cancelLabel="Volver"
        focusCancel
        loading={generate.isPending}
        onClose={() => {
          if (!generate.isPending) setConfirmRegenerate(false);
        }}
        onConfirm={() => generate.mutate()}
      />
    </section>
  );
}
