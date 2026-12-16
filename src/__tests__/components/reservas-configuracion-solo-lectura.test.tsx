/**
 * Configuración de las reservas (Mi club): quien escribe la configuración
 * («settings») la edita; quien solo la lee (Recepción) la ve entera, sin
 * botones de guardar, crear, editar ni borrar. Un test por página: ajustes,
 * normas, extras, pistas y activación.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/components/admin/header", () => ({
  Header: ({ title }: { title: string }) => <div data-testid="header">{title}</div>,
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const courtsMock = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { courts: courtsMock, players: { search: vi.fn() } } }));
const svc = vi.hoisted(() => ({
  config: { get: vi.fn(), update: vi.fn() },
  rules: { get: vi.fn(), update: vi.fn() },
  extras: { list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn() },
  courtDurations: { list: vi.fn(), replace: vi.fn() },
  activation: { state: vi.fn(), request: vi.fn(), publish: vi.fn() },
  testers: { list: vi.fn(), add: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import ConfiguracionPage from "../../../app/(a)/mi-club/reservas/configuracion/page";
import NormasPage from "../../../app/(a)/mi-club/reservas/normas/page";
import ExtrasPage from "../../../app/(a)/mi-club/reservas/extras/page";
import PistasPage from "../../../app/(a)/mi-club/reservas/pistas/page";
import ActivacionPage from "../../../app/(a)/mi-club/reservas/activacion/page";

const CONFIG = {
  cancellationWindowHours: 12, minBookingAheadMinutes: 60, maxBookingAheadDays: 14,
  strictModeEnabled: false, strictFrom: null, strictTo: null,
  advanceRuleEnabled: false, advanceRuleFrom: null, advanceRuleTo: null, advanceRuleMinutes: null,
  openMatchEnabled: true, openMatchMinPlayers: 4, openMatchAdminWarnHoursBefore: 24, openMatchAutoCancelHoursBefore: 4,
  resultEntryWindowDays: 3, resultMaxExtensions: 1, autoAcceptThreshold: 3, allowGuestPlayers: true,
  welcomeMessageMarkdown: null, notifyAdminViaPush: true, notifyAdminViaEmail: true, memberDiscountPercent: 0,
};

const EXTRA = {
  id: "x1", clubId: "c1", name: "Luz", description: "Iluminación", priceCents: 300,
  mandatory: false, autoApplyAfterSunset: true, active: true, displayOrder: 0,
};

const COURT = { id: "p1", clubId: "c1", name: "Pista 1", isIndoor: false, isCentral: false, active: true, type: "DOUBLES" };

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const READ_ONLY = (_area: string, level = "read") => level === "read";

describe("Configuración de reservas con un rol de solo lectura", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Segmented (el modo de las reglas de reserva) mide la pantalla: en el PC, los segmentos
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    accessMock.can.mockReturnValue(true);
    svc.config.get.mockResolvedValue(CONFIG);
    svc.rules.get.mockResolvedValue({ rulesMarkdown: "# Normas\n\n- Calzado de pista", version: "v1" });
    svc.extras.list.mockResolvedValue([EXTRA]);
    svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p1", minutes: 90, isDefault: true }]);
    courtsMock.list.mockResolvedValue([COURT]);
    svc.activation.state.mockResolvedValue({
      status: "INACTIVE", activeTesterCount: 0, bookingPublicAt: null, bookingActivationRequestedAt: null,
      readiness: { ready: true, checks: [] },
    });
    svc.testers.list.mockResolvedValue([
      { id: "t1", userId: "u1", validUntil: "2026-12-01T10:00:00.000Z", user: { name: "Ana Tester", email: "ana@example.com" } },
    ]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("ajustes", () => {
    it("con escritura: los campos se pueden cambiar y el primer cambio saca el «Guardar» del pie", async () => {
      renderPage(<ConfiguracionPage />);
      const first = (await screen.findAllByRole("spinbutton"))[0];
      expect(first).toBeEnabled();
      expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
      fireEvent.change(first, { target: { value: "24" } });
      expect(await screen.findByRole("button", { name: /Guardar/ })).toBeInTheDocument();
    });

    it("solo lectura: se ven los valores, sin «Guardar» y con los campos fijos", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      renderPage(<ConfiguracionPage />);
      const first = (await screen.findAllByRole("spinbutton"))[0];
      expect(first).toHaveValue(12);
      expect(first).toBeDisabled();
      expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
    });
  });

  describe("normas", () => {
    it("con escritura: editor, modos y el «Guardar» del pie al cambiar el texto", async () => {
      renderPage(<NormasPage />);
      const editor = await screen.findByRole("textbox");
      expect(screen.getByRole("button", { name: /Editar/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Vista previa/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
      fireEvent.change(editor, { target: { value: "# Normas\n\n- Otra" } });
      expect(await screen.findByRole("button", { name: /Guardar/ })).toBeInTheDocument();
    });

    it("solo lectura: se lee el reglamento, sin editor, sin pestañas y sin «Guardar»", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      renderPage(<NormasPage />);
      expect(await screen.findByText("Calzado de pista")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      for (const name of [/Guardar/, /Editar/, /Vista previa/]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
    });
  });

  describe("extras", () => {
    it("con escritura: «Nuevo extra», «Editar» y desactivar", async () => {
      renderPage(<ExtrasPage />);
      expect(await screen.findByText("Luz")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Nuevo extra/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Editar Luz" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Desactivar Luz" })).toBeInTheDocument();
    });

    it("solo lectura: se ven los extras, sin crear, editar ni desactivar", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      renderPage(<ExtrasPage />);
      expect(await screen.findByText("Luz")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Nuevo extra/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Editar/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Desactivar/ })).not.toBeInTheDocument();
    });
  });

  describe("pistas y duraciones", () => {
    it("con escritura: se cambian los atributos y las duraciones, y sale el «Guardar» del pie", async () => {
      renderPage(<PistasPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));
      expect(await screen.findByRole("button", { name: "60 min" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "90 min por defecto" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
      fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "SINGLES" } });
      expect(await screen.findByRole("button", { name: "Guardar" })).toBeInTheDocument();
    });

    it("solo lectura: atributos fijos y duraciones guardadas en una lista, sin botones", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      renderPage(<PistasPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));
      expect(await screen.findByText("90 min")).toBeInTheDocument();
      expect(screen.getByText("Sí")).toBeInTheDocument(); // la de por defecto
      const selects = screen.getAllByRole("combobox");
      expect(selects.length).toBeGreaterThan(0);
      for (const select of selects) expect(select).toBeDisabled();
      for (const name of [/Guardar/, /^Añadir$/, "60 min"]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    });

    it("solo lectura y sin duraciones guardadas: lo avisa, sin la sugerencia ni «Guardar ahora»", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      svc.courtDurations.list.mockResolvedValue([]);
      renderPage(<PistasPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Expandir Pista 1" }));
      expect(await screen.findByText("Esta pista no tiene duraciones guardadas")).toBeInTheDocument();
      expect(screen.queryByText(/solo una sugerencia/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Guardar ahora/ })).not.toBeInTheDocument();
    });
  });

  describe("activación", () => {
    it("con escritura: «Solicitar activación» y añadir/quitar jugadores de prueba", async () => {
      renderPage(<ActivacionPage />);
      expect(await screen.findByRole("button", { name: /Solicitar activación/ })).toBeInTheDocument();
      expect(await screen.findByText("Ana Tester")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Añadir jugador de prueba" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Quitar a Ana Tester" })).toBeInTheDocument();
    });

    it("solo lectura: ve el estado y los jugadores de prueba, sin solicitar, añadir ni quitar", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      renderPage(<ActivacionPage />);
      expect(await screen.findByText("Las reservas en la app no están activadas")).toBeInTheDocument();
      expect(await screen.findByText("Ana Tester")).toBeInTheDocument();
      expect(screen.getByText(/tu rol no permite pedir la activación ni gestionarlos/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Solicitar activación/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Añadir/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Quitar a/ })).not.toBeInTheDocument();
    });

    it("solo lectura en modo prueba: sin «Publicar al público»", async () => {
      accessMock.can.mockImplementation(READ_ONLY);
      svc.activation.state.mockResolvedValue({
        status: "TESTER_MODE", activeTesterCount: 1, bookingPublicAt: null, bookingActivationRequestedAt: null,
      });
      renderPage(<ActivacionPage />);
      expect(await screen.findByText("Modo de prueba")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Publicar al público/ })).not.toBeInTheDocument();
    });
  });
});
