/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * El diálogo compartido de «Cobro en una inscripción anulada» (409
 * PAYMENT_IN_CANCELLED_REGISTRATION), visto desde los modales que cobran:
 * - un cobro suelto (PaymentModal): traspasar el cobro ya deja pagado ese
 *   lado, así que NO se repite el cobro;
 * - «Cobrar pareja» (PayPairModal): tras traspasar, se repite SIN
 *   confirmNewPayment y solo con los jugadores cuyo cobro no se traspasó (con
 *   todos, el back responde 400 «ya están pagados»); si no queda ninguno, solo
 *   se avisa;
 * - «Cobrar igualmente» repite la operación con confirmNewPayment: true.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: {
    registrations: { updatePayment: vi.fn(), payPair: vi.fn(), transferPayment: vi.fn() },
  },
  registrationsQK: { list: (tournamentId: string) => ["registrations", tournamentId] },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));

import PaymentModal from "../../../components/admin/payment-modal";
import PayPairModal from "../../../components/admin/pay-pair-modal";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const reg = (over: Record<string, unknown> = {}): any => ({
  id:           "reg-1",
  tournamentId: "t1",
  categoryId:   "cat-1",
  userId:       "u-ana",
  partnerId:    "u-bea",
  user:         { name: "Ana López" },
  partner:      { name: "Bea Ruiz" },
  category:     { gender: "F", level: "3a", price: 30 },
  status:       "PENDING",
  paid:         false,
  partnerPayment: { paid: false },
  createdAt:    "2026-11-01T10:00:00Z",
  ...over,
});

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
/** Ana pagó también en OTRA inscripción anulada: dos cobros para el mismo lado. */
const ANA_OLD_2 = {
  player: "titular", playerId: "u-ana", playerName: "Ana López",
  fromRegistrationId: "reg-old-ana-2", fromCategoryId: "cat-9", categoryLabel: "Femenina 4.ª",
  amountCents: 1000, paidAt: "2026-11-20T10:00:00.000Z", method: "CASH",
};
const STAYS_TEXT = "Hay otro cobro de Ana López en otra inscripción anulada (Femenina 4.ª): se queda allí.";

/** Como rechaza el interceptor de lib/api.ts el 409 del back. */
const cancelledError = (...payments: Record<string, unknown>[]) =>
  new ApiError("Ya pagó en una inscripción anulada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: payments });

function renderWith(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const updatePayment = () => vi.mocked(adminService.registrations.updatePayment);
const payPair = () => vi.mocked(adminService.registrations.payPair);
const transferPayment = () => vi.mocked(adminService.registrations.transferPayment);

/** El diálogo del aviso (no el modal de cobro que queda debajo). */
const dialog = () => screen.findByRole("dialog", { name: /Cobros? en (una inscripción|inscripciones) anuladas?/ });

describe("Cobro suelto (PaymentModal) con un cobro en una inscripción anulada", () => {
  const onClose = vi.fn();

  async function chargeTitular() {
    renderWith(<PaymentModal registration={reg()} player="titular" tournamentId="t1" onClose={onClose} />);
    fireEvent.click(screen.getByText("Cobrado").parentElement!.querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Guardar/ }));
    return within(await dialog());
  }

  beforeEach(() => {
    vi.resetAllMocks();
    updatePayment().mockRejectedValueOnce(cancelledError(ANA_OLD));
    transferPayment().mockResolvedValue({});
  });

  it("no enseña el error como un aviso que se va: lista el cobro con su importe, día (zona del torneo) y categoría", async () => {
    const d = await chargeTitular();

    expect(d.getByText("Ana López ya pagó 15,00 € el 28/11/2026 en una inscripción anulada (Femenina 3.ª)")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(d.getByRole("button", { name: "Traspasar ese cobro aquí" })).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Cobrar igualmente" })).toBeInTheDocument();
  });

  it("«Traspasar ese cobro aquí» traspasa al lado que se cobra y NO repite el cobro (ya queda pagado)", async () => {
    const d = await chargeTitular();
    fireEvent.click(d.getByRole("button", { name: "Traspasar ese cobro aquí" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(transferPayment()).toHaveBeenCalledTimes(1);
    expect(transferPayment()).toHaveBeenCalledWith("reg-1", { fromRegistrationId: "reg-old-ana", player: "titular", playerId: "u-ana" });
    // Solo el intento rechazado: no se cobra otra vez
    expect(updatePayment()).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("Cobro traspasado");
  });

  it("«Cobrar igualmente» repite el cobro con confirmNewPayment: true (y el primero no lo llevaba)", async () => {
    const d = await chargeTitular();
    updatePayment().mockResolvedValueOnce({});
    fireEvent.click(d.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(updatePayment()).toHaveBeenCalledTimes(2));
    expect(updatePayment().mock.calls[0][1]).not.toHaveProperty("confirmNewPayment");
    expect(updatePayment().mock.calls[1][1]).toEqual(expect.objectContaining({
      paid: true, paymentMethod: "CASH", player: "titular", playerId: "u-ana", confirmNewPayment: true,
    }));
    expect(transferPayment()).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("«Cancelar» cierra el aviso sin cobrar ni traspasar, y el modal sigue abierto con lo escrito", async () => {
    const d = await chargeTitular();
    fireEvent.click(d.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Cobros? en (una inscripción|inscripciones) anuladas?/ })).not.toBeInTheDocument());
    expect(updatePayment()).toHaveBeenCalledTimes(1);
    expect(transferPayment()).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Guardar/ })).toBeEnabled();
  });

  it("si el traspaso falla, avisa con el mensaje del back y el aviso sigue abierto", async () => {
    transferPayment().mockRejectedValueOnce(new ApiError("El cobro ya no está en esa inscripción", 409));
    const d = await chargeTitular();
    fireEvent.click(d.getByRole("button", { name: "Traspasar ese cobro aquí" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ya no está en esa inscripción"));
    expect(onClose).not.toHaveBeenCalled();
    expect(await dialog()).toBeInTheDocument();
  });
});

describe("Un jugador con cobros en DOS inscripciones anuladas (mismo lado)", () => {
  const onClose = vi.fn();

  async function chargeTitular(...payments: Record<string, unknown>[]) {
    updatePayment().mockRejectedValueOnce(cancelledError(...payments));
    renderWith(<PaymentModal registration={reg()} player="titular" tournamentId="t1" onClose={onClose} />);
    fireEvent.click(screen.getByText("Cobrado").parentElement!.querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Guardar/ }));
    return within(await dialog());
  }

  beforeEach(() => {
    vi.resetAllMocks();
    transferPayment().mockResolvedValue({});
  });

  it("solo lista y traspasa el primero; del otro dice que se queda en su inscripción anulada", async () => {
    const d = await chargeTitular(ANA_OLD, ANA_OLD_2);

    expect(d.getByText(/Ana López ya pagó 15,00 € el 28\/11\/2026/)).toBeInTheDocument();
    // El segundo no se ofrece como cobro a traspasar: solo se avisa de que se queda
    expect(d.queryByText(/Ana López ya pagó 10,00 €/)).not.toBeInTheDocument();
    expect(d.getByText(STAYS_TEXT)).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Traspasar ese cobro aquí" })).toBeInTheDocument();

    fireEvent.click(d.getByRole("button", { name: "Traspasar ese cobro aquí" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Un lado solo recibe un cobro: el segundo traspaso daría 409 «ya tiene un cobro»
    expect(transferPayment()).toHaveBeenCalledTimes(1);
    expect(transferPayment()).toHaveBeenCalledWith("reg-1", { fromRegistrationId: "reg-old-ana", player: "titular", playerId: "u-ana" });
    expect(toast.success).toHaveBeenCalledWith("Cobro traspasado");
    expect(toast.error).not.toHaveBeenCalled();
    // Ni se repite el cobro: el lado ya queda pagado con el traspasado
    expect(updatePayment()).toHaveBeenCalledTimes(1);
  });

  it("con dos cobros del mismo lado y uno del otro, traspasa uno por lado (no el segundo de Ana)", async () => {
    payPair().mockRejectedValueOnce(cancelledError(ANA_OLD, ANA_OLD_2, BEA_OLD));
    renderWith(<PayPairModal registration={reg()} tournamentId="t1" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    const d = within(await dialog());

    expect(d.getByText(STAYS_TEXT)).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Traspasar esos cobros aquí" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(transferPayment()).toHaveBeenCalledTimes(2);
    expect(transferPayment().mock.calls.map((c) => c[1].fromRegistrationId)).toEqual(["reg-old-ana", "reg-old-bea"]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("«Cobrar igualmente» tras traspasar el cobro de ese lado NO lo vuelve a cobrar (reescribiría el traspasado)", async () => {
    // El cobro de Ana se traspasa y el de Bea falla: el aviso sigue abierto con Ana ya traspasada
    transferPayment()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ApiError("El cobro ya no está en esa inscripción", 409));
    const d = await chargeTitular(ANA_OLD, BEA_OLD);
    fireEvent.click(d.getByRole("button", { name: "Traspasar esos cobros aquí" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ya no está en esa inscripción"));
    await waitFor(() => expect(screen.queryByText(/Ana López ya pagó/)).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cobrar igualmente" }));

    // Como «traspasado»: aviso y cierre, sin repetir el cobro con confirmNewPayment
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Cobro traspasado");
    expect(updatePayment()).toHaveBeenCalledTimes(1);
    expect(updatePayment().mock.calls[0][1]).not.toHaveProperty("confirmNewPayment");
  });
});

describe("«Cobrar pareja» (PayPairModal) con cobros en inscripciones anuladas", () => {
  const onClose = vi.fn();

  async function chargePair(...payments: Record<string, unknown>[]) {
    payPair().mockRejectedValueOnce(cancelledError(...payments));
    renderWith(<PayPairModal registration={reg()} tournamentId="t1" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    return within(await dialog());
  }

  beforeEach(() => {
    vi.resetAllMocks();
    transferPayment().mockResolvedValue({});
  });

  it("traspasa el cobro de uno y repite «Cobrar» SIN confirmNewPayment y solo con el jugador que falta", async () => {
    const d = await chargePair(ANA_OLD);
    payPair().mockResolvedValueOnce({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    fireEvent.click(d.getByRole("button", { name: "Traspasar ese cobro aquí" }));

    await waitFor(() => expect(payPair()).toHaveBeenCalledTimes(2));
    expect(transferPayment()).toHaveBeenCalledWith("reg-1", { fromRegistrationId: "reg-old-ana", player: "titular", playerId: "u-ana" });
    // El primer intento llevaba a los dos; el repetido, solo a Bea y sin confirmNewPayment
    expect(payPair().mock.calls[0][1].players).toEqual(["titular", "partner"]);
    expect(payPair().mock.calls[1][1].players).toEqual(["partner"]);
    expect(payPair().mock.calls[1][1]).not.toHaveProperty("confirmNewPayment");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado y pareja confirmada"));
    expect(onClose).toHaveBeenCalled();
  });

  it("si se traspasan los cobros de todos, no repite «Cobrar» (el back daría 400) y avisa de que sigue pendiente", async () => {
    const d = await chargePair(ANA_OLD, BEA_OLD);
    fireEvent.click(d.getByRole("button", { name: "Traspasar esos cobros aquí" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(transferPayment()).toHaveBeenCalledTimes(2);
    expect(payPair()).toHaveBeenCalledTimes(1);
    expect(toast.warning).toHaveBeenCalledWith("Cobro traspasado. La inscripción sigue pendiente: confírmala desde su estado");
  });

  it("si la inscripción ya estaba confirmada, el aviso de traspasar todo es el de siempre, sin «pendiente»", async () => {
    payPair().mockRejectedValueOnce(cancelledError(ANA_OLD, BEA_OLD));
    renderWith(<PayPairModal registration={reg({ status: "CONFIRMED" })} tournamentId="t1" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Traspasar esos cobros aquí" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro traspasado"));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(payPair()).toHaveBeenCalledTimes(1);
  });

  it("«Cobrar igualmente» repite con confirmNewPayment: true y con los dos jugadores", async () => {
    const d = await chargePair(ANA_OLD);
    payPair().mockResolvedValueOnce({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    fireEvent.click(d.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(payPair()).toHaveBeenCalledTimes(2));
    expect(payPair().mock.calls[1][1]).toEqual(expect.objectContaining({
      players: ["titular", "partner"], paymentMethod: "CASH", confirmNewPayment: true,
    }));
    expect(transferPayment()).not.toHaveBeenCalled();
  });

  it("si un traspaso falla a medias, el aviso sigue con el que falta y «Cobrar igualmente» no cobra al ya traspasado", async () => {
    transferPayment()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ApiError("El cobro ya no está en esa inscripción", 409));
    const d = await chargePair(ANA_OLD, BEA_OLD);
    payPair().mockResolvedValueOnce({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    fireEvent.click(d.getByRole("button", { name: "Traspasar esos cobros aquí" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ya no está en esa inscripción"));
    // Ana ya está traspasada: solo queda el de Bea
    await waitFor(() => expect(screen.queryByText(/Ana López ya pagó/)).not.toBeInTheDocument());
    expect(screen.getByText(/Bea Ruiz ya pagó 12,00 €/)).toBeInTheDocument();
    expect(payPair()).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cobrar igualmente" }));
    await waitFor(() => expect(payPair()).toHaveBeenCalledTimes(2));
    expect(payPair().mock.calls[1][1]).toEqual(expect.objectContaining({ players: ["partner"], confirmNewPayment: true }));
  });
});
