"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { closureQK } from "@/lib/services/cash-closure";
import {
  clubVouchersQK, clubVouchersService, type CancelVoucherPayload, type ClubVoucher,
} from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import { useSingleFlight } from "@/lib/use-single-flight";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import {
  UNPAID_VOUCHER_EXPECTED, assertChargedTotal, counterPaymentOf, voucherPaymentExpected,
} from "@/lib/utils/club-money-actions";
import { isMoneyConflict } from "@/lib/utils/money-conflict";

/**
 * Lo que cambia al mover el dinero de un bono (venderlo, cobrarlo, quitarle el
 * cobro o cancelarlo): los bonos del club (la ficha del cliente, los que valen
 * para una reserva), la Caja entera (la venta, su devolución y «Sin cobrar») y
 * el cierre de caja (lo esperado de cada día).
 */
export function refreshVoucherMoney(qc: QueryClient, clubId: string) {
  qc.invalidateQueries({ queryKey: clubVouchersQK.all(clubId) });
  qc.invalidateQueries({ queryKey: ["club-cash"] });
  qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
}

const NO_PAYMENT_DATA = "Este bono ya no tiene los datos de su cobro: no se puede quitar.";

/**
 * El dinero de los bonos de un cliente, en la ficha y en la Caja: venderlos,
 * cobrar uno sin cobrar, quitarle el cobro y cancelarlo. Es el patrón de
 * `useBookingPayment`: un `onConflict` que recarga y avisa y una función de
 * refresco.
 *
 * - **Cobrar** (`collect`) lleva la guarda «solo si sigue sin cobrar»
 *   (`expected: PENDING`): un segundo cobro (otro aparato, un doble toque) da
 *   409 PAYMENT_CHANGED y conserva el primer método, en vez de reescribirlo. Va
 *   como el `onSubmit` de la ventana de cobro; ante un error rechaza **sin**
 *   recargar ni avisar, y quien abre la ventana lo atiende con `onSubmitError`
 *   (`onConflict` recarga, avisa con el mensaje del back y devuelve `true`).
 *   Devuelve el «Deshacer» de ese cobro.
 * - **Quitar el cobro** (`removeCollection`) lleva el cobro que se ve (método,
 *   fecha y receptor): si ya cambió, 409. Desde el aviso, el `undo` que
 *   devuelve `collect` (recarga también si había cambiado y rechaza para que
 *   `toast.undo` diga el mensaje del back).
 * - **Vender** y **cancelar** son como hoy: vender un bono no se deshace desde
 *   un aviso (se cancela, con su confirmación).
 * - Una segunda petición igual mientras la primera sigue en marcha no se manda.
 */
export function useVoucherPayment(clubId: string) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const refresh = () => refreshVoucherMoney(qc, clubId);

  /**
   * Un 409 de las guardas del dinero (otro aparato ha tocado el bono): recarga
   * y dice el mensaje del back. `true` si era eso y ya está avisado.
   */
  const onConflict = (err: unknown): boolean => {
    if (!isMoneyConflict(err)) return false;
    refresh();
    toast.error((err as Error).message);
    return true;
  };

  /** El error de una acción sin ventana (una confirmación): el conflicto recarga y avisa; cualquier otro, su mensaje. */
  const onError = (err: unknown): void => {
    if (!onConflict(err)) toast.error(accountsErrorText(err));
  };

  /** Quita el cobro de este bono, tal como se ve: solo si sigue siendo ése. */
  const removeCollection = (voucher: ClubVoucher): Promise<void> =>
    once(`remove:${voucher.id}`, async () => {
      const expected = voucherPaymentExpected(voucher);
      if (!expected) throw new Error(NO_PAYMENT_DATA);
      await clubVouchersService.setPayment(clubId, voucher.id, "PENDING", undefined, expected);
      refresh();
    });

  /** El «Deshacer» del aviso: quita ese cobro y, si ya había cambiado (409), recarga igual y rechaza. */
  const undoPaid = (paid: ClubVoucher) => (): Promise<void> =>
    removeCollection(paid).catch((err: unknown) => {
      if (isMoneyConflict(err)) refresh();
      throw err;
    });

  /**
   * Cobra un bono sin cobrar, entero, solo si sigue sin cobrar. El importe de
   * la ventana tiene que ser el precio del bono: el back cobra el del bono.
   */
  const collect = async (voucher: Pick<ClubVoucher, "id" | "priceCents">, values: PaymentValues): Promise<PaymentResult> => {
    assertChargedTotal(values, voucher.priceCents);
    const payment = counterPaymentOf(values);
    return once(`collect:${JSON.stringify([voucher.id, payment])}`, async () => {
      const paid = await clubVouchersService.setPayment(
        clubId, voucher.id, payment.method, payment.bizumPartnerId, UNPAID_VOUCHER_EXPECTED,
      );
      refresh();
      // Sin los datos del cobro que acaba de hacer, no hay con qué guardar un «Deshacer»: no se ofrece
      return voucherPaymentExpected(paid) ? { undo: undoPaid(paid) } : {};
    });
  };

  /**
   * Vende un bono del catálogo a un cliente: cobrado ahora con lo que dice la
   * ventana de cobro, o sin cobrar (`values` nulo: «cobrar más tarde», el bono ya
   * se puede gastar).
   */
  const sell = async (customerId: string, typeId: string, values: PaymentValues | null): Promise<ClubVoucher> => {
    const payment = values ? counterPaymentOf(values) : null;
    return once(`sell:${JSON.stringify([customerId, typeId, payment])}`, async () => {
      const voucher = await clubVouchersService.customer.sell(clubId, customerId, { typeId, ...(payment ?? {}) });
      refresh();
      return voucher;
    });
  };

  /** Cancela un bono, con la devolución que decida el club. */
  const cancel = (voucherId: string, payload: CancelVoucherPayload): Promise<ClubVoucher> =>
    once(`cancel:${voucherId}`, async () => {
      const voucher = await clubVouchersService.cancel(clubId, voucherId, payload);
      refresh();
      return voucher;
    });

  return { collect, removeCollection, sell, cancel, onConflict, onError, refresh };
}
