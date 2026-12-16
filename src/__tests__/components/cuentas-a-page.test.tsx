/**
 * /mi-club/cuentas en A (R4 E3a y E3b): solo con el módulo encendido; las pestañas según el rol y
 * la tesorería, con `?tab=` (una que no existe o que el rol no ve cae en la primera); y qué monta
 * cada una. El contenido de cada pestaña tiene sus propios tests (`cuentas-a-*.test.tsx`): aquí
 * las piezas se sustituyen por un rótulo con el club que reciben. Port de `cuentas-page.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

// La pestaña sale de ?tab=
const nav = vi.hoisted(() => ({ tab: null as string | null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/mi-club/cuentas",
  useSearchParams: () => new URLSearchParams(nav.tab ? `tab=${nav.tab}` : ""),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const ledger = vi.hoisted(() => ({
  categories: { list: vi.fn() },
  entries: { list: vi.fn() },
  recurring: { list: vi.fn() },
  openAccounts: { list: vi.fn() },
}));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
const coaches = vi.hoisted(() => ({
  overview: vi.fn(),
  rates: { list: vi.fn() },
  extraHours: { list: vi.fn() },
}));
vi.mock("@/lib/services/coaches", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/coaches")>()),
  coachesService: coaches,
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
// La ocupación tiene sus propios tests: aquí solo importa que su pestaña la enseñe
vi.mock("@/components/admin/cuentas-a/occupancy", () => ({
  Occupancy: ({ clubId }: { clubId: string }) => <section aria-label="Ocupación de pistas">club {clubId}</section>,
}));
// El resumen tiene sus propios tests
vi.mock("@/components/admin/cuentas-a/summary", () => ({
  Summary: ({ clubId }: { clubId: string }) => <section aria-label="Resumen de cuentas">club {clubId}</section>,
}));
const session = vi.hoisted(() => ({ role: "club" as string | null, clubId: "c1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => session,
  isClub: (r: string | null) => r === "club",
}));
const access = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: access.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(access.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const clubState = vi.hoisted(() => ({ value: { on: true, known: true, isError: false, refetch: vi.fn() } }));
const treasury = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useClubAccounts: () => ({ ...clubState.value, treasuryOn: treasury.on }),
  // La cabecera (PageHeader) lee de aquí si el menú lleva «Cuentas»
  useAccountsEnabled: () => clubState.value.on,
}));
// Tesorería, socios y reparto, deudas, tienda y ajustes tienen sus propios tests: aquí solo
// importa que su pestaña los monte con lo que toca
vi.mock("@/components/admin/cuentas-a/treasury", () => ({
  Treasury: ({ clubId }: { clubId: string }) => <section aria-label="Tesorería del club">club {clubId}</section>,
}));
vi.mock("@/components/admin/cuentas-a/profit", () => ({
  Profit: ({ clubId }: { clubId: string }) => <section aria-label="Socios y reparto del club">club {clubId}</section>,
}));
vi.mock("@/components/admin/cuentas-a/debts", () => ({
  Debts: ({ clubId }: { clubId: string }) => <section aria-label="Deudas del club">club {clubId}</section>,
}));
vi.mock("@/components/admin/cuentas-a/shop", () => ({
  Shop: ({ clubId }: { clubId: string }) => <section aria-label="Tienda del club">club {clubId}</section>,
}));
vi.mock("@/components/admin/cuentas-a/settings", () => ({
  Settings: ({ clubId, treasuryOn }: { clubId: string; treasuryOn?: boolean }) => (
    <section aria-label="Ajustes de cuentas">
      club {clubId} · tesorería {treasuryOn ? "encendida" : "apagada"}
    </section>
  ),
}));

import CuentasPage from "@/app/(a)/mi-club/cuentas/page";

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <CuentasPage />
    </QueryClientProvider>,
  );
}

describe("página Cuentas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Segmented mide la pantalla: en el PC, los segmentos
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    clubState.value = { on: true, known: true, isError: false, refetch: vi.fn() };
    treasury.on = false;
    nav.tab = null;
    session.role = "club";
    session.clubId = "c1";
    access.roles = ["OWNER"];
    ledger.categories.list.mockResolvedValue([]);
    ledger.entries.list.mockResolvedValue({
      items: [], total: 0, page: 1, pageSize: 50,
      totals: { incomeCents: 0, expenseCents: 0, pendingCents: 0 },
    });
    ledger.recurring.list.mockResolvedValue([]);
    ledger.openAccounts.list.mockResolvedValue([]);
    coaches.overview.mockResolvedValue({
      month: "2026-11", coaches: [],
      totals: { accruedCents: 0, paidCents: 0, owedCents: 0, previousOwedCents: 0 },
    });
    coaches.rates.list.mockResolvedValue([]);
    coaches.extraHours.list.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("cabecera «Cuentas» con su pestaña de lista", async () => {
    nav.tab = null;
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Cuentas" })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "Cuentas" })).toBeInTheDocument();
  });

  it("con el módulo apagado, lo dice y no pide nada", async () => {
    clubState.value = { on: false, known: true, isError: false, refetch: vi.fn() };
    renderPage();
    expect(screen.getByText(/no está activado en tu club/)).toBeInTheDocument();
    expect(screen.getByText(/pídeselo a AMT/)).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(ledger.categories.list).not.toHaveBeenCalled();
    expect(ledger.entries.list).not.toHaveBeenCalled();
  });

  it("si no llega el club, lo dice con «Reintentar»", () => {
    const refetch = vi.fn();
    clubState.value = { on: false, known: false, isError: true, refetch };
    renderPage();
    expect(screen.getByText("No se pudo cargar tu club")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(refetch).toHaveBeenCalled();
  });

  it("quien no es de un club (AMT) no ve las cuentas de nadie", () => {
    session.role = "admin";
    session.clubId = null;
    renderPage();
    expect(screen.getByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  describe("pestañas (?tab=)", () => {
    it("sin ?tab= abre «Resumen» y ofrece las siete pestañas", async () => {
      nav.tab = null;
      renderPage();
      const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
      expect(tabs).toEqual(["Resumen", "Gastos e ingresos", "Entrenadores", "Ocupación", "Deudas", "Tienda", "Ajustes"]);
      expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("region", { name: "Resumen de cuentas" })).toHaveTextContent("club c1");
      // Lo de otras pestañas no se pide
      expect(ledger.entries.list).not.toHaveBeenCalled();
      expect(ledger.categories.list).not.toHaveBeenCalled();
    });

    it("?tab=gastos enseña «Gastos e ingresos»", async () => {
      nav.tab = "gastos";
      renderPage();
      expect(screen.getByRole("tab", { name: "Gastos e ingresos" })).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByRole("region", { name: "Gastos e ingresos" })).toBeInTheDocument();
    });

    it("?tab=entrenadores enseña «Entrenadores»", async () => {
      nav.tab = "entrenadores";
      renderPage();
      expect(screen.getByRole("tab", { name: "Entrenadores" })).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByRole("region", { name: "Entrenadores" })).toBeInTheDocument();
    });

    it("?tab=ocupacion enseña la ocupación de pistas del club", () => {
      nav.tab = "ocupacion";
      renderPage();
      expect(screen.getByRole("tab", { name: "Ocupación" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("region", { name: "Ocupación de pistas" })).toHaveTextContent("club c1");
    });

    it("«Tesorería» y «Socios y reparto» solo salen con la tesorería encendida, entre «Ocupación» y «Deudas»", () => {
      nav.tab = "tesoreria";
      renderPage();
      // Apagada: las pestañas no existen y ?tab=tesoreria cae en la primera
      expect(screen.queryByRole("tab", { name: "Tesorería" })).not.toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: "Socios y reparto" })).not.toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
      cleanup();
      treasury.on = true;
      renderPage();
      expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
        "Resumen", "Gastos e ingresos", "Entrenadores", "Ocupación", "Tesorería", "Socios y reparto", "Deudas", "Tienda", "Ajustes",
      ]);
      expect(screen.getByRole("tab", { name: "Tesorería" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("region", { name: "Tesorería del club" })).toHaveTextContent("club c1");
    });

    it("un ?tab= que no existe cae en la primera", () => {
      nav.tab = "inventada";
      renderPage();
      expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
    });

    it("sin el área «accounts» (recepción, entrenador) no hay pestañas ni se pide nada, sea cual sea ?tab=", () => {
      for (const roles of [["RECEPTION"], ["COACH"]]) {
        for (const tab of ["resumen", "deudas", "tienda", "ajustes"]) {
          access.roles = roles;
          nav.tab = tab;
          const { unmount } = renderPage();
          expect(screen.getByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
          expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
          for (const name of ["Deudas del club", "Tienda del club", "Ajustes de cuentas", "Resumen de cuentas"]) {
            expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
          }
          unmount();
        }
      }
      expect(ledger.categories.list).not.toHaveBeenCalled();
    });

    it("el gestor ve las nueve pestañas con la tesorería encendida", () => {
      access.roles = ["MANAGER"];
      treasury.on = true;
      renderPage();
      expect(screen.getAllByRole("tab")).toHaveLength(9);
    });

    it("pulsar una pestaña la pone en la URL sin recargar ni navegar", () => {
      nav.tab = "gastos";
      const replaceState = vi.spyOn(window.history, "replaceState");
      renderPage();
      fireEvent.click(screen.getByRole("tab", { name: "Deudas" }));
      expect(replaceState).toHaveBeenCalledWith(null, "", "/mi-club/cuentas?tab=deudas");
      expect(screen.getByRole("tab", { name: "Deudas" })).toHaveAttribute("aria-selected", "true");
    });

    it("un enlace de la propia página que cambia ?tab= (los avisos de «Requiere atención») cambia la pestaña", () => {
      nav.tab = "resumen";
      const { rerender } = renderPage();
      fireEvent.click(screen.getByRole("tab", { name: "Ocupación" }));
      expect(screen.getByRole("tab", { name: "Ocupación" })).toHaveAttribute("aria-selected", "true");
      nav.tab = "gastos";
      rerender(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <CuentasPage />
        </QueryClientProvider>,
      );
      expect(screen.getByRole("tab", { name: "Gastos e ingresos" })).toHaveAttribute("aria-selected", "true");
    });

    it("?tab=socios enseña «Socios y reparto», y ?tab=tienda y ?tab=deudas, la tienda y las deudas", () => {
      treasury.on = true;
      nav.tab = "socios";
      const { unmount } = renderPage();
      expect(screen.getByRole("tab", { name: "Socios y reparto" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("region", { name: "Socios y reparto del club" })).toHaveTextContent("club c1");
      unmount();
      nav.tab = "tienda";
      const second = renderPage();
      expect(screen.getByRole("region", { name: "Tienda del club" })).toHaveTextContent("club c1");
      second.unmount();
      nav.tab = "deudas";
      renderPage();
      // Las cuentas abiertas ya van dentro de «Deudas»: la página no las monta aparte
      expect(screen.getByRole("region", { name: "Deudas del club" })).toHaveTextContent("club c1");
    });

    it("«Ajustes» monta los ajustes con la tesorería que tenga el club y, debajo, las categorías", async () => {
      nav.tab = "ajustes";
      const { unmount } = renderPage();
      expect(screen.getByRole("region", { name: "Ajustes de cuentas" })).toHaveTextContent("club c1 · tesorería apagada");
      expect(await screen.findByRole("region", { name: "Categorías de gastos e ingresos" })).toBeInTheDocument();
      unmount();
      treasury.on = true;
      renderPage();
      expect(screen.getByRole("region", { name: "Ajustes de cuentas" })).toHaveTextContent("club c1 · tesorería encendida");
    });
  });

  it("mientras no sabe si está activado, no dice que no lo esté", () => {
    clubState.value = { on: false, known: false, isError: false, refetch: vi.fn() };
    renderPage();
    expect(screen.queryByText(/no está activado/)).not.toBeInTheDocument();
  });
});
