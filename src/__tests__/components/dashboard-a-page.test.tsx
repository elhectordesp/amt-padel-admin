/**
 * `/dashboard` en A (R5 E3): una sola página con dos pantallas, la de «Hoy»
 * (rol `club`) y la portada de AMT (rol `admin`), que decide el rol del token
 * en el cliente. `useRole()` da `null` en el servidor y al hidratar: hasta
 * saberlo, un esqueleto, nunca la de un club ni la de AMT.
 *
 * El contenido de «Hoy» tiene su test en `today-a-page.test.tsx` (importa esta
 * misma página con el rol `club`); aquí «Hoy» va con un stub y se prueba la
 * portada de AMT con sus consultas de verdad.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ role: null as "club" | "admin" | null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ui-a/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "c1" : null }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: { id: "u1", name: "Marta Gil" }, isLoading: false }) }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/app/(a)/ui-a/dashboard/today-page", () => ({ TodayPage: () => <h1>Hoy (el equipo del club)</h1> }));

const admin = vi.hoisted(() => ({
  stats: vi.fn(),
  alerts: vi.fn(),
  activity: vi.fn(),
  tournaments: { list: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

import DashboardPage from "../../../app/(a)/ui-a/dashboard/page";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <DashboardPage />
    </QueryClientProvider>,
  );
}

const tournament = (id: string, status: string, startDate: string) => ({
  id,
  name: `Torneo ${id}`,
  status,
  startDate,
  endDate: startDate,
  club: { name: "Club Ribera" },
  categories: [{ totalSpots: 8, occupiedCount: 5 }],
});

beforeEach(() => {
  vi.clearAllMocks();
  state.role = null;
  admin.stats.mockResolvedValue({ activeTournaments: 2, registeredPlayers: 12, scheduledMatches: 1, season: 2026 });
  admin.alerts.mockResolvedValue([]);
  admin.activity.mockResolvedValue([]);
  admin.tournaments.list.mockResolvedValue([]);
});

describe("/dashboard en A: una página, dos pantallas", () => {
  it("sin saber el rol (servidor y primer pintado) sale un esqueleto: ni «Hoy» ni la portada de AMT, y no se pide nada", async () => {
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByText("Hoy (el equipo del club)")).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(admin.stats).not.toHaveBeenCalled();
    expect(admin.alerts).not.toHaveBeenCalled();
    expect(admin.tournaments.list).not.toHaveBeenCalled();
  });

  it("el equipo de un club ve «Hoy», no la portada de AMT", () => {
    state.role = "club";
    renderPage();
    expect(screen.getByRole("heading", { name: "Hoy (el equipo del club)" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(admin.stats).not.toHaveBeenCalled();
  });

  it("AMT ve su portada, no «Hoy»: «Dashboard» y el resumen de la plataforma, sin saludo", async () => {
    state.role = "admin";
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Resumen de la plataforma")).toBeInTheDocument();
    expect(screen.queryByText("Hoy (el equipo del club)")).not.toBeInTheDocument();
    expect(screen.queryByText(/Bienvenid/)).not.toBeInTheDocument();
    expect(await screen.findByText("Con inscripción en la temporada 2026")).toBeInTheDocument();
  });
});

describe("Portada de AMT en A", () => {
  beforeEach(() => {
    state.role = "admin";
  });

  it("cifras con etiquetas de la plataforma (sin «Mis…») y la de jugadores dice que son los inscritos de la temporada", async () => {
    renderPage();
    const players = (await screen.findByText("Jugadores inscritos")).parentElement!;
    expect(await within(players).findByText("Con inscripción en la temporada 2026")).toBeInTheDocument();
    expect(players).toHaveTextContent("12");
    expect(screen.getByText("Torneos activos").parentElement).toHaveTextContent("2");
    expect(screen.getByText("Partidos programados").parentElement).toHaveTextContent("Hoy");
    expect(screen.getByRole("region", { name: "Cifras de los torneos" })).toBeInTheDocument();
    expect(screen.queryByText(/Mis torneos/)).not.toBeInTheDocument();
    expect(screen.queryByText("Jugadores en mis torneos")).not.toBeInTheDocument();
    // Sin el título «Torneos» de «Hoy»: la página es esto; la sección se nombra por su aria-label
    expect(screen.queryByRole("heading", { level: 2, name: "Torneos" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Resumen de la plataforma" })).toBeInTheDocument();
  });

  it("sin la hoja de puesta en marcha de «Hoy»: sin alertas dice «Todo en orden», no «Falta configurar tu club»", async () => {
    renderPage();
    expect(await screen.findByText("Todo en orden")).toBeInTheDocument();
    expect(screen.queryByText(/Falta configurar tu club/)).not.toBeInTheDocument();
  });

  it("las alertas y la actividad son enlaces de 44 px y enseñan su recuento", async () => {
    admin.alerts.mockResolvedValue([{ id: "a1", type: "match", message: "Partido sin resultado", href: "/torneos/t1" }]);
    admin.activity.mockResolvedValue([
      { id: "x1", type: "registration", message: "Nueva pareja inscrita", href: "/torneos/t1", time: "hace 5 min" },
    ]);
    renderPage();
    expect(await screen.findByText("Alertas (1)")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Partido sin resultado" })).toHaveAttribute("href", "/torneos/t1");
    expect(await screen.findByRole("link", { name: /Nueva pareja inscrita/ })).toHaveClass("min-h-11");
  });

  it("«Torneos activos y próximos»: primero el en curso, sin borradores ni «próximos» ya pasados, con «Ver todos» a /torneos", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 21, 10, 0));
    admin.tournaments.list.mockResolvedValue([
      ...["b1", "b2", "b3"].map((id) => tournament(id, "DRAFT", "2026-11-01")),
      tournament("abierto", "OPEN", "2026-12-01"),
      tournament("abierto-pasado", "OPEN", "2026-10-01"),
      tournament("en-curso", "ONGOING", "2026-10-20"),
    ]);
    try {
      renderPage();
      const table = await screen.findByRole("table", { name: "Torneos activos y próximos" });
      const names = within(table)
        .getAllByRole("link")
        .map((a) => a.textContent);
      expect(names).toEqual(["Torneo en-curso", "Torneo abierto"]);
      expect(within(table).getByRole("link", { name: "Torneo en-curso" })).toHaveAttribute("href", "/torneos/en-curso");
      // Inscritos de cada torneo: 5 de 8 plazas
      expect(within(table).getAllByRole("cell").filter((c) => c.textContent === "5/8")).toHaveLength(2);
      expect(screen.getByRole("link", { name: "Ver todos" })).toHaveAttribute("href", "/torneos");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin torneos activos, lo dice", async () => {
    renderPage();
    expect(await screen.findByText("No hay torneos activos")).toBeInTheDocument();
  });

  it("si fallan las cifras, las alertas o los torneos, cada uno lo dice sin tapar a los otros", async () => {
    admin.stats.mockRejectedValue(new Error("caída"));
    admin.alerts.mockRejectedValue(new Error("caída"));
    admin.tournaments.list.mockRejectedValue(new Error("caída"));
    renderPage();
    expect(await screen.findByText("No se pudieron cargar las cifras de los torneos")).toBeInTheDocument();
    expect(await screen.findByText("No se pudieron cargar las alertas")).toBeInTheDocument();
    expect(await screen.findByText("No se pudieron cargar los torneos")).toBeInTheDocument();
    expect(screen.getByText("Sin actividad reciente")).toBeInTheDocument();
  });
});
