/**
 * El aviso de «ya pagó en una inscripción cancelada» en A (R3 E2): enseña cada
 * cobro (con «cancelada», no «anulada»), traspasa uno a uno o cobra igualmente, y
 * un traspaso que falla se dice sin perder los demás.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ transferPayment: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));

import { CancelledPaymentPrompt } from "@/components/admin/inscripciones-a/cancelled-payment-prompt";
import type { CancelledPaymentPromptState } from "@/lib/use-cancelled-payment-prompt";
import type { CancelledPayment } from "@/lib/utils/cancelled-payment";
import { CANCELLED_PAYMENTS } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

function state(payments: CancelledPayment[] = CANCELLED_PAYMENTS as CancelledPayment[]): CancelledPaymentPromptState {
  return { registrationId: "reg-1", payments, onTransferred: vi.fn(), onChargeAnyway: vi.fn() };
}

function show(prompt: CancelledPaymentPromptState | null) {
  const onClose = vi.fn();
  const view = renderA(<CancelledPaymentPrompt prompt={prompt} timeZone="Europe/Madrid" onClose={onClose} />);
  return { ...view, onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  registrations.transferPayment.mockResolvedValue({});
});

describe("CancelledPaymentPrompt", () => {
  it("cerrado no pinta nada", () => {
    show(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("enseña el cobro con «cancelada» donde el de hoy decía «anulada»", async () => {
    show(state());
    const dialog = await screen.findByRole("dialog", { name: "Cobro en una inscripción cancelada" });
    expect(dialog).toHaveTextContent("Bea Ruiz ya pagó 15,00 € el 16/12/2026 en una inscripción cancelada (Femenina 3.ª)");
    expect(dialog.textContent).not.toMatch(/anulada/i);
  });

  it("«Traspasar ese cobro aquí» lo mueve a esta inscripción, cierra y sigue con lo que quedaba", async () => {
    const prompt = state();
    const { user, onClose, invalidate } = show(prompt);
    await user.click(await screen.findByRole("button", { name: "Traspasar ese cobro aquí" }));

    await waitFor(() => expect(prompt.onTransferred).toHaveBeenCalledWith(["partner"]));
    expect(registrations.transferPayment).toHaveBeenCalledWith("reg-1", { fromRegistrationId: "reg-old", player: "partner", playerId: "u-bea" });
    expect(onClose).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations"] });
    expect(prompt.onChargeAnyway).not.toHaveBeenCalled();
  });

  it("«Cobrar igualmente» cierra y repite el cobro como uno nuevo, sin traspasar nada", async () => {
    const prompt = state();
    const { user, onClose } = show(prompt);
    await user.click(await screen.findByRole("button", { name: "Cobrar igualmente" }));

    expect(prompt.onChargeAnyway).toHaveBeenCalledWith([]);
    expect(registrations.transferPayment).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("si el traspaso falla se dice en el aviso, que sigue abierto y no continúa el cobro", async () => {
    registrations.transferPayment.mockRejectedValue(new Error("No se puede traspasar"));
    const prompt = state();
    const { user, onClose } = show(prompt);
    await user.click(await screen.findByRole("button", { name: "Traspasar ese cobro aquí" }));

    expect(await screen.findByText("No se puede traspasar")).toBeInTheDocument();
    expect(prompt.onTransferred).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("dos cobros de lados distintos se traspasan juntos; un segundo cobro del mismo lado se queda donde está", async () => {
    const titular: CancelledPayment = { ...CANCELLED_PAYMENTS[0], player: "titular", playerId: "u-ana", playerName: "Ana López", fromRegistrationId: "reg-old-2" } as CancelledPayment;
    const again: CancelledPayment = { ...CANCELLED_PAYMENTS[0], fromRegistrationId: "reg-old-3", categoryLabel: "Femenina 4.ª" } as CancelledPayment;
    const prompt = state([...(CANCELLED_PAYMENTS as CancelledPayment[]), titular, again]);
    const { user } = show(prompt);

    expect(await screen.findByRole("dialog", { name: "Cobros en inscripciones canceladas" })).toBeInTheDocument();
    expect(screen.getByText("Hay otro cobro de Bea Ruiz en otra inscripción cancelada (Femenina 4.ª): se queda allí.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Traspasar esos cobros aquí" }));

    await waitFor(() => expect(prompt.onTransferred).toHaveBeenCalledWith(["partner", "titular"]));
    expect(registrations.transferPayment).toHaveBeenCalledTimes(2);
  });
});
