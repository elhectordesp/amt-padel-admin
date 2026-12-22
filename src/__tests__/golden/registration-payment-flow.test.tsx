/**
 * Dorados del final de «Cobrar pareja» (R3, E1): el aviso de cada resultado y
 * qué hace el panel con cada error del back. Las filas están en
 * `registration-money-rows.ts`: se comprueban contra la lógica común y, de
 * punta a punta, contra `useRegistrationPayment` (lo que usará la ventana de A).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/services/admin", () => ({
  adminService: { registrations: { payPair: vi.fn(), transferPayment: vi.fn() } },
  registrationsQK: { list: (tournamentId: string) => ["registrations", tournamentId] },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));

import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import { ApiError } from "@/lib/api";
import { adminService } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useRegistrationPayment } from "@/lib/use-registration-payment";
import { paidNotice, registrationPaymentErrorKind, transferredNotice } from "@/lib/utils/registration-payment";
import {
  ERROR_ROWS, NOTICE_ROWS, PARTNER_ID, REGISTRATION_ID, TOURNAMENT_ID, TRANSFER_NOTICE_ROWS, registrationFor,
} from "./registration-money-rows";

describe("el aviso al terminar de cobrar", () => {
  it.each(NOTICE_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(paidNotice({ single: false, ...row.paid })).toEqual(row.notice);
  });

  it.each(TRANSFER_NOTICE_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(transferredNotice(row.status)).toEqual(row.notice);
  });
});

describe("qué hace el panel con cada error del back", () => {
  it.each(ERROR_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(registrationPaymentErrorKind(row.error())).toBe(row.kind);
  });
});

describe("useRegistrationPayment: el final de punta a punta", () => {
  const HREF = "/torneos/t1";
  const invalidate = vi.fn();

  function setup(registration: ReturnType<typeof registrationFor>, perPlayer = false) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.invalidateQueries = invalidate;
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return renderHook(() => useRegistrationPayment({ registration, tournamentId: TOURNAMENT_ID, perPlayer, href: HREF }), { wrapper });
  }

  const BOTH_CASH: PaymentValues = {
    method: "CASH", totalCents: 3000,
    lines: [{ payerId: "titular", amountCents: 1500, edited: false }, { payerId: "partner", amountCents: 1500, edited: false }],
  };
  const TITULAR_CASH: PaymentValues = {
    method: "CASH", totalCents: 1500, lines: [{ payerId: "titular", amountCents: 1500, edited: false }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(NOTICE_ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: row.paid.confirmed, status: row.paid.status });
    const { result } = setup(registrationFor({ status: row.paid.status, paid: "none", solo: row.paid.single }), row.paid.single);

    await act(async () => { await result.current.onSubmit(row.paid.single ? TITULAR_CASH : BOTH_CASH); });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
    // Sin «Deshacer»: el cobro de una inscripción se corrige desde su fila (D3)
    expect(toast.undo).not.toHaveBeenCalled();
    expect(row.notice.tone === "warning" ? toast.warning : toast.success).toHaveBeenCalledWith(row.notice.message);
  });

  it("cobrar refresca también la caja y el cierre de caja, cuyo esperado incluye el cobro (con un error no se tocan: el recuento de abajo)", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: true, status: "CONFIRMED" });
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    await act(async () => { await result.current.onSubmit(BOTH_CASH); });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
  });

  it.each(ERROR_ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    const error = row.error();
    vi.mocked(adminService.registrations.payPair).mockRejectedValue(error);
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    if (row.inDialog.outcome === "rejects") {
      await act(async () => { await expect(result.current.onSubmit(BOTH_CASH)).rejects.toBe(error); });
      expect(result.current.cancelledPrompt.pending).toBeNull();
    } else {
      // El aviso de la cancelada: la ventana termina sin error y se abre el aviso
      await act(async () => { await result.current.onSubmit(BOTH_CASH); });
      expect(result.current.cancelledPrompt.pending?.registrationId).toBe(REGISTRATION_ID);
    }
    expect(invalidate).toHaveBeenCalledTimes(row.inDialog.reloads ? 1 : 0);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it.each(ERROR_ROWS.map((row) => [row.name, row] as const))("%s: `onSubmitError` solo lo atiende si ya no vale lo que se veía", (_name, row) => {
    const error = row.error();
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    const handled = result.current.onSubmitError(error);

    // Ya pagados o cambió entretanto: se dice con el mensaje del back y la ventana no lo pinta; el resto, la ventana lo enseña
    expect(handled).toBe(row.kind === "alreadyPaid" || row.kind === "changedMeanwhile");
    if (handled) expect(toast.error).toHaveBeenCalledWith(error.message);
    else expect(toast.error).not.toHaveBeenCalled();
  });

  it("sin mensaje del back, `onSubmitError` dice qué pasó con las palabras del panel", () => {
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    expect(result.current.onSubmitError(new ApiError("", 400, "PAYMENT_PLAYER_REQUIRED"))).toBe(true);
    expect(toast.error).toHaveBeenLastCalledWith("Ya estaban pagados: no se ha cobrado otra vez.");
    expect(result.current.onSubmitError(new ApiError("", 409, "REGISTRATION_NOT_FOUND"))).toBe(true);
    expect(toast.error).toHaveBeenLastCalledWith("La inscripción ha cambiado. Vuelve a abrirla.");
  });

  it("traspasar el cobro de Bea deja por cobrar solo a Ana, sin `confirmNewPayment`", async () => {
    const cancelled = ERROR_ROWS.find((row) => row.kind === "cancelledPayment")!;
    vi.mocked(adminService.registrations.payPair)
      .mockRejectedValueOnce(cancelled.error())
      .mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: false, status: "PENDING" });
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));
    await act(async () => { await result.current.onSubmit(BOTH_CASH); });

    act(() => { result.current.cancelledPrompt.pending!.onTransferred(["partner"]); });

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledTimes(2));
    expect(adminService.registrations.payPair).toHaveBeenLastCalledWith(REGISTRATION_ID, {
      players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: "u-ana", partnerId: PARTNER_ID,
    });
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
  });

  it("«Cobrar igualmente» repite la misma llamada con `confirmNewPayment`", async () => {
    const cancelled = ERROR_ROWS.find((row) => row.kind === "cancelledPayment")!;
    vi.mocked(adminService.registrations.payPair)
      .mockRejectedValueOnce(cancelled.error())
      .mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: true, status: "CONFIRMED" });
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));
    await act(async () => { await result.current.onSubmit(BOTH_CASH); });

    act(() => { result.current.cancelledPrompt.pending!.onChargeAnyway([]); });

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledTimes(2));
    expect(adminService.registrations.payPair).toHaveBeenLastCalledWith(REGISTRATION_ID, {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: "u-ana", partnerId: PARTNER_ID,
      confirmNewPayment: true,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado y pareja confirmada"));
  });

  it("si se traspasan los cobros de todos, no se cobra nada más y se avisa de que sigue pendiente", async () => {
    const cancelled = ERROR_ROWS.find((row) => row.kind === "cancelledPayment")!;
    vi.mocked(adminService.registrations.payPair).mockRejectedValueOnce(cancelled.error());
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));
    await act(async () => { await result.current.onSubmit(BOTH_CASH); });

    act(() => { result.current.cancelledPrompt.pending!.onTransferred(["titular", "partner"]); });

    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("Cobro traspasado. La inscripción sigue pendiente: confírmala desde su estado"));
    expect(adminService.registrations.payPair).toHaveBeenCalledTimes(1);
  });

  it("un fallo al cobrar lo que queda, con la ventana ya cerrada, se dice con un aviso de error", async () => {
    const cancelled = ERROR_ROWS.find((row) => row.kind === "cancelledPayment")!;
    vi.mocked(adminService.registrations.payPair)
      .mockRejectedValueOnce(cancelled.error())
      .mockRejectedValueOnce(new Error("Network Error"));
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));
    await act(async () => { await result.current.onSubmit(BOTH_CASH); });

    act(() => { result.current.cancelledPrompt.pending!.onChargeAnyway([]); });

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Network Error"));
  });

  it("«Queda a deber» y «Bono» no son de una inscripción: la ventana no los admite", async () => {
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));
    await act(async () => {
      await expect(result.current.onSubmit({ ...BOTH_CASH, method: "DEBT" })).rejects.toThrow("Este cobro no admite ese método");
      await expect(result.current.onSubmit({ ...BOTH_CASH, method: "VOUCHER", voucherId: "v1" })).rejects.toThrow("Este cobro no admite ese método");
    });
    expect(adminService.registrations.payPair).not.toHaveBeenCalled();
  });

  it("el móvil del Bizum que se elige vale para todos los que se cobran", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: true, status: "CONFIRMED" });
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    await act(async () => { await result.current.onSubmit({ ...BOTH_CASH, method: "BIZUM", receiverId: "s1" }); });

    expect(adminService.registrations.payPair).toHaveBeenCalledWith(REGISTRATION_ID, {
      players: ["titular", "partner"], paymentMethod: "BIZUM", bizumPartnerId: "s1", partnerBizumPartnerId: "s1",
      paidAmountCents: 1500, titularId: "u-ana", partnerId: PARTNER_ID,
    });
  });

  it("con importes distintos a los dos, una sola llamada con los dos importes", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: REGISTRATION_ID, confirmed: true, status: "CONFIRMED" });
    const { result } = setup(registrationFor({ status: "PENDING", paid: "none" }));

    await act(async () => {
      await result.current.onSubmit({
        method: "CASH", totalCents: 2500,
        lines: [{ payerId: "titular", amountCents: 1500, edited: false }, { payerId: "partner", amountCents: 1000, edited: true }],
      });
    });

    expect(adminService.registrations.payPair).toHaveBeenCalledTimes(1);
    expect(adminService.registrations.payPair).toHaveBeenCalledWith(REGISTRATION_ID, {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, partnerPaidAmountCents: 1000,
      titularId: "u-ana", partnerId: PARTNER_ID,
    });
  });
});
