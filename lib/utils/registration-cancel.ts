/**
 * Cancelar una inscripción con el cobro a la vista (R3 E2, decisión O2 del
 * dueño): si alguno de sus jugadores había pagado, el aviso de confirmación
 * dice cuánto y a quién devolverlo («Había cobrado 20,00 € a Pedro:
 * devuélveselo»). El cobro de una inscripción cancelada se queda donde está
 * (en «Canceladas con cobro», o se traspasa a la inscripción nueva): cancelar
 * no lo devuelve, lo hace quien atiende el mostrador.
 */
import { formatAmountCents } from "@/lib/format";
import { paymentDayText, type CancelledPayment } from "@/lib/utils/cancelled-payment";
import { pairPlayers } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

/** Una línea por jugador que había pagado: «Había cobrado 20,00 € a Pedro: devuélveselo». */
export function refundLines(reg: AdminRegistration): string[] {
  return pairPlayers(reg)
    .filter((p) => p.payment.paid)
    .map(({ name, payment }) => {
      const who = name.trim();
      return payment.paidAmountCents == null
        ? `Había cobrado a ${who}: devuélveselo.`
        : `Había cobrado ${formatAmountCents(payment.paidAmountCents)} a ${who}: devuélveselo.`;
    });
}

/**
 * Lo que dice el aviso de cancelar una o varias inscripciones: una línea por
 * jugador cobrado de todas ellas y la advertencia de que el dinero no se
 * devuelve solo. `undefined` si nadie había pagado (no hay nada que decir).
 */
export function cancelConsequences(regs: readonly AdminRegistration[]): string[] | undefined {
  const refunds = regs.flatMap(refundLines);
  return refunds.length > 0 ? [...refunds, "El cobro no se devuelve solo: queda anotado en la inscripción cancelada."] : undefined;
}

/** «Ana López y Bea Ruiz», o solo la titular si no tiene pareja. */
export function pairNames(reg: Pick<AdminRegistration, "user" | "partner">): string {
  return reg.partner?.name ? `${reg.user.name} y ${reg.partner.name}` : reg.user.name;
}

/**
 * Un cobro que el jugador ya tiene en una inscripción cancelada del torneo, para
 * el aviso de cobrar: «Ana ya pagó 15,00 € el 28/11/2026 en una inscripción
 * cancelada (Masculina 3.ª)». Sin «anulada»: el estado se llama «Cancelada».
 */
export function cancelledPaymentLine(p: CancelledPayment, timeZone: string): string {
  const amount = p.amountCents === null ? "" : ` ${formatAmountCents(p.amountCents)}`;
  const day = paymentDayText(p.paidAt, timeZone);
  return `${p.playerName} ya pagó${amount}${day ? ` el ${day}` : ""} en una inscripción cancelada (${p.categoryLabel})`;
}

/** El aviso del cobro que se queda donde está: el jugador pagó en otra inscripción cancelada y un lado solo recibe uno. */
export function cancelledStayingLine(p: Pick<CancelledPayment, "playerName" | "categoryLabel">): string {
  return `Hay otro cobro de ${p.playerName} en otra inscripción cancelada (${p.categoryLabel}): se queda allí.`;
}
