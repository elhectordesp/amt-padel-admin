/**
 * «Hoy» en el diseño nuevo (spec R1 §3.7): sin el saludo, con la fecha larga,
 * las tres cifras (la de lo que se debe, solo de días ya jugados: hasta el
 * inicio de hoy en la zona del club), las próximas reservas, los avisos con
 * Banner y las acciones según el rol.
 *
 * «Clases de hoy» (R4 E4) se monta bajo las cifras y las próximas reservas, para
 * quien lee la escuela; su comportamiento propio está en `today-classes.test.tsx`.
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
  known: true,
}));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ replace }) }));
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
    known: state.known,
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
const debts = vi.hoisted(() => ({ warnings: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
vi.mock("@/lib/services/shop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/shop")>()),
  shopService: { products: { list: vi.fn().mockResolvedValue([]) } },
}));
vi.mock("@/lib/services/club-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-reports")>()),
  reportsService: { attention: vi.fn().mockResolvedValue({ items: [] }) },
}));
const school = vi.hoisted(() => ({ sessions: { list: vi.fn() } }));
vi.mock("@/lib/services/school", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/school")>()),
  schoolService: school,
}));

import TodayPage from "../../../app/(a)/dashboard/page";
import { buttonVariants } from "@/components/ui/button";
import { shopService } from "@/lib/services/shop";
import { reportsService } from "@/lib/services/club-reports";

/** Lo que pinta un botón `sm` `secondary`: 44 px de alto con el dedo en A (--control-h-sm). */
const BUTTON_SM = buttonVariants({ variant: "secondary", size: "sm" });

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
  state.known = true;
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
  debts.warnings.mockResolvedValue([]);
  school.sessions.list.mockResolvedValue([]);
});

describe("Hoy en A", () => {
  it("«Hoy» con la fecha larga y sin saludo", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Hoy" })).toBeInTheDocument();
    expect(await screen.findByText("Miércoles, 28 de octubre")).toBeInTheDocument();
    expect(screen.queryByText(/Bienvenid/)).not.toBeInTheDocument();
  });

  it("la pestaña del navegador es «Inicio · AMT Pádel» para club y AMT, por los metadatos de su layout", async () => {
    const { metadata } = await import("@/app/(a)/dashboard/layout");
    expect(metadata.title).toBe("Inicio · AMT Pádel");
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

  it("torneos: «Jugadores en mis torneos» dice que son únicos y de la temporada", async () => {
    state.roles = ["OWNER"];
    renderPage();
    const stat = (await screen.findByText("Jugadores en mis torneos")).parentElement!;
    expect(await within(stat).findByText("Únicos · temporada 2026")).toBeInTheDocument();
    expect(stat).toHaveTextContent("12");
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

  // Portados de los avisos de la portada vieja (R5 E4, paso 10): cómo se pinta cada uno
  it("avisos: un día cerrado que ha cambiado sale «Cerrado, pero ha cambiado» y «Revisar»; uno sin cerrar, «Cerrar»", async () => {
    state.accounts = true;
    closure.unclosed.mockResolvedValue([
      { date: "2026-10-26", totalCents: 5000, changedSinceClose: false },
      { date: "2026-10-25", totalCents: 900, changedSinceClose: true },
    ]);
    renderPage();
    const banner = (await screen.findByText("Días sin cerrar")).closest('[data-slot="banner"]') as HTMLElement;
    const links = within(banner).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/caja?dia=2026-10-26", "/caja?dia=2026-10-25"]);
    expect(links[0]).toHaveTextContent("50,00 € cobrados");
    expect(links[0]).toHaveTextContent("Cerrar");
    expect(links[0]).not.toHaveTextContent("Cerrado, pero ha cambiado");
    expect(links[1]).toHaveTextContent("Cerrado, pero ha cambiado");
    expect(links[1]).toHaveTextContent("Revisar");
  });

  it("avisos: «Deudas que avisan hoy» lista cada deuda con su día, el último resaltado, y «Cobrar» lleva a la caja", async () => {
    state.accounts = true;
    debts.warnings.mockResolvedValue([
      { id: "d1", name: "Ana", amountCents: 450, dayNumber: 9, lastDay: false, concept: "Bolas" },
      { id: "d2", name: "Pablo", amountCents: 900, dayNumber: 10, lastDay: true, concept: "Cañas" },
    ]);
    renderPage();
    const banner = (await screen.findByText("Deudas que avisan hoy")).closest('[data-slot="banner"]') as HTMLElement;
    expect(within(banner).getByText("Día 9")).toBeInTheDocument();
    expect(within(banner).getByText("Último día")).toBeInTheDocument();
    expect(within(banner).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/caja", "/caja"]);
    expect(banner).toHaveTextContent("Ana");
    expect(banner).toHaveTextContent("9,00 €");
  });

  it("avisos: si falla el de deudas lo dice con «Reintentar», no como si no hubiera avisos; sin el módulo no pide nada", async () => {
    state.accounts = true;
    debts.warnings.mockRejectedValue(new Error("caído"));
    const { unmount } = renderPage();
    const banner = (await screen.findByText("No se pudieron cargar los avisos de deudas")).closest('[data-slot="banner"]') as HTMLElement;
    expect(within(banner).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    unmount();

    debts.warnings.mockClear();
    state.accounts = false;
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    expect(debts.warnings).not.toHaveBeenCalled();
  });

  it("avisos: «Stock bajo» dice «agotado» o «quedan N» y no incluye los desactivados", async () => {
    state.accounts = true;
    const product = (patch: object) => ({
      priceCents: 600, costCents: null, unitsPerBox: null, minStock: 5, active: true, displayOrder: 0,
      stockTracked: true, lowStock: true, ...patch,
    });
    vi.mocked(shopService.products.list).mockResolvedValue([
      product({ id: "s1", name: "Grips", stock: 10 }),
      product({ id: "s2", name: "Bolas", stock: 0 }),
      product({ id: "s3", name: "Cuerdas", stock: 0, active: false }),
    ] as never);
    renderPage();
    const banner = (await screen.findByText("Stock bajo")).closest('[data-slot="banner"]') as HTMLElement;
    expect(within(banner).getByText(/Grips/)).toHaveTextContent("quedan 10");
    expect(within(banner).getByText(/Bolas/)).toHaveTextContent("agotado");
    expect(within(banner).queryByText(/Cuerdas/)).not.toBeInTheDocument();
  });

  it("avisos: «Cuentas: N avisos» cuenta los que Hoy no repite, en singular con uno y sin salir si solo hay los que Hoy ya enseña", async () => {
    state.accounts = true;
    const item = (key: string) => ({ key, severity: "normal", title: key, count: 1, amountCents: null, href: "/x", details: [] });
    vi.mocked(reportsService.attention).mockResolvedValue({
      items: [item("DEBTS_WARN"), item("UNCLOSED_DAYS"), item("LOW_STOCK"), item("OVERDUE_FEES"), item("MISSING_RECEIPTS"), item("COACHES_PAY_DUE")],
    } as never);
    const first = renderPage();
    expect(await screen.findByText("Cuentas: 3 avisos")).toBeInTheDocument();
    first.unmount();

    vi.mocked(reportsService.attention).mockResolvedValue({ items: [item("OPEN_ACCOUNTS")] } as never);
    const second = renderPage();
    expect(await screen.findByText("Cuentas: 1 aviso")).toBeInTheDocument();
    second.unmount();

    vi.mocked(reportsService.attention).mockResolvedValue({ items: [item("DEBTS_WARN"), item("LOW_STOCK")] } as never);
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => expect(reportsService.attention).toHaveBeenCalled());
    expect(screen.queryByText(/^Cuentas: /)).not.toBeInTheDocument();
  });

  it("las acciones de los avisos son botones `sm` (44 px con el dedo), no enlaces de texto", async () => {
    state.accounts = true;
    vi.mocked(shopService.products.list).mockResolvedValueOnce([
      {
        id: "s1", name: "Bolas", priceCents: 500, costCents: null, unitsPerBox: null, minStock: 2,
        active: true, displayOrder: 0, stockTracked: true, stock: 1, lowStock: true,
      },
    ]);
    vi.mocked(reportsService.attention).mockResolvedValueOnce({
      items: [{ key: "MISSING_RECEIPTS", severity: "normal", title: "Sin justificante", count: 2 } as never],
    });
    renderPage();
    const buy = await screen.findByRole("link", { name: "Apuntar una compra en Cuentas" });
    expect(buy).toHaveAttribute("data-slot", "button");
    expect(buy.className).toBe(BUTTON_SM);
    const summary = await screen.findByRole("link", { name: "Ver el resumen" });
    expect(summary).toHaveAttribute("href", "/mi-club/cuentas?tab=resumen");
    expect(summary).toHaveAttribute("data-slot", "button");
    expect(summary.className).toBe(BUTTON_SM);
  });

  it("torneos: «Ver todos» es un botón `sm` y las filas de alertas y actividad miden 44 px", async () => {
    admin.tournaments.list.mockResolvedValue([
      { id: "t1", name: "Open de otoño", status: "ONGOING", startDate: "2026-10-27", endDate: "2026-10-29", categories: [] },
    ]);
    admin.alerts.mockResolvedValue([{ id: "a1", type: "match", message: "Partido sin resultado", href: "/torneos/t1" }]);
    admin.activity.mockResolvedValue([
      { id: "x1", type: "registration", message: "Nueva pareja inscrita", href: "/torneos/t1", time: "hace 5 min" },
    ]);
    renderPage();
    const all = await screen.findByRole("link", { name: "Ver todos" });
    expect(all).toHaveAttribute("data-slot", "button");
    expect(all.className).toBe(BUTTON_SM);
    expect(await screen.findByRole("link", { name: "Partido sin resultado" })).toHaveClass("min-h-11", "justify-center");
    expect(await screen.findByRole("link", { name: /Nueva pareja inscrita/ })).toHaveClass("min-h-11", "justify-center");
  });

  it("si falla el día del club, lo dice con «Reintentar» en lugar de las cifras", async () => {
    admin.courts.list.mockRejectedValue(new Error("caída"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el día del club")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cifras de hoy" })).not.toBeInTheDocument();
  });

  it("sin saber aún qué puede (o si /auth/me falla), Hoy no pide nada: solo la cabecera, sin un error por consulta", async () => {
    state.known = false;
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Hoy" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(bookings.bookings.list).not.toHaveBeenCalled();
    expect(bookings.bookings.listAll).not.toHaveBeenCalled();
    expect(admin.stats).not.toHaveBeenCalled();
    expect(bookings.activation.state).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Cifras de hoy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nueva reserva" })).not.toBeInTheDocument();
  });

  it("«Clases de hoy»: con clases, su tabla con «Pasar lista» a la clase, bajo las próximas reservas", async () => {
    school.sessions.list.mockResolvedValue([
      {
        id: "s1", groupId: "g1", groupName: "Iniciación", startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:00:00.000Z",
        status: "SCHEDULED", coach: { staffId: "st1", name: "Rodri Mora" }, courtName: "Pista 1",
        activeStudents: 6, attendanceCount: 0, presentCount: 0,
      },
    ]);
    renderPage();
    const classes = await screen.findByRole("table", { name: "Clases de hoy" });
    expect(school.sessions.list).toHaveBeenCalledWith("c1", "2026-10-28", "2026-10-28");
    expect(within(classes).getByRole("link", { name: "Pasar lista" })).toHaveAttribute(
      "href",
      "/mi-club/escuela/clases/s1?volver=/dashboard",
    );
    const upcoming = await screen.findByRole("table", { name: "Próximas reservas" });
    expect(upcoming.compareDocumentPosition(classes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("«Clases de hoy»: sin clases hoy no aparece ni deja hueco ni aviso", async () => {
    renderPage();
    await waitFor(() => expect(school.sessions.list).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("table", { name: "Próximas reservas" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Clases de hoy" })).not.toBeInTheDocument();
    expect(screen.queryByText("No se pudieron cargar las clases de hoy")).not.toBeInTheDocument();
  });

  it("«Clases de hoy»: quien no lee la escuela (resultados) no la pide", async () => {
    state.roles = ["RESULTS"];
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: "Torneos" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(school.sessions.list).not.toHaveBeenCalled();
  });

  it("«Clases de hoy»: si su listado falla, un aviso discreto y el resto de Hoy sigue en pie", async () => {
    school.sessions.list.mockRejectedValue(new Error("caída"));
    renderPage();
    expect(await screen.findByText("No se pudieron cargar las clases de hoy")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Cifras de hoy" })).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Próximas reservas" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: "Torneos" })).toBeInTheDocument();
    expect(screen.queryByText("No se pudo cargar el día del club")).not.toBeInTheDocument();
  });

  it("AMT, en la misma URL, ve su portada y no «Hoy»: ni redirige ni pide lo del club (su test, en dashboard-a-page.test.tsx)", async () => {
    state.role = "admin";
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Hoy" })).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(bookings.bookings.list).not.toHaveBeenCalled();
  });
});
