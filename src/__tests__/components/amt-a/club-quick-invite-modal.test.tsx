/**
 * «Invitar admin» de Clubes en A: crea un club «por configurar» con solo el email de su admin.
 * Sin test antes (la página lo tenía mockeado): comprueba el email, invita y cierra, y enseña el
 * error del back sin cerrar.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { renderA } from "../inscripciones-a/render-a";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
const clubs = vi.hoisted(() => ({ quickInvite: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs } }));

import { ClubQuickInviteModal } from "@/components/admin/amt-a/club-quick-invite-modal";

function show() {
  const onClose = vi.fn();
  const view = renderA(<ClubQuickInviteModal open onClose={onClose} />);
  return { ...view, onClose };
}
const dialog = () => screen.findByRole("dialog", { name: "Invitar admin de club nuevo" });

beforeEach(() => vi.clearAllMocks());

describe("ClubQuickInviteModal", () => {
  it("un email sin dominio no invita a nadie", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Email del admin"), "admin@club");
    await user.click(within(d).getByRole("button", { name: "Enviar invitación" }));

    expect(toastMock.error).toHaveBeenCalledWith("Introduce un email válido");
    expect(clubs.quickInvite).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("invita con el email recortado, lo avisa y cierra", async () => {
    clubs.quickInvite.mockResolvedValue({ clubId: "c1", invitationId: "i1", expiresAt: "2026-12-30T00:00:00.000Z" });
    const { user, onClose, invalidate } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Email del admin"), "  nuevo@club.es ");
    await user.click(within(d).getByRole("button", { name: "Enviar invitación" }));

    await waitFor(() => expect(clubs.quickInvite).toHaveBeenCalledWith("nuevo@club.es"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toastMock.success).toHaveBeenCalledWith("Invitación enviada. Recibirá un email para activar.");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-clubs"] });
  });

  it("si el back la rechaza, enseña el error y se queda abierta", async () => {
    clubs.quickInvite.mockRejectedValue(new Error("Ese email ya tiene un club"));
    const { user, onClose } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Email del admin"), "dup@club.es");
    await user.click(within(d).getByRole("button", { name: "Enviar invitación" }));

    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("Ese email ya tiene un club"));
    expect(onClose).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
  });
});
