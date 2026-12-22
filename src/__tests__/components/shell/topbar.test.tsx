/**
 * Barra superior del tema A (spec R1 §3.3): el buscador con su atajo («Ctrl K»,
 * «⌘ K» en un Mac), la lupa del móvil, «Menú» de 640 a 1023 px, los avisos solo
 * para el equipo de un club y el menú de usuario.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ME = {
  id: "u1", name: "Héctor Durá", activeClubId: "c1",
  clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER", "MANAGER"] }],
};
const state = vi.hoisted(() => ({ role: "club" as "club" | "admin", me: undefined as unknown }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({ data: state.me }),
  roleLabel: (role: string | undefined) => (role ? "Super Admin" : ""),
}));
const toggle = vi.hoisted(() => vi.fn());
vi.mock("@/components/admin/search-context", () => ({ useSearch: () => ({ toggle, open: false, close: vi.fn() }) }));
vi.mock("@/components/shell/notices-bell", () => ({
  NoticesBell: ({ clubId }: { clubId: string }) => <span data-testid="campana">{clubId}</span>,
}));
vi.mock("@/components/admin/logout-modal", () => ({ LogoutModal: () => null }));

import { Topbar } from "@/components/shell/topbar";

function renderTopbar(onOpenMenu = vi.fn()) {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <Topbar menuOpen={false} onOpenMenu={onOpenMenu} />
    </QueryClientProvider>,
  );
}

const platform = Object.getOwnPropertyDescriptor(window.navigator, "platform");

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "club";
  state.me = ME;
});

afterEach(() => {
  if (platform) Object.defineProperty(window.navigator, "platform", platform);
  else delete (window.navigator as { platform?: string }).platform;
});

describe("Topbar", () => {
  it("el buscador es un botón «Buscar (Ctrl K)» con aspecto de campo, y la lupa en el móvil", async () => {
    renderTopbar();
    const field = screen.getByRole("button", { name: "Buscar (Ctrl K)" });
    expect(field).toHaveTextContent("Buscar cliente o torneo");
    expect(field).toHaveClass("hidden", "sm:flex");
    const lens = screen.getByRole("button", { name: "Buscar" });
    expect(lens).toHaveClass("sm:hidden");
    await userEvent.click(field);
    await userEvent.click(lens);
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it("en un Mac, el atajo es «⌘ K»", () => {
    Object.defineProperty(window.navigator, "platform", { value: "MacIntel", configurable: true });
    renderTopbar();
    expect(screen.getByRole("button", { name: "Buscar (⌘ K)" })).toHaveTextContent("⌘ K");
  });

  it("«Menú» (solo de 640 a 1023 px) abre el cajón", async () => {
    const onOpenMenu = vi.fn();
    renderTopbar(onOpenMenu);
    const menu = screen.getByRole("button", { name: "Menú" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(menu);
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it("el club, los avisos del club y el usuario con sus roles", () => {
    renderTopbar();
    expect(screen.getAllByText("Helike Padel Club").length).toBeGreaterThan(0);
    expect(screen.getByTestId("campana")).toHaveTextContent("c1");
    expect(screen.getByRole("button", { name: /Héctor Durá/ })).toHaveTextContent("Propietario · Gestor");
  });

  it("el menú de usuario mide 44 × 44 con el dedo (el avatar de 32 más 6 por lado)", () => {
    renderTopbar();
    const trigger = screen.getByRole("button", { name: /Héctor Durá/ });
    expect(trigger).toHaveClass("p-1", "pointer-coarse:p-1.5");
    expect(trigger.querySelector('[data-slot="avatar"]')).toHaveClass("size-8");
  });

  it("mientras no llega la cuenta, el menú de usuario se llama «Menú de usuario»", () => {
    state.me = undefined;
    renderTopbar();
    expect(screen.getByRole("button", { name: "Menú de usuario" })).toHaveAttribute("data-slot", "user-menu");
  });

  it("con la cuenta, su nombre sale del nombre y el rol, sin el de reserva", () => {
    renderTopbar();
    const trigger = screen.getByRole("button", { name: /Héctor Durá/ });
    expect(trigger).not.toHaveAttribute("aria-label");
  });

  it("AMT: sin la campana del club", () => {
    state.role = "admin";
    renderTopbar();
    expect(screen.queryByTestId("campana")).not.toBeInTheDocument();
  });

  it("AMT: el buscador habla de torneos y jugadores (no tiene clientes); el del club, de clientes y torneos", () => {
    state.role = "admin";
    renderTopbar();
    const field = screen.getByRole("button", { name: "Buscar (Ctrl K)" });
    expect(field).toHaveTextContent("Buscar torneo o jugador");
    expect(field).not.toHaveTextContent(/cliente/);
  });

  it("el club no ve el texto de AMT", () => {
    renderTopbar();
    expect(screen.getByRole("button", { name: "Buscar (Ctrl K)" })).toHaveTextContent("Buscar cliente o torneo");
    expect(screen.queryByText(/jugador/)).not.toBeInTheDocument();
  });

  it("AMT: sin nombre de club en la barra (trabaja con la plataforma, no con un club, aunque la cuenta traiga clubes) y con su rol en el menú de usuario", () => {
    state.role = "admin";
    state.me = { ...ME, name: "Admin AMT", role: "admin" };
    renderTopbar();
    expect(screen.queryByText("Helike Padel Club")).not.toBeInTheDocument();
    const user = screen.getByRole("button", { name: /Admin AMT/ });
    expect(user).toHaveTextContent("Super Admin");
  });
});
