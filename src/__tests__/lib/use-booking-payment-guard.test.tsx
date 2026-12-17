/**
 * Guarda de cobro (R2a, E1b) en los hooks comunes: cobrar con el «Deshacer»
 * del aviso (`collectWithUndo` y `payWithUndo`, para la ventana de cobro de A)
 * y con el precio que se ve, deshacer desde la ficha siempre con la reserva
 * que se veía, deshacer una parte cobrada con su guarda (`undoPayment`) y una
 * a deber o invitada con su estado (`undo`), y el 409 de cada uno; y el bono
 * desde la ventana de cobro de A (`payWithVoucherInForm`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const markPaid = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: { bookings: { markPaid } },
}));
const parts = vi.hoisted(() => ({ view: vi.fn(), pay: vi.fn(), undo: vi.fn(), undoPayments: vi.fn() }));
vi.mock("@/lib/services/booking-parts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-parts")>()),
  bookingPartsService: parts,
}));
const vouchers = vi.hoisted(() => ({ booking: { use: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));

import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { BookingPart, BookingPartsView } from "@/lib/services/booking-parts";
import { useBookingParts } from "@/lib/use-booking-parts";
import { useBookingPayment } from "@/lib/use-booking-payment";

const PAID_AT = "2026-10-28T09:30:00.000Z";
const PARTS_KEY = ["booking-parts", "c1", "b1"];
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa la reserva", 409, "PAYMENT_CHANGED");
const LOCKED = new ApiError("Alguna parte ya no está pendiente: no se ha cobrado ninguna", 409, "BOOKING_PARTS_LOCKED");
/** Lo que devuelve el back al cobrarla entera por Bizum a Marta. */
const PAID_BOOKING = {
  id: "b1", paymentMethod: "BIZUM", paidAt: PAID_AT, paidAmountCents: 2000, priceCents: 2000, bizumPartnerId: "s1",
};

const part = (n: number, patch: Partial<BookingPart> = {}): BookingPart => ({
  id: `p${n}`, position: n, kind: "NORMAL", partPriceId: null, partPriceName: null, priceCents: 500, reason: null,
  status: "PENDING", clubCustomerId: null, customerName: null, label: null, isStudent: false, isMember: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null,
  refundedAt: null, refundAmountCents: null, debtId: null, debtStatus: null, ...patch,
});
const paid = (n: number) => part(n, { status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT });
const view = (list: BookingPart[]): BookingPartsView => ({
  bookingId: "b1", priceCents: 2000, courtType: "DOUBLES", defaultCount: 4, status: "CONFIRMED", startsAt: PAID_AT,
  parts: list,
  totals: { partsCents: 2000, discountCents: 0, collectedCents: 0, pendingCents: 2000, debtCents: 0, invitedCents: 0, adjustmentCents: 0 },
  priceOptions: [], member: { discountPercent: 0, offered: false },
});

const onChanged = vi.fn();

function setup<T>(hook: () => T) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const rendered = renderHook(hook, {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  return {
    ...rendered,
    qc,
    reloaded: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useBookingPayment: la reserva entera", () => {
  const usePayment = () => useBookingPayment({ clubId: "c1", bookingId: "b1", onChanged });

  it("collectWithUndo cobra solo si sigue sin cobrar, recarga sin su aviso «Cobrado» y da el «Deshacer» de ese cobro", async () => {
    markPaid.mockResolvedValueOnce(PAID_BOOKING).mockResolvedValueOnce({ ...PAID_BOOKING, paymentMethod: "PENDING" });
    const { result, reloaded } = setup(usePayment);

    let outcome: { undo: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.collectWithUndo({ method: "BIZUM", priceCents: 2000, bizumPartnerId: "s1" });
    });
    // Solo si sigue sin cobrar y al precio que se ve
    expect(markPaid).toHaveBeenCalledWith("b1", {
      method: "BIZUM", bizumPartnerId: "s1", expected: { method: "PENDING", amountCents: 2000 },
    });
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();

    // El «Deshacer»: ese cobro (método, importe, fecha y receptor) y no otro
    await act(() => outcome!.undo());
    expect(markPaid).toHaveBeenLastCalledWith("b1", {
      method: "PENDING",
      expected: { method: "BIZUM", amountCents: 2000, paidAt: PAID_AT, bizumPartnerId: "s1" },
    });
    expect(reloaded()).toEqual([PARTS_KEY, PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(2);
    // «Cobro deshecho» lo dice el aviso (toast.undo), no el hook
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el «Deshacer» de un cobro que otro aparato ya ha tocado: 409, recarga y rechaza con el mensaje del back", async () => {
    markPaid.mockResolvedValueOnce(PAID_BOOKING).mockRejectedValueOnce(CHANGED);
    const { result, reloaded } = setup(usePayment);
    let outcome: { undo: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.collectWithUndo({ method: "BIZUM", priceCents: 2000, bizumPartnerId: "s1" });
    });

    await act(async () => {
      await expect(outcome!.undo()).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([PARTS_KEY, PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(2);
    // El error lo enseña toast.undo con «Abrir la reserva»
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("collectWithUndo con un 409 (ya cobrada en otro aparato): recarga, avisa con el mensaje del back y rechaza", async () => {
    markPaid.mockRejectedValueOnce(CHANGED);
    const { result, reloaded } = setup(usePayment);
    await act(async () => {
      await expect(result.current.collectWithUndo({ method: "CASH", priceCents: 2000 })).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(CHANGED.message);
  });

  it("collectWithUndo con otro error: rechaza sin recargar ni avisar (lo enseña la ventana de cobro)", async () => {
    const error = new ApiError("El día está cerrado", 400, "SOMETHING_ELSE");
    markPaid.mockRejectedValueOnce(error);
    const { result, reloaded } = setup(usePayment);
    await act(async () => {
      await expect(result.current.collectWithUndo({ method: "CASH", priceCents: 2000 })).rejects.toBe(error);
    });
    expect(reloaded()).toEqual([]);
    expect(onChanged).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("cobrar manda el precio que se ve, también con otro importe: otro precio entretanto da 409, no otra cifra", async () => {
    markPaid.mockResolvedValue(PAID_BOOKING);
    const { result } = setup(usePayment);
    await act(async () => {
      await result.current.collectWithUndo({ method: "CARD", priceCents: 2000, amountCents: 1500 });
    });
    expect(markPaid).toHaveBeenLastCalledWith("b1", {
      method: "CARD", amountCents: 1500, expected: { method: "PENDING", amountCents: 2000 },
    });
  });

  it("undo de la ficha, siempre con la reserva que se veía: con su cobro", async () => {
    markPaid.mockResolvedValue({ ...PAID_BOOKING, paymentMethod: "PENDING" });
    const { result } = setup(usePayment);

    act(() => result.current.undo.mutate({ paymentMethod: "CASH", paidAt: PAID_AT, paidAmountCents: 1800, priceCents: 2000 }));
    await waitFor(() =>
      expect(markPaid).toHaveBeenLastCalledWith("b1", {
        method: "PENDING", expected: { method: "CASH", amountCents: 1800, paidAt: PAID_AT },
      }),
    );
  });

  it("undo de una reserva sin los datos de su cobro (borrados a los 6 años): no se manda nada y lo dice", async () => {
    const { result } = setup(usePayment);
    act(() => result.current.undo.mutate({ paymentMethod: null, paidAt: null, paidAmountCents: null, priceCents: 2000 }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta reserva ya no tiene los datos de su cobro: no se puede deshacer."),
    );
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("undo de la ficha con un 409: recarga la reserva y su hoja y enseña el mensaje del back", async () => {
    markPaid.mockRejectedValueOnce(CHANGED);
    const { result, reloaded } = setup(usePayment);
    act(() => result.current.undo.mutate({ paymentMethod: "CASH", paidAt: PAID_AT, paidAmountCents: 1800, priceCents: 2000 }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("payWithVoucherInForm paga con el bono y recarga los bonos del club, sin aviso ni «Deshacer»", async () => {
    vouchers.booking.use.mockResolvedValueOnce({ id: "b1" });
    const { result, reloaded } = setup(usePayment);
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.payWithVoucherInForm("v1");
    });
    expect(vouchers.booking.use).toHaveBeenCalledWith("c1", "b1", "v1");
    expect(outcome).toEqual({});
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(reloaded()).toEqual([["club-vouchers", "c1"]]);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("payWithVoucherInForm con un error: rechaza sin recargar ni avisar (lo enseña la ventana de cobro)", async () => {
    const error = new ApiError("La reserva ya está pagada: quítale el pago antes", 409, "CLUB_VOUCHER_NOT_PAYABLE");
    vouchers.booking.use.mockRejectedValueOnce(error);
    const { result, reloaded } = setup(usePayment);
    await act(async () => {
      await expect(result.current.payWithVoucherInForm("v1")).rejects.toBe(error);
    });
    expect(onChanged).not.toHaveBeenCalled();
    expect(reloaded()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("useBookingParts: las partes", () => {
  const useParts = () => useBookingParts("c1", "b1", onChanged);

  async function loaded(list: BookingPart[]) {
    parts.view.mockResolvedValue(view(list));
    const rendered = setup(useParts);
    await waitFor(() => expect(rendered.result.current.view.data).toBeDefined());
    return rendered;
  }

  it("payWithUndo cobra las pendientes que se ven, guarda la hoja y da el «Deshacer» de esas partes", async () => {
    const afterPay = view([paid(1), paid(2), paid(3), part(4, { status: "DEBT" })]);
    const afterUndo = view([paid(1), part(2), part(3), part(4, { status: "DEBT" })]);
    const { result, qc } = await loaded([paid(1), part(2), part(3), part(4, { status: "DEBT" })]);
    parts.pay.mockResolvedValueOnce(afterPay);
    parts.undoPayments.mockResolvedValueOnce(afterUndo);

    let outcome: { undo?: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.payWithUndo({ method: "CASH" });
    });
    expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2", "p3"], method: "CASH" });
    expect(qc.getQueryData(PARTS_KEY)).toEqual(afterPay);
    expect(onChanged).toHaveBeenCalledTimes(1);

    await act(() => outcome!.undo!());
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
      { partId: "p2", expected: { method: "CASH", amountCents: 500, paidAt: PAID_AT } },
      { partId: "p3", expected: { method: "CASH", amountCents: 500, paidAt: PAID_AT } },
    ]);
    expect(qc.getQueryData(PARTS_KEY)).toEqual(afterUndo);
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("payWithUndo con las partes que elige la ventana manda esas", async () => {
    const { result } = await loaded([part(1), part(2)]);
    parts.pay.mockResolvedValueOnce(view([part(1), paid(2)]));
    await act(async () => {
      await result.current.payWithUndo({ partIds: ["p2"], method: "BIZUM", bizumPartnerId: null });
    });
    expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2"], method: "BIZUM", bizumPartnerId: null });
  });

  it("si el back no deja la parte cobrada, no hay «Deshacer»", async () => {
    const { result } = await loaded([part(1)]);
    parts.pay.mockResolvedValueOnce(view([part(1, { status: "DEBT" })]));
    let outcome: { undo?: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.payWithUndo({ method: "CASH" });
    });
    expect(outcome).toEqual({});
  });

  it("una parte cobrada sin fecha se deshace con `paidAt: null`", async () => {
    const { result } = await loaded([part(1)]);
    parts.pay.mockResolvedValueOnce(view([part(1, { status: "PAID", paymentMethod: "CARD", paidAt: null })]));
    parts.undoPayments.mockResolvedValueOnce(view([part(1)]));
    let outcome: { undo?: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.payWithUndo({ method: "CARD" });
    });
    await act(() => outcome!.undo!());
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
      { partId: "p1", expected: { method: "CARD", amountCents: 500, paidAt: null } },
    ]);
  });

  it("payWithUndo con un 409 de la guarda: recarga la hoja y la reserva, avisa con el mensaje del back y rechaza", async () => {
    const { result, reloaded } = await loaded([part(1), part(2)]);
    parts.pay.mockRejectedValueOnce(LOCKED);
    await act(async () => {
      await expect(result.current.payWithUndo({ method: "CASH" })).rejects.toBe(LOCKED);
    });
    expect(toast.error).toHaveBeenCalledWith(LOCKED.message);
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("payWithUndo con otro error: rechaza sin avisar (lo enseña la ventana de cobro)", async () => {
    const error = new ApiError("El módulo Cuentas no está activado", 403, "ACCOUNTS_DISABLED");
    const { result, reloaded } = await loaded([part(1)]);
    parts.pay.mockRejectedValueOnce(error);
    await act(async () => {
      await expect(result.current.payWithUndo({ method: "CASH" })).rejects.toBe(error);
    });
    expect(toast.error).not.toHaveBeenCalled();
    expect(reloaded()).toEqual([]);
  });

  it("undoPayment deshace el cobro de la parte tal como se ve (método, precio y fecha) y guarda la hoja", async () => {
    const after = view([part(1)]);
    const { result, qc } = await loaded([paid(1)]);
    parts.undoPayments.mockResolvedValueOnce(after);
    act(() => result.current.undoPayment(paid(1)));
    await waitFor(() => expect(qc.getQueryData(PARTS_KEY)).toEqual(after));
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
      { partId: "p1", expected: { method: "CASH", amountCents: 500, paidAt: PAID_AT } },
    ]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("undoPayment con un 409 (otro aparato ya la ha tocado): recarga la hoja y la reserva y enseña el mensaje del back", async () => {
    const { result, reloaded } = await loaded([paid(1)]);
    parts.undoPayments.mockRejectedValueOnce(CHANGED);
    act(() => result.current.undoPayment(paid(1)));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("undo de una parte a deber o invitada manda el estado que se ve, y guarda la hoja que devuelve", async () => {
    const after = view([part(1), part(2)]);
    const { result, qc } = await loaded([part(1, { status: "DEBT" }), part(2, { status: "INVITED" })]);
    parts.undo.mockResolvedValue(after);

    act(() => result.current.undo(part(1, { status: "DEBT" })));
    await waitFor(() => expect(qc.getQueryData(PARTS_KEY)).toEqual(after));
    expect(parts.undo).toHaveBeenLastCalledWith("c1", "b1", "p1", { status: "DEBT" });

    act(() => result.current.undo(part(2, { status: "INVITED" })));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledTimes(2));
    expect(parts.undo).toHaveBeenLastCalledWith("c1", "b1", "p2", { status: "INVITED" });
  });

  it("undo de una parte cobrada manda, con el estado, el método y la fecha del cobro que se ve (`null` si no consta)", async () => {
    const after = view([part(1), part(2)]);
    const { result } = await loaded([paid(1), paid(2)]);
    parts.undo.mockResolvedValue(after);

    act(() => result.current.undo(paid(1)));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledTimes(1));
    expect(parts.undo).toHaveBeenLastCalledWith("c1", "b1", "p1", { status: "PAID", method: "CASH", paidAt: PAID_AT });

    act(() => result.current.undo({ ...paid(2), paymentMethod: "BIZUM", paidAt: null }));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledTimes(2));
    expect(parts.undo).toHaveBeenLastCalledWith("c1", "b1", "p2", { status: "PAID", method: "BIZUM", paidAt: null });
  });

  it("undo de una parte cobrada sin método (datos borrados a los 6 años): no se manda nada y lo dice", async () => {
    const old = part(1, { status: "PAID", paymentMethod: null, paidAt: null });
    const { result } = await loaded([old]);
    act(() => result.current.undo(old));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta parte ya no tiene los datos de su cobro: no se puede deshacer."),
    );
    expect(parts.undo).not.toHaveBeenCalled();
  });

  it("undo de una parte con un 409 (otro aparato ya la ha deshecho): recarga la hoja y la reserva y enseña el mensaje del back", async () => {
    const { result, reloaded } = await loaded([part(1, { status: "DEBT" })]);
    parts.undo.mockRejectedValueOnce(CHANGED);
    act(() => result.current.undo(part(1, { status: "DEBT" })));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("undo de una parte ya sin cobrar: no se manda nada y lo dice", async () => {
    const { result } = await loaded([part(1)]);
    act(() => result.current.undo(part(1)));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La parte ya está sin cobrar: no hay nada que deshacer."));
    expect(parts.undo).not.toHaveBeenCalled();
  });

  it("undoPayment de una parte sin los datos de su cobro (borrados a los 6 años): no se manda nada y lo dice", async () => {
    const old = part(1, { status: "PAID", paymentMethod: null, paidAt: null });
    const { result } = await loaded([old]);
    act(() => result.current.undoPayment(old));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta parte ya no tiene los datos de su cobro: no se puede deshacer."),
    );
    expect(parts.undoPayments).not.toHaveBeenCalled();
  });

  it("el «Deshacer» de partes que otro aparato ya ha tocado: 409, recarga y rechaza con el mensaje del back", async () => {
    const { result, reloaded } = await loaded([part(1)]);
    parts.pay.mockResolvedValueOnce(view([paid(1)]));
    parts.undoPayments.mockRejectedValueOnce(CHANGED);
    let outcome: { undo?: () => Promise<void> } | undefined;
    await act(async () => {
      outcome = await result.current.payWithUndo({ method: "CASH" });
    });

    await act(async () => {
      await expect(outcome!.undo!()).rejects.toBe(CHANGED);
    });
    expect(reloaded()).toEqual([PARTS_KEY]);
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
