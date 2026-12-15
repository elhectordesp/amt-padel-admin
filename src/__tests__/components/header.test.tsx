/**
 * El interruptor del diseño nuevo en el menú de usuario del tema actual
 * («Probar el diseño nuevo», spec R1 §2.9): sale solo con un bloque en ventana
 * para el rol de la sesión y la cuenta en CURRENT; al pulsarlo, PATCH, copia y
 * recarga. Con la tabla de verdad ya no queda ningún bloque en ventana (Hoy es
 * de todos), así que no sale a nadie; los tests montan otra para probar el
 * mecanismo hasta que R5 borre el interruptor.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Cookies from "js-cookie";
import type { UiARoute } from "@/lib/ui-routes";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));

const updatePanelDesign = vi.hoisted(() => vi.fn());
vi.mock("@/lib/account", () => ({ updatePanelDesign }));

const meMock = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: meMock.data }), roleLabel: () => "" }));

const roleMock = vi.hoisted(() => ({ role: "club" as "admin" | "club" }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: roleMock.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));

vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ can: () => true }) }));
vi.mock("@/lib/services/admin", () => ({ adminService: { stats: () => Promise.resolve({}) } }));
vi.mock("@/components/admin/search-context", () => ({ useSearch: () => ({ toggle: vi.fn() }) }));
vi.mock("@/components/admin/logout-modal", () => ({ LogoutModal: () => null }));
vi.mock("@/components/admin/club-notices-bell", () => ({ ClubNoticesBell: () => null }));

// `table` monta otra tabla de rutas A para cada caso; sin ella, la de verdad
const uiRoutes = vi.hoisted(() => ({ table: undefined as readonly UiARoute[] | undefined }));
vi.mock("@/lib/ui-routes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ui-routes")>();
  return {
    ...real,
    uiAWindowOpenFor: (role: Parameters<typeof real.uiAWindowOpenFor>[0]) =>
      real.uiAWindowOpenFor(role, uiRoutes.table ?? real.UI_A_ROUTES),
  };
});

import { Header } from "@/components/admin/header";

const R1_WINDOW: readonly UiARoute[] = [{ path: "/dashboard", block: "R1", state: "window", roles: ["club"] }];
const OPTION = "Probar el diseño nuevo";

const reload = vi.fn();

function renderHeader() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Header title="Hoy" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Héctor/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  uiRoutes.table = undefined;
  roleMock.role = "club";
  meMock.data = { id: "u1", name: "Héctor Durá", panelDesign: "CURRENT" };
  Cookies.remove("amt_ui");
  Object.defineProperty(window, "location", { value: { href: "", reload }, writable: true });
});

describe("Header — «Probar el diseño nuevo»", () => {
  it("sin ningún bloque en ventana no sale, aunque la cuenta participe", () => {
    uiRoutes.table = [];
    renderHeader();
    expect(screen.getByRole("menuitem", { name: "Cerrar sesión" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: OPTION })).not.toBeInTheDocument();
  });

  it("con la tabla de verdad (Hoy es de todos, sin ventana) no sale ni a un club con la cuenta en CURRENT", () => {
    renderHeader();
    expect(screen.getByRole("menuitem", { name: "Cerrar sesión" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: OPTION })).not.toBeInTheDocument();
  });

  it("con R1 en ventana y la cuenta en CURRENT sale; al pulsarla: PATCH, copia y recarga", async () => {
    uiRoutes.table = R1_WINDOW;
    updatePanelDesign.mockResolvedValueOnce(undefined);
    renderHeader();

    fireEvent.click(screen.getByRole("menuitem", { name: OPTION }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(updatePanelDesign).toHaveBeenCalledWith("NEW");
    expect(Cookies.get("amt_ui")).toBe("a");
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it.each([["NEW"], [null], [undefined]] as const)("con la cuenta en %s no sale", (panelDesign) => {
    uiRoutes.table = R1_WINDOW;
    meMock.data = { id: "u1", name: "Héctor Durá", panelDesign };
    renderHeader();
    expect(screen.queryByRole("menuitem", { name: OPTION })).not.toBeInTheDocument();
  });

  it("si la ventana no es para su rol (admin en R1), no sale: no cambiaría nada de lo que ve", () => {
    uiRoutes.table = R1_WINDOW;
    roleMock.role = "admin";
    renderHeader();
    expect(screen.queryByRole("menuitem", { name: OPTION })).not.toBeInTheDocument();
  });

  it("si el back lo rechaza, avisa con su texto, no escribe la copia ni recarga", async () => {
    uiRoutes.table = R1_WINDOW;
    updatePanelDesign.mockRejectedValueOnce(new Error("Tu cuenta no está en la prueba del diseño nuevo"));
    renderHeader();

    fireEvent.click(screen.getByRole("menuitem", { name: OPTION }));

    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith("Tu cuenta no está en la prueba del diseño nuevo"),
    );
    expect(Cookies.get("amt_ui")).toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
  });
});
