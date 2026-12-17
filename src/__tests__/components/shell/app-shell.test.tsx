/**
 * El armazón del tema A (spec R1 §2.9 y §3): data-ui="a" y el ámbito A para el
 * Toaster mientras está montado, «Saltar al contenido», la puerta de acceso con
 * PageHeader y el menú de usuario.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  pathname: "/dashboard",
  role: "club" as "club" | "admin",
  can: (() => true) as (area: string, level?: string) => boolean,
  me: undefined as unknown,
  meError: false,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: state.can, known: state.me !== undefined }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({ data: state.me, isLoading: false, isError: state.meError }),
  roleLabel: () => "Super Admin",
  ME_QUERY_KEY: ["admin-me"],
}));
vi.mock("@/components/shell/notices-bell", () => ({ NoticesBell: () => null }));

import { AppShell } from "@/components/shell/app-shell";
import { SearchProvider } from "@/components/admin/search-context";
import { useUiScope } from "@/lib/ui-scope";

function ScopeProbe() {
  return <output data-testid="scope">{useUiScope()}</output>;
}

function renderShellWithClient(children: React.ReactNode = <p>Contenido de la página</p>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <SearchProvider>
        <ScopeProbe />
        <AppShell>{children}</AppShell>
      </SearchProvider>
    </QueryClientProvider>,
  );
  return { qc, ...view };
}

function renderShell(children?: React.ReactNode) {
  return renderShellWithClient(children);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.pathname = "/dashboard";
  state.role = "club";
  state.can = () => true;
  state.meError = false;
  state.me = {
    id: "u1",
    name: "Héctor Durá",
    activeClubId: "c1",
    clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER"] }],
  };
});

describe("AppShell", () => {
  it("pinta el tema A y, mientras está montado, los avisos de Providers también van en A", () => {
    const { unmount, container } = renderShell();
    expect(container.querySelector('[data-slot="app-shell"]')).toHaveAttribute("data-ui", "a");
    expect(screen.getByText("Contenido de la página").closest('[data-ui="a"]')).not.toBeNull();
    expect(screen.getByTestId("scope")).toHaveTextContent("a");
    unmount();

    render(<ScopeProbe />);
    expect(screen.getByTestId("scope")).toHaveTextContent("current");
  });

  it("«Saltar al contenido» es la primera parada del tabulador y lleva a <main id=contenido>", async () => {
    renderShell();
    await userEvent.tab();
    const skip = screen.getByRole("link", { name: "Saltar al contenido" });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute("href", "#contenido");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "contenido");
    expect(main).toHaveAttribute("tabindex", "-1");
  });

  it("la barra superior, el menú lateral y la barra inferior, con el club", () => {
    renderShell();
    expect(screen.getAllByRole("navigation", { name: "Menú principal" })).toHaveLength(2);
    expect(screen.getAllByText("Helike Padel Club").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Buscar (Ctrl K)" })).toBeInTheDocument();
  });

  it("sin acceso a la sección, «Sin acceso» con su PageHeader en lugar de la página", () => {
    state.pathname = "/caja";
    state.can = (area) => area !== "cash";
    renderShell();
    expect(screen.getByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
    expect(screen.getByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
    expect(screen.queryByText("Contenido de la página")).not.toBeInTheDocument();
  });

  it("si /auth/me falla: un solo aviso con «Reintentar» y el menú y la barra solo con «Hoy»", async () => {
    state.me = undefined;
    state.meError = true;
    const { qc } = renderShellWithClient();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("No se ha podido cargar tu cuenta");
    for (const menu of screen.getAllByRole("navigation", { name: "Menú principal" })) {
      expect(within(menu).getAllByRole("link").map((a) => a.textContent)).toEqual(["Hoy"]);
    }
    await userEvent.click(within(alerts[0]).getByRole("button", { name: "Reintentar" }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-me"] });
  });

  it("con la cuenta cargada, sin ese aviso", () => {
    renderShell();
    expect(screen.queryByText(/No se ha podido cargar tu cuenta/)).not.toBeInTheDocument();
  });

  it("Ctrl K abre su ventana de búsqueda, dentro del tema A", async () => {
    renderShell();
    await userEvent.keyboard("{Control>}k{/Control}");
    const dialog = await screen.findByRole("dialog", { name: "Buscar" });
    expect(dialog.closest('[data-ui="a"]')).not.toBeNull();
  });
});

describe("AppShell — menú de usuario", () => {
  const openUserMenu = async () => {
    await userEvent.click(screen.getByRole("button", { name: /Héctor Durá/ }));
    return screen.findByRole("menu");
  };

  it("nombre y rol del club; «Mi perfil» y «Cerrar sesión»", async () => {
    renderShell();
    expect(screen.getByRole("button", { name: /Héctor Durá/ })).toHaveTextContent("Propietario");
    const menu = await openUserMenu();
    expect(within(menu).getByRole("menuitem", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
    expect(within(menu).getByRole("menuitem", { name: "Cerrar sesión" })).toBeInTheDocument();
  });
});
