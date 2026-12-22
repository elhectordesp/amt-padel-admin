"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { closureQK } from "@/lib/services/cash-closure";
import {
  shopQK, shopService, type SellPayload, type SellResult, type ShopProduct, type ShopSale,
} from "@/lib/services/shop";
import { toast } from "@/lib/toast";
import { useSingleFlight } from "@/lib/use-single-flight";
import { assertChargedTotal, counterPaymentOf } from "@/lib/utils/club-money-actions";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import {
  SALE_REASON_MIN, lowStockThreshold, saleNeedsReason, shopErrorText, stockAfterWarning,
} from "@/lib/utils/shop";

/**
 * El motivo de anular una venta desde el aviso con «Deshacer»: el back lo pide
 * (3 letras o más) y así queda dicho en el historial qué pasó. Es lo único que
 * sabe hacer: no hay «quitar el cobro» de una venta, solo anularla.
 */
export const SALE_UNDO_REASON = "Deshecha desde el aviso";

/**
 * Lo que cambia al mover el dinero de una venta (venderla, cobrarla o
 * anularla): la tienda (productos, stock y ventas), la Caja entera (la venta,
 * su devolución y «Sin cobrar») y el cierre de caja (lo esperado de cada día).
 */
export function refreshSaleMoney(qc: QueryClient, clubId: string) {
  qc.invalidateQueries({ queryKey: shopQK.all(clubId) });
  qc.invalidateQueries({ queryKey: ["club-cash"] });
  qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
}

/** Una venta hecha, y el «Deshacer» de su aviso solo si cobrarla ha movido dinero. */
export type SoldSale = SellResult & { undo?: () => Promise<void> };

/**
 * Las ventas de la tienda del club, en la Caja, la ficha del cliente y las
 * reservas: vender, cobrar una pendiente y anular. Es el patrón de
 * `useBookingPayment`: un `onConflict` que recarga y avisa y una función de
 * refresco.
 *
 * - **Vender** (`sell`) cobra, deja a deber o deja pendiente en una reserva
 *   (`payload.payment`), con el cuerpo que arma `SaleDialog`. Avisa del stock si
 *   toca, tras vender. Devuelve el «Deshacer» solo de una venta cobrada: a deber
 *   o con la reserva no mueve dinero ahora y no lleva aviso con «Deshacer» (se
 *   anula desde la lista, con su confirmación). Una venta no tiene clave de
 *   idempotencia en el back: lo único que impide venderla dos veces con un doble
 *   toque es que una segunda petición igual mientras la primera sigue en marcha
 *   no se manda.
 * - **Cobrar** (`collect`) una venta pendiente. No hay «quitar el cobro»: solo
 *   anular. Va como el `onSubmit` de la ventana de cobro; ante un error rechaza
 *   **sin** recargar ni avisar, y quien abre la ventana lo atiende con
 *   `onSubmitError` (`onConflict` recarga, avisa con el mensaje del back y
 *   devuelve `true`).
 * - **Anular** (`cancel`): una cobrada, con motivo y devolución entera; una
 *   pendiente o a deber, sin motivo. Si otra persona ya la anuló, 409
 *   ACCOUNTS_SALE_LOCKED.
 */
export function useSale(clubId: string) {
  const qc = useQueryClient();
  const once = useSingleFlight();
  const refresh = () => refreshSaleMoney(qc, clubId);

  /**
   * Un 409 de las guardas del dinero (otra persona ya ha anulado o cobrado la
   * venta): recarga y dice el mensaje del back. `true` si era eso y ya está avisado.
   */
  const onConflict = (err: unknown): boolean => {
    if (!isMoneyConflict(err)) return false;
    refresh();
    toast.error((err as Error).message);
    return true;
  };

  /** El error de una acción sin ventana (una confirmación): el conflicto recarga y avisa; cualquier otro, su mensaje. */
  const onError = (err: unknown): void => {
    if (!onConflict(err)) toast.error(shopErrorText(err));
  };

  /**
   * Anula una venta. Una cobrada pide el motivo (3 letras o más, sin contar los
   * espacios de los lados); las demás no lo mandan, aunque se les dé uno.
   */
  const cancel = (sale: ShopSale, reason?: string): Promise<ShopSale> =>
    once(`cancel:${sale.id}`, async () => {
      const needsReason = saleNeedsReason(sale);
      const text = reason?.trim() ?? "";
      if (needsReason && text.length < SALE_REASON_MIN)
        throw new Error(`Escribe el motivo de la anulación (${SALE_REASON_MIN} letras como mínimo)`);
      const cancelled = await shopService.sales.cancel(clubId, sale.id, needsReason ? text : undefined);
      refresh();
      return cancelled;
    });

  /** El «Deshacer» del aviso de una venta cobrada: la anula con el motivo fijo y, si otra persona ya lo había hecho (409), recarga igual y rechaza. */
  const undoSold = (sale: ShopSale) => (): Promise<void> =>
    cancel(sale, SALE_UNDO_REASON).then(
      () => undefined,
      (err: unknown) => {
        if (isMoneyConflict(err)) refresh();
        throw err;
      },
    );

  /**
   * Vende un producto. `product` es el que se vende (el de `payload.productId`):
   * de él salen el nombre y el umbral del aviso de stock tras vender.
   */
  const sell = (payload: SellPayload, product: Pick<ShopProduct, "name" | "minStock" | "unitsPerBox">): Promise<SoldSale> =>
    once(`sell:${JSON.stringify(payload)}`, async () => {
      const res = await shopService.sales.sell(clubId, payload);
      refresh();
      const stock = stockAfterWarning(product.name, res.stockAfter, lowStockThreshold(product));
      if (stock) toast.warning(stock);
      return res.sale.status === "PAID" ? { ...res, undo: undoSold(res.sale) } : res;
    });

  /** Cobra una venta pendiente, entera. El importe de la ventana tiene que ser el de la venta: el back cobra el de la venta. */
  const collect = async (sale: Pick<ShopSale, "id" | "amountCents">, values: PaymentValues): Promise<PaymentResult> => {
    assertChargedTotal(values, sale.amountCents);
    const payment = counterPaymentOf(values);
    return once(`collect:${JSON.stringify([sale.id, payment])}`, async () => {
      await shopService.sales.pay(clubId, sale.id, payment);
      refresh();
      // Cobrar una pendiente no se deshace desde un aviso: no hay «quitar el cobro», solo anular
      return {};
    });
  };

  return { sell, collect, cancel, onConflict, onError, refresh };
}
