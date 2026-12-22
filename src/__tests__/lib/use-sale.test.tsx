/**
 * El dinero de las ventas de la tienda (R2b E2): vender (con el «Deshacer» solo
 * si cobrar movió dinero y el aviso de stock), cobrar una pendiente con lo que
 * se ve, anular con motivo; el 409; que todo recargue la tienda y la Caja
 * (`["club-cash"]`); y que un doble toque sea una sola petición.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
const shopApi = vi.hoisted(() => ({ sales: { sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shopApi,
}));

import { ApiError } from "@/lib/api";
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { SellPayload, ShopSale } from "@/lib/services/shop";
import { toast } from "@/lib/toast";
import { SALE_UNDO_REASON, useSale } from "@/lib/use-sale";

const PAID_AT = "2026-10-28T09:30:00.000Z";
const REFRESHED = [["club-shop", "c1"], ["club-cash"], ["cash-closure", "c1"]];
const LOCKED = new ApiError("La venta ya está anulada", 409, "ACCOUNTS_SALE_LOCKED");
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa la venta", 409, "PAYMENT_CHANGED");
const PRODUCT = { name: "Bolas", minStock: 5, unitsPerBox: null };

const sale = (patch: Partial<ShopSale> = {}): ShopSale => ({
  id: "s1", productName: "Bolas", quantity: 2, unitPriceCents: 300, amountCents: 600, bookingId: null, personName: null,
  status: "PENDING", paymentMethod: null, bizumPartnerName: null, paidAt: null, debtId: null, debtStatus: null,
  cancelledAt: null, refundAmountCents: null, soldByName: "Gestor", createdAt: "2026-10-28T09:00:00.000Z", ...patch,
});
const paidSale = (patch: Partial<ShopSale> = {}) => sale({ status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, ...patch });
const payload = (patch: Partial<SellPayload> = {}): SellPayload => ({
  productId: "p1", quantity: 2, payment: { method: "CASH" }, ...patch,
});
const values = (patch: Partial<PaymentValues> = {}): PaymentValues => ({ method: "CASH", lines: [], totalCents: 600, ...patch });

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(() => useSale("c1"), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  return {
    ...rendered,
    reloaded: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useSale.sell", () => {
  it("vende y recarga la tienda y la Caja; devuelve la venta y el stock", async () => {
    const res = { sale: paidSale(), stockAfter: 40 };
    shopApi.sales.sell.mockResolvedValue(res);
    const { result, reloaded } = setup();
    let sold: Awaited<ReturnType<typeof result.current.sell>> | undefined;
    await act(async () => {
      sold = await result.current.sell(payload(), PRODUCT);
    });
    expect(shopApi.sales.sell).toHaveBeenCalledWith("c1", payload());
    expect(reloaded()).toEqual(REFRESHED);
    expect(sold).toMatchObject({ sale: res.sale, stockAfter: 40 });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("avisa del stock bajo y del que se agota, con el umbral del producto, y no avisa si no se controla o sobra", async () => {
    const { result } = setup();
    shopApi.sales.sell.mockResolvedValueOnce({ sale: paidSale(), stockAfter: 3 });
    await act(async () => {
      await result.current.sell(payload(), PRODUCT);
    });
    expect(toast.warning).toHaveBeenLastCalledWith("Bolas: stock bajo, quedan 3.");

    shopApi.sales.sell.mockResolvedValueOnce({ sale: paidSale(), stockAfter: -1 });
    await act(async () => {
      await result.current.sell(payload({ quantity: 3 }), PRODUCT);
    });
    expect(toast.warning).toHaveBeenLastCalledWith("Bolas: sin stock (-1). Revisa el recuento.");

    vi.mocked(toast.warning).mockClear();
    shopApi.sales.sell.mockResolvedValueOnce({ sale: paidSale(), stockAfter: null });
    await act(async () => {
      await result.current.sell(payload({ quantity: 4 }), PRODUCT);
    });
    shopApi.sales.sell.mockResolvedValueOnce({ sale: paidSale(), stockAfter: 5 });
    await act(async () => {
      await result.current.sell(payload({ quantity: 5 }), PRODUCT);
    });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("una venta cobrada trae el «Deshacer» del aviso: anula con el motivo fijo y recarga", async () => {
    const soldSale = paidSale();
    shopApi.sales.sell.mockResolvedValue({ sale: soldSale, stockAfter: 40 });
    shopApi.sales.cancel.mockResolvedValue(sale({ cancelledAt: PAID_AT }));
    const { result, reloaded } = setup();
    let sold!: Awaited<ReturnType<typeof result.current.sell>>;
    await act(async () => {
      sold = await result.current.sell(payload(), PRODUCT);
    });
    expect(sold.undo).toBeTypeOf("function");

    await act(() => sold.undo!());
    expect(shopApi.sales.cancel).toHaveBeenCalledWith("c1", "s1", SALE_UNDO_REASON);
    expect(SALE_UNDO_REASON.length).toBeGreaterThanOrEqual(3);
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
  });

  it("el «Deshacer» de una venta ya anulada por otra persona (409): recarga y rechaza con el mensaje del back, sin avisar él", async () => {
    shopApi.sales.sell.mockResolvedValue({ sale: paidSale(), stockAfter: 40 });
    shopApi.sales.cancel.mockRejectedValue(LOCKED);
    const { result, reloaded } = setup();
    let sold!: Awaited<ReturnType<typeof result.current.sell>>;
    await act(async () => {
      sold = await result.current.sell(payload(), PRODUCT);
    });
    await act(async () => {
      await expect(sold.undo!()).rejects.toBe(LOCKED);
    });
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("un fallo del «Deshacer» que no es un conflicto rechaza sin recargar", async () => {
    const down = new ApiError("Sin conexión", 500, "INTERNAL");
    shopApi.sales.sell.mockResolvedValue({ sale: paidSale(), stockAfter: 40 });
    shopApi.sales.cancel.mockRejectedValue(down);
    const { result, reloaded } = setup();
    let sold!: Awaited<ReturnType<typeof result.current.sell>>;
    await act(async () => {
      sold = await result.current.sell(payload(), PRODUCT);
    });
    await act(async () => {
      await expect(sold.undo!()).rejects.toBe(down);
    });
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("a deber o pendiente en una reserva no mueve dinero: sin «Deshacer»", async () => {
    const { result } = setup();
    shopApi.sales.sell.mockResolvedValueOnce({ sale: sale({ status: "DEBT" }), stockAfter: 40 });
    let debt!: Awaited<ReturnType<typeof result.current.sell>>;
    await act(async () => {
      debt = await result.current.sell(payload({ payment: { debt: true }, clubCustomerId: "cc1" }), PRODUCT);
    });
    expect(debt.undo).toBeUndefined();
    expect(debt.sale.status).toBe("DEBT");

    shopApi.sales.sell.mockResolvedValueOnce({ sale: sale({ status: "PENDING", bookingId: "b1" }), stockAfter: 40 });
    let pending!: Awaited<ReturnType<typeof result.current.sell>>;
    await act(async () => {
      pending = await result.current.sell(payload({ payment: { pending: true }, bookingId: "b1" }), PRODUCT);
    });
    expect(pending.undo).toBeUndefined();
  });

  it("un error al vender rechaza tal cual, sin recargar ni avisar de stock", async () => {
    const noStock = new ApiError("El producto está desactivado", 400, "SHOP_PRODUCT_INACTIVE");
    shopApi.sales.sell.mockRejectedValue(noStock);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.sell(payload(), PRODUCT)).rejects.toBe(noStock);
    });
    expect(reloaded()).toEqual([]);
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

describe("useSale.collect", () => {
  it("cobra una pendiente en efectivo entera (con lo de la venta) y recarga la tienda y la Caja; sin «Deshacer»", async () => {
    shopApi.sales.pay.mockResolvedValue(paidSale());
    const { result, reloaded } = setup();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.collect(sale(), values());
    });
    expect(shopApi.sales.pay).toHaveBeenCalledWith("c1", "s1", { method: "CASH" });
    expect(reloaded()).toEqual(REFRESHED);
    // «Quitar el cobro» de una venta no existe: solo anularla, con su confirmación
    expect(outcome).toEqual({});
  });

  it("por Bizum a un socio y al móvil del club", async () => {
    shopApi.sales.pay.mockResolvedValue(paidSale({ paymentMethod: "BIZUM" }));
    const { result } = setup();
    await act(async () => {
      await result.current.collect(sale(), values({ method: "BIZUM", receiverId: "s1" }));
    });
    expect(shopApi.sales.pay).toHaveBeenLastCalledWith("c1", "s1", { method: "BIZUM", bizumPartnerId: "s1" });
    await act(async () => {
      await result.current.collect(sale(), values({ method: "BIZUM", receiverId: null }));
    });
    expect(shopApi.sales.pay).toHaveBeenLastCalledWith("c1", "s1", { method: "BIZUM", bizumPartnerId: null });
  });

  it("el importe de la ventana tiene que ser el de la venta; «Bono» y «Queda a deber» no cobran una venta", async () => {
    const { result } = setup();
    await act(async () => {
      await expect(result.current.collect(sale(), values({ totalCents: 300 }))).rejects.toThrow("no es el de lo que se cobra");
      await expect(result.current.collect(sale(), values({ method: "VOUCHER" }))).rejects.toThrow("no admite ese método");
      await expect(result.current.collect(sale(), values({ method: "DEBT" }))).rejects.toThrow("no admite ese método");
    });
    expect(shopApi.sales.pay).not.toHaveBeenCalled();
  });

  it("una venta ya cobrada o anulada por otra persona (409): rechaza tal cual, sin recargar ni avisar; onConflict lo atiende", async () => {
    shopApi.sales.pay.mockRejectedValue(LOCKED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.collect(sale(), values())).rejects.toBe(LOCKED);
    });
    expect(reloaded()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();

    let handled = false;
    act(() => {
      handled = result.current.onConflict(LOCKED);
    });
    expect(handled).toBe(true);
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenCalledWith(LOCKED.message);
  });
});

describe("useSale.cancel", () => {
  it("una cobrada pide el motivo (3 letras sin los espacios de los lados) y lo manda recortado", async () => {
    shopApi.sales.cancel.mockResolvedValue(sale({ cancelledAt: PAID_AT }));
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.cancel(paidSale(), "  ab  ")).rejects.toThrow("3 letras como mínimo");
      await expect(result.current.cancel(paidSale())).rejects.toThrow("3 letras como mínimo");
    });
    expect(shopApi.sales.cancel).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.cancel(paidSale(), "  Se equivocó de producto  ");
    });
    expect(shopApi.sales.cancel).toHaveBeenCalledWith("c1", "s1", "Se equivocó de producto");
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("una pendiente o a deber se anula sin motivo, aunque se le dé uno", async () => {
    shopApi.sales.cancel.mockResolvedValue(sale({ cancelledAt: PAID_AT }));
    const { result } = setup();
    await act(async () => {
      await result.current.cancel(sale());
    });
    expect(shopApi.sales.cancel).toHaveBeenLastCalledWith("c1", "s1", undefined);
    await act(async () => {
      await result.current.cancel(sale({ status: "DEBT" }), "Un motivo");
    });
    expect(shopApi.sales.cancel).toHaveBeenLastCalledWith("c1", "s1", undefined);
  });

  it("un 409 de la guarda (otra persona ya la anuló o la deuda ya se cobró): rechaza tal cual y sin recargar", async () => {
    shopApi.sales.cancel.mockRejectedValue(LOCKED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.cancel(sale())).rejects.toBe(LOCKED);
    });
    expect(reloaded()).toEqual([]);
  });
});

describe("useSale.onConflict y onError", () => {
  it("un 409 recarga y avisa con el mensaje del back; otro error no es un conflicto", () => {
    const { result, reloaded } = setup();
    const forbidden = new ApiError("Esta venta se cobró otro día", 403, "ACCOUNTS_DISABLED");
    let handled = true;
    act(() => {
      handled = result.current.onConflict(forbidden);
    });
    expect(handled).toBe(false);
    expect(reloaded()).toEqual([]);

    act(() => result.current.onError(forbidden));
    expect(toast.error).toHaveBeenLastCalledWith(expect.any(String));
    expect(reloaded()).toEqual([]);

    act(() => result.current.onError(CHANGED));
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenLastCalledWith(CHANGED.message);
  });
});

describe("useSale: doble toque = una petición", () => {
  it("vender dos veces lo mismo a la vez: una sola venta; con otra cantidad, otra venta", async () => {
    let resolve!: (v: unknown) => void;
    shopApi.sales.sell.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { result } = setup();
    let a!: Promise<unknown>, b!: Promise<unknown>;
    act(() => {
      a = result.current.sell(payload(), PRODUCT);
      b = result.current.sell(payload(), PRODUCT);
    });
    expect(shopApi.sales.sell).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ sale: paidSale(), stockAfter: 40 }));
    expect(await a).toBe(await b);

    shopApi.sales.sell.mockResolvedValue({ sale: paidSale(), stockAfter: 40 });
    await act(async () => {
      await Promise.all([result.current.sell(payload(), PRODUCT), result.current.sell(payload({ quantity: 3 }), PRODUCT)]);
    });
    expect(shopApi.sales.sell).toHaveBeenCalledTimes(3);
  });

  it("cobrar y anular dos veces seguidas: una sola petición de cada", async () => {
    let resolvePay!: (v: ShopSale) => void;
    shopApi.sales.pay.mockReturnValueOnce(new Promise<ShopSale>((r) => (resolvePay = r)));
    let resolveCancel!: (v: ShopSale) => void;
    shopApi.sales.cancel.mockReturnValueOnce(new Promise<ShopSale>((r) => (resolveCancel = r)));
    const { result } = setup();
    let pays!: Promise<unknown>[], cancels!: Promise<unknown>[];
    act(() => {
      pays = [result.current.collect(sale(), values()), result.current.collect(sale(), values())];
      cancels = [result.current.cancel(sale()), result.current.cancel(sale())];
    });
    expect(shopApi.sales.pay).toHaveBeenCalledTimes(1);
    expect(shopApi.sales.cancel).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvePay(paidSale());
      resolveCancel(sale({ cancelledAt: PAID_AT }));
    });
    await Promise.all([...pays, ...cancels]);
  });

  it("tras un error la misma operación se puede reintentar (una petición nueva)", async () => {
    shopApi.sales.pay.mockRejectedValueOnce(LOCKED).mockResolvedValueOnce(paidSale());
    const { result } = setup();
    await act(async () => {
      await expect(result.current.collect(sale(), values())).rejects.toBe(LOCKED);
    });
    await act(async () => {
      await result.current.collect(sale(), values());
    });
    expect(shopApi.sales.pay).toHaveBeenCalledTimes(2);
  });
});
