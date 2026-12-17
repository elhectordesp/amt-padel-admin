/**
 * /caja en A (R2b E7): la cabecera con «Imprimir» y «Vender», el día de `?dia=`,
 * las pestañas «Caja del día» y «Sin cobrar · N» sincronizadas con `?vista=`, y
 * lo que se ve según quién entra (AMT, sin permiso de caja, sin saber aún qué
 * puede). Port de `caja-page.test.tsx` (el día, la pestaña y los estados); el
 * contenido de cada vista tiene sus propios tests (`caja-day`, `caja-pending`).
 *
 * Hoy es el 10/11/2026 a las 11:00 de Madrid (solo el reloj).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/caja",
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as string | null, clubId: "c1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => session,
  isClub: (r: string | null) => r === "club",
}));
// Los roles del equipo en el club (los de /auth/me): `useClubAccess` y la tabla de permisos, de verdad
const team = vi.hoisted(() => ({ roles: ["OWNER"] as string[], known: true }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: team.known
      ? { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: team.roles }] }
      : undefined,
    isLoading: !team.known,
    isError: false,
  }),
}));
const zone = vi.hoisted(() => ({ value: { timeZone: "Europe/Madrid" as string | undefined, isError: false, refetch: vi.fn() } }));
vi.mock("@/lib/use-club-time-zone", () => ({ useClubTimeZone: () => zone.value }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => false,
  useClubAccounts: () => ({ on: false, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const cashMock = vi.hoisted(() => ({ day: vi.fn(), debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cashMock,
}));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: { types: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: { list: vi.fn().mockResolvedValue({ items: [], total: 0 }), create: vi.fn() },
}));

import CajaPage from "../../../../app/(a)/caja/page";
import { AccessGate } from "@/components/shell/access-gate";
import type { CashOfDay, Debts } from "@/lib/services/cash";

const dayOf = (date: string, concept = "Reserva Pista 1"): CashOfDay => ({
  date,
  timezone: "Europe/Madrid",
  movements: [{ source: "BOOKING", refId: "b1", at: `${date}T09:30:00.000Z`, concept, person: "Ana", method: "CARD", amountCents: 1800 }],
  totalsByMethod: { CARD: 1800 },
  totalCents: 1800,
});
const DEBTS: Debts = {
  totalCents: 2800,
  people: [{
    key: "user:u1", name: "Luis", userId: "u1", customerId: null, totalCents: 2800,
    items: [
      { source: "BOOKING", refId: "b9", concept: "Reserva Pista 2", date: "2026-11-09T09:00:00.000Z", amountCents: 1800 },
      { source: "REGISTRATION", refId: "r9", concept: "Inscripción Open", date: "2026-11-14T00:00:00.000Z", amountCents: 1000, slot: "partner", playerId: "u-eva" },
    ],
  }],
};

function renderPage(ui: React.ReactNode = <CajaPage />) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

let replaceState: ReturnType<typeof vi.spyOn>;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-10T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  nav.search = "";
  session.role = "club";
  session.clubId = "c1";
  team.roles = ["OWNER"];
  team.known = true;
  zone.value = { timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() };
  cashMock.day.mockImplementation(async (_club: string, date: string) => dayOf(date));
  cashMock.debts.mockResolvedValue(DEBTS);
  replaceState = vi.spyOn(window.history, "replaceState");
});
afterEach(() => {
  replaceState.mockRestore();
});

describe("/caja", () => {
  it("la cabecera «Caja» con el día de hoy, la caja de hoy y las dos pestañas con lo que se debe", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Caja" })).toBeInTheDocument();
    expect(await screen.findByText("Reserva Pista 1")).toBeInTheDocument();
    expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-10");
    expect(screen.getByText(/^Martes,? 10 de noviembre$/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Caja del día", selected: true })).toBeInTheDocument();
    expect(await screen.findByRole("tab", { name: "Sin cobrar · 2" })).toBeInTheDocument();
  });

  it("el día de la caja se elige con el navegador de días: pide ese día y lo deja en la dirección", async () => {
    renderPage();
    await screen.findByText("Reserva Pista 1");
    const group = screen.getByRole("group", { name: "Día de la caja" });
    fireEvent.click(within(group).getByRole("button", { name: "Día anterior" }));
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-09"));
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/caja?dia=2026-11-09");
    expect(await screen.findByText(/^Lunes,? 9 de noviembre$/)).toBeInTheDocument();

    // Volver a hoy deja la dirección sin día: sigue siendo hoy pasada la medianoche
    fireEvent.click(within(group).getByRole("button", { name: "Hoy" }));
    await waitFor(() => expect(replaceState).toHaveBeenLastCalledWith(null, "", "/caja"));
  });

  it("?dia= abre ese día (el de «Días sin cerrar» de la portada)", async () => {
    nav.search = "dia=2026-11-02";
    renderPage();
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-02"));
    expect(cashMock.day).not.toHaveBeenCalledWith("c1", "2026-11-10");
    expect(await screen.findByText(/^Lunes,? 2 de noviembre$/)).toBeInTheDocument();
  });

  it("?dia= sigue a la dirección si un enlace lo cambia o lo quita, como ?vista=", async () => {
    nav.search = "dia=2026-11-02";
    const view = renderPage();
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-02"));
    const again = () =>
      view.rerender(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <CajaPage />
        </QueryClientProvider>,
      );

    // Otro enlace a /caja con otro día (la portada, «Días sin cerrar», estando ya en la Caja)
    nav.search = "dia=2026-11-05";
    again();
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-05"));
    expect(await screen.findByText(/^Jueves,? 5 de noviembre$/)).toBeInTheDocument();

    // Y /caja sin día es hoy
    nav.search = "";
    again();
    await waitFor(() => expect(cashMock.day).toHaveBeenLastCalledWith("c1", "2026-11-10"));
    expect(await screen.findByText(/^Martes,? 10 de noviembre$/)).toBeInTheDocument();
  });

  it("un ?dia= que no es un día cae en hoy", async () => {
    nav.search = "dia=pasado-manana";
    renderPage();
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-10"));
  });

  it("«Sin cobrar»: lo que se debe por persona, sin el día ni «Imprimir», y la dirección lo recuerda", async () => {
    renderPage();
    await screen.findByText("Reserva Pista 1");
    fireEvent.click(await screen.findByRole("tab", { name: "Sin cobrar · 2" }));
    expect(await screen.findByRole("heading", { name: "Luis" })).toBeInTheDocument();
    expect(screen.getByText("Reserva Pista 2")).toBeInTheDocument();
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/caja?vista=sin-cobrar");
    expect(screen.queryByRole("group", { name: "Día de la caja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Imprimir" })).not.toBeInTheDocument();
    // «Vender» se queda: se vende desde cualquier vista
    expect(screen.getByRole("button", { name: "Vender" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Caja del día" }));
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/caja");
    expect(await screen.findByRole("group", { name: "Día de la caja" })).toBeInTheDocument();
  });

  it("con un día elegido, cambiar de pestaña lo conserva en la dirección", async () => {
    nav.search = "dia=2026-11-02";
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: /^Sin cobrar/ }));
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/caja?dia=2026-11-02&vista=sin-cobrar");
  });

  it("?vista=sin-cobrar abre directamente lo que se debe, y sigue a la dirección si un enlace la cambia", async () => {
    nav.search = "vista=sin-cobrar";
    const view = renderPage();
    expect(await screen.findByRole("heading", { name: "Luis" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Sin cobrar/, selected: true })).toBeInTheDocument();

    nav.search = "";
    view.rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CajaPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("tab", { name: "Caja del día", selected: true })).toBeInTheDocument();
  });

  describe("«Imprimir»", () => {
    it("no se puede hasta que llega la caja", async () => {
      cashMock.day.mockReturnValue(new Promise(() => {}));
      renderPage();
      expect(await screen.findByRole("button", { name: "Imprimir" })).toBeDisabled();
    });

    it("imprime la caja del día que se ve, sin el nombre del club", async () => {
      const write = vi.fn();
      const open = vi.spyOn(window, "open").mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
      renderPage();
      await screen.findByText("Reserva Pista 1");
      const print = screen.getByRole("button", { name: "Imprimir" });
      await waitFor(() => expect(print).toBeEnabled());
      fireEvent.click(print);
      expect(open).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledTimes(1);
      const html = write.mock.calls[0][0] as string;
      expect(html).toContain("Reserva Pista 1");
      expect(html).toContain("10/11/2026");
      open.mockRestore();
    });
  });

  describe("«Vender»", () => {
    it("lo ofrece quien cobra (Recepción) y abre la ventana de venta", async () => {
      team.roles = ["RECEPTION"];
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Vender" }));
      expect(await screen.findByRole("dialog", { name: "Vender" })).toBeInTheDocument();
    });

    it("no sale a quien solo lee la caja (sin escritura no hay nada que vender)", async () => {
      team.roles = ["COACH"];
      renderPage();
      await screen.findByText("Reserva Pista 1");
      expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
    });
  });

  describe("lo que se ve según quién entra", () => {
    it("AMT ve el armazón y que es solo del club, y no pide nada", async () => {
      session.role = "admin";
      session.clubId = null;
      renderPage();
      expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Caja" })).toBeInTheDocument();
      expect(cashMock.day).not.toHaveBeenCalled();
      expect(cashMock.debts).not.toHaveBeenCalled();
    });

    it("hasta saber el rol, un esqueleto y nada que pueda no tocarle", () => {
      session.role = null;
      const { container } = renderPage();
      expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      expect(cashMock.day).not.toHaveBeenCalled();
    });

    it("el equipo del club, hasta que llega qué puede (/auth/me), no ve «Cobrar» ni pide la caja", () => {
      team.known = false;
      const { container } = renderPage();
      expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      expect(cashMock.day).not.toHaveBeenCalled();
    });

    it("sin la zona del club aún, un esqueleto; si falla, lo dice y «Reintentar» la vuelve a pedir", async () => {
      zone.value = { timeZone: undefined, isError: false, refetch: vi.fn() };
      const { container, unmount } = renderPage();
      expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
      expect(cashMock.day).not.toHaveBeenCalled();
      unmount();

      zone.value = { timeZone: undefined, isError: true, refetch: vi.fn() };
      renderPage();
      expect(await screen.findByText("No se pudo cargar tu club")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(zone.value.refetch).toHaveBeenCalledTimes(1);
    });
  });
});

describe("la puerta de /caja (AccessGate)", () => {
  it("un entrenador no tiene la caja: «Sin acceso» y la pantalla no se monta ni pide nada", () => {
    team.roles = ["COACH"];
    renderPage(<AccessGate><CajaPage /></AccessGate>);
    expect(screen.getByText("Sin acceso")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Caja" })).not.toBeInTheDocument();
    expect(cashMock.day).not.toHaveBeenCalled();
  });

  it("recepción entra", async () => {
    team.roles = ["RECEPTION"];
    renderPage(<AccessGate><CajaPage /></AccessGate>);
    expect(await screen.findByText("Reserva Pista 1")).toBeInTheDocument();
    expect(screen.queryByText("Sin acceso")).not.toBeInTheDocument();
  });
});
