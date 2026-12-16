/**
 * El calendario de reservas en A (contrato de R2a, E3-1 y E3-2), punto a punto:
 * la cabecera «Reservas» con sus pestañas y el subtítulo con la fecha y las
 * reservas; la barra (día, Día · Semana, franja, «Nueva reserva»); la rejilla
 * `role="grid"` con los nombres de §4.22, una sola parada del tabulador y la
 * línea de «ahora» colocada desplazando la caja, no la página; un bloque abre
 * la hoja de la reserva y cobrar en efectivo son 2 toques; un hueco abre
 * «Nueva reserva» con la pista y la hora; el entrenador solo lee; `?fecha`,
 * `?franja` y `?nueva=1`; la vista Semana; y el aviso si falla un refresco.
 *
 * Hoy es el miércoles 28/10/2026 a las 11:00 de Madrid. El club abre de 09:00
 * a 23:00 y tiene dos pistas; Carlos tiene la Pista 1 hoy de 18:00 a 19:30,
 * sin cobrar (20,00 €).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import type { ClubStaffRole } from "@/lib/club-permissions";

// La URL como la lleva Next: history.replaceState cambia lo que lee useSearchParams
const url = vi.hoisted(() => {
  let params = new URLSearchParams();
  const listeners = new Set<() => void>();
  return {
    get: () => params,
    set(search: string) {
      params = new URLSearchParams(search);
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
});
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSearchParams: () => useSyncExternalStore(url.subscribe, url.get),
    // Servida en A por la reescritura: la ruta de destino lleva /ui-a
    usePathname: () => "/mi-club/reservas/calendario",
    useRouter: () => ({ push, replace: vi.fn() }),
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, courts: { list: vi.fn() }, players: { search: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({
  operatingHours: { list: vi.fn() },
  exceptions: { list: vi.fn() },
  bookings: { listAll: vi.fn(), detail: vi.fn(), markPaid: vi.fn(), create: vi.fn() },
  occupations: { list: vi.fn() },
  courtDurations: { list: vi.fn() },
  availability: vi.fn(),
}));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));

import CalendarioPage from "@/app/(a)/mi-club/reservas/calendario/page";
import { NOW, PARTNERS } from "../../golden/booking-money-rows";

const COURTS = [
  { id: "p1", clubId: "c1", name: "Pista 1", isIndoor: false, isCentral: false, order: 1, active: true, type: "DOUBLES" },
  { id: "p2", clubId: "c1", name: "Pista 2", isIndoor: false, isCentral: false, order: 2, active: true, type: "DOUBLES" },
];
const CLUB = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: true, treasuryEnabled: false };

/** La reserva de Carlos: hoy de 18:00 a 19:30 en la Pista 1, sin cobrar. */
const CARLOS = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", courtId: "p1", creatorUserId: "staff",
  matchMode: "ADMIN_MANUAL", status: "CONFIRMED", isCompetitive: false,
  startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] },
  paymentMethod: "PENDING", paidAt: null, paidAmountCents: null,
  createdAt: "2026-10-28T08:00:00.000Z", updatedAt: "2026-10-28T08:00:00.000Z",
  court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  clubCustomerId: "cc1", clubCustomer: { id: "cc1", name: "Carlos", phone: null },
  participants: [], partsSummary: null, recurringGroupId: null,
};

const realReplaceState = window.history.replaceState.bind(window.history);
const realMatchMedia = window.matchMedia;

function renderPage({ role = "OWNER", search = "" }: { role?: ClubStaffRole; search?: string } = {}) {
  url.set(search);
  me.data = {
    id: "staff", name: "Equipo", activeClubId: "c1",
    clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }],
  };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", "c1"], CLUB);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <CalendarioPage />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc };
}

const grid = () => screen.findByRole("grid");
const carlos = "Pista 1, 18:00 a 19:30, Carlos, sin cobrar, 20,00 €";

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  // Con ratón: la rejilla de 24 px y los filtros segmentados (no el desplegable del móvil)
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(pointer: fine)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, href) => {
    realReplaceState(data, unused, href);
    url.set(window.location.search);
  });
  admin.clubs.findOne.mockResolvedValue(CLUB);
  admin.courts.list.mockResolvedValue(COURTS);
  svc.operatingHours.list.mockResolvedValue(
    [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `h${d}`, clubId: "c1", dayOfWeek: d, openTime: "09:00", closeTime: "23:00", active: true })),
  );
  svc.exceptions.list.mockResolvedValue([]);
  svc.bookings.listAll.mockResolvedValue([CARLOS]);
  svc.bookings.detail.mockResolvedValue(CARLOS);
  svc.bookings.markPaid.mockResolvedValue({ ...CARLOS, paymentMethod: "CASH", paidAt: NOW, paidAmountCents: 2000 });
  svc.occupations.list.mockResolvedValue([]);
  svc.courtDurations.list.mockResolvedValue([{ id: "d", courtId: "p2", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue([
    {
      courtId: "p2", courtName: "Pista 2", courtType: "DOUBLES", isIndoor: false,
      startsAt: "2026-10-28T09:30:00.000Z", endsAt: "2026-10-28T11:00:00.000Z", startsAtLocal: "10:30",
      durationMinutes: 90, priceCents: 2000, basePriceCents: 2000, priceBreakdown: { slot: 2000, extras: [] },
    },
  ]);
  accounts.partners.list.mockResolvedValue(PARTNERS);
  customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 6 });
});

afterEach(() => {
  vi.restoreAllMocks();
  window.matchMedia = realMatchMedia;
});

describe("Calendario A · cabecera y barra", () => {
  it("«Reservas» con las pestañas Calendario · Lista · Fijas y el subtítulo con la fecha y las reservas", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Reservas" })).toBeInTheDocument();
    const tabs = await screen.findByRole("navigation", { name: "Secciones de Reservas" });
    expect(within(tabs).getAllByRole("link").map((l) => l.textContent)).toEqual(["Calendario", "Lista", "Fijas"]);
    expect(await screen.findByText("Miércoles, 28 de octubre · 1 reserva")).toBeInTheDocument();
  });

  it("la barra: día, Día · Semana, franja, «Nueva reserva» y «Saltar al calendario» delante", async () => {
    renderPage();
    await grid();
    expect(screen.getByRole("group", { name: "Día del calendario" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Vista del calendario" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Franja del día" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva reserva" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Saltar al calendario" })).toHaveAttribute("href", "#rejilla-calendario");
  });

  it("«Vender» (la ventana de venta de R2b) sale junto a «Nueva reserva» para quien cobra", async () => {
    renderPage({ role: "RECEPTION" });
    await grid();
    expect(screen.getByRole("button", { name: "Vender" })).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("pide las reservas del día del club, en su zona", async () => {
    renderPage();
    await grid();
    expect(svc.bookings.listAll).toHaveBeenCalledWith({
      clubId: "c1",
      fromDate: "2026-10-27T23:00:00.000Z",
      toDate: "2026-10-28T22:59:59.999Z",
    });
  });
});

describe("Calendario A · rejilla del día", () => {
  it("una tabla `grid` con la reserva y los huecos nombrados como pide §4.22", async () => {
    renderPage();
    const table = await grid();
    expect(table).toHaveAccessibleName("Reservas del miércoles 28 de octubre");
    expect(within(table).getByRole("button", { name: carlos })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Pista 2, miércoles 28 de octubre, 10:30, libre" })).toBeInTheDocument();
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Hora", "Pista 1", "Pista 2"]);
  });

  it("una sola parada del tabulador y las flechas cambian de pista", async () => {
    const { user } = renderPage();
    const table = await grid();
    const stops = within(table)
      .getAllByRole("button")
      .filter((b) => b.tabIndex === 0);
    expect(stops).toHaveLength(1);
    const block = within(table).getByRole("button", { name: carlos });
    block.focus();
    await user.keyboard("{ArrowRight}");
    expect(within(table).getByRole("button", { name: "Pista 2, miércoles 28 de octubre, 18:00, libre" })).toHaveFocus();
  });

  it("hoy, la línea de «ahora» y la caja desplazada a ella, sin mover la página", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    // La fila de ahora, 500 px por debajo del borde de la caja, que mide 400 de alto
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { top: this.tagName === "TR" ? 600 : 100 } as DOMRect;
    });
    const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.slot === "booking-grid" ? 400 : 0;
      },
    });
    try {
      renderPage();
      const table = await grid();
      expect(within(table).getByRole("separator", { name: "Hora actual, 11:00" })).toBeInTheDocument();
      // La fila queda en el centro de la caja: 500 − 400 / 2
      const box = table.closest<HTMLElement>("[data-slot=booking-grid]")!;
      expect(box.scrollTop).toBe(300);
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      if (clientHeight) Object.defineProperty(HTMLElement.prototype, "clientHeight", clientHeight);
    }
  });

  it("otro día, sin línea de «ahora»", async () => {
    renderPage({ search: "?fecha=2026-11-02" });
    const table = await grid();
    expect(table).toHaveAccessibleName("Reservas del lunes 2 de noviembre");
    expect(within(table).queryByRole("separator")).not.toBeInTheDocument();
  });
});

describe("Calendario A · cobrar y crear sin salir", () => {
  it("cobrar en efectivo: 2 toques (bloque · Efectivo), 1 llamada y el aviso con «Deshacer»", async () => {
    const { user } = renderPage();
    const table = await grid();
    await user.click(within(table).getByRole("button", { name: carlos }));
    const sheet = await screen.findByRole("dialog", { name: "Carlos" });
    await user.click(within(sheet).getByRole("radio", { name: "Efectivo" }));

    expect(svc.bookings.markPaid).toHaveBeenCalledTimes(1);
    // Guarda de cobro (E1b): solo si sigue sin cobrar
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "CASH", expected: { method: "PENDING", amountCents: 2000 } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.undo).toHaveBeenCalledWith({
      message: "Cobrado: 20,00 € en efectivo · Reserva de Carlos",
      onUndo: expect.any(Function),
      href: `/mi-club/reservas/bookings/b1?volver=${encodeURIComponent("/mi-club/reservas/calendario?fecha=2026-10-28")}`,
    });
  });

  it("un hueco libre abre «Nueva reserva» con su pista y su hora", async () => {
    const { user } = renderPage();
    const table = await grid();
    await user.click(within(table).getByRole("button", { name: "Pista 2, miércoles 28 de octubre, 10:30, libre" }));
    const create = await screen.findByRole("dialog", { name: "Nueva reserva" });
    await waitFor(() => expect(within(create).getByRole("combobox", { name: "Pista" })).toHaveValue("p2"));
    await waitFor(() => expect(within(create).getByRole("combobox", { name: "Hora de inicio" })).toHaveValue("2026-10-28T09:30:00.000Z"));
  });

  it("?nueva=1 (desde Hoy) abre «Nueva reserva»; al cerrarla, la URL lo olvida", async () => {
    const { user } = renderPage({ search: "?nueva=1" });
    const create = await screen.findByRole("dialog", { name: "Nueva reserva" });
    await user.click(within(create).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva reserva" })).not.toBeInTheDocument());
    expect(url.get().get("nueva")).toBeNull();
  });
});

describe("Calendario A · el entrenador solo lee", () => {
  it("sin «Nueva reserva», huecos que no se pulsan y la hoja sin cobrar", async () => {
    const { user } = renderPage({ role: "COACH" });
    const table = await grid();
    expect(screen.queryByRole("button", { name: "Nueva reserva" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /libre$/ })).not.toBeInTheDocument();
    expect(within(table).getByRole("gridcell", { name: "Pista 2, miércoles 28 de octubre, 10:30, libre" })).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: carlos }));
    const sheet = await screen.findByRole("dialog", { name: "Carlos" });
    expect(within(sheet).queryByRole("radio")).not.toBeInTheDocument();
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();
  });

  it.each(["COACH", "TOURNAMENTS"] as const)(
    "%s: no se piden los socios del Bizum (sin permiso de cobro el back respondería 403)",
    async (role) => {
      const { user } = renderPage({ role });
      const table = await grid();
      await user.click(within(table).getByRole("button", { name: carlos }));
      await screen.findByRole("dialog", { name: "Carlos" });
      expect(accounts.partners.list).not.toHaveBeenCalled();
    },
  );

  it("quien cobra sí los tiene al abrir el calendario, para que el Bizum pregunte a qué móvil llegó", async () => {
    renderPage({ role: "OWNER" });
    await grid();
    await waitFor(() => expect(accounts.partners.list).toHaveBeenCalledWith("c1"));
  });

  it("?nueva=1 no abre el alta a quien no crea", async () => {
    renderPage({ role: "COACH", search: "?nueva=1" });
    await grid();
    expect(screen.queryByRole("dialog", { name: "Nueva reserva" })).not.toBeInTheDocument();
  });
});

describe("Calendario A · URL, franja y semana", () => {
  it("?franja=tarde enseña solo desde las 15:00, y cambiarla se guarda en la URL", async () => {
    const { user } = renderPage({ search: "?franja=tarde" });
    const table = await grid();
    const hours = within(table).getAllByRole("rowheader").map((h) => h.textContent);
    expect(hours[0]).toBe("15:00");
    expect(screen.getByRole("button", { name: "Tarde" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Mañana" }));
    expect(url.get().get("franja")).toBe("manana");
  });

  it("«Día siguiente» va al día siguiente y lo guarda en la URL", async () => {
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(url.get().get("fecha")).toBe("2026-10-29");
    expect(await screen.findByRole("grid", { name: "Reservas del jueves 29 de octubre" })).toBeInTheDocument();
  });

  it("Semana: la tabla de pistas por días, y un bloque abre la misma hoja", async () => {
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Semana" }));
    const week = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    expect(screen.queryByRole("group", { name: "Franja del día" })).not.toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-25T23:00:00.000Z",
      toDate: "2026-11-01T22:59:59.999Z",
    });
    await user.click(within(week).getByRole("button", { name: carlos }));
    expect(await screen.findByRole("dialog", { name: "Carlos" })).toBeInTheDocument();
  });

  it("Semana: «Saltar al calendario» lleva a la tabla de la semana, que recibe el foco", async () => {
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Semana" }));
    const week = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    expect(screen.getByRole("link", { name: "Saltar al calendario" })).toHaveAttribute("href", "#rejilla-calendario");
    const box = week.closest<HTMLElement>("#rejilla-calendario");
    expect(box).not.toBeNull();
    expect(box).toHaveAttribute("tabindex", "-1");
  });

  it("Día y Semana van en la URL: Semana la pone, Día la quita, y recargar con ella abre la semana", async () => {
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Semana" }));
    await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    expect(url.get().get("vista")).toBe("semana");
    expect(screen.getByRole("button", { name: "Semana" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Día" }));
    expect(await grid()).toBeInTheDocument();
    expect(url.get().get("vista")).toBeNull();
  });

  it("con ?vista=semana se abre la semana y «Ver ficha» vuelve a la semana, no al día", async () => {
    const { user } = renderPage({ search: "?vista=semana&fecha=2026-10-28" });
    const week = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    await user.click(within(week).getByRole("button", { name: carlos }));
    const sheet = await screen.findByRole("dialog", { name: "Carlos" });
    const back = encodeURIComponent("/mi-club/reservas/calendario?fecha=2026-10-28&vista=semana");
    expect(within(sheet).getByRole("link", { name: "Ver ficha" })).toHaveAttribute("href", `/mi-club/reservas/bookings/b1?volver=${back}`);
  });

  it("si falla un refresco, se sigue viendo el día con un aviso", async () => {
    const { qc } = renderPage();
    await grid();
    svc.bookings.listAll.mockRejectedValue(new Error("Sin conexión"));
    await qc.refetchQueries({ queryKey: ["bookings", "list"] });
    expect(await screen.findByText("No se pudo actualizar el día; se ve lo último que llegó y se vuelve a intentar solo.")).toBeInTheDocument();
    expect(screen.getByRole("grid")).toBeInTheDocument();
  });
});

describe("Calendario A · reservas fijas (la marca «Fija»)", () => {
  it("el bloque de una reserva fija lleva «Fija» y la leyenda lo explica", async () => {
    svc.bookings.listAll.mockResolvedValue([{ ...CARLOS, recurringGroupId: "s1" }]);
    renderPage();
    const table = await grid();
    const block = within(table).getByRole("button", { name: /Carlos/ });
    expect(block).toHaveAccessibleName(expect.stringContaining("fija"));
    expect(block).toHaveTextContent("Fija");
    expect(screen.getByRole("list", { name: "Leyenda" })).toHaveTextContent("Fija: se repite cada semana");
  });

  it("el de una reserva normal, no, ni la leyenda", async () => {
    renderPage();
    const table = await grid();
    expect(within(table).getByRole("button", { name: carlos })).not.toHaveTextContent("Fija");
    expect(screen.getByRole("list", { name: "Leyenda" })).not.toHaveTextContent("Fija");
  });
});
