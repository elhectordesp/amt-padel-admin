"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { closureQK } from "@/lib/services/cash-closure";
import { clubDebtsQK, clubDebtsService, type ClubDebt } from "@/lib/services/club-debts";
import { ledgerQK } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useSingleFlight } from "@/lib/use-single-flight";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { assertChargedTotal, counterPaymentOf, debtPaymentExpected } from "@/lib/utils/club-money-actions";
import { isMoneyConflict } from "@/lib/utils/money-conflict";

/**
 * Lo que cambia al mover el dinero de las deudas (cobrarlas o deshacer su
 * cobro): sus listas, la Caja entera (cobros y «Sin cobrar»), el cierre de caja
 * (lo esperado de cada día) y las cuentas abiertas.
 */
export function refreshDebtMoney(qc: QueryClient, clubId: string) {
  qc.invalidateQueries({ queryKey: clubDebtsQK.all(clubId) });
  qc.invalidateQueries({ queryKey: ["club-cash"] });
  qc.invalidateQueries({ queryKey: ledgerQK.openAccounts(clubId) });
  qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
}

/** Lo que hace falta de una deuda para cobrarla: su id y su importe. */
type PayableDebt = Pick<ClubDebt, "id" | "amountCents">;

const NO_PAYMENT_DATA = "Esta deuda ya no tiene los datos de su cobro: no se puede deshacer.";

/**
 * El cobro de las deudas del club, en la ficha del cliente, la Caja y Cuentas:
 * cobrar una o varias, y deshacer su cobro desde el aviso o desde la ficha. Es
 * el patrón de `useBookingPayment`: un `onConflict` que recarga y avisa y una
 * función de refresco.
 *
 * - **Cobrar** (`pay`) es todo o nada: si alguna ya no está abierta, 409
 *   CLUB_DEBT_STATE y no se cobra ninguna. Va como el `onSubmit` de la ventana
 *   de cobro; ante un error rechaza **sin** recargar ni avisar, y quien abre la
 *   ventana lo atiende con `onSubmitError` (`onConflict` recarga, avisa con el
 *   mensaje del back y devuelve `true`; la ventana ya no lo pinta).
 * - **Deshacer** (`undo`) es todo o nada y solo si el cobro sigue siendo el que
 *   se veía: si otro aparato lo ha deshecho o cambiado, 409 PAYMENT_CHANGED y no
 *   se deshace ninguno. Desde la ficha, con su confirmación; desde el aviso, el
 *   `undo` que devuelve `pay` (recarga también si el cobro había cambiado, y
 *   rechaza para que `toast.undo` diga el mensaje del back).
 * - Una segunda petición igual mientras la primera sigue en marcha no se manda.
 */
export function useDebtPayment(clubId: string) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const refresh = () => refreshDebtMoney(qc, clubId);

  /**
   * Un 409 de las guardas del dinero (otro aparato ha tocado lo que se veía):
   * recarga y dice el mensaje del back, que explica qué ha pasado. `true` si era
   * eso y ya está avisado.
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

  /**
   * Deshace el cobro de estas deudas, tal como se ven (cobradas, con su método,
   * su fecha y su receptor): solo si siguen así. Una sola petición para todas.
   */
  const undo = (debts: readonly ClubDebt[]): Promise<void> =>
    once(`undo:${debts.map((d) => d.id).join(",")}`, async () => {
      const lot = debts.map((d) => {
        const expected = debtPaymentExpected(d);
        if (!expected) throw new Error(NO_PAYMENT_DATA);
        return { debtId: d.id, expected };
      });
      await clubDebtsService.undoPayMany(clubId, lot);
      refresh();
    });

  /** El «Deshacer» del aviso: deshace esos cobros y, si ya habían cambiado (409), recarga igual y rechaza. */
  const undoPaid = (paid: readonly ClubDebt[]) => (): Promise<void> =>
    undo(paid).catch((err: unknown) => {
      if (isMoneyConflict(err)) refresh();
      throw err;
    });

  /**
   * Cobra estas deudas enteras, todas con el mismo método (y, con Bizum y
   * Cuentas, el mismo receptor). El importe de la ventana tiene que ser la suma
   * de las deudas: el back cobra el de cada deuda. Devuelve el «Deshacer» de
   * esos cobros, con lo que el back dice que ha quedado cobrado.
   */
  const pay = async (debts: readonly PayableDebt[], values: PaymentValues): Promise<PaymentResult> => {
    assertChargedTotal(values, debts.reduce((sum, d) => sum + d.amountCents, 0));
    const payment = counterPaymentOf(values);
    const ids = debts.map((d) => d.id);
    return once(`pay:${JSON.stringify([ids, payment])}`, async () => {
      const done = await clubDebtsService.pay(clubId, { debtIds: ids, ...payment });
      refresh();
      // Sin los datos del cobro que acaba de hacer, no hay con qué guardar un «Deshacer»: no se ofrece
      const undoable = done.debts.every((d) => debtPaymentExpected(d));
      return undoable ? { undo: undoPaid(done.debts) } : {};
    });
  };

  return { pay, undo, onConflict, onError, refresh };
}
