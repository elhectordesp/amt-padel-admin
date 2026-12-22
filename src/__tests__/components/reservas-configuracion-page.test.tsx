/**
 * Reglas de reserva (/mi-club/reservas/configuracion) en el diseño nuevo (R5 E1): un borrador de
 * toda la configuración del módulo con un solo «Guardar» en el pie, que sale con el primer
 * cambio; las reglas se comprueban antes de mandarlas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/configuracion",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const svc = vi.hoisted(() => ({ config: { get: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import ConfiguracionPage from "../../../app/(a)/mi-club/reservas/configuracion/page";
import { toast } from "@/lib/toast";

const CONFIG = {
  id: "cfg1", clubId: "c1",
  cancellationWindowHours: 12, minBookingAheadMinutes: 60, maxBookingAheadDays: 14,
  strictModeEnabled: false, strictFrom: null, strictTo: null,
  advanceRuleEnabled: false, advanceRuleFrom: null, advanceRuleTo: null, advanceRuleMinutes: 120,
  openMatchEnabled: true, openMatchMinPlayers: 4, openMatchAdminWarnHoursBefore: 24, openMatchAutoCancelHoursBefore: 4,
  resultEntryWindowDays: 3, resultMaxExtensions: 1, autoAcceptThreshold: 3, allowGuestPlayers: true,
  welcomeMessageMarkdown: null, notifyAdminViaPush: true, notifyAdminViaEmail: true, memberDiscountPercent: 0,
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConfiguracionPage />
    </QueryClientProvider>,
  );
}

const cancelHours = () => screen.findByLabelText("Horas para cancelar sin coste");

describe("Reglas de reserva", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    accessMock.can.mockReturnValue(true);
    svc.config.get.mockResolvedValue(CONFIG);
    svc.config.update.mockResolvedValue(CONFIG);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enseña los valores guardados, y mirarlos no es un cambio: sin «Guardar»", async () => {
    renderPage();
    expect(await cancelHours()).toHaveValue(12);
    expect(screen.getByLabelText("Antelación máxima para reservar (días)")).toHaveValue(14);
    expect(screen.getByRole("checkbox", { name: "Permitir partidos abiertos en el club" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("el primer cambio saca el pie con el recuento, y «Descartar» deja lo guardado", async () => {
    renderPage();
    fireEvent.change(await cancelHours(), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Permitir invitados sin cuenta AMT" }));
    expect(await screen.findByText("2 cambios sin guardar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByLabelText("Horas para cancelar sin coste")).toHaveValue(12);
    expect(screen.getByRole("checkbox", { name: "Permitir invitados sin cuenta AMT" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("volver a poner lo guardado deja de ser un cambio", async () => {
    renderPage();
    const input = await cancelHours();
    fireEvent.change(input, { target: { value: "24" } });
    expect(await screen.findByRole("button", { name: "Guardar" })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "12" } });
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("guarda toda la configuración con el cambio hecho (solo los campos de la pantalla)", async () => {
    renderPage();
    fireEvent.change(await cancelHours(), { target: { value: "24" } });
    fireEvent.change(screen.getByLabelText("Mensaje (opcional)"), { target: { value: "Bienvenido" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(svc.config.update).toHaveBeenCalledTimes(1));
    const [clubId, payload] = svc.config.update.mock.calls[0];
    expect(clubId).toBe("c1");
    expect(payload).toMatchObject({ cancellationWindowHours: 24, welcomeMessageMarkdown: "Bienvenido", openMatchEnabled: true });
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("clubId");
    expect(toast.success).toHaveBeenCalledWith("Configuración guardada");
  });

  it("al guardar suelta el borrador y toma lo guardado", async () => {
    renderPage();
    fireEvent.change(await cancelHours(), { target: { value: "24" } });
    svc.config.get.mockResolvedValue({ ...CONFIG, cancellationWindowHours: 24 });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("Horas para cancelar sin coste")).toHaveValue(24);
  });

  it("una regla mal puesta (estricto sin franja válida) no se manda y dice cuál", async () => {
    renderPage();
    await cancelHours();
    fireEvent.click(screen.getByRole("button", { name: "Estricto" }));
    fireEvent.change(screen.getByLabelText(/Estricto para las reservas que empiezan: desde/), { target: { value: "23:00" } });
    fireEvent.change(screen.getByLabelText(/Estricto para las reservas que empiezan: hasta/), { target: { value: "20:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Reservas sin huecos: la hora de inicio tiene que ser anterior a la de fin."),
    );
    expect(svc.config.update).not.toHaveBeenCalled();
    // Lo escrito sigue ahí
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("si el back rechaza el guardado, lo dice y el borrador sigue ahí", async () => {
    svc.config.update.mockRejectedValue({ response: { data: { message: "Configuración no válida" } } });
    renderPage();
    fireEvent.change(await cancelHours(), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Configuración no válida"));
    expect(screen.getByLabelText("Horas para cancelar sin coste")).toHaveValue(24);
  });

  it("si no llega la configuración, no enseña un formulario vacío: error con «Reintentar»", async () => {
    svc.config.get.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar la configuración de reservas.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Horas para cancelar sin coste")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await cancelHours()).toHaveValue(12);
  });

  it("quien no es de un club ve el aviso, sin pedir la configuración", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(svc.config.get).not.toHaveBeenCalled();
  });

  it("solo lectura: ve todo, con el aviso, con los campos y casillas fijos y sin «Guardar»", async () => {
    accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
    renderPage();
    expect(await cancelHours()).toBeDisabled();
    expect(screen.getByText(/tu rol no permite cambiarla/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Permitir partidos abiertos en el club" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("checkbox", { name: "Antelación con arrastre" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Estricto" })).toBeDisabled();
    expect(screen.getByLabelText("Mensaje (opcional)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
  });
});
