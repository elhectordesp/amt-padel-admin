/**
 * «Cobrar pareja» en A (R3 E2, contrato §E2): `PaymentDialog` con los dos
 * jugadores, el importe de cada uno editable y la casilla para cobrar solo a uno;
 * el camino rápido (pulsar el método cobra); el aviso de la lista de espera; el
 * suelto de una rueda («Cobrar»); y un 409 de cobro en una inscripción cancelada
 * (el aviso sigue hasta resolverse).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ payPair: vi.fn(), transferPayment: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
const receivers = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => receivers.value }));
// Lo que se sabe del módulo Cuentas del club: encendido o no, y si ya ha llegado
const club = vi.hoisted(() => ({ value: { on: false, known: true } }));
vi.mock("@/lib/use-accounts-enabled", async (orig) => ({
  ...(await orig<typeof import("@/lib/use-accounts-enabled")>()),
  useClubAccounts: () => club.value,
}));

import { PayRegistrationDialog } from "@/components/admin/inscripciones-a/pay-registration-dialog";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { RegistrationStatus } from "@/types";
import { CANCELLED_PAYMENTS, PARTNER_ID, TITULAR_ID, TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

function show({
  status = "PENDING", paid = "none", solo = false, perPlayer = false, clubId = "c1",
}: { status?: RegistrationStatus; paid?: PaidState; solo?: boolean; perPlayer?: boolean; clubId?: string | null } = {}) {
  const onClose = vi.fn();
  const view = renderA(
    <PayRegistrationDialog
      registration={registrationFor({ status, paid, solo })}
      tournamentId={TOURNAMENT_ID}
      clubId={clubId}
      perPlayer={perPlayer}
      href="/torneos/t1"
      onClose={onClose}
    />,
  );
  return { ...view, onClose };
}
const dialog = (name = "Cobrar pareja") => screen.findByRole("dialog", { name });

beforeEach(() => {
  vi.clearAllMocks();
  receivers.value = undefined;
  club.value = { on: false, known: true };
  registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
  registrations.transferPayment.mockResolvedValue({});
});

describe("PayRegistrationDialog", () => {
  it("«Cobrar pareja» con la pareja y la categoría, los dos jugadores con la mitad del precio y el total", async () => {
    show();
    const d = await dialog();
    expect(d).toHaveAccessibleDescription("Ana López y Bea Ruiz · Fem. 3ª");
    expect(within(d).getByRole("checkbox", { name: /Ana López/ })).toBeChecked();
    expect(within(d).getByRole("checkbox", { name: /Bea Ruiz/ })).toBeChecked();
    expect(within(d).getByRole("textbox", { name: "Importe de Ana López" })).toHaveValue("15,00");
    expect(within(d).getByText("30,00 €")).toBeInTheDocument();
  });

  it("camino rápido: pulsar el método cobra a los dos con su importe en una sola llamada y cierra", async () => {
    const { user, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair).toHaveBeenCalledTimes(1);
    expect(registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID,
    });
    expect(toast.success).toHaveBeenCalledWith("Cobrado y pareja confirmada");
  });

  it("un importe distinto para una va en la misma llamada y obliga a pulsar «Cobrar» (ya no es el camino rápido)", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    const bea = within(d).getByRole("textbox", { name: "Importe de Bea Ruiz" });
    await user.clear(bea);
    await user.type(bea, "10");
    await user.click(screen.getByRole("radio", { name: "Tarjeta" }));
    expect(registrations.payPair).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cobrar 25,00 €" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "CARD", paidAmountCents: 1500, partnerPaidAmountCents: 1000,
      titularId: TITULAR_ID, partnerId: PARTNER_ID,
    });
  });

  it("desmarcar a Bea cobra solo a Ana", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    await user.click(within(d).getByRole("checkbox", { name: /Bea Ruiz/ }));
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    await user.click(screen.getByRole("button", { name: "Cobrar 15,00 €" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500 });
  });

  it("con una ya cobrada, solo ofrece cobrar a la otra", async () => {
    show({ paid: "titular" });
    const d = await dialog();
    expect(within(d).queryByText("Ana López")).not.toBeInTheDocument();
    expect(within(d).getByText("Bea Ruiz")).toBeInTheDocument();
    expect(within(d).getByRole("textbox", { name: "Importe de Bea Ruiz" })).toBeInTheDocument();
  });

  it("en la lista de espera avisa antes: se cobra pero no se confirma", async () => {
    show({ status: "WAITLIST" });
    expect(await dialog()).toHaveTextContent("Está en la lista de espera: si cobras, se cobra pero no se confirma.");
  });

  it("un suelto de una rueda: «Cobrar» a secas y el aviso no habla de «la pareja»", async () => {
    const { user, onClose } = show({ solo: true, perPlayer: true });
    await dialog("Cobrar");
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ players: ["titular"] });
    expect(toast.success).toHaveBeenCalledWith("Cobrado y confirmado");
  });

  it("sin Cuentas, el Bizum se ofrece y cobra sin preguntar a qué móvil llegó", async () => {
    const { user, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Bizum" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paymentMethod: "BIZUM" });
    expect(registrations.payPair.mock.calls[0][1]).not.toHaveProperty("bizumPartnerId");
  });

  it.each([
    ["con Cuentas y los socios sin cargar (o sin permiso para verlos)", { on: true, known: true }, "c1"],
    ["sin saber aún si el club tiene Cuentas", { on: false, known: false }, "c1"],
  ])("%s, el Bizum no se ofrece: se apuntaría sin móvil y el back lo daría al teléfono del club", async (_name, state, clubId) => {
    club.value = state;
    show({ clubId });
    const d = await dialog();
    for (const name of ["Efectivo", "Tarjeta", "Transferencia", "Otro"]) {
      expect(within(d).getByRole("radio", { name })).toBeInTheDocument();
    }
    expect(within(d).queryByRole("radio", { name: "Bizum" })).not.toBeInTheDocument();
  });

  it("un torneo sin club (el circuito) no tiene Cuentas: el Bizum se ofrece como siempre", async () => {
    club.value = { on: false, known: false };
    show({ clubId: null });
    expect(within(await dialog()).getByRole("radio", { name: "Bizum" })).toBeInTheDocument();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó y lo manda", async () => {
    club.value = { on: true, known: true };
    receivers.value = [{ id: "s1", name: "Miguel", active: true }];
    const { user, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Bizum" }));
    expect(registrations.payPair).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "Miguel" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paymentMethod: "BIZUM", bizumPartnerId: "s1", partnerBizumPartnerId: "s1" });
  });

  it("si el back lo rechaza, el motivo queda en la ventana, que sigue abierta", async () => {
    registrations.payPair.mockRejectedValue(new Error("Network Error"));
    const { user, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    expect(await screen.findByText("Network Error")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Cobrar pareja" })).toBeInTheDocument();
  });

  it("«ya están pagados» (doble toque, otro aparato): recarga la lista, avisa con el mensaje del back, cierra y no cobra otra vez", async () => {
    registrations.payPair.mockRejectedValue(new ApiError("Los jugadores indicados ya están pagados", 400, "PAYMENT_PLAYER_REQUIRED"));
    const { user, invalidate, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith("Los jugadores indicados ya están pagados");
    expect(screen.queryByRole("dialog", { name: "Cobrar pareja" })).not.toBeInTheDocument();
    // Con los datos de antes un segundo toque cobraría otra vez: no queda ventana donde darlo
    expect(registrations.payPair).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  it.each([
    ["REGISTRATION_INVALID_TRANSITION", 409, "La inscripción ya no está en ese estado"],
    ["PARTNER_NOT_FOUND", 400, "Esta inscripción no tiene pareja asignada"],
    ["REGISTRATION_NOT_FOUND", 404, "La inscripción no existe"],
  ])("la inscripción cambió entretanto (%s): recarga, avisa con el mensaje del back y cierra", async (code, status, message) => {
    registrations.payPair.mockRejectedValue(new ApiError(message, status, code));
    const { user, invalidate, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(screen.queryByRole("dialog", { name: "Cobrar pareja" })).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  it("un 409 de cobro en una inscripción cancelada cierra el cobro y abre el aviso, que sigue hasta resolverse", async () => {
    registrations.payPair
      .mockRejectedValueOnce(new ApiError("ya pagó", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS }))
      .mockResolvedValue({ registrationId: "reg-1", confirmed: false, status: "PENDING" });
    const { user, onClose } = show();
    await dialog();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));

    const prompt = await screen.findByRole("dialog", { name: "Cobro en una inscripción cancelada" });
    expect(screen.queryByRole("dialog", { name: "Cobrar pareja" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(within(prompt).getByRole("button", { name: "Traspasar ese cobro aquí" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(registrations.transferPayment).toHaveBeenCalledWith("reg-1", { fromRegistrationId: "reg-old", player: "partner", playerId: "u-bea" });
    // Lo traspasado queda pagado: solo se cobra a Ana
    await waitFor(() => expect(registrations.payPair).toHaveBeenCalledTimes(2));
    expect(registrations.payPair.mock.calls[1][1]).toMatchObject({ players: ["titular"] });
  });
});
