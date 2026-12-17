/**
 * `/aceptar-invitacion` (R5 E3a): el marco A, el enlace sin token y activar la
 * cuenta del club con el token de la invitación.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const params = vi.hoisted(() => ({ token: "tok-1" as string | null }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => ({ get: (k: string) => (k === "token" ? params.token : null) }),
}));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  acceptClubInvite: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AcceptInvitationForm } from "../../../app/aceptar-invitacion/accept-form";
import { acceptClubInvite } from "@/lib/auth";
import { toast } from "@/lib/toast";

const mockAccept = vi.mocked(acceptClubInvite);

beforeEach(() => {
  vi.clearAllMocks();
  params.token = "tok-1";
  mockAccept.mockResolvedValue(undefined as never);
});

async function fillAndSubmit(password = "ClaveNueva1", confirm = password) {
  await userEvent.type(screen.getByLabelText("Tu nombre"), "Marta Gil");
  await userEvent.type(screen.getByLabelText("Contraseña"), password);
  await userEvent.type(screen.getByLabelText("Confirmar contraseña"), confirm);
  await userEvent.click(screen.getByRole("button", { name: "Activar mi cuenta" }));
}

describe("AcceptInvitationForm", () => {
  it("va en el marco A y cuenta en el lateral qué hace el panel del club", () => {
    const { container } = render(<AcceptInvitationForm />);
    expect(container.querySelector('[data-slot="auth-frame"]')).toHaveAttribute("data-ui", "a");
    expect(screen.getByText("Gestiona los torneos de tu club")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Activa tu cuenta" })).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/D4AF37/i);
  });

  it("sin token en el enlace: «Enlace inválido» y nada que rellenar", () => {
    params.token = null;
    const { container } = render(<AcceptInvitationForm />);
    expect(screen.getByRole("heading", { name: "Enlace inválido" })).toBeInTheDocument();
    expect(screen.getByText(/pide al equipo de AMT que te reenvíe la invitación/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar mi cuenta" })).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="auth-frame"]')).toHaveAttribute("data-ui", "a");
  });

  it("activa la cuenta con el token, el nombre y la contraseña, avisa y entra en el panel", async () => {
    render(<AcceptInvitationForm />);
    await fillAndSubmit();
    await waitFor(() => expect(mockAccept).toHaveBeenCalledWith("tok-1", "Marta Gil", "ClaveNueva1"));
    expect(toast.success).toHaveBeenCalledWith("¡Cuenta activada! Redirigiendo al panel…");
    expect(router.replace).toHaveBeenCalledWith("/dashboard");
  });

  it("no manda una contraseña que el back rechazaría, ni dos distintas", async () => {
    render(<AcceptInvitationForm />);
    await fillAndSubmit("sinmayuscula");
    expect(await screen.findByText("Mínimo 8 caracteres, una mayúscula y un número")).toBeInTheDocument();
    expect(mockAccept).not.toHaveBeenCalled();
  });

  it("si no coinciden, lo dice en la repetición", async () => {
    render(<AcceptInvitationForm />);
    await fillAndSubmit("ClaveNueva1", "ClaveNueva2");
    expect(await screen.findByText("Las contraseñas no coinciden")).toBeInTheDocument();
    expect(mockAccept).not.toHaveBeenCalled();
  });

  it("si el servidor la rechaza, enseña el motivo (también en un aviso) y no entra", async () => {
    mockAccept.mockRejectedValueOnce(new Error("La invitación ha caducado"));
    render(<AcceptInvitationForm />);
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent("La invitación ha caducado");
    expect(toast.error).toHaveBeenCalledWith("La invitación ha caducado");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("«Mostrar contraseña» enseña las dos a la vez", async () => {
    render(<AcceptInvitationForm />);
    await userEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirmar contraseña")).toHaveAttribute("type", "text");
  });
});
