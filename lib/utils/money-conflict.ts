/**
 * Los 409 de las guardas del dinero (R2a y R2b): el back dice «esto ya no es lo
 * que veías» porque otro aparato (o un doble toque) ha movido el cobro, el
 * estado de la deuda, la venta o el bono entretanto. Quien los recibe recarga
 * lo que enseña y dice el mensaje del back, que explica qué ha pasado; no
 * reintenta ni cobra otra vez sobre lo de antes.
 */
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isPaymentConflict } from "@/lib/utils/booking-payment";

/**
 * Los códigos de R2b, además de los de R2a (`PAYMENT_CHANGED` y
 * `BOOKING_PARTS_LOCKED`, que ya reconoce `isPaymentConflict`):
 * - `CLUB_DEBT_STATE`: la deuda ya no está abierta (cobrarla) o ya no está cobrada (deshacerla);
 * - `ACCOUNTS_SALE_LOCKED`: la venta ya está anulada o ya se cobró;
 * - `CLUB_VOUCHER_CANCELLED` y `CLUB_VOUCHER_ARCHIVED`: el bono ya está cancelado o archivado (más de 6 años).
 */
const OTHER_MONEY_CONFLICTS: ReadonlySet<unknown> = new Set([
  "CLUB_DEBT_STATE",
  "ACCOUNTS_SALE_LOCKED",
  "CLUB_VOUCHER_CANCELLED",
  "CLUB_VOUCHER_ARCHIVED",
]);

/**
 * ¿Es uno de los 409 de las guardas del dinero? Engloba a `isPaymentConflict`
 * (la reserva y sus partes), que se queda como está para R2a. Cualquier otro
 * error (un 400, un 403 de rol, una caída de red) no lo es.
 */
export function isMoneyConflict(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  return isPaymentConflict(err) || OTHER_MONEY_CONFLICTS.has((err as { code?: unknown }).code);
}

/**
 * Un cobro desde la ventana de cobro (`PaymentDialog` o `PaymentForm`): si el
 * back dice que no, la ventana lo enseña con el texto en llano de Cuentas. El
 * 409 de las guardas del dinero (otro aparato ya movió lo que se veía) pasa tal
 * cual, con su código y sus datos: lo atiende `onSubmitError`, que recarga,
 * avisa y cierra, y la ventana no lo pinta. Es la de la Caja, la ficha del
 * cliente, Cuentas y las reservas: una sola, para que digan lo mismo.
 */
export async function withPayFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isMoneyConflict(err)) throw err;
    throw new Error(accountsErrorText(err));
  }
}
