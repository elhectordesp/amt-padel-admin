/**
 * Finanzas: cobrado, sin cobrar y devengado (P1-5, D1) y un solo IVA
 * (importe ÷ 1,21, con la base y la cuota del back) en tarjetas, tabla y
 * CSV (P1-6).
 *
 * En A (R5 E2): «Pendiente de cobro» pasa a «Sin cobrar» (spec §5.3) en la tarjeta, la columna
 * por torneo, la línea del CSV y la nota de las cifras.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import type { FinanceStats } from "@/types";
import { renderA } from "./inscripciones-a/render-a";

vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));

// El gráfico no se mide en jsdom (ancho 0): fuera
vi.mock("recharts", () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Nothing = () => null;
  return {
    ResponsiveContainer: Box, AreaChart: Box, Area: Nothing, XAxis: Nothing,
    YAxis: Nothing, CartesianGrid: Nothing, Tooltip: Nothing,
  };
});

const downloadCsvMock = vi.fn();
vi.mock("@/lib/utils/csv", () => ({
  downloadCsv: (...args: unknown[]) => downloadCsvMock(...args),
}));

const statsMock = vi.fn();
vi.mock("@/lib/services/admin", () => ({
  adminService: { finance: { stats: (...args: unknown[]) => statsMock(...args) } },
}));

import FinanzasPage from "../../../app/(a)/finanzas/page";

/** 536 € devengados, 441 € cobrados y 95 € pendientes (el caso de la QA). */
const stats: FinanceStats = {
  period:  "month",
  vatRate: 0.21,
  revenue: {
    registrations: 536, sponsorships: 0, merchandise: 0, total: 536,
    collected: 441, outstanding: 95, withoutVat: 442.98, vatAmount: 93.02,
  },
  costs:  { operational: -134, total: -134, withoutVat: -110.74, vatAmount: -23.26 },
  profit: { gross: 402, net: 332.24, vatAmount: 69.76 },
  chart:  [],
  byTournament: [
    { id: "t1", name: "Open Valencia", revenue: 456, collected: 441, outstanding: 15, registrations: 14 },
    { id: "t2", name: "Open Málaga",   revenue: 80,  collected: 0,   outstanding: 80, registrations: 2 },
  ],
};

function renderPage() {
  return renderA(<FinanzasPage />);
}

const loaded = () => screen.findByText("De 536,00 € devengados");

/** La tarjeta de cifra con ese rótulo (el mismo texto sale también en las columnas de las tablas). */
const kpi = (label: string) =>
  screen.getAllByText(label).map((el) => el.closest("[data-slot='stat']")).find(Boolean) as HTMLElement;

describe("FinanzasPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statsMock.mockResolvedValue(stats);
  });

  it("enseña las tres cifras: cobrado, sin cobrar y devengado", async () => {
    renderPage();
    await loaded();

    expect(kpi("Cobrado")).toHaveTextContent("441,00 €");
    expect(kpi("Sin cobrar")).toHaveTextContent("95,00 €");
    expect(kpi("Devengado")).toHaveTextContent("536,00 €");
    expect(screen.getByText("16 parejas confirmadas × precio")).toBeInTheDocument();
    // Y de qué son: las inscripciones del periodo, no la caja
    expect(
      screen.getByText(/Cifras de las inscripciones dadas de alta este mes/),
    ).toHaveTextContent("no lo que ha entrado en caja este mes");
  });

  it("lo devengado son las inscripciones, sin los patrocinios del total", async () => {
    statsMock.mockResolvedValue({
      ...stats,
      revenue: { ...stats.revenue, registrations: 500, sponsorships: 36, outstanding: 59 },
    });

    renderPage();

    expect(await screen.findByText("De 500,00 € devengados")).toBeInTheDocument();
    expect(kpi("Devengado")).toHaveTextContent("500,00 €");
  });

  it("un solo IVA para los ingresos: tarjeta, fila y total dan 442,98 € + 93,02 €", async () => {
    renderPage();
    await loaded();

    expect(screen.getByText("IVA: 93,02 €")).toBeInTheDocument();
    // Tarjeta sin IVA, fila de inscripciones y TOTAL INGRESOS
    expect(screen.getAllByText("442,98 €")).toHaveLength(3);
    expect(screen.getAllByText("93,02 €")).toHaveLength(2);
    // Lo de antes: el IVA del beneficio restado a los ingresos
    expect(screen.queryByText("466,23 €")).not.toBeInTheDocument();
    // Gastos y beneficio, con las cifras del back (la misma regla)
    expect(screen.getByText("-110,74 €")).toBeInTheDocument();
    expect(screen.getByText("-23,26 €")).toBeInTheDocument();
    expect(screen.getAllByText("332,24 €").length).toBeGreaterThan(0);
    expect(screen.getByText("69,76 €")).toBeInTheDocument();
  });

  it("usa la base y la cuota que manda el back, no las recalcula", async () => {
    statsMock.mockResolvedValue({
      ...stats,
      revenue: { ...stats.revenue, withoutVat: 442.97, vatAmount: 93.03 },
    });

    renderPage();
    await loaded();

    expect(screen.getByText("IVA: 93,03 €")).toBeInTheDocument();
    expect(screen.getAllByText("442,97 €")).toHaveLength(3);
  });

  it("el desglose por torneo separa cobrado, pendiente y devengado", async () => {
    renderPage();
    await screen.findByText("Open Málaga");

    for (const h of ["Cobrado", "Sin cobrar", "Devengado"])
      expect(screen.getByRole("columnheader", { name: h })).toBeInTheDocument();
    const row = screen.getByText("Open Málaga").closest("tr")!;
    // El nombre es la cabecera de la fila (th); las cifras, sus celdas
    expect([...row.querySelectorAll("th, td")].map((cell) => cell.textContent)).toEqual([
      "Open Málaga", "2", "0,00 €", "80,00 €", "80,00 €",
    ]);
  });

  it("el CSV usa el mismo IVA y añade lo cobrado y lo pendiente", async () => {
    renderPage();
    await loaded();

    fireEvent.click(screen.getByText("Exportar P&L"));

    // Números a céntimos (el CSV pone la coma decimal): un negativo en texto
    // salía neutralizado y Excel no lo sumaba
    const [, rows] = downloadCsvMock.mock.calls[0] as [string, Record<string, number | string>[]];
    const byConcept = Object.fromEntries(rows.map((r) => [r.Concepto, r]));
    expect(byConcept["Inscripciones (devengado)"]).toMatchObject({ "Sin IVA (€)": 442.98, "IVA (€)": 93.02 });
    expect(byConcept["TOTAL INGRESOS"]).toMatchObject({ "Sin IVA (€)": 442.98, "IVA (€)": 93.02 });
    expect(byConcept["Gastos operativos"]).toMatchObject({ "Sin IVA (€)": -110.74, "IVA (€)": -23.26 });
    expect(byConcept["BENEFICIO NETO"]).toMatchObject({ "Sin IVA (€)": 332.24, "IVA (€)": 69.76 });
    expect(byConcept["Cobrado (inscripciones del periodo)"]).toMatchObject({ "Con IVA (€)": 441 });
    expect(byConcept["Sin cobrar (inscripciones del periodo)"]).toMatchObject({ "Con IVA (€)": 95 });
  });

  it("con un back que aún no manda lo cobrado, «—» en vez de un número falso", async () => {
    statsMock.mockResolvedValue({
      ...stats,
      vatRate: undefined,
      revenue: { registrations: 536, sponsorships: 0, merchandise: 0, total: 536 },
      costs:   { operational: -134, total: -134 },
      byTournament: [{ id: "t1", name: "Open Valencia", revenue: 536, registrations: 16 }],
    });

    renderPage();
    await screen.findByText("Open Valencia");

    // Cobrado y pendiente (tarjetas y fila del torneo)
    expect(screen.getAllByText("—")).toHaveLength(4);
    // El IVA, igual: 21 % por defecto
    expect(screen.getByText("IVA: 93,02 €")).toBeInTheDocument();
  });

  it("si la consulta falla: estado de error y sin exportar un CSV a cero", async () => {
    statsMock.mockRejectedValue(new Error("caído"));

    renderPage();

    expect(await screen.findByText("No se pudieron cargar las finanzas.")).toBeInTheDocument();
    expect(screen.getByText("Exportar P&L").closest("button")).toBeDisabled();
    expect(screen.queryByText("Cobrado")).not.toBeInTheDocument();
  });

  it("mientras carga, sin subtítulos a cero", () => {
    statsMock.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Cobrado")).toBeInTheDocument();
    expect(screen.queryByText(/devengados/)).not.toBeInTheDocument();
    expect(screen.queryByText(/parejas? confirmadas? × precio/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^IVA:/)).not.toBeInTheDocument();
    expect(screen.getByText("Exportar P&L").closest("button")).toBeDisabled();
  });
});

describe("FinanzasPage — la vista de A (R5 E2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statsMock.mockResolvedValue(stats);
  });

  it("no queda «Pendiente de cobro» en pantalla: es «Sin cobrar» (spec §5.3)", async () => {
    renderPage();
    await loaded();

    expect(screen.queryByText(/pendiente/i)).not.toBeInTheDocument();
    expect(screen.getByText(/lo cobrado y lo que está sin cobrar son de esas parejas/)).toBeInTheDocument();
  });

  it("«Este año» vuelve a pedir las cifras del año y lo dice en la nota", async () => {
    const { user } = renderPage();
    await loaded();

    await user.click(screen.getByRole("button", { name: "Este año" }));

    expect(statsMock).toHaveBeenLastCalledWith("year");
    expect(await screen.findByText(/dadas de alta este año/)).toBeInTheDocument();
  });

  it("el balance lleva los ingresos, los gastos y el beneficio con y sin IVA", async () => {
    renderPage();
    await loaded();

    const balance = screen.getByRole("table", { name: "Balance de beneficios" });
    for (const h of ["Concepto", "Con IVA", "Sin IVA", "IVA (21%)"])
      expect(within(balance).getByRole("columnheader", { name: h })).toBeInTheDocument();
    expect(within(balance).getByRole("row", { name: /Total ingresos 536,00 € 442,98 € 93,02 €/ })).toBeInTheDocument();
    expect(within(balance).getByRole("row", { name: /Gastos operativos -134,00 € -110,74 € -23,26 €/ })).toBeInTheDocument();
    expect(within(balance).getByRole("row", { name: /Beneficio neto 402,00 € 332,24 € 69,76 €/ })).toBeInTheDocument();
  });

  it("el desglose escribe el porcentaje de cada origen, y el gráfico se describe con palabras", async () => {
    statsMock.mockResolvedValue({ ...stats, chart: [{ month: "dic", revenue: 536, profit: 402 }] });
    renderPage();
    await loaded();

    expect(screen.getByText("100% · 536,00 €")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /dic: devengado 536,00 €, beneficio 402,00 €/ })).toBeInTheDocument();
  });
});
