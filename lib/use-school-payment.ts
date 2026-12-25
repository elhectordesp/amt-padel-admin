"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { formatAmountCents } from "@/lib/format";
import { invalidateSchoolBilling, schoolBillingService } from "@/lib/services/school-billing";
import { toast } from "@/lib/toast";
import { useSingleFlight } from "@/lib/use-single-flight";
import { assertChargedTotal, counterPaymentOf } from "@/lib/utils/club-money-actions";
import { expectedFeePaymentsOf, expectedFeesOf, expectedStudentPaymentOf, pendingCentsOf } from "@/lib/utils/school-billing";
import { collectionOf, isNothingPending, isSchoolMoneyConflict, isStaleCollect, schoolMoneyErrorText } from "@/lib/utils/school-fee-actions";
import type { PayPendingFeesResult, SchoolFee, SchoolPrivateClassStudent } from "@/types/school-billing";

/**
 * El dinero de la escuela en las pantallas A (R4, E2): cobrar cuotas y clases
 * privadas, y deshacer esos cobros desde el aviso o desde la tabla. Es el patrón
 * de `useDebtPayment` (R2b): un `onConflict` que recarga y avisa, una recarga
 * única que incluye la Caja (`invalidateSchoolBilling`) y una sola petición a la
 * vez por operación (un doble toque no cobra dos veces).
 *
 * «Cobrar todo lo pendiente» manda como guarda las cuotas que se veían, y quitar el
 * cobro de una cuota o de un alumno (`unpayFee`, `unpayStudent`), el cobro que se
 * veía (`expected`, como en las reservas): si ya no es ése, 409 PAYMENT_CHANGED. En
 * lo demás no hay guarda: el back bloquea las cuotas, mira
 * lo que falta por cobrar en ese momento y no cobra de más. Si otro aparato ha
 * movido lo que se veía, responde 409 (la cuota o la clase ya cobrada, anulada o
 * archivada; en «Cobrar todo lo pendiente», que lleva las cuotas que se veían y
 * su total como guarda, `SCHOOL_FEE_PENDING_CHANGED`) o, al cobrar un importe a un alumno, 400
 * `SCHOOL_FEE_INVALID` (ya no queda nada pendiente) o `SCHOOL_FEE_OVERPAID` (queda
 * menos que el importe). En todos los casos se recarga la lista: el cobro falla y
 * no se cobra nunca de más.
 *
 * Los cobros van como el `onSubmit` de la ventana de cobro (`PaymentDialog`); ante
 * un error rechazan **sin** avisar, y quien abre la ventana lo atiende con
 * `onSubmitError` (`onConflict` recarga, avisa con el mensaje en llano y
 * devuelve `true`; la ventana ya no lo pinta). Cualquier otro error lo pinta la
 * ventana con su texto.
 */
export function useSchoolPayment(clubId: string) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const refresh = () => invalidateSchoolBilling(qc, clubId);

  /**
   * Un 409 de lo que se veía (la cuota ya cobrada, anulada o archivada; la clase
   * ya pagada o cancelada): recarga y dice qué ha pasado. `true` si era eso y ya
   * está avisado.
   */
  const onConflict = (err: unknown): boolean => {
    if (!isSchoolMoneyConflict(err)) return false;
    refresh();
    toast.error(schoolMoneyErrorText(err));
    return true;
  };

  /**
   * Lo mismo para las ventanas de cobro de un importe a un alumno (`collectFees`):
   * además de un 409, el 400 `SCHOOL_FEE_INVALID` de «ya no queda nada pendiente»
   * (otro aparato cobró esas cuotas) se atiende igual: recarga, avisa en llano y
   * `true` para que la ventana se cierre, en vez de quedarse abierta con el importe
   * viejo. Cualquier otro 400 (`SCHOOL_FEE_OVERPAID`: queda menos que el importe)
   * no: la ventana lo dice con el texto del back y se queda abierta para bajarlo.
   */
  const onCollectConflict = (err: unknown): boolean => {
    if (onConflict(err)) return true;
    if (!isNothingPending(err)) return false;
    refresh();
    toast.error("Ya no queda nada pendiente en esas cuotas: otro aparato las ha cobrado. Hemos recargado la lista.");
    return true;
  };

  /** El error de una acción sin ventana (una confirmación): el conflicto recarga y avisa; cualquier otro, su mensaje. */
  const onError = (err: unknown): void => {
    if (!onConflict(err)) toast.error(schoolMoneyErrorText(err));
  };

  /**
   * Deshace un cobro entero (sus pagos en todas las cuotas que tocó). Rechaza
   * con el error del back (403 si recepción lo intenta con un cobro de otro día,
   * 404 si ya se había deshecho) para que `toast.undo` lo diga; recarga siempre:
   * si ha fallado, es porque el cobro ya no es lo que se veía.
   */
  const undoCollection = (collectionId: string): Promise<void> =>
    once(`undo-collection:${collectionId}`, async () => {
      try {
        await schoolBillingService.fees.undoCollection(clubId, collectionId);
      } finally {
        refresh();
      }
    });

  /**
   * Quita todos los pagos de una cuota: vuelve a estar sin cobrar. Con el cobro tal como se veía
   * (`seen`: la cuota al abrir la confirmación, no la lista recargada después): si otro aparato
   * ha cobrado, deshecho o rehecho el cobro entretanto, el back da 409 PAYMENT_CHANGED y no borra
   * nada. Rechaza con el error del back y recarga siempre; quien llama lo atiende con `onError`.
   */
  const unpayFee = (seen: Pick<SchoolFee, "id" | "payments" | "paidAt">): Promise<void> =>
    once(`unpay:${seen.id}`, async () => {
      try {
        await schoolBillingService.fees.unpay(clubId, seen.id, expectedFeePaymentsOf(seen));
      } finally {
        refresh();
      }
    });

  /**
   * Cobra a un alumno un importe: el back lo reparte entre las cuotas de `feeIds`
   * (la más antigua primero) o, con una sola, es lo que se cobra de ella. El
   * importe no puede pasar de lo que falta (`maxCents`): el back lo rechazaría
   * con 400, pero no se llega a pedir. Devuelve el «Deshacer» de ese cobro si se
   * sabe cuál es (`collectionOf`).
   */
  const collectFees = async ({
    clubCustomerId, feeIds, maxCents, values,
  }: {
    clubCustomerId: string;
    feeIds: readonly string[];
    maxCents: number;
    values: PaymentValues;
  }): Promise<PaymentResult> => {
    if (values.totalCents <= 0) throw new Error("Escribe un importe mayor que 0");
    if (values.totalCents > maxCents) {
      throw new Error(`No puede pasar de lo que falta por cobrar (${formatAmountCents(maxCents)})`);
    }
    const payment = counterPaymentOf(values);
    const amountCents = values.totalCents;
    return once(`collect:${JSON.stringify([clubCustomerId, feeIds, amountCents, payment])}`, async () => {
      let touched: SchoolFee[];
      try {
        touched = await schoolBillingService.fees.collect(clubId, {
          clubCustomerId,
          amountCents,
          paymentMethod: payment.method,
          ...(payment.bizumPartnerId !== undefined ? { bizumPartnerId: payment.bizumPartnerId } : {}),
          feeIds: [...feeIds],
        });
      } catch (err) {
        // Otro aparato ha cobrado entretanto: lo pendiente ya no es lo que se veía. Se recarga; si ya no queda nada
        // la ventana se cierra (`onCollectConflict`) y si queda menos, dice el motivo del back (`SCHOOL_FEE_OVERPAID`)
        if (isStaleCollect(err)) refresh();
        throw err;
      }
      refresh();
      const collectionId = collectionOf(touched, { amountCents, method: payment.method });
      // Sin saber cuál es el cobro que se acaba de hacer, no se ofrece deshacerlo: antes eso que deshacer el de otro
      return collectionId ? { undo: () => undoCollection(collectionId) } : {};
    });
  };

  /**
   * Cobra de una vez todo lo pendiente de las cuotas del mes (o de un grupo).
   * `seenFees` son las cuotas con algo pendiente que enseñaba la ventana
   * (`feesWithPending`): de ellas salen el total, que tiene que ser el de la
   * ventana, y la lista con lo que falta de cada una. Se mandan al back como
   * guarda (`expectedTotalCents` y `expectedFees`), y si lo pendiente ya no es
   * exactamente eso (otro aparato ha cobrado, deshecho o generado cuotas, aunque
   * la suma salga igual) responde 409 `SCHOOL_FEE_PENDING_CHANGED` sin cobrar
   * nada. Quien llama lo atiende con `onConflict` (recarga y avisa), sin
   * reintentar. El back no devuelve el id del cobro: sin «Deshacer» del aviso
   * (cada pago se deshace desde su cuota).
   */
  const payPending = ({
    month, groupId, seenFees, values,
  }: {
    month: string;
    groupId?: string;
    seenFees: readonly Pick<SchoolFee, "id" | "pendingCents">[];
    values: PaymentValues;
  }): Promise<PayPendingFeesResult> => {
    const seenTotalCents = pendingCentsOf(seenFees);
    assertChargedTotal(values, seenTotalCents);
    const payment = counterPaymentOf(values);
    const expectedFees = expectedFeesOf(seenFees);
    return once(`pay-pending:${JSON.stringify([month, groupId ?? null, payment])}`, async () => {
      const result = await schoolBillingService.fees.payPending(
        clubId, month, payment.method, groupId, payment.bizumPartnerId, seenTotalCents, expectedFees,
      );
      refresh();
      return result;
    });
  };

  /**
   * Quita el cobro de un alumno de una clase privada: sin cobrar otra vez (y, con bono, la sesión
   * vuelve al bono). Con el cobro tal como se veía (`seen`: el alumno al abrir la confirmación, o
   * lo que devolvió el back al cobrarlo): si otro aparato lo ha quitado o rehecho entretanto, el
   * back da 409 PAYMENT_CHANGED y no toca nada. Sin el método del cobro no hay con qué comparar y,
   * sin guarda, no se quita.
   */
  const unpayStudent = (
    classId: string,
    studentId: string,
    seen: Pick<SchoolPrivateClassStudent, "paymentMethod" | "paidAt">,
  ): Promise<void> =>
    once(`class-unpay:${classId}:${studentId}`, async () => {
      const expected = expectedStudentPaymentOf(seen);
      if (!expected) throw new Error("No consta cómo se cobró a este alumno: no se puede quitar el cobro.");
      try {
        await schoolBillingService.privateClasses.unpay(clubId, classId, studentId, expected);
      } finally {
        refresh();
      }
    });

  /**
   * Cobra a un alumno de una clase privada: con un método del mostrador o con una
   * sesión de un bono suyo. El precio es el del alumno en la clase y no se
   * cambia al cobrar: el importe de la ventana tiene que ser ese. Con un método
   * del mostrador, el «Deshacer» quita el cobro que apuntó el back (el del
   * alumno que devuelve al cobrarlo, no el que haya después); el bono no es
   * dinero y se quita desde la clase, como en las reservas.
   */
  const payStudent = async ({
    classId, studentId, priceCents, values,
  }: {
    classId: string;
    studentId: string;
    priceCents: number;
    values: PaymentValues;
  }): Promise<PaymentResult> => {
    assertChargedTotal(values, priceCents);
    if (values.method === "VOUCHER") {
      const voucherId = values.voucherId;
      if (!voucherId) throw new Error("Elige el bono");
      return once(`class-pay:${classId}:${studentId}:${voucherId}`, async () => {
        await schoolBillingService.privateClasses.pay(clubId, classId, studentId, { voucherId });
        refresh();
        return {};
      });
    }
    const payment = counterPaymentOf(values);
    return once(`class-pay:${classId}:${studentId}:${JSON.stringify(payment)}`, async () => {
      const paidClass = await schoolBillingService.privateClasses.pay(clubId, classId, studentId, {
        paymentMethod: payment.method,
        ...(payment.bizumPartnerId !== undefined ? { bizumPartnerId: payment.bizumPartnerId } : {}),
      });
      refresh();
      // Sin ver el cobro que se acaba de apuntar (el método que se mandó y su fecha) no se ofrece deshacerlo:
      // antes eso que quitar el de otro
      const student = paidClass.students.find((s) => s.id === studentId);
      return student?.paymentMethod === payment.method && expectedStudentPaymentOf(student)
        ? { undo: () => unpayStudent(classId, studentId, student) }
        : {};
    });
  };

  return {
    collectFees, payPending, payStudent, undoCollection, unpayFee, unpayStudent, onConflict, onCollectConflict, onError, refresh,
  };
}
