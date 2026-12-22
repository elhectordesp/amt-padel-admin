/**
 * «Corregir cobro de {nombre}» en A (R3 E2, contrato §E2): la ventana de estado
 * de pago de hoy con piezas de A. Cambia el cobro de UN jugador (`player` y
 * `playerId`), «Quitar el cobro» pide antes una confirmación `alertdialog` y la
 * fecha solo se manda si se toca.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ updatePayment: vi.fn() }));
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

import { CorrectPaymentDialog } from "@/components/admin/inscripciones-a/correct-payment-dialog";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import { PARTNER_ID, TITULAR_ID, TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

function show({ paid = "both", player = "titular", clubId = "c1" }: { paid?: PaidState; player?: PaymentPlayer; clubId?: string | null } = {}) {
  const onClose = vi.fn();
  const view = renderA(
    <CorrectPaymentDialog
      registration={registrationFor({ status: "CONFIRMED", paid })}
      player={player}
      tournamentId={TOURNAMENT_ID}
      clubId={clubId}
      onClose={onClose}
    />,
  );
  return { ...view, onClose };
}
const dialog = () => screen.findByRole("dialog", { name: "Corregir cobro" });

beforeEach(() => {
  vi.clearAllMocks();
  receivers.value = undefined;
  club.value = { on: false, known: true };
  registrations.updatePayment.mockResolvedValue({});
});

describe("CorrectPaymentDialog", () => {
  it("abre con lo que consta del cobro de Ana: efectivo, 15,00 €, su día y sin nota", async () => {
    show();
    const d = await dialog();
    expect(d).toHaveAccessibleDescription("Ana López · Fem. 3ª");
    expect(within(d).getByRole("radio", { name: "Efectivo" })).toBeChecked();
    expect(within(d).getByRole("textbox", { name: "Importe cobrado" })).toHaveValue("15,00");
    expect(within(d).getByLabelText("Fecha de pago")).toHaveValue("2026-12-16");
  });

  it("guardar sin tocar más que el método manda ese método y el importe, sin fecha ni nota", async () => {
    const { user, onClose, invalidate } = show();
    const d = await dialog();
    await user.click(within(d).getByRole("radio", { name: "Tarjeta" }));
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment).toHaveBeenCalledWith("reg-1", {
      paid: true, paymentMethod: "CARD", paidAmountCents: 1500, paidAt: undefined, paymentNote: undefined,
      player: "titular", playerId: TITULAR_ID,
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
    // Corregir un cobro mueve la caja del día y su cierre
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
    expect(toast.success).toHaveBeenCalledWith("Cobro actualizado");
  });

  it("cambiar el importe, la fecha y la nota los manda; el cobro de la compañera va con su lado y su id", async () => {
    const { user, onClose } = show({ player: "partner" });
    const d = await dialog();
    const amount = within(d).getByRole("textbox", { name: "Importe cobrado" });
    await user.clear(amount);
    await user.type(amount, "12,50");
    fireEvent.change(within(d).getByLabelText("Fecha de pago"), { target: { value: "2026-12-15" } });
    await user.type(within(d).getByRole("textbox", { name: /Nota/ }), "Pagó en mano");
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({
      paid: true, paymentMethod: "BIZUM", paidAmountCents: 1250, paidAt: "2026-12-15", paymentNote: "Pagó en mano",
      player: "partner", playerId: PARTNER_ID,
    });
  });

  it("un importe que no se entiende no guarda: lo dice junto al campo", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    const amount = within(d).getByRole("textbox", { name: "Importe cobrado" });
    await user.clear(amount);
    await user.type(amount, "abc");
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    expect(await within(d).findByText("Escribe un importe válido (por ejemplo 12,50)")).toBeInTheDocument();
    expect(registrations.updatePayment).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("«Quitar el cobro» pide confirmación con el importe y no quita nada hasta confirmar", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    await user.click(within(d).getByRole("button", { name: "Quitar el cobro" }));

    const confirm = await screen.findByRole("alertdialog", { name: "Quitar el cobro de Ana López" });
    expect(confirm).toHaveTextContent("Se quita el cobro de 15,00 € y Ana López vuelve a figurar como «Sin cobrar».");
    expect(registrations.updatePayment).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: "Quitar el cobro" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment).toHaveBeenCalledWith("reg-1", {
      paid: false, paymentMethod: undefined, paidAmountCents: undefined, paidAt: undefined, paymentNote: undefined,
      player: "titular", playerId: TITULAR_ID,
    });
    expect(toast.success).toHaveBeenCalledWith("Cobro quitado");
  });

  it("«Volver» en la confirmación no quita nada", async () => {
    const { user, onClose } = show();
    await user.click(within(await dialog()).getByRole("button", { name: "Quitar el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    expect(registrations.updatePayment).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("si el back lo rechaza, el motivo queda en la ventana abierta", async () => {
    registrations.updatePayment.mockRejectedValue(new Error("Solo puedes deshacer cobros de hoy"));
    const { user, onClose } = show();
    await user.click(within(await dialog()).getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Solo puedes deshacer cobros de hoy")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("si la inscripción cambió entretanto (otra pareja), recarga la lista, lo dice y cierra", async () => {
    registrations.updatePayment.mockRejectedValue(new ApiError("La inscripción ya no tiene esa pareja", 400, "PARTNER_NOT_FOUND"));
    const { user, onClose, invalidate } = show({ player: "partner" });
    await user.click(within(await dialog()).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith("La inscripción ya no tiene esa pareja");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  it("sin Cuentas, el Bizum se ofrece: el cobro de Bea, que fue Bizum, sale marcado", async () => {
    show({ player: "partner" });
    expect(within(await dialog()).getByRole("radio", { name: "Bizum" })).toBeChecked();
  });

  it.each([
    ["con Cuentas y los socios sin cargar (o sin permiso para verlos)", { on: true, known: true }, "c1"],
    ["sin saber aún si el club tiene Cuentas", { on: false, known: false }, "c1"],
  ])("%s, el Bizum no se ofrece como método al que cambiar", async (_name, state, clubId) => {
    club.value = state;
    show({ clubId });
    const d = await dialog();
    expect(within(d).getByRole("radio", { name: "Efectivo" })).toBeChecked();
    expect(within(d).queryByRole("radio", { name: "Bizum" })).not.toBeInTheDocument();
  });

  it("con Cuentas y sin los socios, un cobro que ya era Bizum lo dice y guardar lo conserva sin mandar el móvil", async () => {
    club.value = { on: true, known: true };
    const { user, onClose } = show({ player: "partner" });
    const d = await dialog();
    expect(within(d).queryByRole("radio", { name: "Bizum" })).not.toBeInTheDocument();
    expect(d).toHaveTextContent("Método apuntado: Bizum. Elige otro para cambiarlo.");
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({ paymentMethod: "BIZUM" });
    expect(registrations.updatePayment.mock.calls[0][1]).not.toHaveProperty("bizumPartnerId");
  });

  it("un torneo sin club (el circuito) no tiene Cuentas: el Bizum se ofrece como siempre", async () => {
    club.value = { on: false, known: false };
    show({ player: "partner", clubId: null });
    expect(within(await dialog()).getByRole("radio", { name: "Bizum" })).toBeChecked();
  });

  it("con Cuentas, un Bizum que no cambia no manda el móvil; si se cambia al método, pregunta y lo manda", async () => {
    club.value = { on: true, known: true };
    receivers.value =[{ id: "s1", name: "Miguel", active: true }, { id: "s2", name: "Lucía", active: true }];
    const { user, onClose } = show({ player: "partner" });
    const d = await dialog();
    // Era Bizum al móvil de s1: sin tocar el móvil no se manda
    expect(within(d).getByRole("radio", { name: "Miguel" })).toBeChecked();
    await user.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(registrations.updatePayment.mock.calls[0][1]).not.toHaveProperty("bizumPartnerId");
  });

  it("al elegir otro móvil lo manda", async () => {
    club.value = { on: true, known: true };
    receivers.value =[{ id: "s1", name: "Miguel", active: true }, { id: "s2", name: "Lucía", active: true }];
    const { user, onClose } = show({ player: "partner" });
    const d = await dialog();
    await user.click(within(d).getByRole("radio", { name: "Lucía" }));
    await user.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({ bizumPartnerId: "s2" });
  });
});
