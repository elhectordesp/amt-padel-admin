/**
 * El armazón del tema A (spec R1 §2.9 y §3): data-ui="a" y el ámbito A para el
 * Toaster mientras está montado, la copia del ajuste, «Saltar al contenido»,
 * la puerta de acceso con PageHeader y «Volver al diseño anterior» en el menú
 * de usuario (solo con un bloque en ventana y la cuenta en NEW).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Cookies from "js-cookie";

const state = vi.hoisted(() => ({
  pathname: "/dashboard",
  role: "club" as "club" | "admin",
  can: (() => true) as (area: string, level?: string) => boolean,
  me: undefined as unknown,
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
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: state.can }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({ data: state.me, isLoading: false, isError: false }),
  roleLabel: () => "Super Admin",
  ME_QUERY_KEY: ["admin-me"],
}));
const updatePanelDesign = vi.hoisted(() => vi.fn());
vi.mock("@/lib/account", () => ({ updatePanelDesign }));
const toastMock = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
vi.mock("@/components/ui-copy-sync", () => ({ UiCopySync: () => <span data-testid="ui-copy-sync" /> }));
vi.mock("@/components/shell/notices-bell", () => ({ NoticesBell: () => null }));

import { AppShell } from "@/components/shell/app-shell";
import { SearchProvider } from "@/components/admin/search-context";
import { useUiScope } from "@/lib/ui-scope";

function ScopeProbe() {
  return <output data-testid="scope">{useUiScope()}</output>;
}

const reload = vi.fn();

function renderShell(children: React.ReactNode = <p>Contenido de la página</p>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SearchProvider>
        <ScopeProbe />
        <AppShell>{children}</AppShell>
      </SearchProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.pathname = "/dashboard";
  state.role = "club";
  state.can = () => true;
  state.me = {
    id: "u1",
    name: "Héctor Durá",
    panelDesign: "NEW",
    activeClubId: "c1",
    clubs: [{ clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER"] }],
  };
  Cookies.set("amt_ui", "a");
  Object.defineProperty(window, "location", { value: { href: "", reload }, writable: true });
});

describe("AppShell", () => {
  it("pinta el tema A y, mientras está montado, los avisos de Providers también van en A", () => {
    const { unmount, container } = renderShell();
    expect(container.querySelector('[data-slot="app-shell"]')).toHaveAttribute("data-ui", "a");
    expect(screen.getByText("Contenido de la página").closest('[data-ui="a"]')).not.toBeNull();
    expect(screen.getByTestId("scope")).toHaveTextContent("a");
    expect(screen.getByTestId("ui-copy-sync")).toBeInTheDocument();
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
    state.pathname = "/ui-a/caja";
    state.can = (area) => area !== "cash";
    renderShell();
    expect(screen.getByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
    expect(screen.getByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
    expect(screen.queryByText("Contenido de la página")).not.toBeInTheDocument();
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

  it("con la cuenta en NEW: «Volver al diseño anterior» hace PATCH a CURRENT, borra la copia y recarga", async () => {
    updatePanelDesign.mockResolvedValueOnce(undefined);
    renderShell();
    const menu = await openUserMenu();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Volver al diseño anterior" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(updatePanelDesign).toHaveBeenCalledWith("CURRENT");
    expect(Cookies.get("amt_ui")).toBeUndefined();
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("si el back lo rechaza, avisa con su texto y no toca la copia ni recarga", async () => {
    updatePanelDesign.mockRejectedValueOnce(new Error("Tu cuenta no está en la prueba del diseño nuevo"));
    renderShell();
    const menu = await openUserMenu();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Volver al diseño anterior" }));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("Tu cuenta no está en la prueba del diseño nuevo"));
    expect(Cookies.get("amt_ui")).toBe("a");
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([["CURRENT"], [null], [undefined]] as const)("con la cuenta en %s no sale", async (panelDesign) => {
    state.me = { ...(state.me as object), panelDesign };
    renderShell();
    const menu = await openUserMenu();
    expect(within(menu).queryByRole("menuitem", { name: "Volver al diseño anterior" })).not.toBeInTheDocument();
  });

  it("sin ventana para su rol (AMT en R1), no sale aunque la cuenta esté en NEW", async () => {
    state.role = "admin";
    renderShell();
    const menu = await openUserMenu();
    expect(within(menu).queryByRole("menuitem", { name: "Volver al diseño anterior" })).not.toBeInTheDocument();
  });
});
