/**
 * La lista de reservas en el diseño nuevo (R2a E3, puntos 1 y 6):
 * - cabecera «Reservas» con las pestañas Calendario · Lista · Fijas;
 * - Hoy · Próximas · Histórico · Todas con las mismas peticiones que hoy, el
 *   día en «Hoy» y «Solo sin cobrar»;
 * - sigue leyendo `?sinpagar=1&vista=historial`, el enlace de Hoy;
 * - la fila lleva a la ficha, con el cobro en un chip, y «⋯» tiene «Cancelar»;
 * - seleccionar y «Cancelar varias» (`CancelManyBookingsDialog` tal cual);
 * - el entrenador solo la lee.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ui-a/mi-club/reservas/bookings",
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

import BookingsListAPage from "../../../../app/(a)/ui-a/mi-club/reservas/bookings/page";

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
  render(
    <QueryClientProvider client={qc}>
      <Suspense fallback={null}>
        <BookingsListAPage />
      </Suspense>
    </QueryClientProvider>,
  );
  return { user };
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
