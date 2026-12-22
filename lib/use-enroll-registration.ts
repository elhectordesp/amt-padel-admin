"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import { ApiError } from "@/lib/api";
import { adminService, invalidateRegistrations } from "@/lib/services/admin";
import { invalidateRegistrationCash } from "@/lib/services/cash";
import { toast } from "@/lib/toast";
import { useCancelledPaymentPrompt } from "@/lib/use-cancelled-payment-prompt";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { enrolledNotice, PAYMENT_REQUIRED_TO_CONFIRM } from "@/lib/utils/registration-enroll";
import {
  buildPayPairRequest, paidNotice, registrationPaymentErrorKind, transferredNotice,
  type PayPairInput,
} from "@/lib/utils/registration-payment";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminEnrollResult, AdminEnrollTeamPayload, RegistrationStatus, Tournament } from "@/types";

const PLAYERS: readonly PaymentPlayer[] = ["titular", "partner"];

/** La inscripción ya hecha que queda por cobrar: lo que `payPair` necesita saber de ella y el estado que dijo el back. */
interface Enrolled {
  id:        string;
  userId:    string;
  partnerId: string | null;
  /** El estado de la respuesta del alta: manda sobre lo que se creía antes (la lista de espera cambia el aviso). */
  status:    RegistrationStatus;
}

/** Por qué no se pudo cobrar una inscripción que sí se hizo: la hoja pasa a «Pareja inscrita. No se ha podido cobrar». */
export interface CollectFailure {
  message: string;
}

export interface EnrollRequest {
  payload: AdminEnrollTeamPayload;
  /** Cobrar al inscribir: lo escrito en la hoja. Sin él, se inscribe sin cobrar. */
  collect?: PaymentValues;
}

/** Lo que `PaymentValues` dice, como la entrada de `buildPayPairRequest`. */
function payPairInputOf(values: PaymentValues, enrolled: Enrolled): PayPairInput {
  const method = values.method;
  // «Queda a deber» y «Bono» son de las reservas: una inscripción no los ofrece
  if (method === "DEBT" || method === "VOUCHER") throw new Error("Este cobro no admite ese método");
  const players: PaymentPlayer[] = [];
  const amounts: Partial<Record<PaymentPlayer, number>> = {};
  for (const line of values.lines) {
    const player = PLAYERS.find((p) => p === line.payerId);
    if (!player) throw new Error("No se sabe a quién se cobra");
    players.push(player);
    amounts[player] = line.amountCents;
  }
  const receivers = method === "BIZUM" && values.receiverId !== undefined
    ? Object.fromEntries(players.map((p) => [p, values.receiverId])) as Partial<Record<PaymentPlayer, string | null>>
    : undefined;
  return {
    registration: { userId: enrolled.userId, partnerId: enrolled.partnerId },
    players, method: method as CounterPaymentMethod, amounts, receivers,
  };
}

/**
 * Inscribir y, si se pide, cobrar (R3 E2, contrato §E2): son **dos llamadas**
 * (`enroll` y luego `payPair`; el `paid` del alta no se usa: marcaría pagado sin
 * método ni importe y no entra en la caja).
 *
 * - Si falla la primera no hay nada hecho: el error se dice en la hoja.
 * - Si falla la segunda, **la inscripción queda hecha**: `failure` lo dice y la
 *   hoja ofrece «Reintentar cobro» o «Cerrar». Nunca un error genérico al final.
 * - El aviso y el cobro usan el estado de la respuesta del alta: en la lista de
 *   espera se cobra pero no se confirma.
 * - Un torneo que exige el pago no deja confirmar antes de cobrar: pedida
 *   «Confirmada» con cobro, se inscribe por confirmar y el cobro la confirma.
 * - Un 409 «ya pagó en una inscripción cancelada» abre el aviso (traspasar o
 *   cobrar igualmente); «ya están pagados» (se reintenta algo que sí salió) no
 *   se cobra otra vez.
 * - Mientras trabaja, un segundo toque no repite nada (`workingRef`, antes de
 *   que React vuelva a pintar).
 */
export function useEnrollRegistration({
  tournament,
  onDone,
  onEnrolled,
}: {
  tournament: Pick<Tournament, "id" | "kind" | "schedule">;
  /** Todo lo pedido está hecho (con o sin cobro): se cierra la hoja. */
  onDone: () => void;
  /** Con jornadas, el aviso lleva «Disponibilidad →» a la inscripción nueva. */
  onEnrolled?: (registrationId: string) => void;
}) {
  const qc = useQueryClient();
  const cancelledPrompt = useCancelledPaymentPrompt();
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [failure, setFailure] = useState<CollectFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const workingRef = useRef(false);
  // Lo que queda por cobrar tras un fallo, para «Reintentar cobro»
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const isRueda = tournament.kind === "RUEDA";
  const hasSchedule = (tournament.schedule?.length ?? 0) > 0;

  const reload = () => invalidateRegistrations(qc, tournament.id);

  const toastOptions = (registrationId: string) =>
    hasSchedule && onEnrolled ? { action: { label: "Disponibilidad →", onClick: () => onEnrolled(registrationId) } } : undefined;

  /** Una sola operación a la vez: un segundo toque (o «Reintentar cobro» durante un cobro) no repite nada. */
  const guarded = async (work: () => Promise<void>): Promise<void> => {
    if (workingRef.current) return;
    workingRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      workingRef.current = false;
      setBusy(false);
    }
  };

  /**
   * Cobra la inscripción ya hecha. Devuelve `true` si terminó (cobrada, ya
   * cobrada o traspasada); `false` si queda algo que el usuario decide (el
   * aviso de la cancelada abierto, o el fallo en pantalla).
   */
  const charge = async (
    enrolled: Enrolled, input: PayPairInput, single: boolean,
    extra: { skip?: PaymentPlayer[]; confirmNewPayment?: boolean } = {},
  ): Promise<boolean> => {
    try {
      const res = await adminService.registrations.payPair(
        enrolled.id, buildPayPairRequest({ ...input, ...extra }),
      );
      reload();
      // Ha entrado dinero: la caja y el cierre de caja
      invalidateRegistrationCash(qc);
      const notice = paidNotice({ confirmed: res.confirmed, status: enrolled.status, single });
      const message = `${single ? "Suelto inscrito" : "Pareja inscrita"}. ${notice.message}`;
      if (notice.tone === "warning") toast.warning(message);
      else toast.success(message, toastOptions(enrolled.id));
      return true;
    } catch (err) {
      const kind = registrationPaymentErrorKind(err);
      if (kind === "alreadyPaid") {
        // Ya constaba cobrada (se reintentó algo que sí salió): no se cobra otra vez
        reload();
        toast.warning("La inscripción ya constaba como cobrada: no se ha cobrado otra vez.");
        return true;
      }
      if (kind === "changedMeanwhile") reload();
      if (kind === "cancelledPayment") {
        cancelledPrompt.onError(err, {
          registrationId: enrolled.id,
          onTransferred:  (transferred) => void guarded(() => settle(enrolled, input, transferred, false, single)),
          onChargeAnyway: (transferred) => void guarded(() => settle(enrolled, input, transferred, true, single)),
        });
        setFailure({ message: "Un jugador ya había pagado en una inscripción cancelada de este torneo." });
        return false;
      }
      setFailure({ message: err instanceof Error && err.message ? err.message : "No se ha podido cobrar." });
      return false;
    }
  };

  /** Sigue con lo que queda tras el aviso de la cancelada: cobra a los lados no traspasados o, si no queda ninguno, avisa. */
  const settle = async (
    enrolled: Enrolled, input: PayPairInput, transferred: PaymentPlayer[], confirmNewPayment: boolean, single: boolean,
  ): Promise<void> => {
    let finished: boolean;
    if (input.players.some((p) => !transferred.includes(p))) {
      finished = await charge(enrolled, input, single, { confirmNewPayment, skip: transferred });
    } else {
      reload();
      const notice = transferredNotice(enrolled.status);
      if (notice.tone === "warning") toast.warning(notice.message);
      else toast.success(notice.message);
      finished = true;
    }
    if (finished) {
      setFailure(null);
      onDone();
    }
  };

  /** Inscribe (con el reintento de «Confirmada» cuando se cobra) y devuelve lo que respondió el back. */
  const enroll = async ({ payload, collect }: EnrollRequest): Promise<{ res: AdminEnrollResult; pendingUntilPaid: boolean }> => {
    try {
      return { res: await adminService.registrations.enroll(tournament.id, payload), pendingUntilPaid: false };
    } catch (err) {
      if (collect && payload.status === "CONFIRMED" && err instanceof ApiError && err.code === PAYMENT_REQUIRED_TO_CONFIRM) {
        const res = await adminService.registrations.enroll(tournament.id, { ...payload, status: "PENDING" });
        return { res, pendingUntilPaid: true };
      }
      throw err;
    }
  };

  /** Cobra la inscripción hecha y, si todo salió, cierra. Si no, deja el fallo a la vista. */
  const collectEnrolled = async (enrolled: Enrolled, input: PayPairInput, single: boolean): Promise<void> => {
    setFailure(null);
    if (await charge(enrolled, input, single)) onDone();
  };

  const submit = (request: EnrollRequest): Promise<void> =>
    guarded(async () => {
      setEnrollError(null);
      setFailure(null);
      let result: Awaited<ReturnType<typeof enroll>>;
      try {
        result = await enroll(request);
      } catch (err) {
        setEnrollError(err instanceof Error && err.message ? err.message : "No se ha podido inscribir.");
        return;
      }
      const { res, pendingUntilPaid } = result;
      reload();
      const registration = res.registration1;
      const single = isRueda && !registration.partnerId;
      if (!request.collect) {
        const notice = enrolledNotice({ isRueda, single, movedToWaitlist: res.movedToWaitlist, pendingUntilPaid });
        if (notice.tone === "warning") toast.warning(notice.message, toastOptions(registration.id));
        else toast.success(notice.message, toastOptions(registration.id));
        onDone();
        return;
      }
      const enrolled: Enrolled = {
        id: registration.id, userId: registration.userId, partnerId: registration.partnerId ?? null,
        status: registration.status,
      };
      const input = payPairInputOf(request.collect, enrolled);
      // La inscripción ya está hecha: de aquí en adelante, un fallo no la deshace
      retryRef.current = () => guarded(() => collectEnrolled(enrolled, input, single));
      await collectEnrolled(enrolled, input, single);
    });

  /** «Reintentar cobro»: repite solo el cobro de la inscripción que sí se hizo. */
  const retryCollect = (): Promise<void> => retryRef.current?.() ?? Promise.resolve();

  return { submit, retryCollect, busy, enrollError, failure, cancelledPrompt };
}
