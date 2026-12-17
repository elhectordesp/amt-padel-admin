/**
 * `/invitacion-equipo` (R5 E3a): el marco A y los cuatro caminos del enlace del
 * email: sin token, sin sesión (a entrar y volver), con sesión (acepta y entra)
 * y con la cuenta equivocada.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const params = vi.hoisted(() => ({ token: "tok 1" as string | null }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => ({ get: (k: string) => (k === "token" ? params.token : null) }),
}));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  acceptStaffInvitation: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getToken: vi.fn(),
  removeTokens: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AcceptStaffInvitation } from "../../../app/invitacion-equipo/accept-staff-invitation";
import { acceptStaffInvitation, INVITATION_WRONG_ACCOUNT_MESSAGE } from "@/lib/auth";
import { getToken, removeTokens } from "@/lib/api";
import { toast } from "@/lib/toast";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AcceptStaffInvitation />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  params.token = "tok 1";
  vi.mocked(getToken).mockReturnValue("jwt");
  vi.mocked(acceptStaffInvitation).mockResolvedValue({ clubName: "Helike Padel Club" } as never);
});

describe("AcceptStaffInvitation", () => {
  it("sin token: «Enlace inválido», en el marco A", () => {
    params.token = null;
    const { container } = renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Enlace inválido" })).toBeInTheDocument();
    expect(screen.getByText(/pide al propietario del club que te lo reenvíe/)).toBeInTheDocument();
    expect(container.querySelector('[data-slot="auth-frame"]')).toHaveAttribute("data-ui", "a");
    expect(acceptStaffInvitation).not.toHaveBeenCalled();
  });

  it("sin sesión, va a entrar y vuelve aquí con el mismo enlace", async () => {
    vi.mocked(getToken).mockReturnValue(undefined as never);
    renderPage();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        `/login?from=${encodeURIComponent("/invitacion-equipo?token=tok%201")}`,
      ),
    );
    expect(acceptStaffInvitation).not.toHaveBeenCalled();
  });

  it("con sesión, acepta con el token, avisa del club y entra; mientras tanto, «Aceptando la invitación…»", async () => {
    const { container } = renderPage();
    expect(screen.getByRole("heading", { name: "Aceptando la invitación…" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    await waitFor(() => expect(acceptStaffInvitation).toHaveBeenCalledWith("tok 1"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(toast.success).toHaveBeenCalledWith("Ya formas parte del equipo de Helike Padel Club");
    expect(container.innerHTML).not.toMatch(/D4AF37/i);
  });

  it("si falla, lo dice con su motivo y no ofrece cambiar de cuenta", async () => {
    vi.mocked(acceptStaffInvitation).mockRejectedValueOnce(new Error("La invitación ha caducado"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("La invitación ha caducado");
    expect(screen.getByRole("heading", { name: "No se pudo aceptar la invitación" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrar con otra cuenta" })).not.toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("con la cuenta equivocada, «Entrar con otra cuenta» cierra la sesión y vuelve a entrar", async () => {
    vi.mocked(acceptStaffInvitation).mockRejectedValueOnce(new Error(INVITATION_WRONG_ACCOUNT_MESSAGE));
    const realLocation = window.location;
    const assigned: string[] = [];
    Object.defineProperty(window, "location", {
      configurable: true,
      value: new Proxy(realLocation, {
        get: (target, prop) => Reflect.get(target, prop),
        set: (_t, prop, value) => {
          if (prop === "href") assigned.push(String(value));
          return true;
        },
      }),
    });
    try {
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Entrar con otra cuenta" }));
      expect(removeTokens).toHaveBeenCalled();
      expect(assigned).toEqual([`/login?from=${encodeURIComponent("/invitacion-equipo?token=tok%201")}`]);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: realLocation });
    }
  });
});
