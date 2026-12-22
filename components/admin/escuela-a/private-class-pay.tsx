"use client";

import { useQuery } from "@tanstack/react-query";
import { useSchoolPaySetup, withSchoolFormError } from "@/components/admin/escuela-a/fees-pay-shared";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import type { VoucherOption } from "@/components/admin/payment/use-payment-form";
import { PersonName } from "@/components/ui/person-name";
import { notifyPaid } from "@/lib/notify-paid";
import { schoolBillingQK, schoolBillingService } from "@/lib/services/school-billing";
import { expiryLabel, sessionsLabel } from "@/lib/utils/voucher";

/** Dónde se ven (y se quitan a mano) las clases privadas: el enlace del aviso si el «Deshacer» falla. */
const PRIVATE_CLASSES_HREF = "/mi-club/escuela?tab=clases-privadas";

/**
 * Cobrar a un alumno de una clase privada (R4, E2): en el mostrador (con un
 * método del club) o con una sesión de un bono suyo de clases privadas. El
 * importe es el precio del alumno en la clase y **no se cambia al cobrar**: para
 * cambiarlo se edita la clase antes, porque el back cobra ese precio.
 *
 * Con un método del mostrador, el aviso lleva «Deshacer» (quita el cobro del
 * alumno). Con un bono no: el bono no es dinero y la sesión vuelve al bono
 * quitando el pago desde la clase. «Bono» solo sale si el alumno tiene uno que
 * sirva para la fecha de la clase (`private-classes/:id/students/:sid/vouchers`).
 *
 * Como las otras ventanas de cobro de la escuela, **montarla es abrirla**:
 *
 * ```tsx
 * {paying && (
 *   <PrivateClassPay clubId={clubId} classId={c.id} studentId={s.id} studentName={s.name ?? "Alumno"}
 *     priceCents={s.priceCents} subtitle="jue 17 dic, 18:00 · Pista 2" timeZone={timeZone}
 *     onClose={() => setPaying(null)} />
 * )}
 * ```
 */
export function PrivateClassPay({
  clubId,
  classId,
  studentId,
  studentName,
  priceCents,
  subtitle,
  timeZone,
  onClose,
  onDone,
}: {
  clubId: string;
  classId: string;
  /** El id del alumno **en la clase** (`SchoolPrivateClassStudent.id`), no el del cliente. */
  studentId: string;
  studentName: string;
  /** Lo que paga el alumno en esta clase, en céntimos. */
  priceCents: number;
  /** Cuándo y dónde es la clase, para la ventana: «jue 17 dic, 18:00 · Pista 2». */
  subtitle: string;
  timeZone: string;
  onClose: () => void;
  /** Tras cobrar, cuando el aviso ya está puesto. */
  onDone?: () => void;
}) {
  const { payment, partners, methods } = useSchoolPaySetup(clubId);
  const usable = useQuery({
    queryKey: schoolBillingQK.classVouchers(clubId, classId, studentId),
    queryFn: () => schoolBillingService.privateClasses.vouchers(clubId, classId, studentId),
  });
  // «Bono» no se ofrece hasta saber que hay alguno que sirva (la ventana lo quita sin ellos)
  const vouchers: VoucherOption[] | undefined = usable.data?.map((v) => ({
    id: v.id,
    label: v.name,
    hint: `${sessionsLabel(v)} · ${expiryLabel(v.expiresAt, timeZone)}${v.paid ? "" : " · sin cobrar"}`,
  }));
  const allMethods: PaymentMethod[] = [...methods, "VOUCHER"];
  const payers: Payer[] = [
    {
      id: studentId,
      name: studentName,
      display: <PersonName person={{ name: studentName }} />,
      amountCents: priceCents,
      selectable: false,
    },
  ];

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar clase privada"
      concept={`${studentName} · ${subtitle}`}
      payers={payers}
      methods={allMethods}
      bizumPartners={partners}
      vouchers={vouchers}
      subject={`Clase privada de ${studentName}`}
      onSubmit={(values) => withSchoolFormError(payment.payStudent({ classId, studentId, priceCents, values }))}
      onSubmitError={(err) => {
        if (!payment.onConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => {
        notifyPaid({ ...outcome, href: PRIVATE_CLASSES_HREF, hrefLabel: "Abrir las clases privadas", place: "la clase privada" });
        onDone?.();
      }}
    />
  );
}
