/**
 * La lista de reservas en el diseño nuevo (R2a E3, puntos 1 y 6):
 * - cabecera «Reservas» con las pestañas Calendario · Lista · Fijas;
 * - Hoy · Próximas · Histórico · Todas con las mismas peticiones que hoy, el
 *   día en «Hoy» y «Solo sin cobrar»;
 * - sigue leyendo `?sinpagar=1&vista=historial`, el enlace de Hoy, y lee también
 *   `?vista=hoy|proximas|historial|todas` y `?q=` (R2b E9: el enlace «Ver todas las
 *   reservas con…» del buscador), también si la URL cambia con la lista abierta;
 * - la fila lleva a la ficha, con el cobro en un chip, y «⋯» tiene «Cancelar»;
 * - seleccionar y «Cancelar varias» (`CancelManyBookingsDialog` tal cual);
 * - el entrenador solo la lee.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/bookings",
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const bookings = vi.hoisted(() => ({ bookings: { list: vi.fn(), listAll: vi.fn(), cancelMany: vi.fn() } }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: bookings,
}));
// Cancelar una tiene su propio test: aquí, que se abre con su reserva
vi.mock("@/components/admin/cancel-booking-dialog", () => ({
  CancelBookingDialog: ({ booking }: { booking: { shortCode: string } }) => (
    <div role="dialog" aria-label={`Cancelar ${booking.shortCode}`} />
  ),
}));

import BookingsListAPage from "@/app/(a)/mi-club/reservas/bookings/page";

const booking = (n: number, patch: Record<string, unknown> = {}) => ({
  id: `b${n}`, shortCode: `AMT-000${n}`, clubId: "c1", courtId: "p1", matchMode: "ADMIN_MANUAL", status: "CONFIRMED",
  startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null, partsSummary: null,
  recurringGroupId: null, court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  clubCustomer: { id: `cc${n}`, name: `Cliente ${n}`, phone: "612345678" },
  participants: [{ id: `x${n}`, userId: "u1", guestName: null, isCreator: true, status: "ACCEPTED" }],
  ...patch,
});

/** El ancho de la pantalla para `useMediaQuery` (jsdom no trae matchMedia): el PC. */
function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  // Un elemento nuevo cada vez: con el mismo, React no vuelve a pintar
  const tree = () => (
    <QueryClientProvider client={qc}>
      <Suspense fallback={null}>
        <BookingsListAPage />
      </Suspense>
    </QueryClientProvider>
  );
  const { rerender } = render(tree());
  // Lo que pasa al navegar con la lista ya abierta: la URL cambia (`nav.search`) y la página se pinta de nuevo
  return { user, navigate: (search: string) => { nav.search = search; rerender(tree()); } };
}

/** El filtro segmentado: su «Hoy» no es el acceso rápido «Hoy» del campo de fecha. */
const segment = (name: string) => within(screen.getByRole("group", { name: "Qué reservas" })).getByRole("button", { name });

const TODAY = { fromDate: "2026-10-27T23:00:00.000Z", toDate: "2026-10-28T22:59:59.999Z" };

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  nav.search = "";
  state.roles = ["OWNER"];
  admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: "Europe/Madrid" });
  bookings.bookings.list.mockResolvedValue({
    items: [
      booking(1),
      booking(2, { paymentMethod: "CASH", paidAt: "2026-10-28T08:00:00.000Z", recurringGroupId: "s1" }),
      booking(3, { status: "COMPLETED" }),
    ],
    total: 3,
  });
  bookings.bookings.cancelMany.mockResolvedValue({ cancelled: ["b1", "b2"], failed: [] });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Lista de reservas (A)", () => {
  it("cabecera «Reservas» con las pestañas de la sección y «Hoy» pide el día del club", async () => {
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(screen.getByRole("heading", { level: 1, name: "Reservas" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Secciones de Reservas" });
    expect(within(tabs).getAllByRole("link").map((l) => l.textContent)).toEqual(["Calendario", "Lista", "Fijas"]);
    expect(within(tabs).getByRole("link", { name: "Lista" })).toHaveAttribute("aria-current", "page");
    expect(bookings.bookings.list).toHaveBeenCalledWith({ clubId: "c1", limit: 50, offset: 0, ...TODAY, order: "asc" });
    expect(segment("Hoy")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Día")).toHaveValue("2026-10-28");
  });

  it("lee «?sinpagar=1&vista=historial» (el enlace de Hoy): «Histórico» con «Solo sin cobrar» puesto", async () => {
    nav.search = "sinpagar=1&vista=historial";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(bookings.bookings.list).toHaveBeenCalledWith({
      clubId: "c1", limit: 50, offset: 0, unpaid: "true", toDate: TODAY.fromDate,
    });
    expect(segment("Histórico")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByLabelText("Día")).not.toBeInTheDocument();
  });

  it("«Próximas» empieza al acabar el día y solo las que siguen en pie; otro día en «Hoy» pide ese día", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    await user.click(segment("Próximas"));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ fromDate: TODAY.toDate, statuses: ["PENDING_INVITES", "CONFIRMED", "IN_PROGRESS"], order: "asc" }),
      ),
    );
    await user.click(segment("Hoy"));
    await user.click(await screen.findByRole("button", { name: "Mañana" }));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ fromDate: "2026-10-28T23:00:00.000Z", toDate: "2026-10-29T22:59:59.999Z" }),
      ),
    );
  });

  it("cada fila lleva a la ficha y enseña el cobro en un chip (con «Fija» y el estado)", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]).getByRole("link", { name: "Cliente 1" })).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
    expect(within(rows[0]).getByText("Sin cobrar · 20,00 €")).toBeInTheDocument();
    expect(within(rows[0]).getByText("18:00–19:30")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Cobrada")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Fija")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Completada")).toBeInTheDocument();
  });

  it("«⋯» de una fila tiene «Cancelar», que abre la ventana de esa reserva; una jugada no se cancela", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(screen.queryByRole("button", { name: "Más acciones de la reserva AMT-0003" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Más acciones de la reserva AMT-0001" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar" }));
    expect(await screen.findByRole("dialog", { name: "Cancelar AMT-0001" })).toBeInTheDocument();
  });

  it("se seleccionan dos y «Cancelar varias» las cancela con su confirmación", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(screen.queryByRole("checkbox", { name: "Seleccionar la reserva AMT-0003" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar la reserva AMT-0001" }));
    await user.click(screen.getByRole("checkbox", { name: "Seleccionar la reserva AMT-0002" }));
    expect(screen.getAllByRole("row")[1]).toHaveAttribute("data-selected");

    await user.click(screen.getByRole("button", { name: "Cancelar varias (2)" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Cancelar 2 reservas?" });
    await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar 2 reservas" }));
    await waitFor(() => expect(bookings.bookings.cancelMany).toHaveBeenCalledWith(["b1", "b2"], undefined, false));
    expect(await screen.findByText(/2 reservas canceladas/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancelar varias/ })).not.toBeInTheDocument();
  });

  it("«Seleccionar todas» marca todas las cancelables del filtro, no solo las de la página", async () => {
    bookings.bookings.listAll.mockResolvedValue([booking(1), booking(2), booking(9)]);
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    await user.click(screen.getByRole("button", { name: "Seleccionar todas" }));
    await waitFor(() =>
      expect(bookings.bookings.listAll).toHaveBeenCalledWith(
        expect.objectContaining({ ...TODAY, statuses: ["PENDING_INVITES", "CONFIRMED", "IN_PROGRESS"] }),
      ),
    );
    expect(await screen.findByRole("button", { name: "Cancelar varias (3)" })).toBeInTheDocument();
  });

  it("sin resultados de un filtro, «Quitar filtros» lo quita", async () => {
    nav.search = "sinpagar=1";
    bookings.bookings.list.mockResolvedValue({ items: [], total: 0 });
    const { user } = renderPage();
    expect(await screen.findByText("Ninguna reserva sin cobrar en este filtro")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.not.objectContaining({ unpaid: "true" })));
  });

  it("el entrenador solo la lee: sin casillas, sin «⋯» y sin «Nueva reserva»", async () => {
    state.roles = ["COACH"];
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(screen.queryByRole("checkbox", { name: /Seleccionar la reserva/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones de la reserva/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nueva reserva" })).not.toBeInTheDocument();
  });
});

// ── Lo que probaba la lista de hoy y A conserva: el filtro, la fila, las páginas y la búsqueda (B3), la zona del club, los roles ──

describe("Lista de reservas (A): la URL pide el filtro (R2b E9)", () => {
  const searchbox = () => screen.getByRole("searchbox", { name: "Buscar reservas" });

  it.each([
    ["hoy", "Hoy", expect.objectContaining({ ...TODAY, order: "asc" })],
    ["proximas", "Próximas", expect.objectContaining({ fromDate: TODAY.toDate, statuses: ["PENDING_INVITES", "CONFIRMED", "IN_PROGRESS"], order: "asc" })],
    ["historial", "Histórico", expect.objectContaining({ toDate: TODAY.fromDate })],
    ["todas", "Todas", { clubId: "c1", limit: 50, offset: 0 }],
  ])("«?vista=%s» abre «%s» con su petición", async (vista, label, filters) => {
    nav.search = `vista=${vista}`;
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(segment(label)).toHaveAttribute("aria-pressed", "true");
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(filters);
  });

  it("una vista que no existe (o que es una propiedad de los objetos) abre «Hoy»", async () => {
    nav.search = "vista=constructor";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(segment("Hoy")).toHaveAttribute("aria-pressed", "true");
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ ...TODAY, order: "asc" }));
  });

  it("«?q=» rellena la búsqueda y pide con ella desde la primera petición, sin esperar los 300 ms", async () => {
    nav.search = "q=carlos";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(searchbox()).toHaveValue("carlos");
    expect(bookings.bookings.list.mock.calls.every(([filters]) => filters.q === "carlos")).toBe(true);
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "carlos", ...TODAY }));
  });

  it("«?q=» sin letras (solo espacios) no filtra", async () => {
    nav.search = "q=%20%20";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(searchbox()).toHaveValue("");
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.not.objectContaining({ q: expect.anything() }));
  });

  it("el enlace del buscador, «?vista=todas&q=…»: «Todas» con la búsqueda puesta", async () => {
    nav.search = "vista=todas&q=Ana%20P%C3%A9";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(segment("Todas")).toHaveAttribute("aria-pressed", "true");
    expect(searchbox()).toHaveValue("Ana Pé");
    expect(bookings.bookings.list).toHaveBeenLastCalledWith({ clubId: "c1", limit: 50, offset: 0, q: "Ana Pé" });
  });

  it("con la lista ya abierta, si la URL cambia el filtro la sigue entero y vuelve a la primera página", async () => {
    bookings.bookings.list.mockResolvedValue({ items: [booking(1)], total: 120 });
    nav.search = "sinpagar=1&vista=historial";
    const { user, navigate } = renderPage();
    await screen.findByText("Mostrando 1–50 de 120 reservas");
    await user.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 })));

    navigate("vista=todas&q=carlos");
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith({ clubId: "c1", limit: 50, offset: 0, q: "carlos" }),
    );
    expect(segment("Todas")).toHaveAttribute("aria-pressed", "true");
    expect(searchbox()).toHaveValue("carlos");
    // «Solo sin cobrar» venía de la URL anterior: la nueva no lo pide
    expect(screen.getByRole("checkbox", { name: "Solo sin cobrar" })).toHaveAttribute("aria-checked", "false");
    expect(await screen.findByText("Mostrando 1–50 de 120 reservas")).toBeInTheDocument();
  });

  it("si la URL no cambia, lo que se ha tocado en la lista se queda", async () => {
    const { user, navigate } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    await user.click(segment("Histórico"));
    await waitFor(() => expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ toDate: TODAY.fromDate })));
    navigate("");
    expect(segment("Histórico")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Lista de reservas (A): el filtro, el orden y la fila", () => {
  it("sin «vista», con ?sinpagar=1 sigue abriendo en «Hoy»", async () => {
    nav.search = "sinpagar=1";
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ unpaid: "true", fromDate: TODAY.fromDate, order: "asc" }),
    );
    expect(segment("Hoy")).toHaveAttribute("aria-pressed", "true");
  });

  it("«Hoy» va por orden de hora; «Histórico», de la más reciente hacia atrás", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ order: "asc" }));
    await user.click(segment("Histórico"));
    await waitFor(() => expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.not.objectContaining({ order: "asc" })));
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ toDate: TODAY.fromDate }));
  });

  it("cada reserva con su día y su hora de Madrid, el importe con coma y los jugadores que siguen (quien rechazó no cuenta)", async () => {
    bookings.bookings.list.mockResolvedValue({
      items: [
        booking(1, {
          participants: [
            { id: "x0", userId: "u0", guestName: null, isCreator: true, status: "AUTO_ACCEPTED" },
            { id: "x1", userId: "u1", guestName: null, isCreator: false, status: "ACCEPTED" },
            { id: "x2", userId: "u2", guestName: null, isCreator: false, status: "INVITED" },
            { id: "x3", userId: "u3", guestName: null, isCreator: false, status: "DECLINED" },
            { id: "x4", userId: null, guestName: "Juan", isCreator: false, status: "AUTO_ACCEPTED" },
          ],
        }),
        booking(2),
      ],
      total: 2,
    });
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("18:00–19:30")).toBeInTheDocument();
    expect(within(rows[0]).getByText("mié 28 oct")).toBeInTheDocument();
    expect(within(rows[0]).getByText("20,00 €")).toBeInTheDocument();
    expect(within(rows[0]).getAllByText("4 jugadores").length).toBeGreaterThan(0);
    // Con uno solo, «1 jugador» (antes «1 jugadores»)
    expect(within(rows[1]).getAllByText("1 jugador").length).toBeGreaterThan(0);
  });
});

describe("Lista de reservas (A): por páginas y con búsqueda (B3)", () => {
  // 120 reservas en el back: tres páginas de 50
  beforeEach(() => {
    bookings.bookings.list.mockResolvedValue({ items: [booking(1)], total: 120 });
  });

  async function goToSecondPage(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByText("Mostrando 1–50 de 120 reservas");
    await user.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 50, offset: 50 })),
    );
  }

  it("la segunda página pide las 50 siguientes y cuenta con el total del back", async () => {
    const { user } = renderPage();
    expect(await screen.findByText("120 reservas")).toBeInTheDocument();
    await goToSecondPage(user);
    expect(await screen.findByText("Mostrando 51–100 de 120 reservas")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("con 100 por página (lo más que da el back) vuelve a la primera", async () => {
    const { user } = renderPage();
    await goToSecondPage(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Filas por página" }), "100");
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 100, offset: 0 })),
    );
  });

  it("al cambiar de pestaña vuelve a la primera página", async () => {
    const { user } = renderPage();
    await goToSecondPage(user);
    await user.click(segment("Próximas"));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ fromDate: TODAY.toDate, offset: 0 })),
    );
  });

  it("mientras llega la página siguiente se siguen viendo las de antes", async () => {
    const { user } = renderPage();
    await screen.findByText("Mostrando 1–50 de 120 reservas");
    bookings.bookings.list.mockReturnValue(new Promise(() => {}));
    await goToSecondPage(user);
    expect(screen.getByRole("table", { name: "Reservas" })).toBeInTheDocument();
    expect(screen.getByText("120 reservas")).toBeInTheDocument();
  });

  it("mientras llegan las de otra pestaña no se ven las de la anterior", async () => {
    const { user } = renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    bookings.bookings.list.mockReturnValue(new Promise(() => {}));
    await user.click(segment("Histórico"));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ toDate: TODAY.fromDate })),
    );
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Reservas" })).not.toBeInTheDocument();
  });

  it("tampoco si se cambia de pestaña mientras llega otra página", async () => {
    const { user } = renderPage();
    await screen.findByText("Mostrando 1–50 de 120 reservas");
    bookings.bookings.list.mockReturnValue(new Promise(() => {}));
    await goToSecondPage(user);
    await user.click(segment("Histórico"));
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ toDate: TODAY.fromDate })),
    );
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Reservas" })).not.toBeInTheDocument();
  });

  it("busca con q tras 300 ms sin teclear, sin los espacios de los lados, y vuelve a la primera página", async () => {
    // Con la búsqueda quedan 60: la segunda página seguiría existiendo
    bookings.bookings.list.mockImplementation(async (filters: { q?: string }) =>
      filters.q ? { items: [booking(1)], total: 60 } : { items: [booking(1)], total: 120 },
    );
    const { user } = renderPage();
    await goToSecondPage(user);

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar reservas" }), { target: { value: "  ana@club.es " } });
    // Mientras se teclea (aquí, 150 ms después) no se pide nada
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(bookings.bookings.list).not.toHaveBeenCalledWith(expect.objectContaining({ q: expect.anything() }));

    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "ana@club.es", limit: 50, offset: 0 })),
    );
    expect(await screen.findByText("Mostrando 1–50 de 60 reservas")).toBeInTheDocument();
  });

  it("si nadie coincide con la búsqueda, lo dice", async () => {
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    bookings.bookings.list.mockResolvedValue({ items: [], total: 0 });
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar reservas" }), { target: { value: "Zoe" } });
    expect(await screen.findByText("Ninguna reserva coincide con la búsqueda")).toBeInTheDocument();
  });

  it("al abrir, la espera del buscador no devuelve a la primera página", async () => {
    const { user } = renderPage();
    await goToSecondPage(user);
    // Más de los 300 ms de la espera
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(bookings.bookings.list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("explica que se busca por el titular (nombre o teléfono), por quien juega o por el código, y por el email completo", async () => {
    renderPage();
    const box = await screen.findByRole("searchbox", { name: "Buscar reservas" });
    expect(box).toHaveAccessibleDescription(
      "Busca por el nombre o el teléfono del titular, por quien juega o por el código (AMT-XXXX). El email, completo.",
    );
    expect(box).toHaveAttribute("placeholder", "Titular, jugador o código");
  });

  it("si no llega el listado, lo dice (sin «0 reservas») y se puede reintentar", async () => {
    bookings.bookings.list.mockRejectedValueOnce(new Error("500"));
    const { user } = renderPage();
    expect(await screen.findByText("No se pudieron cargar las reservas.")).toBeInTheDocument();
    expect(screen.queryByText("0 reservas")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("table", { name: "Reservas" })).toBeInTheDocument();
  });
});

describe("Lista de reservas (A): un club en Canarias (B1)", () => {
  // El navegador, en Madrid: ni la zona fija de antes ni la del navegador dan lo esperado
  beforeEach(() => {
    admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: "Atlantic/Canary" });
  });

  it("«hoy» es el día de Canarias y cada reserva va a su hora", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas" });
    expect(within(table).getAllByText("17:00–18:30").length).toBeGreaterThan(0);
    expect(admin.clubs.findOne).toHaveBeenCalledWith("c1");
    expect(bookings.bookings.list).toHaveBeenCalledWith(
      expect.objectContaining({ fromDate: "2026-10-28T00:00:00.000Z", toDate: "2026-10-28T23:59:59.999Z" }),
    );
  });

  it("sin saber aún la zona del club no se piden reservas ni se pinta ninguna hora", async () => {
    admin.clubs.findOne.mockReturnValue(new Promise(() => {}));
    renderPage();
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    expect(bookings.bookings.list).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Qué reservas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Reservas" })).not.toBeInTheDocument();
  });

  it("si no llegan los datos del club, lo dice y no vuelve a pedirlos hasta «Reintentar»", async () => {
    // La cabecera de la pantalla de error observa la misma consulta: montarla no
    // puede volver a pedirla, o error → cargando → error no para (hallazgo de R2b E0)
    admin.clubs.findOne.mockRejectedValue(new Error("caído"));
    const { user } = renderPage();
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300));
    expect(admin.clubs.findOne).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300));
    expect(admin.clubs.findOne).toHaveBeenCalledTimes(2);
  });
});

describe("Lista de reservas (A): roles y devolución al cancelar varias", () => {
  it("Recepción (escribe las reservas): «Nueva reserva», casilla y «⋯ Cancelar»", async () => {
    state.roles = ["RECEPTION"];
    renderPage();
    await screen.findByRole("table", { name: "Reservas" });
    expect(screen.getByRole("link", { name: "Nueva reserva" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Seleccionar la reserva AMT-0001" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Más acciones de la reserva AMT-0001" })).toBeInTheDocument();
  });

  it("el entrenador no ve la columna de acciones, aunque la reserva sí", async () => {
    state.roles = ["COACH"];
    renderPage();
    const table = await screen.findByRole("table", { name: "Reservas" });
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(within(table).getAllByText("18:00–19:30").length).toBeGreaterThan(0);
  });

  describe("cancelar varias con cobros", () => {
    // Hoy es el 28/10/2026 a las 11:00 de Madrid
    const PAID_EARLIER = booking(1, { paymentMethod: "CASH_AT_VENUE", paidAt: "2026-10-27T10:00:00.000Z", paidAmountCents: 1800 });
    const PAID_TODAY = booking(1, { paymentMethod: "CASH_AT_VENUE", paidAt: "2026-10-28T08:00:00.000Z", paidAmountCents: 1800 });
    const openMany = async (items: object[]) => {
      bookings.bookings.list.mockResolvedValue({ items, total: items.length });
      const { user } = renderPage();
      await screen.findByRole("table", { name: "Reservas" });
      await user.click(screen.getByRole("checkbox", { name: "Seleccionar la reserva AMT-0001" }));
      await user.click(screen.getByRole("button", { name: /Cancelar varias/ }));
      return await screen.findByRole("alertdialog");
    };

    it("Recepción, una cobrada de otro día: no ofrece devolver lo cobrado y lo dice", async () => {
      state.roles = ["RECEPTION"];
      const many = await openMany([PAID_EARLIER]);
      expect(within(many).queryByRole("checkbox", { name: /Devolver lo cobrado/ })).not.toBeInTheDocument();
      expect(
        within(many).getByText(
          "Una de ellas se cobró otro día: devolverlo es del propietario o el gestor. Puedes cancelarlas sin devolver.",
        ),
      ).toBeInTheDocument();
    });

    it("Recepción, solo cobradas de hoy: ofrece devolver", async () => {
      state.roles = ["RECEPTION"];
      const many = await openMany([PAID_TODAY]);
      expect(within(many).getByRole("checkbox", { name: /Devolver lo cobrado/ })).toBeInTheDocument();
      expect(within(many).queryByText(/se cobró otro día/)).not.toBeInTheDocument();
    });

    it("Gestor, una cobrada de otro día: ofrece devolver", async () => {
      state.roles = ["MANAGER"];
      const many = await openMany([PAID_EARLIER]);
      expect(within(many).getByRole("checkbox", { name: /Devolver lo cobrado/ })).toBeInTheDocument();
      expect(within(many).queryByText(/se cobró otro día/)).not.toBeInTheDocument();
    });
  });
});
