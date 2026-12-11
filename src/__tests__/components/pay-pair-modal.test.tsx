/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * «Cobrar pareja»: los dos jugadores marcados, método obligatorio, el que ya
 * pagó sale como pagado y fuera de la selección, y al guardar una sola llamada.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/services/admin", () => ({
  adminService: { registrations: { payPair: vi.fn() } },
  registrationsQK: { list: (tournamentId: string) => ["registrations", tournamentId] },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// Los socios a cuyo móvil puede llegar un Bizum (undefined: el módulo Cuentas apagado)
const bizum = vi.hoisted(() => ({ receivers: undefined as { id: string; name: string; active: boolean }[] | undefined }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => bizum.receivers }));

import PayPairModal from "../../../components/admin/pay-pair-modal";
import { adminService } from "@/lib/services/admin";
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

function renderModal(registration: any) {
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <PayPairModal registration={registration} tournamentId="t1" clubId="c1" onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

describe("PayPairModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bizum.receivers = undefined;
  });

  it("con el módulo Cuentas, un Bizum pide el móvil de cada jugador y manda los dos socios", async () => {
    bizum.receivers = [{ id: "s1", name: "Marta", active: true }];
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    renderModal(reg());

    fireEvent.click(screen.getByRole("button", { name: "Bizum" }));
    const cobrar = screen.getByRole("button", { name: /Cobrar y confirmar/ });
    expect(cobrar).toBeDisabled();
    const titular = screen.getByRole("group", { name: "Móvil al que llegó el Bizum de Ana López" });
    const partner = screen.getByRole("group", { name: "Móvil al que llegó el Bizum de Bea Ruiz" });
    fireEvent.click(within(titular).getByRole("button", { name: "Marta" }));
    // Falta el del compañero
    expect(cobrar).toBeDisabled();
    fireEvent.click(within(partner).getByRole("button", { name: "Club" }));
    fireEvent.click(cobrar);

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "BIZUM", bizumPartnerId: "s1", partnerBizumPartnerId: null,
      paidAmountCents: 1500, titularId: "u-ana", partnerId: "u-bea",
    }));
  });

  it("el título es «Cobrar pareja», también sin compañero: solo una rueda (por jugador) lo cambia", () => {
    renderModal(reg({ partnerId: null, partner: null, partnerPayment: null }));
    expect(screen.getByRole("heading", { name: "Cobrar pareja" })).toBeInTheDocument();
  });

  it("enseña el precio, marca a los dos y no guarda sin método", () => {
    renderModal(reg());

    expect(screen.getByText("30 €")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Ana López/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Bea Ruiz/ })).toBeChecked();
    expect(screen.getByRole("button", { name: /Cobrar y confirmar/ })).toBeDisabled();
  });

  it("cobra a los dos con el método elegido en una sola llamada", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    const onClose = renderModal(reg());

    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));

    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: "u-ana", partnerId: "u-bea",
    }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Cobrado y pareja confirmada");
  });

  it("el que ya pagó sale como pagado y fuera de la selección; se puede desmarcar al otro", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    renderModal(reg({ paid: true }));

    expect(screen.getByText("Cobrado")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Ana López/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Ana López/ })).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Tarjeta" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledWith("reg-1", expect.objectContaining({
      players: ["partner"], paymentMethod: "CARD",
    })));
  });

  it("el importe por jugador empieza en la mitad del precio y se puede cambiar", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    renderModal(reg());

    const amount = screen.getByLabelText("Importe por jugador");
    expect(amount).toHaveValue("15,00");
    fireEvent.click(screen.getByRole("button", { name: "Bizum" }));
    fireEvent.change(amount, { target: { value: "12,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledWith("reg-1", expect.objectContaining({
      paymentMethod: "BIZUM", paidAmountCents: 1250,
    })));
  });

  it("con un importe que no es un número, no se puede cobrar", () => {
    renderModal(reg());
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.change(screen.getByLabelText("Importe por jugador"), { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: /Cobrar y confirmar/ })).toBeDisabled();
  });

  it("en la lista de espera lo dice y no promete confirmar", () => {
    renderModal(reg({ status: "WAITLIST" }));

    expect(screen.getByText(/se cobra, pero no se confirma/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeInTheDocument();
  });
});

describe("PayPairModal — en una rueda (por jugador)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bizum.receivers = undefined;
  });

  function renderRueda(registration: any) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <PayPairModal registration={registration} tournamentId="t1" clubId="c1" perPlayer onClose={vi.fn()} />
      </QueryClientProvider>,
    );
  }

  it("enseña el precio de un jugador y no el de la pareja", () => {
    renderRueda(reg());
    expect(screen.getByText("15,00 €")).toBeInTheDocument();
    expect(screen.getByText(/Precio por jugador/)).toBeInTheDocument();
    expect(screen.queryByText(/Precio de la inscripción/)).toBeNull();
  });

  it("el título: «Cobrar» para un suelto y «Cobrar pareja» para una pareja", () => {
    const solo = { status: "CONFIRMED", partnerId: null, partner: null, partnerPayment: null };
    const { unmount } = renderRueda(reg(solo));
    expect(screen.getByRole("heading", { name: "Cobrar" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cobrar pareja" })).toBeNull();
    unmount();

    renderRueda(reg());
    expect(screen.getByRole("heading", { name: "Cobrar pareja" })).toBeInTheDocument();
  });

  it("un suelto pendiente: el aviso y el toast no hablan de la pareja", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    renderRueda(reg({ status: "PENDING", partnerId: null, partner: null, partnerPayment: null }));

    expect(screen.getByText("Al guardar, queda confirmado.")).toBeInTheDocument();
    expect(screen.queryByText(/la pareja queda confirmada/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado y confirmado"));
  });

  it("una pareja de una rueda sigue diciendo «la pareja queda confirmada»", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    renderRueda(reg());

    expect(screen.getByText("Al guardar, la pareja queda confirmada.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /Cobrar y confirmar/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado y pareja confirmada"));
  });

  it("un suelto se cobra él solo, con su mitad", async () => {
    vi.mocked(adminService.registrations.payPair).mockResolvedValue({ registrationId: "reg-1", confirmed: false, status: "CONFIRMED" });
    renderRueda(reg({ status: "CONFIRMED", partnerId: null, partner: null, partnerPayment: null }));

    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /Ana López/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    await waitFor(() => expect(adminService.registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: "u-ana",
    }));
  });
});
