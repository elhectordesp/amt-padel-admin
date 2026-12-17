/**
 * El cobro de las deudas del club (R2b E2): cobrar una o varias, todas o
 * ninguna, y deshacer su cobro por lotes con lo que se veía; el 409; que todo
 * recargue la Caja (`["club-cash"]`); y que un doble toque sea una sola petición.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
const debtsApi = vi.hoisted(() => ({ pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debtsApi,
}));

import { ApiError } from "@/lib/api";
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { ClubDebt } from "@/lib/services/club-debts";
import { toast } from "@/lib/toast";
import { useDebtPayment } from "@/lib/use-debt-payment";

const PAID_AT = "2026-10-28T09:30:00.000Z";
const REFRESHED = [["club-debts", "c1"], ["club-cash"], ["ledger", "c1", "open-accounts"], ["cash-closure", "c1"]];
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa las deudas", 409, "PAYMENT_CHANGED");
const NOT_OPEN = new ApiError("Alguna deuda ya no está abierta: no se ha cobrado ninguna", 409, "CLUB_DEBT_STATE");

const debt = (id: string, patch: Partial<ClubDebt> = {}): ClubDebt => ({
  id, origin: "MANUAL", concept: "Bolas", amountCents: 600, debtDate: "2026-10-20", status: "OPEN", longTerm: false,
  notes: null, dayNumber: 3, expiresOn: null, warnToday: false, lastDay: false, paymentMethod: null,
  bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null, closedAt: null, bookingId: null,
  saleId: null, createdByName: "Gestor", ...patch,
});
const paid = (id: string, patch: Partial<ClubDebt> = {}) =>
  debt(id, { status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, paidByName: "Gestor", ...patch });
const values = (patch: Partial<PaymentValues> & { totalCents: number }): PaymentValues => ({
  method: "CASH", lines: [], ...patch,
});

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(() => useDebtPayment("c1"), {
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

describe("useDebtPayment.pay", () => {
  it("cobra una deuda en efectivo: el método y la deuda, y recarga las deudas, la Caja y las cuentas abiertas", async () => {
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1")] });
    const { result, reloaded } = setup();

    await act(async () => {
      await result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });

    expect(debtsApi.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1"], method: "CASH" });
    expect(reloaded()).toEqual(REFRESHED);
    // El aviso lo da quien abre la ventana: el hook no dice «Cobrado»
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("por Bizum a un socio manda su id; al móvil del club, null", async () => {
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1", { paymentMethod: "BIZUM", bizumPartnerId: "s1" })] });
    const { result } = setup();

    await act(async () => {
      await result.current.pay([debt("d1")], values({ method: "BIZUM", receiverId: "s1", totalCents: 600 }));
    });
    expect(debtsApi.pay).toHaveBeenLastCalledWith("c1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "s1" });

    await act(async () => {
      await result.current.pay([debt("d1")], values({ method: "BIZUM", receiverId: null, totalCents: 600 }));
    });
    expect(debtsApi.pay).toHaveBeenLastCalledWith("c1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: null });
  });

  it("«Cobrar todo» de 3: una sola petición con las tres, y el importe es la suma", async () => {
    const three = [debt("d1"), debt("d2", { amountCents: 300 }), debt("d3", { amountCents: 1200 })];
    debtsApi.pay.mockResolvedValue({ paid: 3, totalCents: 2100, debts: three.map((d) => paid(d.id, { amountCents: d.amountCents })) });
    const { result } = setup();

    await act(async () => {
      await result.current.pay(three, values({ method: "CARD", totalCents: 2100 }));
    });

    expect(debtsApi.pay).toHaveBeenCalledTimes(1);
    expect(debtsApi.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1", "d2", "d3"], method: "CARD" });
  });

  it("si el importe de la ventana no es la suma de las deudas, no cobra", async () => {
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.pay([debt("d1"), debt("d2")], values({ totalCents: 600 }))).rejects.toThrow(
        "no es el de lo que se cobra",
      );
    });
    expect(debtsApi.pay).not.toHaveBeenCalled();
    expect(reloaded()).toEqual([]);
  });

  it.each(["DEBT", "VOUCHER"] as const)("«%s» no es un método de cobro de una deuda: no cobra", async (method) => {
    const { result } = setup();
    await act(async () => {
      await expect(result.current.pay([debt("d1")], values({ method, totalCents: 600 }))).rejects.toThrow(
        "Este cobro no admite ese método",
      );
    });
    expect(debtsApi.pay).not.toHaveBeenCalled();
  });

  it("409 CLUB_DEBT_STATE (alguna ya no está abierta): rechaza con el mensaje del back, sin recargar ni avisar por sí solo", async () => {
    debtsApi.pay.mockRejectedValue(NOT_OPEN);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.pay([debt("d1"), debt("d2")], values({ totalCents: 1200 }))).rejects.toBe(NOT_OPEN);
    });
    // Lo atiende quien abre la ventana, con `onSubmitError` → `onConflict`
    expect(reloaded()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("el «Deshacer» del aviso: el lote de esas deudas con lo que el back dijo que quedó cobrado", async () => {
    debtsApi.pay.mockResolvedValue({
      paid: 2, totalCents: 1200,
      debts: [paid("d1", { paymentMethod: "BIZUM", bizumPartnerId: "s1" }), paid("d2", { paymentMethod: "BIZUM", bizumPartnerId: "s1" })],
    });
    debtsApi.undoPayMany.mockResolvedValue({ undone: 2, totalCents: 1200, debts: [] });
    const { result, reloaded } = setup();

    let outcome: Awaited<ReturnType<typeof result.current.pay>> = {};
    await act(async () => {
      outcome = await result.current.pay([debt("d1"), debt("d2")], values({ method: "BIZUM", receiverId: "s1", totalCents: 1200 }));
    });
    expect(outcome.undo).toBeTypeOf("function");

    await act(() => outcome.undo!());
    expect(debtsApi.undoPayMany).toHaveBeenCalledTimes(1);
    expect(debtsApi.undoPayMany).toHaveBeenCalledWith("c1", [
      { debtId: "d1", expected: { method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1" } },
      { debtId: "d2", expected: { method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "s1" } },
    ]);
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
    // «Cobro deshecho» lo dice el aviso (toast.undo), no el hook
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el «Deshacer» de un cobro que otro aparato ya ha tocado: 409, recarga y rechaza con el mensaje del back, sin avisar él", async () => {
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1")] });
    debtsApi.undoPayMany.mockRejectedValue(CHANGED);
    const { result, reloaded } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.pay>> = {};
    await act(async () => {
      outcome = await result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });

    await act(async () => {
      await expect(outcome.undo!()).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([...REFRESHED, ...REFRESHED]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("un «Deshacer» que falla por otra cosa (un 403) rechaza sin recargar", async () => {
    const forbidden = new ApiError("Esta deuda se cobró otro día", 403, "CLUB_ROLE_FORBIDDEN");
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1")] });
    debtsApi.undoPayMany.mockRejectedValue(forbidden);
    const { result, reloaded } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.pay>> = {};
    await act(async () => {
      outcome = await result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });
    await act(async () => {
      await expect(outcome.undo!()).rejects.toBe(forbidden);
    });
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("si el back no devuelve los datos del cobro que acaba de hacer, no ofrece «Deshacer» (y el cobro sigue hecho)", async () => {
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1", { paymentMethod: null })] });
    const { result, reloaded } = setup();
    let outcome: Awaited<ReturnType<typeof result.current.pay>> | undefined;
    await act(async () => {
      outcome = await result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });
    expect(outcome).toEqual({});
    expect(reloaded()).toEqual(REFRESHED);
  });
});

describe("useDebtPayment.undo (desde la ficha, con su confirmación)", () => {
  it("deshace una deuda con el cobro que se ve: lote de 1", async () => {
    debtsApi.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 600, debts: [] });
    const { result, reloaded } = setup();

    await act(() => result.current.undo([paid("d1", { paymentMethod: "CARD" })]));

    expect(debtsApi.undoPayMany).toHaveBeenCalledWith("c1", [{ debtId: "d1", expected: { method: "CARD", paidAt: PAID_AT } }]);
    expect(reloaded()).toEqual(REFRESHED);
  });

  it("un cobro sin fecha va con paidAt null (el back la pide siempre)", async () => {
    debtsApi.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 600, debts: [] });
    const { result } = setup();
    await act(() => result.current.undo([paid("d1", { paidAt: null })]));
    expect(debtsApi.undoPayMany).toHaveBeenCalledWith("c1", [{ debtId: "d1", expected: { method: "CASH", paidAt: null } }]);
  });

  it("una deuda sin cobro que comparar (abierta, o sin datos de cobro) no se deshace: se dice y no se llama", async () => {
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.undo([debt("d1")])).rejects.toThrow("ya no tiene los datos de su cobro");
      await expect(result.current.undo([paid("d1", { paymentMethod: null })])).rejects.toThrow("ya no tiene los datos de su cobro");
      // En un lote, una sola mala impide el lote entero
      await expect(result.current.undo([paid("d2"), debt("d3")])).rejects.toThrow("ya no tiene los datos de su cobro");
    });
    expect(debtsApi.undoPayMany).not.toHaveBeenCalled();
    expect(reloaded()).toEqual([]);
  });

  it("un 409 rechaza tal cual, sin recargar: quien tiene la confirmación lo atiende con onError", async () => {
    debtsApi.undoPayMany.mockRejectedValue(CHANGED);
    const { result, reloaded } = setup();
    await act(async () => {
      await expect(result.current.undo([paid("d1")])).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([]);
  });
});

describe("useDebtPayment.onConflict y onError", () => {
  it.each([CHANGED, NOT_OPEN])("%s: recarga y dice el mensaje del back", (conflict) => {
    const { result, reloaded } = setup();
    let handled = false;
    act(() => {
      handled = result.current.onConflict(conflict);
    });
    expect(handled).toBe(true);
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenCalledWith(conflict.message);
  });

  it("otro error no es un conflicto: ni recarga ni avisa, y devuelve false para que lo pinte quien lo recibe", () => {
    const { result, reloaded } = setup();
    let handled = true;
    act(() => {
      handled = result.current.onConflict(new ApiError("El día está cerrado", 400, "SOMETHING_ELSE"));
    });
    expect(handled).toBe(false);
    expect(reloaded()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("onError: un conflicto recarga y avisa; cualquier otro error, su mensaje, sin recargar", () => {
    const { result, reloaded } = setup();
    act(() => result.current.onError(CHANGED));
    expect(reloaded()).toEqual(REFRESHED);
    expect(toast.error).toHaveBeenLastCalledWith(CHANGED.message);

    act(() => result.current.onError(new ApiError("Esta deuda se cobró otro día", 403, "CLUB_ROLE_FORBIDDEN")));
    expect(toast.error).toHaveBeenLastCalledWith("Esta deuda se cobró otro día");
    expect(reloaded()).toEqual(REFRESHED);
  });
});

describe("useDebtPayment: doble toque = una petición", () => {
  /** Una respuesta que el test resuelve cuando quiere: la petición sigue «en marcha» mientras tanto. */
  function slow<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }

  it("dos cobros iguales seguidos: una sola petición y el mismo resultado; después, otro cobro ya es una petición nueva", async () => {
    const first = slow<{ paid: number; totalCents: number; debts: ClubDebt[] }>();
    debtsApi.pay.mockReturnValueOnce(first.promise);
    const { result } = setup();

    let a!: Promise<unknown>, b!: Promise<unknown>;
    act(() => {
      a = result.current.pay([debt("d1")], values({ totalCents: 600 }));
      b = result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });
    expect(debtsApi.pay).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve({ paid: 1, totalCents: 600, debts: [paid("d1")] }));
    expect(await a).toBe(await b);

    debtsApi.pay.mockResolvedValueOnce({ paid: 1, totalCents: 600, debts: [paid("d1")] });
    await act(async () => {
      await result.current.pay([debt("d1")], values({ totalCents: 600 }));
    });
    expect(debtsApi.pay).toHaveBeenCalledTimes(2);
  });

  it("dos cobros distintos a la vez (otro método, u otras deudas) no son un doble toque", async () => {
    debtsApi.pay.mockResolvedValue({ paid: 1, totalCents: 600, debts: [paid("d1")] });
    const { result } = setup();
    await act(async () => {
      await Promise.all([
        result.current.pay([debt("d1")], values({ totalCents: 600 })),
        result.current.pay([debt("d1")], values({ method: "CARD", totalCents: 600 })),
        result.current.pay([debt("d2")], values({ totalCents: 600 })),
      ]);
    });
    expect(debtsApi.pay).toHaveBeenCalledTimes(3);
  });

  it("deshacer dos veces seguidas: un solo lote; y tras un error, se puede volver a intentar", async () => {
    const first = slow<{ undone: number; totalCents: number; debts: ClubDebt[] }>();
    debtsApi.undoPayMany.mockReturnValueOnce(first.promise);
    const { result } = setup();
    let a!: Promise<void>, b!: Promise<void>;
    act(() => {
      a = result.current.undo([paid("d1")]);
      b = result.current.undo([paid("d1")]);
    });
    expect(debtsApi.undoPayMany).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve({ undone: 1, totalCents: 600, debts: [] }));
    await a;
    await b;

    debtsApi.undoPayMany.mockRejectedValueOnce(CHANGED).mockResolvedValueOnce({ undone: 1, totalCents: 600, debts: [] });
    await act(async () => {
      await expect(result.current.undo([paid("d1")])).rejects.toBe(CHANGED);
      await result.current.undo([paid("d1")]);
    });
    expect(debtsApi.undoPayMany).toHaveBeenCalledTimes(3);
  });
});
