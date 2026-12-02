/**
 * «Pendiente de cobro» de la caja ante un jugador que ya pagó en una inscripción
 * anulada del torneo (409 PAYMENT_IN_CANCELLED_REGISTRATION): «Cobrar igualmente»
 * no repite el cobro de un lado que ya se traspasó (reescribiría el cobro
 * traspasado con el método, el importe y la nota de hoy).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: ["OWNER"], can: () => true }) }));
const cashMock = vi.hoisted(() => ({ day: vi.fn(), debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cashMock,
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("@/lib/services/bookings", () => ({ bookingsService: { bookings: { markPaid: vi.fn() } } }));
vi.mock("@/lib/services/admin", () => ({
  adminService: { registrations: { updatePayment: vi.fn(), transferPayment: vi.fn() } },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { CajaDebts } from "@/components/admin/caja-debts";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "sonner";

const ANA_OLD = {
  player: "titular", playerId: "u-ana", playerName: "Ana López",
  fromRegistrationId: "reg-old-ana", fromCategoryId: "cat-0", categoryLabel: "Femenina 3.ª",
  amountCents: 1500, paidAt: "2026-11-28T10:00:00.000Z", method: "CASH",
};
const BEA_OLD = {
  player: "partner", playerId: "u-bea", playerName: "Bea Ruiz",
  fromRegistrationId: "reg-old-bea", fromCategoryId: "cat-0", categoryLabel: "Femenina 3.ª",
  amountCents: 1200, paidAt: "2026-11-29T10:00:00.000Z", method: "BIZUM",
};

const updatePayment = () => vi.mocked(adminService.registrations.updatePayment);
const transferPayment = () => vi.mocked(adminService.registrations.transferPayment);

/** Abre «Cobrar» del jugador titular de la inscripción pendiente y lo intenta cobrar en efectivo. */
async function chargeAna(...payments: Record<string, unknown>[]) {
  updatePayment().mockRejectedValueOnce(
    new ApiError("Ya pagó en una inscripción anulada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: payments }),
  );
  cashMock.debts.mockResolvedValue({
    people: [{
      key: "user:u-ana", name: "Ana López", userId: "u-ana", customerId: null, totalCents: 1500,
      items: [{
        source: "REGISTRATION", refId: "reg-1", slot: "titular", playerId: "u-ana", concept: "Torneo Navidad · Femenina 4.ª",
        date: "2026-12-10T10:00:00.000Z", amountCents: 1500,
      }],
    }],
    totalCents: 1500,
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <CajaDebts clubId="c1" timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Cobrar/ }));
  const collect = within(await screen.findByRole("dialog", { name: "Cobrar" }));
  fireEvent.click(collect.getByRole("button", { name: "Efectivo" }));
  fireEvent.click(collect.getByRole("button", { name: /Cobrar$/ }));
  return within(await screen.findByRole("dialog", { name: /Cobros? en (una inscripción|inscripciones) anuladas?/ }));
}

describe("caja: «Pendiente de cobro» con un cobro en una inscripción anulada", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(adminService.registrations.transferPayment).mockResolvedValue({});
  });

  it("«Cobrar igualmente» repite el cobro con confirmNewPayment: true si no se traspasó nada", async () => {
    const d = await chargeAna(ANA_OLD);
    updatePayment().mockResolvedValueOnce({});
    fireEvent.click(d.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(updatePayment()).toHaveBeenCalledTimes(2));
    expect(updatePayment().mock.calls[0][1]).not.toHaveProperty("confirmNewPayment");
    expect(updatePayment().mock.calls[1][1]).toEqual(expect.objectContaining({
      paid: true, paymentMethod: "CASH", player: "titular", playerId: "u-ana", confirmNewPayment: true,
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado"));
    expect(transferPayment()).not.toHaveBeenCalled();
  });

  it("«Cobrar igualmente» tras traspasar el cobro de ese lado NO lo vuelve a cobrar: avisa «Cobro traspasado»", async () => {
    // El cobro de Ana se traspasa y el de Bea falla: el aviso sigue abierto con Ana ya traspasada
    transferPayment()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ApiError("El cobro ya no está en esa inscripción", 409));
    const d = await chargeAna(ANA_OLD, BEA_OLD);
    fireEvent.click(d.getByRole("button", { name: "Traspasar esos cobros aquí" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ya no está en esa inscripción"));
    await waitFor(() => expect(screen.queryByText(/Ana López ya pagó/)).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro traspasado"));
    // Solo el intento rechazado: no se reescribe el cobro traspasado
    expect(updatePayment()).toHaveBeenCalledTimes(1);
  });
});
