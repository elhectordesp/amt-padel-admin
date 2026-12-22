/**
 * El dinero de los bonos de un cliente (R2b E2): vender, cobrar un pendiente
 * solo si sigue sin cobrar, quitar el cobro con lo que se ve, cancelar; el 409;
 * que todo recargue la Caja (`["club-cash"]`); y que un doble toque sea una sola
 * petición.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
const vouchersApi = vi.hoisted(() => ({ setPayment: vi.fn(), cancel: vi.fn(), customer: { sell: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchersApi,
}));

import { ApiError } from "@/lib/api";
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { ClubVoucher } from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import { useVoucherPayment } from "@/lib/use-voucher-payment";

const PAID_AT = "2026-10-28T09:30:00.000Z";
const REFRESHED = [["club-vouchers", "c1"], ["club-cash"], ["cash-closure", "c1"]];
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa el bono", 409, "PAYMENT_CHANGED");
const CANCELLED = new ApiError("El bono está cancelado", 409, "CLUB_VOUCHER_CANCELLED");
const PENDING = { method: "PENDING" };

const voucher = (patch: Partial<ClubVoucher> = {}): ClubVoucher => ({
  id: "v1", clubId: "c1", typeId: "t1", clubCustomerId: "cc1", name: "Bono 10", kind: "COURT", sessions: 10, priceCents: 12000,
  paymentMethod: null, paidAt: null, bizumPartnerId: null, expiresAt: null, cancelledAt: null, refundAmountCents: null,
  cancelNotes: null, soldById: "u1", createdAt: "2026-10-01T09:00:00.000Z", paid: false, archived: false, usedSessions: 3,
  remainingSessions: 7, status: "ACTIVE", uses: [], ...patch,
});
const paidVoucher = (patch: Partial<ClubVoucher> = {}) =>
  voucher({ paid: true, paymentMethod: "CASH", paidAt: PAID_AT, ...patch });
const values = (patch: Partial<PaymentValues> = {}): PaymentValues => ({ method: "CASH", lines: [], totalCents: 12000, ...patch });

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(() => useVoucherPayment("c1"), {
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

describe("useVoucherPayment.collect", () => {
  it("cobra un pendiente en efectivo solo si sigue sin cobrar (expected PENDING) y recarga los bonos y la Caja", async () => {
    vouchersApi.setPayment.mockResolvedValue(paidVoucher());
    const { result, reloaded } = setup();

    await act(async () => {
      await result.current.collect(voucher(), values());
    });

    expect(vouchersApi.setPayment).toHaveBeenCalledWith("c1", "v1", "CASH", undefined, PENDING);
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("por Bizum a un socio y al móvil del club, con la guarda", async () => {
    vouchersApi.setPayment.mockResolvedValue(paidVoucher({ paymentMethod: "BIZUM", bizumPartnerId: "s1" }));
    const { result } = setup();
    await act(async () => {
      await result.current.collect(voucher(), values({ method: "BIZUM", receiverId: "s1" }));
    });
    expect(vouchersApi.setPayment).toHaveBeenLastCalledWith("c1", "v1", "BIZUM", "s1", PENDING);
    await act(async () => {
      await result.current.collect(voucher(), values({ method: "BIZUM", receiverId: null }));
    });
    expect(vouchersApi.setPayment).toHaveBeenLastCalledWith("c1", "v1", "BIZUM", null, PENDING);
  });

  it("el importe de la ventana tiene que ser el precio del bono, y «Bono» o «Queda a deber» no cobran un bono", async () => {
    const { result } = setup();
    await act(async () => {
      await expect(result.current.collect(voucher(), values({ totalCents: 6000 }))).rejects.toThrow("no es el de lo que se cobra");
      await expect(result.current.collect(voucher(), values({ method: "VOUCHER" }))).rejects.toThrow("no admite ese método");
    });
    expect(vouchersApi.setPayment).not.toHaveBeenCalled();
  });

  it("un segundo cobro (409 PAYMENT_CHANGED): rechaza con el mensaje del back, sin recargar ni avisar por sí solo", async () => {
    vouchersApi.setPayment.mockRejectedValue(CHANGED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.collect(voucher(), values())).rejects.toBe(CHANGED);
    });
    // Lo atiende quien abre la ventana, con `onSubmitError` → `onConflict`
    expect(reloaded()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("el «Deshacer» del aviso quita ese cobro con lo que dijo el back (método, fecha y receptor) y recarga", async () => {
    vouchersApi.setPayment
      .mockResolvedValueOnce(paidVoucher({ paymentMethod: "BIZUM", bizumPartnerId: null }))
      .mockResolvedValueOnce(voucher());
    const { result, reloaded } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.collect>> = {};
    await act(async () => {
      outcome = await result.current.collect(voucher(), values({ method: "BIZUM", receiverId: null }));
    });

    await act(() => outcome.undo!());
    expect(vouchersApi.setPayment).toHaveBeenLastCalledWith("c1", "v1", "PENDING", undefined, {
      method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: null,
    });
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el «Deshacer» de un cobro ya cambiado (409): recarga y rechaza con el mensaje del back, sin avisar él", async () => {
    vouchersApi.setPayment.mockResolvedValueOnce(paidVoucher()).mockRejectedValueOnce(CHANGED);
    const { result, reloaded } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.collect>> = {};
    await act(async () => {
      outcome = await result.current.collect(voucher(), values());
    });
    await act(async () => {
      await expect(outcome.undo!()).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("si el back no devuelve el cobro que acaba de hacer, no ofrece «Deshacer»", async () => {
    vouchersApi.setPayment.mockResolvedValue(voucher({ paid: true, paymentMethod: null }));
    const { result } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.collect>> | undefined;
    await act(async () => {
      outcome = await result.current.collect(voucher(), values());
    });
    expect(outcome).toEqual({});
  });
});

describe("useVoucherPayment.removeCollection", () => {
  it("quita el cobro con el que se ve (método y fecha), no «un PENDING a ciegas»", async () => {
    vouchersApi.setPayment.mockResolvedValue(voucher());
    const { result, reloaded } = setup();
    await act(() => result.current.removeCollection(paidVoucher({ paymentMethod: "CARD" })));
    expect(vouchersApi.setPayment).toHaveBeenCalledWith("c1", "v1", "PENDING", undefined, { method: "CARD", paidAt: PAID_AT });
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("un cobro por Bizum lleva su receptor; sin fecha, paidAt null", async () => {
    vouchersApi.setPayment.mockResolvedValue(voucher());
    const { result } = setup();
    await act(() => result.current.removeCollection(paidVoucher({ paymentMethod: "BIZUM", bizumPartnerId: "s1", paidAt: null })));
    expect(vouchersApi.setPayment).toHaveBeenCalledWith("c1", "v1", "PENDING", undefined, {
      method: "BIZUM", paidAt: null, bizumPartnerId: "s1",
    });
  });

  it("un bono sin cobro que comparar (sin cobrar o archivado) no se toca: se dice y no se llama", async () => {
    const { result } = setup();
    await act(async () => {
      await expect(result.current.removeCollection(voucher())).rejects.toThrow("ya no tiene los datos de su cobro");
      await expect(result.current.removeCollection(voucher({ paid: true, archived: true }))).rejects.toThrow("ya no tiene los datos de su cobro");
    });
    expect(vouchersApi.setPayment).not.toHaveBeenCalled();
  });

  it("un 409 rechaza tal cual, sin recargar: quien tiene la confirmación lo atiende con onError", async () => {
    vouchersApi.setPayment.mockRejectedValue(CHANGED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.removeCollection(paidVoucher())).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([]);
  });
});

describe("useVoucherPayment.sell y cancel", () => {
  it("vender cobrado en efectivo: el tipo y el método", async () => {
    vouchersApi.customer.sell.mockResolvedValue(paidVoucher());
    const { result, reloaded } = setup();
    await act(async () => {
      await result.current.sell("cc1", "t1", values());
    });
    expect(vouchersApi.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "CASH" });
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("vender por Bizum a un socio y al móvil del club", async () => {
    vouchersApi.customer.sell.mockResolvedValue(paidVoucher());
    const { result } = setup();
    await act(async () => {
      await result.current.sell("cc1", "t1", values({ method: "BIZUM", receiverId: "s1" }));
    });
    expect(vouchersApi.customer.sell).toHaveBeenLastCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM", bizumPartnerId: "s1" });
    await act(async () => {
      await result.current.sell("cc1", "t1", values({ method: "BIZUM", receiverId: null }));
    });
    expect(vouchersApi.customer.sell).toHaveBeenLastCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM", bizumPartnerId: null });
  });

  it("vender «más tarde» (sin valores): solo el tipo, sin método", async () => {
    vouchersApi.customer.sell.mockResolvedValue(voucher());
    const { result } = setup();
    await act(async () => {
      await result.current.sell("cc1", "t1", null);
    });
    expect(vouchersApi.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1" });
    expect(vouchersApi.customer.sell.mock.calls[0][2]).not.toHaveProperty("method");
  });

  it("vender con un método que no es del mostrador no vende", async () => {
    const { result } = setup();
    await act(async () => {
      await expect(result.current.sell("cc1", "t1", values({ method: "DEBT" }))).rejects.toThrow("no admite ese método");
    });
    expect(vouchersApi.customer.sell).not.toHaveBeenCalled();
  });

  it("vender un bono no da «Deshacer»: devuelve el bono y nada más (se cancela, con confirmación)", async () => {
    const sold = paidVoucher();
    vouchersApi.customer.sell.mockResolvedValue(sold);
    const { result } = setup();
    let res: unknown;
    await act(async () => {
      res = await result.current.sell("cc1", "t1", values());
    });
    expect(res).toBe(sold);
  });

  it("cancelar con devolución: el bono y lo devuelto, y recarga", async () => {
    vouchersApi.cancel.mockResolvedValue(voucher({ status: "CANCELLED" }));
    const { result, reloaded } = setup();
    await act(async () => {
      await result.current.cancel("v1", { refundAmountCents: 8400, notes: "Cliente se muda" });
    });
    expect(vouchersApi.cancel).toHaveBeenCalledWith("c1", "v1", { refundAmountCents: 8400, notes: "Cliente se muda" });
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("cancelar un bono ya cancelado (409): rechaza tal cual y sin recargar; onConflict lo atiende", async () => {
    vouchersApi.cancel.mockRejectedValue(CANCELLED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.cancel("v1", {})).rejects.toBe(CANCELLED);
    });
    expect(reloaded()).toEqual([]);
    act(() => {
      expect(result.current.onConflict(CANCELLED)).toBe(true);
    });
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenCalledWith(CANCELLED.message);
  });
});

describe("useVoucherPayment.onConflict y onError", () => {
  it("un 409 recarga y avisa; otro error no es un conflicto y no hace nada", () => {
    const { result, reloaded } = setup();
    const forbidden = new ApiError("Este bono se cobró otro día", 403, "CLUB_ROLE_FORBIDDEN");
    let handled = true;
    act(() => {
      handled = result.current.onConflict(forbidden);
    });
    expect(handled).toBe(false);
    expect(reloaded()).toEqual([]);

    act(() => result.current.onError(forbidden));
    expect(toast.error).toHaveBeenLastCalledWith("Este bono se cobró otro día");
    expect(reloaded()).toEqual([]);

    act(() => result.current.onError(CHANGED));
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenLastCalledWith(CHANGED.message);
  });
});

describe("useVoucherPayment: doble toque = una petición", () => {
  it("dos cobros iguales seguidos: una sola petición; dos de distinto método, dos", async () => {
    let resolve!: (v: ClubVoucher) => void;
    vouchersApi.setPayment.mockReturnValueOnce(new Promise<ClubVoucher>((r) => (resolve = r)));
    const { result } = setup();
    let a!: Promise<unknown>, b!: Promise<unknown>;
    act(() => {
      a = result.current.collect(voucher(), values());
      b = result.current.collect(voucher(), values());
    });
    expect(vouchersApi.setPayment).toHaveBeenCalledTimes(1);
    await act(async () => resolve(paidVoucher()));
    expect(await a).toBe(await b);

    vouchersApi.setPayment.mockResolvedValue(paidVoucher());
    await act(async () => {
      await Promise.all([
        result.current.collect(voucher(), values()),
        result.current.collect(voucher(), values({ method: "CARD" })),
      ]);
    });
    expect(vouchersApi.setPayment).toHaveBeenCalledTimes(3);
  });

  it("quitar el cobro dos veces seguidas: una sola petición", async () => {
    let resolve!: (v: ClubVoucher) => void;
    vouchersApi.setPayment.mockReturnValueOnce(new Promise<ClubVoucher>((r) => (resolve = r)));
    const { result } = setup();
    let a!: Promise<void>, b!: Promise<void>;
    act(() => {
      a = result.current.removeCollection(paidVoucher());
      b = result.current.removeCollection(paidVoucher());
    });
    expect(vouchersApi.setPayment).toHaveBeenCalledTimes(1);
    await act(async () => resolve(voucher()));
    await a;
    await b;
  });

  it("vender dos veces lo mismo a la vez: una sola venta", async () => {
    let resolve!: (v: ClubVoucher) => void;
    vouchersApi.customer.sell.mockReturnValueOnce(new Promise<ClubVoucher>((r) => (resolve = r)));
    const { result } = setup();
    let a!: Promise<unknown>, b!: Promise<unknown>;
    act(() => {
      a = result.current.sell("cc1", "t1", values());
      b = result.current.sell("cc1", "t1", values());
    });
    expect(vouchersApi.customer.sell).toHaveBeenCalledTimes(1);
    await act(async () => resolve(paidVoucher()));
    await a;
    await b;
  });
});
