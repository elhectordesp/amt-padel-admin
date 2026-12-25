/**
 * «Corregir cobro de {nombre}» en A (R3 E2, contrato §E2): la ventana de estado
 * de pago de hoy con piezas de A. Cambia el cobro de UN jugador (`player` y
 * `playerId`), «Quitar el cobro» pide antes una confirmación `alertdialog` y la
 * fecha solo se manda si se toca.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";

const registrations = vi.hoisted(() => ({ updatePayment: vi.fn() }));
// Con el área `accounts` (propietario y gestor) se cambia la fecha de un cobro; sin ella (recepción y Torneos), no
const access = vi.hoisted(() => ({ role: "OWNER" as string }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([access.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});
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
import type { AdminRegistration } from "@/types";
import { PARTNER_ID, TITULAR_ID, TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

/** Los cobros de `registrationFor`: de «hoy» (las 11:00 de Madrid), en efectivo el de Ana y por Bizum a `s1` el de Bea. */
const PAID_AT = "2026-12-16T10:00:00.000Z";
/** Lo que se veía del cobro de Ana y de Bea al abrir la ventana: la guarda, tal como lo da el listado. */
const SEEN_ANA = { paid: true, method: "CASH", paidAt: PAID_AT, amountCents: 1500 };
const SEEN_BEA = { paid: true, method: "BIZUM", paidAt: PAID_AT, amountCents: 1500, bizumPartnerId: "s1" };

const tree = ({ registration, player, clubId, onClose }: {
  registration: AdminRegistration; player: PaymentPlayer; clubId: string | null; onClose: () => void;
}) => (
  <CorrectPaymentDialog registration={registration} player={player} tournamentId={TOURNAMENT_ID} clubId={clubId} onClose={onClose} />
);

function show({
  paid = "both", player = "titular", clubId = "c1", registration,
}: { paid?: PaidState; player?: PaymentPlayer; clubId?: string | null; registration?: AdminRegistration } = {}) {
  const onClose = vi.fn();
  const props = { registration: registration ?? registrationFor({ status: "CONFIRMED", paid }), player, clubId, onClose };
  const view = renderA(tree(props));
  /** Vuelve a pintar la ventana con otra inscripción (la lista recargada por detrás), sin cerrarla: mismo árbol que `renderA`. */
  const reloadWith = (next: AdminRegistration) =>
    view.rerender(
      <QueryClientProvider client={view.qc}>
        <div data-ui="a">{tree({ ...props, registration: next })}</div>
      </QueryClientProvider>,
    );
  return { ...view, onClose, reloadWith };
}
const dialog = () => screen.findByRole("dialog", { name: "Corregir cobro" });

beforeEach(() => {
  vi.clearAllMocks();
  access.role = "OWNER";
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
      player: "titular", playerId: TITULAR_ID, expected: SEEN_ANA,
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
      player: "partner", playerId: PARTNER_ID, expected: SEEN_BEA,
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
      player: "titular", playerId: TITULAR_ID, expected: SEEN_ANA,
    });
    expect(toast.success).toHaveBeenCalledWith("Cobro quitado");
  });

  it("quitar el cobro de Bea lleva su cobro por Bizum con el móvil como guarda, y su lado y su id", async () => {
    const { user, onClose } = show({ player: "partner" });
    await user.click(within(await dialog()).getByRole("button", { name: "Quitar el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitar el cobro" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({
      paid: false, player: "partner", playerId: PARTNER_ID, expected: SEEN_BEA,
    });
  });

  it("la guarda es el cobro que se veía al abrir la ventana, no el de la inscripción recargada después", async () => {
    const { user, onClose, reloadWith } = show();
    const d = await dialog();
    // Otro aparato corrige el cobro de Ana (tarjeta, otro importe, otro día) y la lista se recarga con la ventana abierta
    reloadWith({ ...registrationFor({ status: "CONFIRMED", paid: "both" }), paymentMethod: "CARD", paidAmountCents: 900, paidAt: "2026-12-17T08:00:00.000Z" });
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({ playerId: TITULAR_ID, expected: SEEN_ANA });
  });

  it("un cobro antiguo sin fecha ni importe apuntado va con `null`: ni el día de hoy ni la mitad del precio, que son solo lo que enseña la ventana", async () => {
    const old = { ...registrationFor({ status: "CONFIRMED", paid: "both" }), paidAt: null, paidAmountCents: null } as AdminRegistration;
    const { user, onClose } = show({ registration: old });
    const d = await dialog();
    expect(within(d).getByRole("textbox", { name: "Importe cobrado" })).toHaveValue("15,00");
    await user.click(within(d).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({
      expected: { paid: true, method: "CASH", paidAt: null, amountCents: null },
    });
  });

  it("409 PAYMENT_CHANGED (otro aparato cobró, quitó o corrigió ese cobro): recarga la lista, avisa con el mensaje del back y cierra", async () => {
    const message = "El cobro de este jugador ha cambiado desde que lo viste: vuelve a cargarlo.";
    registrations.updatePayment.mockRejectedValue(new ApiError(message, 409, "PAYMENT_CHANGED"));
    const { user, onClose, invalidate } = show();
    await user.click(within(await dialog()).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
    expect(registrations.updatePayment).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("409 PAYMENT_CHANGED al quitar el cobro: igual, recarga, avisa y cierra", async () => {
    const message = "El cobro de este jugador ha cambiado desde que lo viste: vuelve a cargarlo.";
    registrations.updatePayment.mockRejectedValue(new ApiError(message, 409, "PAYMENT_CHANGED"));
    const { user, onClose, invalidate } = show();
    await user.click(within(await dialog()).getByRole("button", { name: "Quitar el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitar el cobro" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  describe("la fecha del cobro: solo quien lleva las cuentas la cambia (el back da 403 al resto)", () => {
    it.each(["OWNER", "MANAGER"])("%s: el campo está activo y sin aviso", async (role) => {
      access.role = role;
      show();
      const d = await dialog();
      expect(within(d).getByLabelText("Fecha de pago")).toBeEnabled();
      expect(within(d).queryByText(/solo la cambia el propietario o el gestor/)).not.toBeInTheDocument();
    });

    it.each(["RECEPTION", "TOURNAMENTS"])("%s: el campo está desactivado, dice por qué y guardar no manda la fecha", async (role) => {
      access.role = role;
      const { user, onClose } = show();
      const d = await dialog();
      expect(within(d).getByLabelText("Fecha de pago")).toBeDisabled();
      expect(within(d).getByLabelText("Fecha de pago")).toHaveValue("2026-12-16");
      expect(within(d).getByText("La fecha de un cobro solo la cambia el propietario o el gestor.")).toBeInTheDocument();
      await user.click(within(d).getByRole("radio", { name: "Tarjeta" }));
      await user.click(within(d).getByRole("button", { name: "Guardar" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(registrations.updatePayment.mock.calls[0][1].paidAt).toBeUndefined();
      expect(registrations.updatePayment.mock.calls[0][1]).toMatchObject({ paymentMethod: "CARD", expected: SEEN_ANA });
    });

    it("el 403 del back (un cobro que no es de hoy) se dice con su mensaje, en la ventana abierta y sin recargar", async () => {
      access.role = "RECEPTION";
      registrations.updatePayment.mockRejectedValue(
        new ApiError("Solo el propietario o el gestor pueden corregir un cobro de otro día.", 403, "CLUB_ROLE_FORBIDDEN"),
      );
      const { user, onClose, invalidate } = show();
      await user.click(within(await dialog()).getByRole("button", { name: "Guardar" }));

      expect(await screen.findByText("Solo el propietario o el gestor pueden corregir un cobro de otro día.")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
    });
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
