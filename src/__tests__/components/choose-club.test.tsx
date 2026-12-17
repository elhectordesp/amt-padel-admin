/**
 * `/elegir-club` (R5 E3a): el marco A y los tres casos de quien entra con
 * sesión de jugador: ningún club (sin acceso), uno (entra solo) o varios (elige).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  activateClub: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  removeTokens: vi.fn(),
}));
const admin = vi.hoisted(() => ({ me: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));

import { ChooseClub } from "../../../app/elegir-club/choose-club";
import { activateClub, logout } from "@/lib/auth";
import { removeTokens } from "@/lib/api";
import { toast } from "@/lib/toast";

const CLUBS = [
  { clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER", "MANAGER"] },
  { clubId: "c2", clubName: "Club Pádel Ribera", roles: ["RECEPTION"] },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ChooseClub />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  admin.me.mockResolvedValue({ clubs: CLUBS });
  vi.mocked(activateClub).mockResolvedValue(undefined as never);
});

describe("ChooseClub", () => {
  it("con varios clubes, los lista con sus roles, en el marco A ancho y sin el dorado", async () => {
    const { container } = renderPage();
    expect(await screen.findByRole("button", { name: /Helike Padel Club/ })).toHaveTextContent("Propietario · Gestor");
    expect(screen.getByRole("button", { name: /Club Pádel Ribera/ })).toHaveTextContent("Recepción");
    const frame = container.querySelector('[data-slot="auth-frame"]');
    expect(frame).toHaveAttribute("data-ui", "a");
    expect(frame?.querySelector("main > div")).toHaveClass("max-w-[480px]");
    expect(screen.getByRole("heading", { level: 1, name: "¿Con qué club trabajas?" })).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/D4AF37/i);
  });

  it("mientras llega la lista, un esqueleto", () => {
    admin.me.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
  });

  it("al elegir uno, entra con ese club y va a la portada; los demás se bloquean mientras tanto", async () => {
    let finish!: () => void;
    vi.mocked(activateClub).mockImplementationOnce(() => new Promise((r) => { finish = () => r(undefined as never); }));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Club Pádel Ribera/ }));
    expect(activateClub).toHaveBeenCalledWith("c2");
    expect(screen.getByRole("button", { name: /Club Pádel Ribera/ })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: /Helike Padel Club/ })).toBeDisabled();
    finish();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("con un solo club, entra sin preguntar", async () => {
    admin.me.mockResolvedValue({ clubs: [CLUBS[0]] });
    renderPage();
    await waitFor(() => expect(activateClub).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("sin ningún club, fuera: sin sesión y al acceso con el motivo «sin acceso»", async () => {
    admin.me.mockResolvedValue({ clubs: [] });
    renderPage();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?motivo=sin-acceso"));
    expect(removeTokens).toHaveBeenCalled();
    expect(activateClub).not.toHaveBeenCalled();
  });

  it("si no se puede entrar en el club, lo dice y deja elegir otro", async () => {
    vi.mocked(activateClub).mockRejectedValueOnce(new Error("Tu club está desactivado"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Helike Padel Club/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu club está desactivado");
    expect(toast.error).toHaveBeenCalledWith("Tu club está desactivado");
    expect(screen.getByRole("button", { name: /Club Pádel Ribera/ })).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("si falla la lista, lo dice y se puede cerrar la sesión", async () => {
    admin.me.mockRejectedValue(new Error("caída"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar tu lista de clubes. Vuelve a iniciar sesión.");
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(logout).toHaveBeenCalled();
  });
});
