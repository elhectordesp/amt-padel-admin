import type { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { closureQK } from "@/lib/services/cash-closure";
import type { ClubVoucher } from "@/lib/services/club-vouchers";
import type { SchoolCoach } from "@/types/school";
import type {
  CollectFeesPayload,
  ExpectedFeePayments,
  ExpectedPendingFee,
  ExpectedStudentPayment,
  GenerateFeesResult,
  PayPendingFeesResult,
  PaySchoolStudentPayload,
  SchoolFee,
  SchoolFeeFilters,
  SchoolPrivateClass,
  SchoolPrivateClassPayload,
  UpdateSchoolPrivateClassPayload,
} from "@/types/school-billing";

/**
 * Cobro de la escuela del club: las cuotas mensuales de los grupos y las
 * clases privadas con su precio por alumno. Todo se cobra en el mostrador (o,
 * una clase privada, con un bono de clases privadas) y sale en la caja y en
 * «Sin cobrar». Los importes van en céntimos.
 */

export const schoolBillingQK = {
  all:            (clubId: string) => ["school-billing", clubId] as const,
  fees:           (clubId: string, filters: SchoolFeeFilters) => ["school-billing", clubId, "fees", filters] as const,
  privateClasses: (clubId: string, from: string, to: string) =>
    ["school-billing", clubId, "private-classes", from, to] as const,
  classVouchers:  (clubId: string, classId: string, studentId: string) =>
    ["school-billing", clubId, "class-vouchers", classId, studentId] as const,
};

/**
 * Refresca lo del cobro de la escuela y lo que cambia con él: la caja y lo
 * pendiente, el cierre de caja (su esperado de cada día incluye las cuotas y
 * las clases privadas cobradas), los bonos (una sesión gastada o devuelta) y la
 * ocupación del calendario (la pista de una clase privada es un bloqueo).
 */
export function invalidateSchoolBilling(qc: QueryClient, clubId: string): void {
  void qc.invalidateQueries({ queryKey: schoolBillingQK.all(clubId) });
  void qc.invalidateQueries({ queryKey: ["club-cash", clubId] });
  void qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
  void qc.invalidateQueries({ queryKey: ["club-vouchers", clubId] });
  void qc.invalidateQueries({ queryKey: ["bookings", "occupations", clubId] });
}

const base = (clubId: string) => `/admin/clubs/${clubId}/school`;

export const schoolBillingService = {
  fees: {
    list: (clubId: string, filters: SchoolFeeFilters = {}) =>
      api
        .get<SchoolFee[]>(`${base(clubId)}/fees`, { params: filters })
        .then((r) => r.data),
    /**
     * Crea las cuotas del mes de los grupos con cuota (o solo de uno), sin duplicar.
     * Con `clubCustomerId`, solo las de ese alumno.
     */
    generate: (clubId: string, month: string, groupId?: string, clubCustomerId?: string) =>
      api
        .post<GenerateFeesResult>(`${base(clubId)}/fees/generate`, {
          month,
          ...(groupId ? { groupId } : {}),
          ...(clubCustomerId ? { clubCustomerId } : {}),
        })
        .then((r) => r.data),
    update: (clubId: string, feeId: string, payload: { amountCents?: number; note?: string | null }) =>
      api.patch<SchoolFee>(`${base(clubId)}/fees/${feeId}`, payload).then((r) => r.data),
    /** Cobra lo que falta de una cuota. Con Bizum y el módulo Cuentas, el socio que lo recibió. */
    pay: (clubId: string, feeId: string, paymentMethod: string, bizumPartnerId?: string | null) =>
      api
        .post<SchoolFee>(`${base(clubId)}/fees/${feeId}/pay`, {
          paymentMethod,
          ...(paymentMethod === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
        })
        .then((r) => r.data),
    /**
     * Cobra todo lo pendiente de las cuotas del mes (o de un grupo) con un mismo método del mostrador.
     * Con Bizum y el módulo Cuentas, el socio que lo recibió (`null`: la cuenta del club).
     * Siempre con lo que se ve: `expectedTotalCents` (el total) y `expectedFees` (las cuotas con su
     * pendiente, que son las que se cobran). Si lo pendiente ya no es exactamente eso (no solo la suma:
     * sale una cuota y entra otra del mismo importe) el back responde 409 `SCHOOL_FEE_PENDING_CHANGED`
     * y no cobra nada.
     */
    payPending: (
      clubId: string,
      month: string,
      paymentMethod: string,
      groupId: string | undefined,
      bizumPartnerId: string | null | undefined,
      expectedTotalCents: number,
      expectedFees: readonly ExpectedPendingFee[],
    ) =>
      api
        .post<PayPendingFeesResult>(`${base(clubId)}/fees/pay-pending`, {
          month,
          paymentMethod,
          ...(groupId ? { groupId } : {}),
          ...(paymentMethod === "BIZUM" && bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
          expectedTotalCents,
          expectedFees,
        })
        .then((r) => r.data),
    /**
     * Cobra a un alumno un importe: el back lo reparte entre sus cuotas con algo
     * pendiente (de la más antigua a la más nueva) y devuelve las que toca.
     */
    collect: (clubId: string, payload: CollectFeesPayload) =>
      api.post<SchoolFee[]>(`${base(clubId)}/fees/collect`, payload).then((r) => r.data),
    /**
     * Quita todos los pagos de la cuota: vuelve a estar sin pagar. Siempre con el cobro que se
     * veía (`expected`: los ids de sus pagos y su `paidAt`): si la cuota ya no tiene exactamente
     * eso, el back responde 409 PAYMENT_CHANGED y no borra nada.
     */
    unpay: (clubId: string, feeId: string, expected: ExpectedFeePayments) =>
      api.post<SchoolFee>(`${base(clubId)}/fees/${feeId}/unpay`, { expected }).then((r) => r.data),
    /** Deshace un cobro entero: borra sus pagos en todas las cuotas que tocó. */
    undoCollection: (clubId: string, collectionId: string) =>
      api.delete<SchoolFee[]>(`${base(clubId)}/fees/collections/${collectionId}`).then((r) => r.data),
    /** Vuelve a calcular la cuota con los datos de hoy (solo sin pagos): si ya no toca, la anula. */
    recalculate: (clubId: string, feeId: string) =>
      api.post<SchoolFee>(`${base(clubId)}/fees/${feeId}/recalculate`).then((r) => r.data),
    /** Anula la cuota (solo sin pagos): deja de contar como sin cobrar y no se vuelve a generar. */
    cancel: (clubId: string, feeId: string, note?: string) =>
      api.post<SchoolFee>(`${base(clubId)}/fees/${feeId}/cancel`, note ? { note } : {}).then((r) => r.data),
  },

  privateClasses: {
    /** Las clases entre dos días («AAAA-MM-DD», inclusive), por hora. */
    list: (clubId: string, from: string, to: string) =>
      api
        .get<SchoolPrivateClass[]>(`${base(clubId)}/private-classes`, { params: { from, to } })
        .then((r) => r.data),
    create: (clubId: string, payload: SchoolPrivateClassPayload) =>
      api.post<SchoolPrivateClass>(`${base(clubId)}/private-classes`, payload).then((r) => r.data),
    update: (clubId: string, classId: string, payload: UpdateSchoolPrivateClassPayload) =>
      api.patch<SchoolPrivateClass>(`${base(clubId)}/private-classes/${classId}`, payload).then((r) => r.data),
    /** Cancela la clase: libera la pista y devuelve a su bono las sesiones gastadas. */
    cancel: (clubId: string, classId: string, reason?: string) =>
      api
        .post<SchoolPrivateClass>(`${base(clubId)}/private-classes/${classId}/cancel`, { reason })
        .then((r) => r.data),
    /** Los bonos de clases privadas del alumno con los que se le puede cobrar. */
    vouchers: (clubId: string, classId: string, studentId: string) =>
      api
        .get<ClubVoucher[]>(`${base(clubId)}/private-classes/${classId}/students/${studentId}/vouchers`)
        .then((r) => r.data),
    pay: (clubId: string, classId: string, studentId: string, payload: PaySchoolStudentPayload) =>
      api
        .post<SchoolPrivateClass>(`${base(clubId)}/private-classes/${classId}/students/${studentId}/pay`, payload)
        .then((r) => r.data),
    /**
     * Quita el cobro de un alumno. Siempre con el cobro que se veía (`expected`: su método y su
     * `paidAt`): si el alumno ya no está cobrado así, el back responde 409 PAYMENT_CHANGED y no
     * toca nada.
     */
    unpay: (clubId: string, classId: string, studentId: string, expected: ExpectedStudentPayment) =>
      api
        .post<SchoolPrivateClass>(`${base(clubId)}/private-classes/${classId}/students/${studentId}/unpay`, { expected })
        .then((r) => r.data),
  },

  /** La tarifa de clase privada de un entrenador (precio total de una hora); null la quita. */
  coachRate: {
    update: (clubId: string, staffId: string, privateClassRateCents: number | null) =>
      api
        .patch<SchoolCoach>(`${base(clubId)}/coaches/${staffId}`, { privateClassRateCents })
        .then((r) => r.data),
  },
};
