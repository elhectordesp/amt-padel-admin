/**
 * /mi-club/cuentas en A (R4 E3a): solo con el módulo encendido; las pestañas según el rol y la
 * tesorería, con `?tab=` (una que no existe o que el rol no ve cae en la primera); y, mientras
 * R4 E3b no las porte, «Socios del club» (alta, renombrar, activar y desactivar) y «Precios
 * especiales» (franjas validadas, activar y desactivar, y borrar con el aviso de «ya usado»), que
 * son las secciones de siempre montadas en «Ajustes». Port de `cuentas-page.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// La pestaña sale de ?tab=; los tests de socios y precios viven en «Ajustes»
const nav = vi.hoisted(() => ({ tab: "ajustes" as string | null }));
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
// La tesorería tiene sus propios tests: aquí solo importa que su pestaña la enseñe
vi.mock("@/components/admin/accounts-treasury-section", () => ({
  AccountsTreasurySection: ({ clubId }: { clubId: string }) => (
    <section aria-label="Tesorería del club">club {clubId}</section>
  ),
}));
const accounts = vi.hoisted(() => ({
  partners: { list: vi.fn(), create: vi.fn(), update: vi.fn() },
  partPrices: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import CuentasPage from "@/app/(a)/mi-club/cuentas/page";
import { toast } from "@/lib/toast";

const PRICES = [
  {
    id: "pp1", name: "Alumno", kind: "STUDENT", perCourt: false, active: true, displayOrder: 0,
    slots: [
      { daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "14:00", priceCents: 500 },
      { daysOfWeek: [1, 2, 3, 4, 5], startTime: "14:00", endTime: "22:00", priceCents: 550 },
    ],
  },
];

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
    nav.tab = "ajustes";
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
    accounts.partners.list.mockResolvedValue([
      { id: "s1", name: "Marta", active: true },
      { id: "s2", name: "Antiguo", active: false },
    ]);
    accounts.partners.create.mockResolvedValue({ id: "s3", name: "Luis", active: true });
    accounts.partners.update.mockResolvedValue({});
    accounts.partPrices.list.mockResolvedValue(PRICES);
    accounts.partPrices.create.mockResolvedValue({});
    accounts.partPrices.update.mockResolvedValue({});
    accounts.partPrices.remove.mockResolvedValue(undefined);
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
    expect(accounts.partners.list).not.toHaveBeenCalled();
    expect(accounts.partPrices.list).not.toHaveBeenCalled();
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
      expect(accounts.partners.list).not.toHaveBeenCalled();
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

    it("quien no es propietario ni gestor (recepción) solo ve Deudas, Tienda y Ajustes, y ?tab=resumen cae en Deudas", async () => {
      access.roles = ["RECEPTION"];
      nav.tab = "resumen";
      renderPage();
      // «Deudas» trae sus propias pestañas dentro: se cuentan las de la página
      expect(within(screen.getByRole("tablist", { name: "Cuentas" })).getAllByRole("tab").map((t) => t.textContent)).toEqual([
        "Deudas", "Tienda", "Ajustes",
      ]);
      expect(screen.getByRole("tab", { name: "Deudas" })).toHaveAttribute("aria-selected", "true");
      // Sin cuentas abiertas ni categorías: son de propietario y gestor
      expect(screen.queryByRole("region", { name: "Cuentas abiertas" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Resumen de cuentas" })).not.toBeInTheDocument();
      cleanup();
      nav.tab = "ajustes";
      renderPage();
      expect(await screen.findByText("Socios del club")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Categorías de gastos e ingresos" })).not.toBeInTheDocument();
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

    it("«Deudas» trae arriba las cuentas abiertas, y «Ajustes» las categorías", async () => {
      nav.tab = "deudas";
      const { unmount } = renderPage();
      expect(await screen.findByRole("region", { name: "Cuentas abiertas" })).toBeInTheDocument();
      unmount();
      nav.tab = "ajustes";
      renderPage();
      expect(await screen.findByRole("region", { name: "Categorías de gastos e ingresos" })).toBeInTheDocument();
      expect(await screen.findByText("Socios del club")).toBeInTheDocument();
    });
  });

  it("mientras no sabe si está activado, no dice que no lo esté", () => {
    clubState.value = { on: false, known: false, isError: false, refetch: vi.fn() };
    renderPage();
    expect(screen.queryByText(/no está activado/)).not.toBeInTheDocument();
  });

  describe("socios del club", () => {
    it("explica para qué sirven y lista activos y desactivados", async () => {
      renderPage();
      expect(await screen.findByText("Marta")).toBeInTheDocument();
      expect(screen.getByText(/a cuyo móvil llega un Bizum/)).toBeInTheDocument();
      expect(screen.getByText("Antiguo")).toBeInTheDocument();
      expect(screen.getByText("Desactivado")).toBeInTheDocument();
    });

    it("da de alta un socio con su nombre", async () => {
      renderPage();
      await screen.findByText("Marta");
      const add = screen.getByRole("button", { name: /Añadir socio/ });
      expect(add).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Nombre del nuevo socio"), { target: { value: "  Luis  " } });
      fireEvent.click(add);
      await waitFor(() => expect(accounts.partners.create).toHaveBeenCalledWith("c1", "Luis"));
    });

    it("renombra y desactiva o activa; no se borra", async () => {
      renderPage();
      await screen.findByText("Marta");
      fireEvent.click(screen.getByRole("button", { name: "Renombrar a Marta" }));
      fireEvent.change(screen.getByLabelText("Nuevo nombre del socio"), { target: { value: "Marta R." } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar el nombre" }));
      await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { name: "Marta R." }));

      const partners = within(screen.getByText("Socios del club").closest("section") as HTMLElement);
      fireEvent.click(partners.getByRole("button", { name: "Desactivar" }));
      await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s1", { active: false }));
      fireEvent.click(partners.getByRole("button", { name: "Activar" }));
      await waitFor(() => expect(accounts.partners.update).toHaveBeenCalledWith("c1", "s2", { active: true }));
      expect(screen.queryByRole("button", { name: /Borrar Marta/ })).not.toBeInTheDocument();
    });
  });

  describe("precios especiales", () => {
    const section = async () => within((await screen.findByText("Precios especiales")).closest("section") as HTMLElement);

    it("lista cada precio con su tipo, cómo se aplica y sus franjas", async () => {
      renderPage();
      const prices = await section();
      // El nombre y la etiqueta de su tipo
      expect(await prices.findAllByText("Alumno")).toHaveLength(2);
      expect(prices.getByText("Por jugador")).toBeInTheDocument();
      expect(prices.getByText("Lun–Vie · 09:00–14:00 · 5,00 €")).toBeInTheDocument();
      expect(prices.getByText("Lun–Vie · 14:00–22:00 · 5,50 €")).toBeInTheDocument();
    });

    it("un precio nuevo no se guarda sin nombre ni franja válida, y al guardar manda las franjas en céntimos", async () => {
      renderPage();
      const prices = await section();
      await prices.findByRole("button", { name: "Editar Alumno" });
      fireEvent.click(prices.getByRole("button", { name: /Nuevo precio/ }));
      const dialog = within(screen.getByRole("dialog", { name: "Nuevo precio" }));
      const save = dialog.getByRole("button", { name: "Guardar" });
      expect(save).toBeDisabled();

      fireEvent.change(dialog.getByLabelText("Nombre del precio"), { target: { value: "Amigo del club" } });
      expect(save).toBeDisabled();
      expect(dialog.getByRole("alert")).toHaveTextContent("elige al menos un día");
      fireEvent.click(dialog.getByRole("button", { name: "Lun" }));
      fireEvent.click(dialog.getByRole("button", { name: "Mié" }));
      fireEvent.change(dialog.getByLabelText("Desde de la franja 1"), { target: { value: "16:00" } });
      fireEvent.change(dialog.getByLabelText("Hasta de la franja 1"), { target: { value: "12:00" } });
      expect(dialog.getByRole("alert")).toHaveTextContent("anterior a la de fin");
      fireEvent.change(dialog.getByLabelText("Hasta de la franja 1"), { target: { value: "20:00" } });
      fireEvent.change(dialog.getByLabelText("Precio de la franja 1"), { target: { value: "4,5" } });
      expect(dialog.queryByRole("alert")).not.toBeInTheDocument();

      fireEvent.change(dialog.getByLabelText("Cómo se aplica el precio"), { target: { value: "court" } });
      fireEvent.click(save);
      await waitFor(() =>
        expect(accounts.partPrices.create).toHaveBeenCalledWith("c1", {
          name: "Amigo del club", kind: "SPECIAL", perCourt: true,
          slots: [{ daysOfWeek: [1, 3], startTime: "16:00", endTime: "20:00", priceCents: 450 }],
        }),
      );
    });

    it("editar sustituye las franjas y conserva si está activo y su orden", async () => {
      renderPage();
      const prices = await section();
      fireEvent.click(await prices.findByRole("button", { name: "Editar Alumno" }));
      const dialog = within(screen.getByRole("dialog", { name: "Editar precio" }));
      expect(dialog.getByLabelText("Precio de la franja 2")).toHaveValue("5,50");
      fireEvent.click(dialog.getByRole("button", { name: "Quitar la franja 2" }));
      fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp1", {
          name: "Alumno", kind: "STUDENT", perCourt: false, active: true, displayOrder: 0,
          slots: [{ daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "14:00", priceCents: 500 }],
        }),
      );
    });

    it("desactivar un precio lo manda inactivo con todo lo demás igual", async () => {
      renderPage();
      const prices = await section();
      fireEvent.click(await prices.findByRole("button", { name: "Desactivar" }));
      await waitFor(() =>
        expect(accounts.partPrices.update).toHaveBeenCalledWith(
          "c1", "pp1", expect.objectContaining({ active: false, name: "Alumno", slots: PRICES[0].slots }),
        ),
      );
    });

    it("borrar uno sin usar lo borra tras confirmar", async () => {
      renderPage();
      const prices = await section();
      fireEvent.click(await prices.findByRole("button", { name: "Borrar Alumno" }));
      fireEvent.click(await screen.findByRole("button", { name: "Sí, borrar" }));
      await waitFor(() => expect(accounts.partPrices.remove).toHaveBeenCalledWith("c1", "pp1"));
    });

    it("si ya se usó (ACCOUNTS_IN_USE) no se borra: ofrece desactivarlo", async () => {
      accounts.partPrices.remove.mockRejectedValue(Object.assign(new Error("En uso"), { code: "ACCOUNTS_IN_USE", status: 409 }));
      renderPage();
      const prices = await section();
      fireEvent.click(await prices.findByRole("button", { name: "Borrar Alumno" }));
      fireEvent.click(await screen.findByRole("button", { name: "Sí, borrar" }));
      fireEvent.click(await screen.findByRole("button", { name: "Desactivarlo" }));
      await waitFor(() =>
        expect(accounts.partPrices.update).toHaveBeenCalledWith("c1", "pp1", expect.objectContaining({ active: false })),
      );
      expect(toast.error).not.toHaveBeenCalled();
    });
  });
});
