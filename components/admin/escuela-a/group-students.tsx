"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserMinus, UserPlus, Users } from "lucide-react";
import { studentPerson } from "@/components/admin/escuela-a/attendance-model";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { StudentSheet } from "@/components/admin/escuela-a/student-sheet";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { SchoolGuardianLine } from "@/components/admin/school-minor-info";
import { SchoolMemberDialog } from "@/components/admin/school-member-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { invalidateSchool, schoolService } from "@/lib/services/school";
import { toast } from "@/lib/toast";
import { discountLabel, pauseLabel, voucherBillingLabel } from "@/lib/utils/school-member";
import { formatInTimeZone, zonedDayKey } from "@/lib/utils/time-zone";
import type { SchoolGroupDetail, SchoolGroupMember } from "@/types/school";

const DAY_FMT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** Lo que distingue a un alumno: de baja hasta cuándo, si paga con bono (y cuántas clases le quedan) y su descuento. */
function memberTags(member: SchoolGroupMember, timeZone: string): string[] {
  return [pauseLabel(member, zonedDayKey(new Date(), timeZone)), voucherBillingLabel(member), discountLabel(member)].filter(
    (t): t is string => t !== null,
  );
}

/**
 * Los alumnos de un grupo en A (R4 E1): son clientes del club, con su «Sin app»,
 * «Menor» o «Socio» junto al nombre (`PersonName`) y, si es menor, a quién avisar.
 * El aforo lo manda el grupo; la baja no borra al alumno (queda su historial de
 * asistencia) y pide confirmación. Cada alumno lleva cómo paga (cuota o bono), su
 * descuento y su baja temporal («Pago y baja»). Apuntar a alguien abre
 * `StudentSheet`. Quien solo lee, o un grupo archivado, solo se mira.
 */
export function GroupStudents({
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
  const [adding, setAdding] = useState(false);
  const [toLeave, setToLeave] = useState<SchoolGroupMember | null>(null);
  const [editing, setEditing] = useState<SchoolGroupMember | null>(null);

  const active = group.members.filter((m) => m.leftAt === null);
  const left = group.members.filter((m) => m.leftAt !== null);
  const full = active.length >= group.maxStudents;
  const editable = canWrite && !group.archivedAt;

  const leave = useMutation({
    mutationFn: (memberId: string) => schoolService.members.leave(clubId, group.id, memberId),
    onSuccess: (member) => {
      invalidateSchool(qc, clubId);
      toast.success("Alumno dado de baja");
      for (const w of member.warnings ?? []) toast.warning(w);
      setToLeave(null);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setToLeave(null);
    },
  });

  return (
    <section aria-label="Alumnos" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          Alumnos{" "}
          <span className="text-sm font-normal text-muted-foreground">
            {active.length} de {group.maxStudents} plazas
          </span>
        </h2>
        {editable && !full && (
          <Button variant="secondary" iconStart={UserPlus} onClick={() => setAdding(true)}>
            Apuntar alumno
          </Button>
        )}
      </div>

      {editable && full && (
        <Banner tone="info">
          El grupo está completo. Da de baja a alguien o sube las plazas desde Editar para apuntar a más.
        </Banner>
      )}

      {active.length === 0 ? (
        <Card>
          <EmptyState
            kind="first-use"
            icon={Users}
            title="Aún no hay alumnos en este grupo"
            description={editable ? "Apunta al primero: es un cliente del club, y si no lo es todavía se da de alta ahí mismo." : undefined}
            action={
              editable ? (
                <Button iconStart={UserPlus} onClick={() => setAdding(true)}>
                  Apuntar alumno
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Table label="Alumnos del grupo">
          <Table.Head>
            <Table.Col primary>Alumno</Table.Col>
            <Table.Col priority={2}>Desde</Table.Col>
            {editable && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {active.map((m) => {
            const name = m.name ?? "este alumno";
            const tags = memberTags(m, timeZone);
            return (
              <Table.Row key={m.id}>
                <Table.Cell>
                  <PersonName person={studentPerson(m)} show={["hasApp", "minor", "member"]} />
                  {tags.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {tags.map((t) => (
                        <StatusChip key={t} tone="neutral" icon={null}>
                          {t}
                        </StatusChip>
                      ))}
                    </span>
                  )}
                  <SchoolGuardianLine student={m} />
                </Table.Cell>
                <Table.Cell>{formatInTimeZone(m.joinedAt, timeZone, DAY_FMT)}</Table.Cell>
                {editable && (
                  <Table.Cell>
                    <RowActions
                      menuLabel={`Más acciones de ${name}`}
                      primary={
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditing(m)}
                          aria-label={`Pago y baja temporal de ${name}`}
                        >
                          Pago y baja
                        </Button>
                      }
                      items={[{ label: "Dar de baja", icon: UserMinus, danger: true, onSelect: () => setToLeave(m) }]}
                    />
                  </Table.Cell>
                )}
              </Table.Row>
            );
          })}
        </Table>
      )}

      {left.length > 0 && (
        <details className="text-sm">
          <summary className="min-h-(--target-min) cursor-pointer py-2 text-muted-foreground">Bajas ({left.length})</summary>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {left.map((m) => (
              <li key={m.id} className="px-4 py-2 text-muted-foreground">
                {m.name ?? "Sin nombre"}
                <span className="ml-2 text-xs">
                  desde {formatInTimeZone(m.joinedAt, timeZone, DAY_FMT)} · baja el {formatInTimeZone(m.leftAt, timeZone, DAY_FMT)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {adding && <StudentSheet clubId={clubId} group={group} timeZone={timeZone} onClose={() => setAdding(false)} />}
      {editing && (
        <SchoolMemberDialog
          clubId={clubId}
          groupId={group.id}
          groupFeeCents={group.monthlyFeeCents}
          member={editing}
          timeZone={timeZone}
          onSaved={() => invalidateSchool(qc, clubId)}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmModal
        open={!!toLeave}
        title={`Dar de baja a ${toLeave?.name ?? "este alumno"}`}
        description="Deja de salir en la lista de las clases que le queden y se anulan las cuotas sin cobros de los meses siguientes. Se conserva su historial de asistencia y puede volver a apuntarse."
        confirmLabel="Dar de baja"
        cancelLabel="Volver"
        focusCancel
        loading={leave.isPending}
        onClose={() => {
          if (!leave.isPending) setToLeave(null);
        }}
        onConfirm={() => toLeave && leave.mutate(toLeave.id)}
      />
    </section>
  );
}
