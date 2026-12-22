/**
 * Estadísticas de AMT en A (T6, R5 E2): los cuatro KPI de la temporada, las inscripciones por
 * semana (con su descripción para quien no ve el gráfico) y las categorías con lista de espera.
 * La página de antes no tenía test.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderA } from "./inscripciones-a/render-a";

vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
// El gráfico de recharts no mide nada en jsdom: se prueba su descripción accesible
vi.mock("recharts", () => {
  const Nothing = () => null;
  return {
    BarChart: Nothing, Bar: Nothing, CartesianGrid: Nothing, Cell: Nothing, Tooltip: Nothing, XAxis: Nothing, YAxis: Nothing,
    ResponsiveContainer: () => null,
  };
});
const adminMock = vi.hoisted(() => ({ growthStats: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import EstadisticasPage from "../../../app/(a)/estadisticas/page";

const stats = (over: Record<string, unknown> = {}) => ({
  season: new Date().getFullYear(),
  weeklyRegistrations: [
    { week: "2026-11-30", count: 4 },
    { week: "2026-12-07", count: 9 },
    { week: "2026-12-14", count: 2 },
  ],
  conversion: { confirmed: 30, total: 40, rate: 75 },
  cancellationRate: 12,
  players: { total: 210, newThisSeason: 35, newPct: 17 },
  highDemandCategories: [
    { tournamentName: "Open Navidad", gender: "M", level: "3a", totalSpots: 16, registered: 18, overflow: 2 },
    { tournamentName: "Liga de invierno", gender: "F", level: "4a", totalSpots: 12, registered: 12, overflow: 0 },
  ],
  ...over,
});

const kpi = (label: string) => screen.getByText(label).closest("[data-slot='stat']") as HTMLElement;

describe("Estadísticas — la página de AMT", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMock.growthStats.mockResolvedValue(stats());
  });

  it("pide las estadísticas de la temporada en curso y la dice en la cabecera", async () => {
    renderA(<EstadisticasPage />);
    const season = new Date().getFullYear();

    expect(await screen.findByText("75%")).toBeInTheDocument();
    expect(adminMock.growthStats).toHaveBeenCalledWith(season);
    expect(screen.getByRole("heading", { name: "Estadísticas" })).toBeInTheDocument();
    expect(screen.getByText(`Temporada ${season}`)).toBeInTheDocument();
  });

  it("los cuatro KPI llevan su cifra y su contexto", async () => {
    renderA(<EstadisticasPage />);
    await screen.findByText("75%");

    expect(kpi("Conversión de inscripción a confirmación")).toHaveTextContent("30 confirmadas de 40");
    expect(kpi("Tasa de cancelación")).toHaveTextContent("12%");
    expect(kpi("Jugadores registrados")).toHaveTextContent("210");
    expect(kpi("Jugadores registrados")).toHaveTextContent("35 nuevos en");
    expect(kpi("Semana más activa (últimas 12)")).toHaveTextContent("9");
  });

  it("una cancelación por encima del 20 % lo dice con palabras, no solo con el color", async () => {
    adminMock.growthStats.mockResolvedValue(stats({ cancellationRate: 25 }));
    renderA(<EstadisticasPage />);
    await screen.findByText("25%");

    expect(kpi("Tasa de cancelación")).toHaveTextContent("por encima del 20 %");
  });

  it("el gráfico se describe semana a semana", async () => {
    renderA(<EstadisticasPage />);
    const chart = await screen.findByRole("img", { name: /Inscripciones por semana/ });

    expect(chart).toHaveAccessibleName(/semana del 7 dic: 9/);
    expect(chart).toHaveAccessibleName(/semana del 14 dic: 2/);
  });

  it("sin semanas con inscripciones, la más activa es 0 y el gráfico lo dice", async () => {
    adminMock.growthStats.mockResolvedValue(stats({ weeklyRegistrations: [] }));
    renderA(<EstadisticasPage />);

    const chart = await screen.findByRole("img", { name: /Sin inscripciones en las últimas 12 semanas/ });
    expect(chart).toBeInTheDocument();
    expect(kpi("Semana más activa (últimas 12)")).toHaveTextContent("0");
  });

  it("las categorías con lista de espera salen en su tabla, con lo que pasa del aforo", async () => {
    renderA(<EstadisticasPage />);
    const table = await screen.findByRole("table", { name: "Categorías con lista de espera" });

    const open = within(table).getByRole("row", { name: /Open Navidad/ });
    expect(open).toHaveTextContent("Masc. 3ª");
    expect(open).toHaveTextContent("+2 espera");
    // Con plazas libres y cola, el exceso es 0
    expect(within(table).getByRole("row", { name: /Liga de invierno/ })).toHaveTextContent("con espera");
  });

  it("sin categorías en espera no pinta la tabla", async () => {
    adminMock.growthStats.mockResolvedValue(stats({ highDemandCategories: [] }));
    renderA(<EstadisticasPage />);
    await screen.findByText("75%");

    expect(screen.queryByRole("table", { name: "Categorías con lista de espera" })).not.toBeInTheDocument();
  });

  it("si no carga, lo dice y «Reintentar» lo vuelve a pedir", async () => {
    adminMock.growthStats.mockRejectedValueOnce(new Error("sin conexión"));
    const { user } = renderA(<EstadisticasPage />);
    expect(await screen.findByText("Error al cargar las estadísticas")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("75%")).toBeInTheDocument();
    expect(adminMock.growthStats).toHaveBeenCalledTimes(2);
  });
});
