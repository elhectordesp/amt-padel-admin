"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CreditCard, Pencil, Plus, Undo2, UserRound } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { PrivateClassPay } from "@/components/admin/escuela-a/private-class-pay";
import { schoolErrorText } from "@/components/admin/escuela-a/school-errors";
import { SchoolPrivateClassDialog } from "@/components/admin/school-private-class-dialog";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PersonName } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { invalidateSchoolBilling, schoolBillingQK, schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useSchoolPayment } from "@/lib/use-school-payment";
import { formatCents } from "@/lib/utils/booking-price";
import {
  classPaymentSummary,
  defaultPrivateClassRange,
  privateClassWhen,
  studentPaymentText,
} from "@/lib/utils/school-billing";
import { privateClassUnpayActions } from "@/lib/utils/school-fee-actions";
import { capitalizeFirst, formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";
import type { SchoolPrivateClass, SchoolPrivateClassStudent } from "@/types/school-billing";

const DAY_HEADING: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };

type StudentRef = { cls: SchoolPrivateClass; student: SchoolPrivateClassStudent };

/** Lo que va bajo «Cobrar a X» en la ventana de cobro: «lun, 23 nov · 18:00–19:00 · Pista 2». */
function paySubtitle(cls: SchoolPrivateClass, timeZone: string): string {
  const when = privateClassWhen(cls, timeZone);
  return cls.court ? `${when} · ${cls.court.name}` : when;
}

function ClassCard({
  cls: c,
  timeZone,
  showMoney,
  canWrite,
  onEdit,
  onCancel,
  onPay,
  onUnpay,
}: {
  cls: SchoolPrivateClass;
  timeZone: string;
  showMoney: boolean;
  canWrite: boolean;
  onEdit: (c: SchoolPrivateClass) => void;
  onCancel: (c: SchoolPrivateClass) => void;
  onPay: (ref: StudentRef) => void;
  onUnpay: (ref: StudentRef) => void;
}) {
  const { can } = useClubAccess();
  const clock = { timeZone, now: new Date() };
  const scheduled = c.status === "SCHEDULED";
  return (
    <li>
      <Card className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold">{privateClassWhen(c, timeZone)}</span>
            <span className="text-muted-foreground">{c.court ? c.court.name : "Sin pista"}</span>
            {!scheduled && <StatusChip tone="neutral">Cancelada</StatusChip>}
          </div>
          <span className="text-xs text-muted-foreground">
            {c.coachName ? `Entrenador: ${c.coachName}` : "Sin entrenador"}
            {showMoney && scheduled && ` · ${classPaymentSummary(c)}`}
          </span>
        </div>
        {!scheduled && c.cancelReason && <p className="text-xs text-muted-foreground">Motivo: {c.cancelReason}</p>}
        {!c.court && scheduled && <Banner tone="warning">La pista de esta clase ya no existe: edítala para elegir otra.</Banner>}

        <ul className="divide-y divide-border rounded-lg border border-border">
          {c.students.map((s) => {
            // Quitar un cobro de otro día es de quien lleva las cuentas (el back da 403 a recepción)
            const unpay = privateClassUnpayActions(s, can, clock);
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="flex min-w-0 flex-col">
                  <PersonName person={{ name: s.name ?? "Sin nombre" }} show={[]} />
                  {/* El dinero es de recepción: el entrenador ve a quién da clase, no lo que paga */}
                  {showMoney && (
                    <span className="text-xs text-muted-foreground">
                      {formatCents(s.priceCents)} · {studentPaymentText(s)}
                    </span>
                  )}
                </div>
                {canWrite && scheduled && (
                  <div className="flex items-center gap-1">
                    {!s.paid ? (
                      <Button
                        variant="secondary"
                        iconStart={CreditCard}
                        onClick={() => onPay({ cls: c, student: s })}
                        aria-label={`Cobrar a ${s.name ?? "este alumno"}`}
                      >
                        Cobrar
                      </Button>
                    ) : unpay.undo ? (
                      <Button
                        variant="secondary"
                        iconStart={Undo2}
                        onClick={() => onUnpay({ cls: c, student: s })}
                        aria-label={`Quitar el cobro a ${s.name ?? "este alumno"}`}
                      >
                        Quitar cobro
                      </Button>
                    ) : unpay.undoLocked ? (
                      <span className="text-xs text-muted-foreground">Cobro de otro día: lo quita el propietario o el gestor</span>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {c.notes && <p className="text-xs text-muted-foreground">{c.notes}</p>}

        {canWrite && scheduled && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" iconStart={Pencil} onClick={() => onEdit(c)}>
              Editar
            </Button>
            <Button variant="secondary" iconStart={Ban} onClick={() => onCancel(c)}>
              Cancelar clase
            </Button>
          </div>
        )}
      </Card>
    </li>
  );
}

/**
 * Las clases privadas de la escuela en A (R4 E1): la lista por días con su pista, su
 * entrenador y sus alumnos, cada uno con su precio y su cobro (en el mostrador o con un
 * bono de clases privadas, con el `PrivateClassPay` de E2); crear, mover o cambiar
 * alumnos y precios, y cancelar (libera la pista y devuelve a su bono las sesiones
 * gastadas). Lo cobrado sale en la caja y lo pendiente, en «Sin cobrar».
 */
export function PrivateClasses({ clubId, timeZone, canWrite }: { clubId: string; timeZone: string; canWrite: boolean }) {
  const showMoney = useClubAccess().can("cash");
  const qc = useQueryClient();
  const payment = useSchoolPayment(clubId);
  const [range, setRange] = useState(() => defaultPrivateClassRange(new Date(), timeZone));
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SchoolPrivateClass | null>(null);
  const [toCancel, setToCancel] = useState<SchoolPrivateClass | null>(null);
  const [reason, setReason] = useState("");
  const [paying, setPaying] = useState<StudentRef | null>(null);
  const [unpaying, setUnpaying] = useState<StudentRef | null>(null);

  const classes = useQuery({
    queryKey: schoolBillingQK.privateClasses(clubId, range.from, range.to),
    queryFn: () => schoolBillingService.privateClasses.list(clubId, range.from, range.to),
    enabled: range.from <= range.to,
  });

  const refresh = () => invalidateSchoolBilling(qc, clubId);

  const cancel = useMutation({
    mutationFn: (classId: string) => schoolBillingService.privateClasses.cancel(clubId, classId, reason.trim() || undefined),
    onSuccess: () => {
      refresh();
      toast.success("Clase cancelada: su pista queda libre");
      setToCancel(null);
      setReason("");
    },
    onError: (err: unknown) => {
      toast.error(schoolErrorText(err));
      setToCancel(null);
    },
  });

  // Con el alumno tal como se veía al abrir la confirmación (`unpaying`): el cobro que se quita es ése
  const unpay = useMutation({
    mutationFn: ({ cls, student }: StudentRef) => payment.unpayStudent(cls.id, student.id, student),
    onSuccess: () => {
      toast.success("Cobro quitado: el alumno vuelve a estar sin cobrar");
      setUnpaying(null);
    },
    // Un 409 (la clase ya cancelada, el cobro ya quitado) recarga y avisa; otro error, su mensaje
    onError: (err: unknown) => {
      payment.onError(err);
      setUnpaying(null);
    },
  });

  const list = classes.data ?? [];
  const days = new Map<string, SchoolPrivateClass[]>();
  for (const c of list) {
    const key = zonedDayKey(c.startsAt, timeZone);
    days.set(key, [...(days.get(key) ?? []), c]);
  }

  return (
    <section aria-label="Clases privadas" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-x-3">
          <DateField label="Desde" value={range.from} onChange={(from) => setRange({ ...range, from })} />
          <DateField label="Hasta" value={range.to} onChange={(to) => setRange({ ...range, to })} />
        </div>
        {canWrite && (
          <Button iconStart={Plus} onClick={() => setCreating(true)}>
            Nueva clase privada
          </Button>
        )}
      </div>

      {range.from > range.to ? (
        <Banner tone="warning">El rango no puede acabar antes de empezar.</Banner>
      ) : classes.isLoading ? (
        <Skeleton variant="table" rows={3} />
      ) : classes.isError ? (
        <ErrorState onRetry={() => void classes.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState kind="first-use" icon={UserRound} title="No hay clases privadas en estos días" />
        </Card>
      ) : (
        <div className="space-y-5">
          {[...days.entries()].map(([day, items]) => (
            <section key={day} aria-label={formatDayKey(day, DAY_HEADING)} className="space-y-2">
              <h2 className="text-base font-semibold">{capitalizeFirst(formatDayKey(day, DAY_HEADING))}</h2>
              <ul className="space-y-2">
                {items.map((c) => (
                  <ClassCard
                    key={c.id}
                    cls={c}
                    timeZone={timeZone}
                    showMoney={showMoney}
                    canWrite={canWrite}
                    onEdit={setEditing}
                    onCancel={setToCancel}
                    onPay={setPaying}
                    onUnpay={setUnpaying}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <SchoolPrivateClassDialog
          clubId={clubId}
          timeZone={timeZone}
          today={zonedDayKey(new Date(), timeZone)}
          privateClass={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      {paying && (
        <PrivateClassPay
          clubId={clubId}
          classId={paying.cls.id}
          studentId={paying.student.id}
          studentName={paying.student.name ?? "Alumno"}
          priceCents={paying.student.priceCents}
          subtitle={paySubtitle(paying.cls, timeZone)}
          timeZone={timeZone}
          onDone={refresh}
          onClose={() => setPaying(null)}
        />
      )}

      <ConfirmModal
        open={!!unpaying}
        title="Quitar el cobro"
        description={
          unpaying?.student.paymentMethod === "VOUCHER"
            ? `${unpaying.student.name ?? "El alumno"} volverá a estar sin cobrar y la sesión vuelve a su bono.`
            : `${unpaying?.student.name ?? "El alumno"} volverá a estar sin cobrar. Si ya se contó en la caja de un día, ese cobro dejará de salir en ella (la caja se calcula con los cobros apuntados, no se guarda): úsalo solo si lo cobraste por error.`
        }
        confirmLabel="Quitar el cobro"
        cancelLabel="Volver"
        focusCancel
        loading={unpay.isPending}
        onClose={() => {
          if (!unpay.isPending) setUnpaying(null);
        }}
        onConfirm={() => unpaying && unpay.mutate(unpaying)}
      />

      <ConfirmModal
        open={!!toCancel}
        danger
        title="Cancelar la clase privada"
        description="Se libera la pista y las sesiones de bono gastadas vuelven a su bono. Si a algún alumno se le ha cobrado en dinero, quítale antes el cobro."
        confirmLabel="Cancelar clase"
        cancelLabel="Volver"
        loading={cancel.isPending}
        onClose={() => {
          if (!cancel.isPending) {
            setToCancel(null);
            setReason("");
          }
        }}
        onConfirm={() => toCancel && cancel.mutate(toCancel.id)}
      >
        <Field label="Motivo" optional>
          <Input
            type="text"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={cancel.isPending}
          />
        </Field>
      </ConfirmModal>
    </section>
  );
}
