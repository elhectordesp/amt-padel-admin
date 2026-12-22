/**
 * Reservas en la app (/mi-club/reservas/activacion) en el diseño nuevo (R5 E1): el ciclo del
 * módulo (pedir la activación, modo de prueba, publicar) y los jugadores de prueba.
 *
 * Al añadir o quitar un jugador de prueba, el estado del módulo («Solo N jugadores de prueba…»)
 * se vuelve a pedir; antes seguía en 0 hasta recargar.
 *
 * Zona del club (B1): las fechas (apertura, fin de un jugador de prueba) se enseñan y se mandan
 * en la zona del club, no en la de Madrid ni en la del navegador.
 *
 * Aquí también están los casos de la antigua portada `/mi-club/reservas` (zona del club,
 * solicitud pendiente, datos del club que no llegan): esa página ahora redirige y el estado de
 * la activación se ve en esta.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/activacion",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const clubsMock = vi.hoisted(() => ({ findOne: vi.fn() }));
const playersMock = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({
  adminService: { clubs: clubsMock, players: playersMock },
}));

const svc = vi.hoisted(() => ({
  activation: { state: vi.fn(), request: vi.fn(), publish: vi.fn() },
  testers: { list: vi.fn(), add: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import ActivacionPage from "../../../app/(a)/mi-club/reservas/activacion/page";

const state = (activeTesterCount: number) => ({
  bookingEnabled: true, bookingPublicAt: null, status: "TESTER_MODE", activeTesterCount,
});
const TESTER = {
  id: "t1", clubId: "c1", userId: "u1", validUntil: "2026-11-30T10:00:00.000Z", addedAt: "", addedByUserId: null,
  user: { id: "u1", name: "Luis", email: null },
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ActivacionPage />
    </QueryClientProvider>,
  );
}

/** Abre «Añadir jugador de prueba», busca a Ana y la elige (el selector de persona busca tras 250 ms). */
async function pickAna() {
  await userEvent.type(screen.getByPlaceholderText(/Buscar jugador AMT/), "Ana");
  await userEvent.click(await screen.findByRole("option", { name: /Ana Tester/ }, { timeout: 2000 }));
}

describe("Reservas en la app + jugadores de prueba", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
    playersMock.search.mockResolvedValue([{ id: "u9", name: "Ana Tester", email: null }]);
  });

  it("añadir un jugador de prueba actualiza el contador del estado", async () => {
    svc.activation.state.mockResolvedValueOnce(state(0)).mockResolvedValue(state(1));
    svc.testers.list.mockResolvedValueOnce([]).mockResolvedValue([TESTER]);
    svc.testers.add.mockResolvedValue(TESTER);
    renderPage();
    expect(await screen.findByText(/ningún jugador de prueba activo/)).toBeInTheDocument();
    expect(screen.getByText("Sin jugadores de prueba activos")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Añadir jugador de prueba" }));
    await pickAna();
    // El del pie de la ventana: es el que añade
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));

    expect(await screen.findByText(/Solo 1 jugador de prueba activo puede ver y reservar/)).toBeInTheDocument();
    expect(svc.testers.add).toHaveBeenCalledWith("c1", expect.objectContaining({ userId: "u9" }));
    expect(toast.success).toHaveBeenCalledWith("Jugador de prueba añadido");
    // Y la ventana se cierra
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("«Añadir» no se puede pulsar hasta elegir a alguien", async () => {
    svc.activation.state.mockResolvedValue(state(0));
    svc.testers.list.mockResolvedValue([]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Añadir jugador de prueba" }));

    expect(screen.getByRole("button", { name: "Añadir" })).toBeDisabled();
    await pickAna();
    expect(screen.getByRole("button", { name: "Añadir" })).toBeEnabled();
  });

  it("quitar un jugador de prueba también lo actualiza", async () => {
    svc.activation.state.mockResolvedValueOnce(state(1)).mockResolvedValue(state(0));
    svc.testers.list.mockResolvedValueOnce([TESTER]).mockResolvedValue([]);
    svc.testers.remove.mockResolvedValue(undefined);
    renderPage();
    expect(await screen.findByText(/Solo 1 jugador de prueba activo puede ver y reservar/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar a Luis" }));

    await waitFor(() => expect(screen.getByText(/ningún jugador de prueba activo/)).toBeInTheDocument());
    expect(svc.testers.remove).toHaveBeenCalledWith("c1", "t1");
    expect(toast.success).toHaveBeenCalledWith("Jugador de prueba quitado");
  });

  it("si no se puede cargar el estado o los jugadores de prueba, lo dice y se puede reintentar", async () => {
    svc.activation.state.mockRejectedValueOnce(new Error("500")).mockResolvedValue(state(0));
    svc.testers.list.mockRejectedValueOnce(new Error("500")).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("No se pudo cargar el estado de las reservas en la app.")).toBeInTheDocument();
    expect(await screen.findByText("No se pudieron cargar los jugadores de prueba.")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Reintentar/ })[0]);
    expect(await screen.findByText(/ningún jugador de prueba activo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Sin jugadores de prueba activos")).toBeInTheDocument();
  });
});

describe("Reservas en la app — qué falta y solicitud pendiente (UX-21)", () => {
  const check = (code: string, ok: boolean, missing: string[] = []) => ({ code, ok, missing });
  const READY = {
    ready: true,
    checks: [
      check("COURTS", true), check("OPERATING_HOURS", true), check("COURT_DURATIONS", true), check("COURT_PRICES", true),
    ],
  };
  const INCOMPLETE = {
    ready: false,
    checks: [
      check("COURTS", true),
      check("OPERATING_HOURS", false),
      check("COURT_DURATIONS", false, ["Pista 2"]),
      check("COURT_PRICES", false, ["Pista 1 (90 min)", "Pista 2 (60 min)"]),
    ],
  };
  const inactive = (readiness: unknown, requestedAt: string | null = null) => ({
    bookingEnabled: false, bookingPublicAt: null, bookingActivationRequestedAt: requestedAt,
    status: "INACTIVE", activeTesterCount: 0, readiness,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
    svc.testers.list.mockResolvedValue([]);
  });

  it("lo que falta sale en una lista, cada cosa con su enlace, y no deja solicitar", async () => {
    svc.activation.state.mockResolvedValue(inactive(INCOMPLETE));
    renderPage();

    expect(await screen.findByText("Lo que falta para que los jugadores vean huecos libres")).toBeInTheDocument();
    expect(screen.getByText("El club tiene pistas dadas de alta")).toBeInTheDocument();
    expect(screen.getByText(/Indica los días y las horas a las que abre el club/)).toBeInTheDocument();
    expect(screen.getByText(/Faltan las duraciones de: Pista 2/)).toBeInTheDocument();
    expect(screen.getByText(/Falta el precio de: Pista 1 \(90 min\), Pista 2 \(60 min\)/)).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Ir a Horarios" })).toHaveAttribute("href", "/mi-club/reservas/horarios");
    expect(screen.getByRole("link", { name: "Ir a Pistas" })).toHaveAttribute("href", "/mi-club/reservas/pistas");
    expect(screen.getByRole("link", { name: "Ir a Precios" })).toHaveAttribute("href", "/mi-club/reservas/precios");
    // Lo que ya está hecho no pide ir a ningún sitio
    expect(screen.queryByRole("link", { name: "Ir a Mi club" })).not.toBeInTheDocument();
    // Cada paso dice si está hecho o pendiente sin depender del color
    expect(screen.getAllByRole("img", { name: "Hecho" })).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: "Pendiente" })).toHaveLength(3);

    expect(screen.getByRole("button", { name: /Solicitar activación/ })).toBeDisabled();
    expect(screen.getByText(/Completa los pasos pendientes/)).toBeInTheDocument();
  });

  it("sin pistas, el enlace lleva a Mi club", async () => {
    svc.activation.state.mockResolvedValue(inactive({
      ready: false,
      checks: [check("COURTS", false), check("OPERATING_HOURS", true), check("COURT_DURATIONS", true), check("COURT_PRICES", true)],
    }));
    renderPage();
    expect(await screen.findByText("Da de alta al menos una pista")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Mi club" })).toHaveAttribute("href", "/mi-club");
  });

  it("con todo listo lo dice, y solicitar manda la petición y vuelve a pedir el estado", async () => {
    svc.activation.state
      .mockResolvedValueOnce(inactive(READY))
      .mockResolvedValue(inactive(null, "2026-11-05T10:00:00.000Z"));
    svc.activation.request.mockResolvedValue({ notifiedAdminCount: 1 });
    renderPage();

    expect(await screen.findByText("Todo listo para que los jugadores vean huecos libres")).toBeInTheDocument();
    expect(screen.queryByText(/Completa los pasos pendientes/)).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: /Solicitar activación/ });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(svc.activation.request).toHaveBeenCalledWith("c1"));
    // Y la página pasa a «pendiente»: ya no deja pedirla otra vez
    expect(await screen.findByText("Solicitud enviada, pendiente de AMT")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Solicitar activación/ })).not.toBeInTheDocument();
  });

  it("con la solicitud ya enviada: «Solicitud enviada, pendiente de AMT» con su fecha, sin lista ni botón", async () => {
    svc.activation.state.mockResolvedValue(inactive(READY, "2026-11-05T10:00:00.000Z"));
    renderPage();

    expect(await screen.findByText("Solicitud enviada, pendiente de AMT")).toBeInTheDocument();
    expect(screen.getByText(/Enviada el 5\/11\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Solicitar activación/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/huecos libres/)).not.toBeInTheDocument();
  });

  it("sin solicitud, invita a solicitarla (lo que decía la antigua portada)", async () => {
    svc.activation.state.mockResolvedValue(inactive(null));
    renderPage();

    expect(await screen.findByText("Las reservas en la app no están activadas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Solicitar activación/ })).toBeInTheDocument();
    expect(screen.queryByText("Solicitud enviada, pendiente de AMT")).not.toBeInTheDocument();
  });

  it("si el back la rechaza (le falta algo), enseña su mensaje y refresca la lista", async () => {
    svc.activation.state
      .mockResolvedValueOnce(inactive(READY))
      .mockResolvedValue(inactive(INCOMPLETE));
    svc.activation.request.mockRejectedValue({
      response: { data: { message: "No se puede solicitar la activación todavía: no hay ningún día con horario de apertura." } },
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Solicitar activación/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("horario de apertura")));
    expect(await screen.findByText(/Faltan las duraciones de: Pista 2/)).toBeInTheDocument();
  });

  it("un back sin lista (versión anterior): se puede solicitar y decide el back", async () => {
    svc.activation.state.mockResolvedValue({
      bookingEnabled: false, bookingPublicAt: null, status: "INACTIVE", activeTesterCount: 0,
    });
    renderPage();
    expect(await screen.findByRole("button", { name: /Solicitar activación/ })).toBeEnabled();
    expect(screen.queryByText(/huecos libres/)).not.toBeInTheDocument();
  });
});

describe("Reservas en la app — «Publicar al público» pide confirmación (UX-22)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
    svc.testers.list.mockResolvedValue([]);
    svc.activation.state.mockResolvedValue(state(2));
    svc.activation.publish.mockResolvedValue({});
  });

  it("el botón solo abre el diálogo: no publica hasta confirmar", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Publicar al público/ }));

    const dialog = screen.getByRole("alertdialog", { name: "¿Publicar el club al público?" });
    // Con focusCancel (revisión de C6): publicar no se deshace desde el panel, así que el foco empieza en la opción segura
    expect(within(dialog).getByRole("button", { name: "No, volver" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Sí, publicar" })).not.toHaveFocus();
    expect(dialog).toHaveTextContent("Tu club aparecerá a todos los jugadores de la app; para retirarlo tendrás que pedírselo a AMT.");
    expect(svc.activation.publish).not.toHaveBeenCalled();
  });

  it("Escape y «No, volver» lo cierran sin publicar", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Publicar al público/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Publicar al público/ }));
    fireEvent.click(screen.getByRole("button", { name: "No, volver" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(svc.activation.publish).not.toHaveBeenCalled();
  });

  it("«Sí, publicar» publica, cierra el diálogo y avisa", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Publicar al público/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, publicar" }));

    await waitFor(() => expect(svc.activation.publish).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Club publicado");
  });

  it("si el back lo rechaza, enseña su mensaje y cierra el diálogo", async () => {
    svc.activation.publish.mockRejectedValue({ response: { data: { message: "El club ya es públicamente visible" } } });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Publicar al público/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, publicar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El club ya es públicamente visible"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

/**
 * Quien solo lee la configuración (Recepción: `can("settings", "write")` es false) ve el estado del
 * módulo y los jugadores de prueba, sin pedir la activación, publicar, añadir ni quitar. Estos casos
 * vienen de la antigua prueba conjunta de solo lectura de la configuración de reservas, que se borró
 * con las pantallas viejas.
 */
describe("Reservas en la app — rol de solo lectura", () => {
  const READ_ONLY = (_area: string, level = "read") => level === "read";
  const INACTIVE = {
    bookingEnabled: false, bookingPublicAt: null, bookingActivationRequestedAt: null,
    status: "INACTIVE", activeTesterCount: 0,
    readiness: { ready: true, checks: [{ code: "COURTS", ok: true, missing: [] }] },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Centro", timezone: "Europe/Madrid" });
    svc.activation.state.mockResolvedValue(INACTIVE);
    svc.testers.list.mockResolvedValue([{ ...TESTER, user: { id: "u1", name: "Ana Tester", email: "ana@example.com" } }]);
  });

  it("con escritura: «Solicitar activación» y añadir o quitar jugadores de prueba", async () => {
    renderPage();
    expect(await screen.findByRole("button", { name: /Solicitar activación/ })).toBeInTheDocument();
    expect(await screen.findByText("Ana Tester")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Añadir jugador de prueba" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar a Ana Tester" })).toBeInTheDocument();
    expect(screen.queryByText(/tu rol no permite pedir la activación/)).not.toBeInTheDocument();
  });

  it("solo lectura: ve el estado y los jugadores de prueba, sin solicitar, añadir ni quitar", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    renderPage();
    expect(await screen.findByText("Las reservas en la app no están activadas")).toBeInTheDocument();
    expect(await screen.findByText("Ana Tester")).toBeInTheDocument();
    expect(screen.getByText(/tu rol no permite pedir la activación ni gestionarlos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Solicitar activación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Añadir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar a/ })).not.toBeInTheDocument();
  });

  it("solo lectura y sin jugadores de prueba: lo dice, sin el botón para añadir el primero", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    svc.testers.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Sin jugadores de prueba activos")).toBeInTheDocument();
    expect(screen.queryByText(/Añade a quien quieras que pruebe/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Añadir/ })).not.toBeInTheDocument();
  });

  it("solo lectura en modo prueba: sin «Publicar al público»", async () => {
    accessMock.can.mockImplementation(READ_ONLY);
    svc.activation.state.mockResolvedValue(state(1));
    renderPage();
    expect(await screen.findByText("Modo de prueba")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar al público/ })).not.toBeInTheDocument();
  });

  it("con escritura en modo prueba: sí sale «Publicar al público»", async () => {
    svc.activation.state.mockResolvedValue(state(1));
    renderPage();
    expect(await screen.findByText("Modo de prueba")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Publicar al público/ })).toBeInTheDocument();
  });
});

describe("Reservas en la app — zona del club (B1): un club en Canarias", () => {
  // El navegador, en Madrid (vitest.config): ni la zona fija de antes ni la del navegador dan lo esperado
  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    clubsMock.findOne.mockResolvedValue({ id: "c1", name: "Club Atlántico", timezone: "Atlantic/Canary" });
    playersMock.search.mockResolvedValue([{ id: "u9", name: "Ana Tester", email: null }]);
  });

  it("el fin de un jugador de prueba se enseña en la hora de Canarias y el que se escribe se manda en ella", async () => {
    svc.activation.state.mockResolvedValue(state(1));
    // 23:30 del 30/11 en Canarias; en Madrid, las 00:30 del 1/12
    svc.testers.list.mockResolvedValue([{ ...TESTER, validUntil: "2026-11-30T23:30:00.000Z" }]);
    svc.testers.add.mockResolvedValue(TESTER);
    renderPage();
    expect(await screen.findByText("30/11/26, 23:30")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Añadir jugador de prueba" }));
    await pickAna();
    fireEvent.change(document.querySelector('input[type="datetime-local"]')!, { target: { value: "2026-12-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir" }));

    // Las 10:00 de Canarias en diciembre son las 10:00 UTC (en Madrid serían las 09:00)
    await waitFor(() =>
      expect(svc.testers.add).toHaveBeenCalledWith("c1", { userId: "u9", validUntil: "2026-12-01T10:00:00.000Z" }),
    );
  });

  it("la fecha de apertura al público, en el día de Canarias", async () => {
    // 23:30 del 1/10 en Canarias; en Madrid ya es el 2
    svc.activation.state.mockResolvedValue({
      bookingEnabled: true, bookingPublicAt: "2026-10-01T22:30:00.000Z", status: "PUBLIC", activeTesterCount: 0,
    });
    svc.testers.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Activo desde 1\/10\/2026/)).toBeInTheDocument();
  });

  it("sin saber aún la zona del club no se pinta ninguna fecha", async () => {
    clubsMock.findOne.mockReturnValue(new Promise(() => {}));
    svc.activation.state.mockResolvedValue(state(1));
    svc.testers.list.mockResolvedValue([TESTER]);
    renderPage();
    await waitFor(() => expect(clubsMock.findOne).toHaveBeenCalled());
    expect(screen.queryByText(/Válido hasta/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Activo desde/)).not.toBeInTheDocument();
    expect(svc.testers.list).not.toHaveBeenCalled();
    expect(svc.activation.state).not.toHaveBeenCalled();
  });

  it("si no llegan los datos del club, lo dice (sin fechas inventadas) y se puede reintentar", async () => {
    clubsMock.findOne
      .mockRejectedValueOnce(new Error("500"))
      .mockResolvedValue({ id: "c1", name: "Club Atlántico", timezone: "Atlantic/Canary" });
    svc.activation.state.mockResolvedValue({
      bookingEnabled: true, bookingPublicAt: "2026-10-01T22:30:00.000Z", status: "PUBLIC", activeTesterCount: 0,
    });
    svc.testers.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    expect(screen.queryByText(/Activo desde/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText(/Activo desde 1\/10\/2026/)).toBeInTheDocument();
    expect(screen.queryByText("No se pudieron cargar los datos del club.")).not.toBeInTheDocument();
  });
});
