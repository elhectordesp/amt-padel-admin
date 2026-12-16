"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { FEES_HREF, type FeeToCollect } from "@/components/admin/escuela-a/fees-model";
import { useSchoolPaySetup, withSchoolFormError } from "@/components/admin/escuela-a/fees-pay-shared";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import { schoolBillingQK, schoolBillingService } from "@/lib/services/school-billing";
import { monthLabel, pendingFeesOf } from "@/lib/utils/school-billing";

/**
 * Cobrar a un alumno lo que debe de todas sus cuotas (R4, E2): el importe se
 * reparte entre las que tienen algo pendiente, de la más antigua a la más nueva
 * (`allocateFeePayment`, como el back), y la ventana lo dice antes de cobrar.
 *
 * Por defecto se cobra todo lo que debe; el importe se puede bajar (un cobro
 * parcial) pero no subir: no hay «cambio» como en el diálogo de antes, el back no
 * cobra más de lo que se debe y no tiene sentido apuntar un cobro que no se hace.
 * Lo que se cobra va a esas cuotas y no a otras que aparezcan entretanto: se
 * mandan sus `feeIds`. Si otro aparato las ha cobrado o anulado entretanto, el
 * back da 409 (o 400 si ya no queda nada pendiente): se recarga, se avisa en llano
 * y la ventana se cierra.
 *
 * Como la ventana de una cuota, **montarla es abrirla**:
 *
 * ```tsx
 * {student && (
 *   <StudentFeesDialog clubId={clubId} clubCustomerId={student.id} studentName={student.name} onClose={() => setStudent(null)} />
 * )}
 * ```
 */
export function StudentFeesDialog({
  clubId,
  clubCustomerId,
  studentName,
  onClose,
  onDone,
}: {
  clubId: string;
  clubCustomerId: string;
  studentName: string;
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const fees = useQuery({
    queryKey: schoolBillingQK.fees(clubId, { clubCustomerId }),
    queryFn: () => schoolBillingService.fees.list(clubId, { clubCustomerId }),
  });

  if (fees.isLoading || fees.isError || !fees.data || pendingFeesOf(fees.data).length === 0) {
    return (
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title="Cobrar al alumno"
        description={studentName}
        footer={
          <ModalFooter
            primary={
              <Button variant="secondary" size="md" onClick={onClose}>
                Cerrar
              </Button>
            }
          />
        }
      >
        {fees.isLoading ? (
          <Skeleton variant="block" />
        ) : fees.isError || !fees.data ? (
          <ErrorState title="No se han podido cargar las cuotas del alumno" onRetry={() => void fees.refetch()} />
        ) : (
          <p className="text-sm text-muted-foreground">El alumno no debe ninguna cuota.</p>
        )}
      </Modal>
    );
  }

  const pending = pendingFeesOf(fees.data);
  return (
    <StudentPay
      clubId={clubId}
      clubCustomerId={clubCustomerId}
      studentName={studentName}
      pending={pending.map((f) => ({
        feeId: f.id,
        clubCustomerId: f.clubCustomerId,
        customerName: f.customerName,
        groupName: f.groupName,
        month: f.month,
        pendingCents: f.pendingCents,
      }))}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

/** La ventana de cobro con las cuotas con algo pendiente ya cargadas, de la más antigua a la más nueva. */
function StudentPay({
  clubId,
  clubCustomerId,
  studentName,
  pending,
  onClose,
  onDone,
}: {
  clubId: string;
  clubCustomerId: string;
  studentName: string;
  pending: readonly FeeToCollect[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const { payment, partners, methods } = useSchoolPaySetup(clubId);
  const totalCents = pending.reduce((sum, f) => sum + f.pendingCents, 0);
  const payers: Payer[] = [
    {
      id: clubCustomerId,
      name: studentName,
      display: <PersonName person={{ name: studentName }} />,
      amountCents: totalCents,
      selectable: false,
    },
  ];

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar al alumno"
      concept={`${studentName} · debe ${formatAmountCents(totalCents)}`}
      notice={{
        tone: "info",
        text: (
          <>
            <p>El importe se reparte entre sus cuotas, empezando por la más antigua:</p>
            <ul aria-label="Reparto" className="mt-1 list-disc space-y-0.5 pl-5">
              {pending.map((f) => (
                <li key={f.feeId}>
                  {monthLabel(f.month)} · {f.groupName}: falta {formatAmountCents(f.pendingCents)}
                </li>
              ))}
            </ul>
          </>
        ),
      }}
      payers={payers}
      methods={methods}
      amountsEditable
      bizumPartners={partners}
      subject={`Cuotas de ${studentName}`}
      onSubmit={(values) =>
        withSchoolFormError(
          payment.collectFees({
            clubCustomerId,
            feeIds: pending.map((f) => f.feeId),
            maxCents: totalCents,
            values,
          }),
        )
      }
      onSubmitError={(err) => {
        if (!payment.onCollectConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => {
        notifyPaid({ ...outcome, href: FEES_HREF, hrefLabel: "Abrir las cuotas", place: "la lista de cuotas" });
        onDone?.();
      }}
    />
  );
}
