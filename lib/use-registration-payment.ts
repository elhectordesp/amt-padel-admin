"use client";

import { useQueryClient } from "@tanstack/react-query";

import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { notifyPaid } from "@/lib/notify-paid";
import { adminService, registrationsQK } from "@/lib/services/admin";
import { invalidateRegistrationCash } from "@/lib/services/cash";
import { toast } from "@/lib/toast";
import { useCancelledPaymentPrompt } from "@/lib/use-cancelled-payment-prompt";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import {
  buildPayPairRequest, paidNotice, registrationPaymentErrorKind, transferredNotice,
  type PaidNotice, type PayPairInput,
} from "@/lib/utils/registration-payment";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

export interface RegistrationPaymentOptions {
  /** La inscripción que se cobra, tal como está al abrir la ventana. */
  registration: AdminRegistration;
  tournamentId: string;
  /** Una rueda se cobra por jugador: un suelto se cobra solo y sus avisos no hablan de «la pareja». */
  perPlayer?: boolean;
  /** La ficha donde se ve el cobro, para el aviso de fin. */
  href: string;
}

const PLAYERS: readonly PaymentPlayer[] = ["titular", "partner"];

/** Lo que se dice si el back no explica por qué el cobro ya no vale. */
const STALE_MESSAGE = {
  alreadyPaid:      "Ya estaban pagados: no se ha cobrado otra vez.",
  changedMeanwhile: "La inscripción ha cambiado. Vuelve a abrirla.",
} as const;

/** Lo que la ventana de cobro manda, en lo que `buildPayPairRequest` necesita. */
function payPairInputOf(values: PaymentValues, registration: AdminRegistration): PayPairInput {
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
  // El móvil del Bizum que se eligió vale para todos los que se cobran
  const receivers = method === "BIZUM" && values.receiverId !== undefined
    ? Object.fromEntries(players.map((p) => [p, values.receiverId])) as Partial<Record<PaymentPlayer, string | null>>
    : undefined;
  return { registration, players, method: method as CounterPaymentMethod, amounts, receivers };
}

/**
 * Cobrar una inscripción con la ventana de cobro de A (`PaymentDialog`): su
 * `onSubmit`, los avisos de fin y qué hace cada error del back (D4). Sin
 * «Deshacer»: el cobro de una inscripción no se deshace desde el aviso, se
 * corrige desde su fila (D3).
 *
 * - Cobra con una sola llamada (`payPair`) a los lados marcados y avisa según
 *   lo que respondió el back: «Cobrado y pareja confirmada», «Cobrado. Sigue en
 *   la lista de espera», «Cobrado, pero la pareja sigue pendiente…».
 * - Un 409 «ya pagó en una inscripción cancelada» no es un error: cierra la
 *   ventana (`onSubmit` termina) y abre el aviso (`cancelledPrompt`) para
 *   traspasar ese cobro o cobrar igualmente; lo que queda por cobrar se
 *   cobra después, y si no queda nada, avisa «Cobro traspasado».
 * - «Ya están pagados» (doble toque, otro aparato) y «cambió entretanto»
 *   (pareja cambiada, ya no existe) recargan la lista y rechazan el cobro sin
 *   repetirlo; quien abre la ventana lo atiende con `onSubmitError`: dice el
 *   mensaje del back en un aviso y cierra, porque con los datos de antes cada
 *   reintento fallaría igual. Cualquier otro error se queda en la ventana.
 */
export function useRegistrationPayment({ registration, tournamentId, perPlayer = false, href }: RegistrationPaymentOptions) {
  const qc = useQueryClient();
  const cancelledPrompt = useCancelledPaymentPrompt();
  // Un suelto de una rueda es un solo jugador: los textos no hablan de «la pareja»
  const single = perPlayer && pairPlayers(registration).length === 1;

  const reload = () => qc.invalidateQueries({ queryKey: registrationsQK.list(tournamentId) });

  /** El aviso de fin: los de «sigue pendiente» son de atención y no llevan «Deshacer»; el resto, el aviso de cobro de A. */
  const announce = (notice: PaidNotice) => {
    if (notice.tone === "warning") toast.warning(notice.message);
    else notifyPaid({ message: notice.message, href });
  };

  /**
   * Cobra y avisa. Devuelve el error que hay que enseñar donde se pidió el
   * cobro (nada si salió bien, o si el error ya tiene su aviso propio).
   */
  const charge = async (input: PayPairInput): Promise<Error | null> => {
    try {
      const res = await adminService.registrations.payPair(registration.id, buildPayPairRequest(input));
      reload();
      // Ha entrado dinero: la caja y el cierre de caja (un cobro que no llegó no los toca, por eso no va en `reload`)
      invalidateRegistrationCash(qc);
      announce(paidNotice({ confirmed: res.confirmed, status: registration.status, single }));
      return null;
    } catch (err) {
      const kind = registrationPaymentErrorKind(err);
      if (kind === "cancelledPayment") {
        cancelledPrompt.onError(err, {
          registrationId: registration.id,
          onTransferred:  (transferred) => void settle(input, transferred, false),
          onChargeAnyway: (transferred) => void settle(input, transferred, true),
        });
        return null;
      }
      // Ya no es lo que se veía: con la lista al día, nadie repite el cobro sobre lo de antes
      if (kind === "alreadyPaid" || kind === "changedMeanwhile") reload();
      return err instanceof Error ? err : new Error(String(err));
    }
  };

  /**
   * Sigue con lo que queda de «Cobrar» una vez resuelto el aviso del cobro en
   * una cancelada: cobra a los lados que no se han traspasado (con
   * `confirmNewPayment` si se eligió «Cobrar igualmente») o, si no queda
   * ninguno, avisa (el traspaso no confirma la pareja: eso lo hace su estado).
   * La ventana de cobro ya está cerrada: un fallo se dice con un aviso.
   */
  const settle = async (input: PayPairInput, transferred: PaymentPlayer[], confirmNewPayment: boolean): Promise<void> => {
    if (input.players.some((p) => !transferred.includes(p))) {
      const failure = await charge({ ...input, confirmNewPayment, skip: transferred });
      if (failure) toast.error(failure.message || "Error al cobrar la pareja");
      return;
    }
    reload();
    announce(transferredNotice(registration.status));
  };

  /**
   * Para el `onSubmitError` de `PaymentDialog`: «ya están pagados» y «cambió
   * entretanto» (`charge` ya ha recargado la lista) se dicen en un aviso y
   * devuelven `true`, para que la ventana no los pinte y quien la abre la cierre.
   * Cualquier otro error devuelve `false`: la ventana lo enseña y se puede reintentar.
   */
  const onSubmitError = (err: Error): boolean => {
    const kind = registrationPaymentErrorKind(err);
    if (kind !== "alreadyPaid" && kind !== "changedMeanwhile") return false;
    toast.error(err.message || STALE_MESSAGE[kind]);
    return true;
  };

  /** Para `PaymentDialog`: cobra y, si el back dice que no, rechaza para que la ventana enseñe el error. */
  const onSubmit = async (values: PaymentValues): Promise<PaymentResult> => {
    const failure = await charge(payPairInputOf(values, registration));
    if (failure) throw failure;
    return {};
  };

  return { onSubmit, onSubmitError, cancelledPrompt };
}
