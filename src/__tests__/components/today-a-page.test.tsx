/**
 * «Hoy» en el diseño nuevo (spec R1 §3.7): sin el saludo, con la fecha larga,
 * las tres cifras (la de lo que se debe, solo de días ya jugados: hasta el
 * inicio de hoy en la zona del club), las próximas reservas, los avisos con
 * Banner y las acciones según el rol.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid; el club está en Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const state = vi.hoisted(() => ({
  role: "club" as "club" | "admin",
  roles: ["OWNER"] as string[],
  accounts: false,
}));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/ui-a/dashboard", useRouter: () => ({ replace }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: { id: "u1", name: "Marta Gil" }, isLoading: false }) }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => state.accounts }));

const admin = vi.hoisted(() => ({
  clubs: { findOne: vi.fn(), amtPlan: vi.fn() },
  courts: { list: vi.fn() },
  stats: vi.fn(),
  alerts: vi.fn(),
  activity: vi.fn(),
  tournaments: { list: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const bookings = vi.hoisted(() => ({
  operatingHours: { list: vi.fn() },
  exceptions: { list: vi.fn() },
  bookings: { listAll: vi.fn(), list: vi.fn() },
  occupations: { list: vi.fn() },
  activation: { state: vi.fn() },
  rules: { get: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/bookings")>()),
  bookingsService: bookings,
}));
const closure = vi.hoisted(() => ({ unclosed: vi.fn() }));
vi.mock("@/lib/services/cash-closure", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/cash-closure")>()),
  cashClosureService: closure,
}));
vi.mock("@/lib/services/club-debts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: { warnings: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/lib/services/shop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/shop")>()),
  shopService: { products: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("@/lib/services/club-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-reports")>()),
  reportsService: { attention: vi.fn().mockResolvedValue({ items: [] }) },
}));

import TodayPage from "../../../app/(a)/ui-a/dashboard/page";

const BOOKING = {
  id: "b1", courtId: "p1", status: "CONFIRMED", matchMode: "ADMIN_MANUAL",
  startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:30:00.000Z",
  clubCustomer: { name: "Sergio Mora" }, participants: [],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TodayPage />
    </QueryClientProvider>,
  );
}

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
  state.role = "club";
  state.roles = ["OWNER"];
  state.accounts = false;
  document.title = "AMT Admin";
  admin.clubs.findOne.mockResolvedValue({ id: "c1", name: "Helike Padel Club", timezone: "Europe/Madrid", pendingSetup: false });
  admin.clubs.amtPlan.mockResolvedValue({ overdue: false });
  admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true }]);
  admin.stats.mockResolvedValue({ activeTournaments: 2, registeredPlayers: 12, scheduledMatches: 1, season: 2026 });
  admin.alerts.mockResolvedValue([]);
  admin.activity.mockResolvedValue([]);
  admin.tournaments.list.mockResolvedValue([]);
  bookings.operatingHours.list.mockResolvedValue([{ dayOfWeek: 3, active: true, openTime: "09:00", closeTime: "23:00" }]);
  bookings.exceptions.list.mockResolvedValue([]);
  bookings.bookings.listAll.mockResolvedValue([BOOKING]);
  bookings.bookings.list.mockResolvedValue({ items: [], total: 3 });
  bookings.occupations.list.mockResolvedValue([]);
  bookings.activation.state.mockResolvedValue({ status: "ACTIVE" });
  bookings.rules.get.mockResolvedValue({ rulesMarkdown: "Normas" });
  closure.unclosed.mockResolvedValue([]);
});

describe("Hoy en A", () => {
  it("«Hoy» con la fecha larga, sin saludo, y la pestaña «Hoy · AMT Pádel»", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Hoy" })).toBeInTheDocument();
    expect(await screen.findByText("Miércoles, 28 de octubre")).toBeInTheDocument();
    expect(screen.queryByText(/Bienvenid/)).not.toBeInTheDocument();
    expect(document.title).toBe("Hoy · AMT Pádel");
  });

  it("«Sin cobrar de días ya jugados»: hasta el inicio de hoy en la zona del club, con enlace a «Histórico»", async () => {
    renderPage();
    await waitFor(() =>
      expect(bookings.bookings.list).toHaveBeenCalledWith({
        clubId: "c1",
        unpaid: "true",
        toDate: "2026-10-27T23:00:00.000Z",
        limit: 1,
        offset: 0,
      }),
    );
    const link = await screen.findByRole("link", { name: /Sin cobrar de días ya jugados/ });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings?sinpagar=1&vista=historial");
    await waitFor(() => expect(link).toHaveTextContent("3"));
    expect(link).toHaveTextContent("Hasta ayer");
  });

  it("las otras dos cifras: reservas y ocupación de hoy", async () => {
    renderPage();
    const group = await screen.findByRole("region", { name: "Cifras de hoy" });
    await waitFor(() => expect(within(group).getByText(/11\s%/)).toBeInTheDocument());
    expect(within(group).getByText("Reservas de hoy").parentElement).toHaveTextContent("1");
    expect(within(group).getByText("1,5 h de 14 h abiertas")).toBeInTheDocument();
  });

  it("«Próximas reservas» en una tabla: hora, titular con enlace a la ficha y pista", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Próximas reservas" });
    const row = within(table).getByRole("row", { name: /Sergio Mora/ });
    expect(within(row).getByRole("link", { name: "Sergio Mora" })).toHaveAttribute("href", "/mi-club/reservas/bookings/b1");
    expect(within(row).getByText("18:00")).toBeInTheDocument();
    expect(within(row).getByText("Pista 1")).toBeInTheDocument();
  });

  it("propietario: «Nueva reserva» de acción principal; «Abrir calendario» y «Caja del día», secundarias", async () => {
    renderPage();
    expect(await screen.findByRole("link", { name: "Nueva reserva" })).toHaveAttribute(
      "href",
      "/mi-club/reservas/calendario?nueva=1",
    );
    expect(screen.getByRole("link", { name: "Abrir calendario" })).toHaveAttribute("href", "/mi-club/reservas/calendario");
    expect(screen.getByRole("link", { name: "Caja del día" })).toHaveAttribute("href", "/caja");
  });

  it("entrenador (solo lee reservas): sin «Nueva reserva» ni caja, y sin torneos", async () => {
    state.roles = ["COACH"];
    renderPage();
    expect(await screen.findByRole("link", { name: "Abrir calendario" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nueva reserva" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Caja del día" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Torneos" })).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(admin.stats).not.toHaveBeenCalled();
  });

  it("resultados: solo los torneos, sin el día del club ni acciones", async () => {
    state.roles = ["RESULTS"];
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: "Torneos" })).toBeInTheDocument();
    expect(await screen.findByText("Mis torneos activos")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cifras de hoy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir calendario" })).not.toBeInTheDocument();
    expect(bookings.bookings.list).not.toHaveBeenCalled();
  });

  it("los avisos, con Banner: «Días sin cerrar» con enlace a su caja", async () => {
    state.accounts = true;
    closure.unclosed.mockResolvedValue([{ date: "2026-10-26", totalCents: 4500, changedSinceClose: false }]);
    renderPage();
    const banner = (await screen.findByText("Días sin cerrar")).closest('[data-slot="banner"]') as HTMLElement;
    expect(banner).toHaveAttribute("role", "status");
    expect(within(banner).getByRole("link", { name: /Lunes, 26 de octubre/ })).toHaveAttribute("href", "/caja?dia=2026-10-26");
    expect(banner).toHaveTextContent("45,00 € cobrados");
  });

  it("si falla el día del club, lo dice con «Reintentar» en lugar de las cifras", async () => {
    admin.courts.list.mockRejectedValue(new Error("caída"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el día del club")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cifras de hoy" })).not.toBeInTheDocument();
  });

  it("AMT no tiene versión A de Hoy: vuelve a su portada", async () => {
    state.role = "admin";
    renderPage();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
  });
});
