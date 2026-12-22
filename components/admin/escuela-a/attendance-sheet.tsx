"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CalendarPlus, Repeat, Undo2, UserX } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import {
  applyEdit, attendanceEntries, attendanceSummary, baseStatus, classCrumbs, shownStatus, sheetState, studentPerson,
  unsavedCount, voucherWarningText, type AttendanceEdits,
} from "@/components/admin/escuela-a/attendance-model";
import { isSessionClosedConflict, schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { ErrorState } from "@/components/admin/error-state";
import { SchoolAbsenceDialog } from "@/components/admin/school-absence-dialog";
import { SchoolCancelSessionModal } from "@/components/admin/school-cancel-session-modal";
import { SchoolGuardianLine } from "@/components/admin/school-minor-info";
import { SchoolRecoveryDialog } from "@/components/admin/school-recovery-dialog";
import { SchoolSessionCoachDialog } from "@/components/admin/school-session-coach-dialog";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { ActionBar } from "@/components/ui/action-bar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { PersonName } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { cn } from "@/lib/utils";
import { invalidateSchool, schoolQK, schoolService } from "@/lib/services/school";
import { schoolRecoveryQK, schoolRecoveryService } from "@/lib/services/school-recovery";
import { toast } from "@/lib/toast";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { isClub, useRole } from "@/lib/use-role";
import { ATTENDANCE_LABEL, sessionLabel } from "@/lib/utils/school";
import { isBeforeCurrentMonth } from "@/lib/utils/school-billing";
import { dateTimeText } from "@/lib/utils/school-recovery";
import type { SchoolAttendanceStatus, SchoolAttendanceStudent, SchoolVoucherWarning } from "@/types/school";

const OPTIONS: readonly SchoolAttendanceStatus[] = ["PRESENT", "ABSENT", "EXCUSED"];

/** El aspecto de cada opción cuando es la elegida: nunca solo color, también el peso y el borde. */
const CHOSEN: Record<SchoolAttendanceStatus, string> = {
  PRESENT: "border-success bg-success-soft font-semibold text-success",
  ABSENT: "border-danger bg-danger-soft font-semibold text-danger",
  EXCUSED: "border-warning bg-warning-soft font-semibold text-warning",
};

/**
 * Presente · Ausente · Justificada de un alumno: tres botones de 44 px de alto
 * (objetivo táctil de pasar lista, también con el dedo en la tablet) que
 * ocupan todo el ancho en el móvil.
 */
function StatusToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: SchoolAttendanceStatus;
  onChange: (next: SchoolAttendanceStatus) => void;
}) {
  return (
    <div role="group" aria-label={`Asistencia de ${name}`} className="flex w-full gap-1.5 sm:w-auto">
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "min-h-11 flex-1 rounded-lg border px-3 text-sm transition-colors sm:min-w-24 sm:flex-none",
            value === option
              ? CHOSEN[option]
              : "border-control bg-surface font-medium text-foreground pointer-fine:hover:bg-surface-muted",
          )}
        >
          {ATTENDANCE_LABEL[option]}
        </button>
      ))}
    </div>
  );
}

function Loading() {
  return (
    <PageContainer width="full">
      <PageHeader title="Pasar lista" />
      <Skeleton variant="table" rows={6} />
    </PageContainer>
  );
}

/**
 * La clase de la escuela en A (R4 E1): **pasar lista**. Todos «Presente» por
 * defecto, para que el gestor solo toque a los ausentes; Presente / Ausente /
 * Justificada con 44 px; y «Guardar asistencia» en un pie fijo (`ActionBar`)
 * que siempre se ve, también en una tablet con la lista larga. Se guarda de una
 * vez, la lista entera (`entries[]`), y mientras haya cambios sin guardar, salir
 * de la página pregunta (`useLeaveGuard`).
 *
 * Solo se pasa lista el día de la clase o después, y no a una cancelada
 * (`canTakeAttendance`, el criterio del back): una cancelada dice «Clase
 * cancelada» y sin botones; la de un día que aún no ha llegado, «Aún no es el
 * día», con lo que sí se puede hacer ese día (avisar una ausencia, apuntar una
 * recuperación). Los avisos de bono (`voucherWarnings`) se enseñan al guardar.
 *
 * `volver` (`?volver=/dashboard`) es de dónde se llegó, para volver ahí.
 */
export function AttendanceSheet({ id, volver }: { id: string; volver: string | null }) {
  const { role, clubId } = useRole();
  const enabled = !!clubId && isClub(role);
  const qc = useQueryClient();
  const { can } = useClubAccess();
  // Avisar ausencias, apuntar recuperaciones y cancelar son de quien escribe la escuela; el entrenador pasa lista
  const canWrite = can("school", "write");
  // Cambiar el entrenador de un mes ya cerrado cambia lo que se paga al entrenador: lo hace quien lleva las cuentas
  const canAdjust = can("accounts", "write");
  const { timeZone, isError: timeZoneError, refetch: refetchTimeZone } = useClubTimeZone(clubId, enabled);
  const [now] = useState(() => new Date());
  const [edits, setEdits] = useState<AttendanceEdits>({});
  const [absenceOf, setAbsenceOf] = useState<SchoolAttendanceStudent | null>(null);
  const [undoAbsenceOf, setUndoAbsenceOf] = useState<SchoolAttendanceStudent | null>(null);
  const [giveBackTo, setGiveBackTo] = useState<SchoolAttendanceStudent | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  // Los alumnos a los que no se les pudo descontar la clase de su bono al guardar
  const [voucherWarnings, setVoucherWarnings] = useState<SchoolVoucherWarning[]>([]);

  const sheet = useQuery({
    queryKey: schoolQK.session(clubId ?? "", id),
    queryFn: () => schoolService.sessions.sheet(clubId!, id),
    enabled,
  });
  const data = sheet.data;
  const students = data?.students ?? [];
  // Lo tocado de quien sigue en la lista (si otro aparato quitó a alguien, su cambio ya no cuenta)
  const changed = students.filter((s) => edits[s.clubCustomerId] !== undefined).length;
  // Cambios sin guardar = lo que el gestor ha tocado: abrir la clase para mirarla no pregunta al salir
  const leaveGuard = useLeaveGuard(changed > 0, "Si sales ahora, la asistencia que no hayas guardado se perderá.");

  const save = useMutation({
    mutationFn: () => schoolService.sessions.setAttendance(clubId!, id, attendanceEntries(students, edits)),
    onSuccess: ({ voucherWarnings: warnings, ...saved }) => {
      qc.setQueryData(schoolQK.session(clubId!, id), saved);
      invalidateSchool(qc, clubId!);
      // El bono gastado cambia su saldo: lo que enseñan la ficha del cliente y el grupo
      void qc.invalidateQueries({ queryKey: ["club-vouchers", clubId!] });
      setEdits({});
      setVoucherWarnings(warnings ?? []);
      toast.success("Asistencia guardada");
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      // Día futuro o clase cancelada: la clase ha cambiado desde que se abrió, se recarga
      if (isSessionClosedConflict(err)) void sheet.refetch();
    },
  });

  const config = useQuery({
    queryKey: schoolRecoveryQK.config(clubId ?? ""),
    queryFn: () => schoolRecoveryService.config.get(clubId!),
    enabled: enabled && canWrite,
  });

  const undoAbsence = useMutation({
    mutationFn: (clubCustomerId: string) => schoolRecoveryService.absences.undo(clubId!, id, clubCustomerId),
    onSuccess: (result) => {
      invalidateSchool(qc, clubId!);
      toast.success(result.creditRemoved ? "Aviso deshecho: se quita también su recuperación" : "Aviso deshecho");
      setUndoAbsenceOf(null);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setUndoAbsenceOf(null);
    },
  });

  const giveBack = useMutation({
    mutationFn: (creditId: string) => schoolRecoveryService.recoveries.giveBack(clubId!, id, creditId),
    onSuccess: () => {
      invalidateSchool(qc, clubId!);
      toast.success("Recuperación quitada: el alumno recupera su crédito");
      setGiveBackTo(null);
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setGiveBackTo(null);
    },
  });

  if (role === null) return <Loading />;
  if (!enabled) {
    return (
      <PageContainer width="full">
        <PageHeader title="Pasar lista" />
        <p className="text-sm text-muted-foreground">Requiere usuario CLUB con club asignado.</p>
      </PageContainer>
    );
  }
  if (sheet.isLoading || (!timeZone && !timeZoneError)) return <Loading />;
  if (sheet.isError || !data) {
    return (
      <PageContainer width="full">
        <PageHeader title="Pasar lista" />
        <ErrorState
          title="No se ha podido cargar la clase"
          message="Puede que no exista o que no sea de uno de tus grupos."
          onRetry={() => void sheet.refetch()}
        />
      </PageContainer>
    );
  }
  if (!timeZone) {
    return (
      <PageContainer width="full">
        <PageHeader title="Pasar lista" />
        <ErrorState
          title="No se ha podido cargar la zona horaria del club"
          message="Sin ella no se pueden enseñar las horas de las clases."
          onRetry={() => void refetchTimeZone()}
        />
      </PageContainer>
    );
  }

  const { session, group, capacity } = data;
  const state = sheetState(session, now, timeZone);
  const open = state === "open";
  const scheduled = session.status === "SCHEDULED";
  const started = new Date(session.startsAt) <= now;
  const freeSpots = capacity.freeSpots;
  const inClass = new Set(students.map((s) => s.clubCustomerId));
  const previousMonth = !canAdjust && isBeforeCurrentMonth(session.startsAt, timeZone, now);
  const canSave = open && students.length > 0 && (changed > 0 || unsavedCount(students) > 0) && !save.isPending;
  const hasVoucherStudents = students.some((s) => s.paysWithVoucher);

  const menu: MenuItem[] = [];
  if (canWrite && scheduled) {
    menu.push({
      label: "Cambiar entrenador (sustitución)",
      icon: Repeat,
      disabled: previousMonth,
      onSelect: () => setShowCoach(true),
    });
    if (session.attendanceCount === 0) {
      menu.push({ label: "Cancelar clase", icon: Ban, danger: true, onSelect: () => setShowCancel(true) });
    }
  }
  const actions =
    canWrite && scheduled && !started
      ? [{ label: "Apuntar recuperación", icon: CalendarPlus, disabled: freeSpots === 0, onSelect: () => setShowRecovery(true) }]
      : [];

  return (
    <PageContainer width="full">
      <PageHeader
        title={group.name}
        subtitle={`${sessionLabel(session, timeZone)}${session.court ? ` · ${session.court.name}` : " · Sin pista"}`}
        breadcrumbs={classCrumbs(group, volver)}
        status={[
          ...(state === "cancelled" ? [{ tone: "neutral" as const, label: "Clase cancelada" }] : []),
          ...(state === "future" ? [{ tone: "info" as const, label: "Aún no es el día" }] : []),
        ]}
        actions={actions}
        menu={menu}
      />

      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Entrenador de la clase: {session.coachName ?? "sin entrenador"}
          {scheduled && (
            <>
              {" · "}
              {freeSpots} {freeSpots === 1 ? "hueco libre" : "huecos libres"} de {capacity.maxStudents} plazas
            </>
          )}
        </p>
        {previousMonth && canWrite && scheduled && (
          <p className="text-xs text-muted-foreground">
            Es de un mes anterior: el entrenador lo cambia el propietario o el gestor.
          </p>
        )}

        {state === "cancelled" && (
          <Banner tone="neutral">
            No se pasa lista de una clase cancelada{session.cancelReason ? `: ${session.cancelReason}` : "."}
          </Banner>
        )}
        {state === "future" && (
          <Banner tone="info">
            Podrás pasar lista el día de la clase. Mientras, se pueden avisar ausencias y apuntar recuperaciones.
          </Banner>
        )}
        {voucherWarnings.length > 0 && (
          <Banner tone="warning" onDismiss={() => setVoucherWarnings([])}>
            <ul className="list-disc space-y-0.5 pl-4">
              {voucherWarnings.map((w) => (
                <li key={w.clubCustomerId}>{voucherWarningText(w)}</li>
              ))}
            </ul>
          </Banner>
        )}
        {open && hasVoucherStudents && (
          <p className="text-xs text-muted-foreground">
            A quien paga con bono se le descuenta una clase de su bono al guardarlo como presente.
          </p>
        )}

        {students.length === 0 ? (
          <Card>
            <EmptyState kind="first-use" title="El grupo no tiene alumnos en la lista de esta clase" />
          </Card>
        ) : (
          <ul aria-label="Alumnos de la clase" className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {students.map((s) => {
              const name = s.name ?? "Sin nombre";
              // Con la lista abierta, lo que se ve (por defecto, presente); si no, solo lo ya apuntado
              const status = open ? shownStatus(s, edits) : s.status;
              return (
                <li key={s.clubCustomerId} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 space-y-1">
                      <PersonName person={studentPerson(s)} show={["hasApp", "minor", "member"]} />
                      {(s.recovery || s.paysWithVoucher) && (
                        <span className="flex flex-wrap gap-1.5">
                          {s.recovery && <StatusChip tone="primary" icon={null}>Recupera</StatusChip>}
                          {s.paysWithVoucher && <StatusChip tone="neutral" icon={null}>Paga con bono</StatusChip>}
                        </span>
                      )}
                    </div>
                    {/* De un día que aún no ha llegado no se pasa lista: sin botones que no se pueden pulsar */}
                    {open && status && (
                      <StatusToggle
                        name={name}
                        value={status}
                        onChange={(next) => setEdits((prev) => applyEdit(prev, s, next))}
                      />
                    )}
                    {!open && s.status && (
                      <StatusChip tone={s.status === "PRESENT" ? "success" : s.status === "ABSENT" ? "danger" : "warning"}>
                        {ATTENDANCE_LABEL[s.status]}
                      </StatusChip>
                    )}
                  </div>

                  <SchoolGuardianLine student={s} />
                  {!s.recovery && s.noticedAt && (
                    <p className="text-xs text-muted-foreground">
                      Avisó de que falta el {dateTimeText(s.noticedAt, timeZone)}
                      {s.earnedCreditId ? " · gana una recuperación" : " · avisó con poco margen: sin recuperación"}
                    </p>
                  )}
                  {s.recovery && <p className="text-xs text-muted-foreground">Viene a recuperar una clase de otro día.</p>}

                  {canWrite && scheduled && (
                    <div className="flex flex-wrap gap-1">
                      {/* «Presente» por defecto no es lo apuntado: avisar una ausencia solo se niega a quien ya consta presente */}
                      {!s.recovery && !s.noticedAt && s.status !== "PRESENT" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          iconStart={UserX}
                          onClick={() => {
                            // El aviso decide cómo consta: lo que se había tocado en el interruptor ya no vale
                            setEdits((prev) => applyEdit(prev, s, baseStatus(s)));
                            setAbsenceOf(s);
                          }}
                          aria-label={`Avisar de la ausencia de ${name}`}
                        >
                          Avisa ausencia
                        </Button>
                      )}
                      {!s.recovery && s.noticedAt && (
                        <Button
                          variant="ghost"
                          size="sm"
                          iconStart={Undo2}
                          onClick={() => setUndoAbsenceOf(s)}
                          aria-label={`Deshacer el aviso de ${name}`}
                        >
                          Deshacer aviso
                        </Button>
                      )}
                      {s.recovery && !started && s.usedCreditId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          iconStart={Undo2}
                          onClick={() => setGiveBackTo(s)}
                          aria-label={`Quitar la recuperación de ${name}`}
                        >
                          Quitar recuperación
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!open && students.length > 0 && state !== "cancelled" && (
          <p className="text-sm text-muted-foreground">{attendanceSummary(students, edits, false)}</p>
        )}

        {/* Fija abajo: con la lista larga, en una tablet el botón quedaba fuera de la ventana */}
        <ActionBar
          visible={open && students.length > 0}
          status={
            <>
              {attendanceSummary(students, edits, true)}
              {changed > 0 && <span className="block text-xs font-normal text-muted-foreground">Cambios sin guardar</span>}
            </>
          }
          secondary={
            changed > 0 ? (
              <Button variant="secondary" size="lg" onClick={() => setEdits({})} disabled={save.isPending}>
                Descartar cambios
              </Button>
            ) : undefined
          }
          primary={
            <Button size="lg" disabled={!canSave} loading={save.isPending} loadingLabel="Guardando…" onClick={() => save.mutate()}>
              Guardar asistencia
            </Button>
          }
        />
      </div>

      {absenceOf && (
        <SchoolAbsenceDialog
          clubId={clubId!}
          session={session}
          student={absenceOf}
          noticeHours={config.data?.recoveryNoticeHours ?? null}
          timeZone={timeZone}
          onClose={() => setAbsenceOf(null)}
        />
      )}
      {showRecovery && (
        <SchoolRecoveryDialog
          clubId={clubId!}
          session={session}
          inClass={inClass}
          timeZone={timeZone}
          onClose={() => setShowRecovery(false)}
        />
      )}
      {showCoach && <SchoolSessionCoachDialog clubId={clubId!} session={session} onClose={() => setShowCoach(false)} />}
      {showCancel && (
        <SchoolCancelSessionModal clubId={clubId!} session={session} timeZone={timeZone} onClose={() => setShowCancel(false)} />
      )}
      <ConfirmModal
        open={!!undoAbsenceOf}
        title="Deshacer el aviso de ausencia"
        description={`${undoAbsenceOf?.name ?? "El alumno"} vuelve a la lista de esta clase y se quita la recuperación que ganó con el aviso. Si ya la ha gastado en otra clase, no se puede deshacer.`}
        confirmLabel="Deshacer aviso"
        cancelLabel="Volver"
        loading={undoAbsence.isPending}
        onClose={() => {
          if (!undoAbsence.isPending) setUndoAbsenceOf(null);
        }}
        onConfirm={() => undoAbsenceOf && undoAbsence.mutate(undoAbsenceOf.clubCustomerId)}
      />
      <ConfirmModal
        open={!!giveBackTo}
        title="Quitar la recuperación"
        description={`${giveBackTo?.name ?? "El alumno"} deja de venir a esta clase y recupera su crédito para apuntarse a otra.`}
        confirmLabel="Quitar recuperación"
        cancelLabel="Volver"
        loading={giveBack.isPending}
        onClose={() => {
          if (!giveBack.isPending) setGiveBackTo(null);
        }}
        onConfirm={() => giveBackTo?.usedCreditId && giveBack.mutate(giveBackTo.usedCreditId)}
      />
      {leaveGuard}
    </PageContainer>
  );
}
