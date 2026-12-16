"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { GroupSheet } from "@/components/admin/escuela-a/group-sheet";
import { GroupSessions } from "@/components/admin/escuela-a/group-sessions";
import { GroupStudents } from "@/components/admin/escuela-a/group-students";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import type { MenuItem } from "@/components/ui/menu";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents } from "@/lib/format";
import { invalidateSchool, schoolQK, schoolService } from "@/lib/services/school";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { ACTIVITY_LABEL, slotsSummary } from "@/lib/utils/school";
import { formatDayKey } from "@/lib/utils/time-zone";

const SEASON_FMT: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
const ESCUELA = [{ label: "Escuela", href: "/mi-club/escuela" }] as const;

function Loading({ title = "Grupo" }: { title?: string }) {
  return (
    <PageContainer width="full">
      <PageHeader title={title} breadcrumbs={ESCUELA} />
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * La ficha de un grupo de la escuela en A (R4 E1): sus datos y horario semanal,
 * sus alumnos (con aforo y bajas) y las clases de la temporada con su pista
 * (generar o regenerar, cambiar, cancelar y pasar lista). Quien gestiona la
 * escuela edita, archiva y restaura el grupo; quien solo lee (el entrenador) ve el
 * grupo y pasa lista, sin cambiar nada.
 */
export function GroupDetail({ id }: { id: string }) {
  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const canWrite = can("school", "write");
  const { timeZone, isError: timeZoneError, refetch: refetchTimeZone } = useClubTimeZone(clubId, enabled);
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const group = useQuery({
    queryKey: schoolQK.group(clubId ?? "", id),
    queryFn: () => schoolService.groups.get(clubId!, id),
    enabled,
  });

  const archive = useMutation({
    mutationFn: () => schoolService.groups.archive(clubId!, id),
    onSuccess: () => {
      invalidateSchool(qc, clubId!);
      toast.success("Grupo archivado: se ha liberado la pista de sus clases futuras");
      setConfirmArchive(false);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setConfirmArchive(false);
    },
  });

  const restore = useMutation({
    mutationFn: () => schoolService.groups.restore(clubId!, id),
    onSuccess: () => {
      invalidateSchool(qc, clubId!);
      toast.success("Grupo restaurado: genera sus clases para volver a reservar las pistas");
    },
    onError: (err: unknown) => toast.error(schoolErrorText(err)),
  });

  if (role === null) return <Loading />;
  if (!enabled) {
    return (
      <PageContainer width="full">
        <PageHeader title="Escuela" />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }
  if (group.isLoading || (!timeZone && !timeZoneError)) return <Loading />;
  if (group.isError || !group.data) {
    return (
      <PageContainer width="full">
        <PageHeader title="Grupo" breadcrumbs={ESCUELA} />
        <ErrorState
          title="No se ha podido cargar el grupo"
          message="Puede que no exista o que no sea de tu club."
          onRetry={() => void group.refetch()}
        />
      </PageContainer>
    );
  }
  if (!timeZone) {
    return (
      <PageContainer width="full">
        <PageHeader title={group.data.name} breadcrumbs={ESCUELA} />
        <ErrorState
          title="No se ha podido cargar la zona horaria del club"
          message="Sin ella no se pueden enseñar las horas de las clases."
          onRetry={() => void refetchTimeZone()}
        />
      </PageContainer>
    );
  }

  const g = group.data;
  const archived = g.archivedAt !== null;
  const actions = canWrite
    ? archived
      ? [{ label: "Restaurar", icon: ArchiveRestore, disabled: restore.isPending, onSelect: () => restore.mutate() }]
      : [{ label: "Editar", icon: Pencil, onSelect: () => setEditing(true) }]
    : [];
  const menu: MenuItem[] = canWrite && !archived ? [{ label: "Archivar", icon: Archive, danger: true, onSelect: () => setConfirmArchive(true) }] : [];

  return (
    <PageContainer width="full">
      <PageHeader
        title={g.name}
        subtitle={g.level ?? undefined}
        breadcrumbs={ESCUELA}
        status={archived ? [{ tone: "neutral", label: "Archivado" }] : undefined}
        actions={actions}
        menu={menu}
      />

      <div className="space-y-6">
        <Card title="Datos del grupo">
          <dl aria-label="Datos del grupo" className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="inline text-muted-foreground">Entrenador: </dt>
              <dd className="inline font-medium">{g.coach?.name ?? "Sin entrenador"}</dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Plazas: </dt>
              <dd className="inline font-medium">
                {g.activeStudents} de {g.maxStudents}
              </dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Cuota mensual: </dt>
              <dd className="inline font-medium">
                {g.monthlyFeeCents === null ? "Sin cuota" : `${formatAmountCents(g.monthlyFeeCents)} por alumno`}
              </dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Temporada: </dt>
              <dd className="inline font-medium">
                {formatDayKey(g.startDate, SEASON_FMT)} – {formatDayKey(g.endDate, SEASON_FMT)}
              </dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Horario: </dt>
              <dd className="inline font-medium">{slotsSummary(g.slots)}</dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Actividad: </dt>
              <dd className="inline font-medium">{ACTIVITY_LABEL[g.activity]}</dd>
            </div>
          </dl>
          {g.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{g.notes}</p>}
        </Card>

        <GroupStudents clubId={clubId!} group={g} timeZone={timeZone} canWrite={canWrite} />
        <GroupSessions clubId={clubId!} group={g} timeZone={timeZone} canWrite={canWrite} />
      </div>

      {editing && (
        <GroupSheet
          clubId={clubId!}
          group={g}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      )}

      <ConfirmModal
        open={confirmArchive}
        danger
        title={`Archivar «${g.name}»`}
        description="El grupo deja de salir en la lista y se libera la pista de sus clases futuras sin asistencia. Las clases pasadas y su asistencia se conservan, y se puede restaurar."
        confirmLabel="Archivar grupo"
        cancelLabel="Volver"
        loading={archive.isPending}
        onClose={() => {
          if (!archive.isPending) setConfirmArchive(false);
        }}
        onConfirm={() => archive.mutate()}
      />
    </PageContainer>
  );
}
