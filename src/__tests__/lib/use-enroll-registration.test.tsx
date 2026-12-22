/**
 * Inscribir y cobrar son dos llamadas (R3 E2, contrato §E2): el alta y luego
 * `payPair`. Si falla la segunda, la inscripción queda hecha y se dice; un toque
 * repetido no repite nada; el estado de la respuesta del alta manda sobre el
 * aviso; un 409 de cobro en una inscripción cancelada abre el aviso.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const registrations = vi.hoisted(() => ({ enroll: vi.fn(), payPair: vi.fn(), transferPayment: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));

import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useEnrollRegistration } from "@/lib/use-enroll-registration";
import type { PaymentValues } from "@/components/admin/payment/use-payment-form";
import type { AdminEnrollTeamPayload, RegistrationStatus } from "@/types";
import { CANCELLED_PAYMENTS, PARTNER_ID, TITULAR_ID, registrationFor } from "../golden/registration-money-rows";

const TOURNAMENT = { id: "t1", schedule: [] };
const PAYLOAD: AdminEnrollTeamPayload = { categoryId: "cat-1", player1Id: TITULAR_ID, player2Id: PARTNER_ID, status: "PENDING" };
const BOTH_CASH: PaymentValues = {
  method: "CASH", totalCents: 3000,
  lines: [{ payerId: "titular", amountCents: 1500, edited: false }, { payerId: "partner", amountCents: 1500, edited: false }],
};
const TITULAR_ONLY: PaymentValues = { method: "CASH", totalCents: 1500, lines: [{ payerId: "titular", amountCents: 1500, edited: false }] };

function enrolled(status: RegistrationStatus = "PENDING", { solo = false, moved = false }: { solo?: boolean; moved?: boolean } = {}) {
  return { registration1: registrationFor({ status, paid: "none", solo }), registration2: null, status, movedToWaitlist: moved };
}

function setup(over: { kind?: "TOURNAMENT" | "RUEDA"; onEnrolled?: (id: string) => void; schedule?: unknown[] } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onDone = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const tournament = { ...TOURNAMENT, kind: over.kind ?? "TOURNAMENT", schedule: (over.schedule ?? []) as never } as never;
  const hook = renderHook(() => useEnrollRegistration({ tournament, onDone, onEnrolled: over.onEnrolled }), { wrapper });
  return { ...hook, onDone, invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("inscribir sin cobrar", () => {
  it("una sola llamada, sin cobro; avisa y cierra", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    const { result, onDone, invalidate } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD }); });

    expect(registrations.enroll).toHaveBeenCalledWith("t1", PAYLOAD);
    expect(registrations.payPair).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita correctamente.", undefined);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", "t1"] });
    // No entra dinero: la caja y su cierre no se tocan
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
  });

  it("en la lista de espera lo avisa como atención", async () => {
    registrations.enroll.mockResolvedValue(enrolled("WAITLIST", { moved: true }));
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD }); });
    expect(toast.warning).toHaveBeenCalledWith("La categoría está llena o tiene cola: la pareja va a la lista de espera.", undefined);
    expect(onDone).toHaveBeenCalled();
  });

  it("con jornadas, el aviso lleva «Disponibilidad →» a la inscripción nueva", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    const onEnrolled = vi.fn();
    const { result } = setup({ schedule: [{ day: 1 }], onEnrolled });
    await act(async () => { await result.current.submit({ payload: PAYLOAD }); });
    const options = vi.mocked(toast.success).mock.calls[0][1] as { action: { label: string; onClick: () => void } };
    expect(options.action.label).toBe("Disponibilidad →");
    options.action.onClick();
    expect(onEnrolled).toHaveBeenCalledWith("reg-1");
  });

  it("si el alta falla no hay nada hecho: el error se dice, no se cobra y no se cierra", async () => {
    registrations.enroll.mockRejectedValue(new Error("Esta pareja ya está inscrita"));
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });

    expect(result.current.enrollError).toBe("Esta pareja ya está inscrita");
    expect(result.current.failure).toBeNull();
    expect(registrations.payPair).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("inscribir y cobrar, en dos llamadas", () => {
  it("cobra a los dos con el estado y los ids de la respuesta del alta y avisa «Pareja inscrita. Cobrado y pareja confirmada»", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result, onDone, invalidate } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });

    expect(registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID,
    });
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita. Cobrado y pareja confirmada", undefined);
    expect(onDone).toHaveBeenCalledTimes(1);
    // Ha entrado dinero: la caja y el cierre de caja, cuyo esperado lo incluye
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
  });

  it("importes distintos van en la misma llamada (`partnerPaidAmountCents`)", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result } = setup();
    const values: PaymentValues = {
      ...BOTH_CASH, lines: [{ payerId: "titular", amountCents: 1500, edited: false }, { payerId: "partner", amountCents: 1000, edited: true }],
    };
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: values }); });
    expect(registrations.payPair).toHaveBeenCalledTimes(1);
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paidAmountCents: 1500, partnerPaidAmountCents: 1000 });
  });

  it("si la categoría estaba llena, el aviso usa el estado de la respuesta: «Cobrado. Sigue en la lista de espera»", async () => {
    registrations.enroll.mockResolvedValue(enrolled("WAITLIST", { moved: true }));
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: false, status: "WAITLIST" });
    const { result } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita. Cobrado. Sigue en la lista de espera", undefined);
  });

  it("un suelto de una rueda se cobra solo y el aviso no habla de «la pareja»", async () => {
    registrations.enroll.mockResolvedValue(enrolled("PENDING", { solo: true }));
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result } = setup({ kind: "RUEDA" });
    await act(async () => { await result.current.submit({ payload: { ...PAYLOAD, player2Id: undefined, noPartner: true }, collect: TITULAR_ONLY }); });

    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ players: ["titular"], titularId: TITULAR_ID });
    expect(registrations.payPair.mock.calls[0][1].partnerId).toBeUndefined();
    expect(toast.success).toHaveBeenCalledWith("Suelto inscrito. Cobrado y confirmado", undefined);
  });

  it("pedida «Confirmada» en un torneo que exige el pago: se inscribe por confirmar y el cobro la confirma", async () => {
    registrations.enroll
      .mockRejectedValueOnce(new ApiError("Hay que cobrar antes de confirmar", 409, "PAYMENT_REQUIRED_TO_CONFIRM"))
      .mockResolvedValueOnce(enrolled("PENDING"));
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result } = setup();
    await act(async () => { await result.current.submit({ payload: { ...PAYLOAD, status: "CONFIRMED" }, collect: BOTH_CASH }); });

    expect(registrations.enroll).toHaveBeenCalledTimes(2);
    expect(registrations.enroll.mock.calls[1][1]).toMatchObject({ status: "PENDING" });
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita. Cobrado y pareja confirmada", undefined);
  });

  it("sin cobro, ese mismo 409 no se esquiva: se dice", async () => {
    registrations.enroll.mockRejectedValue(new ApiError("Hay que cobrar antes de confirmar", 409, "PAYMENT_REQUIRED_TO_CONFIRM"));
    const { result } = setup();
    await act(async () => { await result.current.submit({ payload: { ...PAYLOAD, status: "CONFIRMED" } }); });
    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(result.current.enrollError).toBe("Hay que cobrar antes de confirmar");
  });
});

describe("si falla el cobro, la inscripción queda hecha", () => {
  it("dice el motivo, no cierra y no vuelve a inscribir al reintentar", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair.mockRejectedValueOnce(new Error("Network Error"));
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });

    expect(result.current.failure).toEqual({ message: "Network Error" });
    expect(result.current.enrollError).toBeNull();
    expect(onDone).not.toHaveBeenCalled();

    registrations.payPair.mockResolvedValueOnce({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    await act(async () => { await result.current.retryCollect(); });

    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(registrations.payPair).toHaveBeenCalledTimes(2);
    expect(result.current.failure).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("«ya están pagados» al reintentar es que sí salió: no se cobra otra vez, se avisa y se cierra", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockRejectedValueOnce(new ApiError("Los jugadores indicados ya están pagados", 400, "PAYMENT_PLAYER_REQUIRED"));
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });
    await act(async () => { await result.current.retryCollect(); });

    expect(toast.warning).toHaveBeenCalledWith("La inscripción ya constaba como cobrada: no se ha cobrado otra vez.");
    expect(result.current.failure).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("un 409 de cobro en una inscripción cancelada abre el aviso y deja el fallo a la vista", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair.mockRejectedValue(
      new ApiError("Bea Ruiz ya pagó en una inscripción cancelada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS }),
    );
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });

    expect(result.current.cancelledPrompt.pending?.registrationId).toBe("reg-1");
    expect(result.current.failure?.message).toContain("inscripción cancelada");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("traspasar el cobro de Bea deja por cobrar solo a Ana, sin `confirmNewPayment`, y cierra", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair
      .mockRejectedValueOnce(
        new ApiError("ya pagó", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS }),
      )
      .mockResolvedValue({ registrationId: "reg-1", confirmed: false, status: "PENDING" });
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });
    act(() => { result.current.cancelledPrompt.pending!.onTransferred(["partner"]); });

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(registrations.payPair).toHaveBeenCalledTimes(2);
    expect(registrations.payPair).toHaveBeenLastCalledWith("reg-1", {
      players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID,
    });
    expect(result.current.failure).toBeNull();
  });

  it("«Cobrar igualmente» repite el cobro con `confirmNewPayment`", async () => {
    registrations.enroll.mockResolvedValue(enrolled());
    registrations.payPair
      .mockRejectedValueOnce(
        new ApiError("ya pagó", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS }),
      )
      .mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result, onDone } = setup();
    await act(async () => { await result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH }); });
    act(() => { result.current.cancelledPrompt.pending!.onChargeAnyway([]); });

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(registrations.payPair.mock.calls[1][1]).toMatchObject({ players: ["titular", "partner"], confirmNewPayment: true });
  });
});

describe("un segundo toque no repite nada", () => {
  it("dos «Inscribir» seguidos hacen un alta y un cobro", async () => {
    let release!: () => void;
    registrations.enroll.mockImplementation(() => new Promise((resolve) => { release = () => resolve(enrolled()); }));
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const { result } = setup();

    let first!: Promise<void>;
    act(() => {
      first = result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH });
      void result.current.submit({ payload: PAYLOAD, collect: BOTH_CASH });
    });
    await act(async () => { release(); await first; });

    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(registrations.payPair).toHaveBeenCalledTimes(1);
  });
});
