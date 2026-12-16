/**
 * «Cuentas» → «Resumen» en A (R4 E3a): cifras, ingresos por fuente, gastos, márgenes por actividad,
 * cómo se ha cobrado (con el Bizum por receptor, el del club primero), «Requiere atención», el
 * selector de periodo con sus flechas y las descargas (Excel y ZIP). Port de
 * `accounts-summary-section.test.tsx`: las cifras son `Stat`, los importes llevan separador de miles
 * y el menos de verdad, y el Bizum sale con `bizumReceiverTotals`. «Hoy» es el 24/11/2026.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
// El gráfico de recharts no mide nada en jsdom: se prueba su descripción accesible
vi.mock("recharts", () => {
  const Nothing = () => null;
  return {
    BarChart: Nothing, Bar: Nothing, CartesianGrid: Nothing, Legend: Nothing, Tooltip: Nothing, XAxis: Nothing, YAxis: Nothing,
    ResponsiveContainer: () => null,
  };
});
const svc = vi.hoisted(() => ({ summary: vi.fn(), attention: vi.fn(), excel: vi.fn(), receipts: vi.fn() }));
vi.mock("@/lib/services/club-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-reports")>()),
  reportsService: svc,
}));
const saved = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/club-reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils/club-reports")>()),
  saveDownload: saved,
}));

import { toast } from "@/lib/toast";
import { Summary } from "@/components/admin/cuentas-a/summary";
import { ApiError } from "@/lib/api";

const summary = (over: Record<string, unknown> = {}) => ({
  period: "month",
  from: "2026-11-01",
  to: "2026-11-30",
  label: "Nov 2026",
  income: {
    totalCents: 372000,
    bySource: {
      BOOKINGS: 110000, REGISTRATIONS: 0, VOUCHERS_COURT: 60000, VOUCHERS_CLASS: 20000, FEES_ACADEMY: 80000,
      FEES_TEAMS: 60000, PRIVATE_CLASSES: 0, SHOP: 10000, OTHER_DEBTS: 7000, LEDGER: 25000,
    },
    ledgerByCategory: [{ categoryId: "c-sp", name: "Patrocinios", activity: "OTHER", cents: 25000 }],
    contractCents: 40000,
  },
  expenses: {
    totalCents: 317700,
    byCategory: [{ categoryId: "c-rent", name: "Alquiler de la instalación", activity: "COURTS", cents: 225000 }],
    coaches: { accruedCents: 37500, missingRate: false },
    shopPurchasesCents: 24000,
    cardFeesCents: 1200,
  },
  result: 54300,
  fund: { inCents: 0, outCents: 0 },
  marginPct: 0.1459,
  byActivity: {
    COURTS: { incomeCents: 170000, expenseCents: 225000, resultCents: -55000 },
    ACADEMY: { incomeCents: 100000, expenseCents: 37500, resultCents: 62500 },
    TEAMS: { incomeCents: 60000, expenseCents: 0, resultCents: 60000 },
    TOURNAMENTS: { incomeCents: 0, expenseCents: 0, resultCents: 0 },
    SHOP: { incomeCents: 10000, expenseCents: 4000, resultCents: 6000 },
    OTHER: { incomeCents: 32000, expenseCents: 13200, resultCents: 18800 },
  },
  shop: { costOfSoldCents: 4000 },
  byMethod: {
    totalsByMethod: { CASH: 292000, CARD: 120000, BIZUM: 15000 },
    bizumByReceiver: { Marta: 9000, Club: 6000 },
    ledgerIncomeByPayment: { BANK: 25000 },
  },
  series: ["Jun 2026", "Jul 2026", "Ago 2026", "Sep 2026", "Oct 2026", "Nov 2026"].map((label, i) => ({
    label, from: `2026-0${i + 1}-01`, to: `2026-0${i + 1}-28`,
    incomeCents: 100000 * (i + 1), expenseCents: 50000 * (i + 1), resultCents: 50000 * (i + 1),
  })),
  warnings: [],
  ...over,
});

const attention = (items: unknown[] = []) => ({ items });
const sampleAttention = attention([
  {
    key: "OVERDUE_FEES", severity: "high", title: "Cuotas de la escuela atrasadas", count: 3, amountCents: 15000,
    href: "/mi-club/escuela",
    details: [{ label: "Ana · Iniciación 2026-10", amountCents: 5000, date: "2026-11-10" }],
  },
  {
    key: "MISSING_RECEIPTS", severity: "normal", title: "Gastos sin justificante", count: 2, amountCents: 30000,
    href: "/mi-club/cuentas?tab=gastos", details: [],
  },
]);

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Summary clubId="club-1" />
    </QueryClientProvider>,
  );
}

/** La cifra (`Stat`) con esa etiqueta. */
function stat(label: string): HTMLElement {
  const found = Array.from(document.querySelectorAll<HTMLElement>('[data-slot="stat"]')).find((el) =>
    el.textContent?.startsWith(label),
  );
  if (!found) throw new Error(`No hay cifra «${label}»`);
  return found;
}

describe("Summary (A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-24T10:00:00Z") });
    // Segmented mide la pantalla: en el PC, los segmentos
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    svc.summary.mockResolvedValue(summary());
    svc.attention.mockResolvedValue(attention());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("pide el mes en curso y enseña las cuatro cifras", async () => {
    renderSection();
    expect(await screen.findByText("Nov 2026")).toBeInTheDocument();
    expect(svc.summary).toHaveBeenCalledWith("club-1", "month", "2026-11-24");
    expect(stat("Ingresos")).toHaveTextContent("3.720,00 €");
    expect(stat("Gastos")).toHaveTextContent("3.177,00 €");
    expect(stat("Resultado")).toHaveTextContent("+543,00 €");
    expect(stat("Margen")).toHaveTextContent("14,6 %");
  });

  it("un resultado negativo lleva el menos de verdad, no solo el color", async () => {
    svc.summary.mockResolvedValue(summary({ result: -125000, marginPct: -0.1 }));
    renderSection();
    await screen.findByText("Nov 2026");
    expect(stat("Resultado")).toHaveTextContent("−1.250,00 €");
  });

  it("la línea «Fondo» solo sale si el fondo se ha movido, y aparte del resultado", async () => {
    renderSection();
    await screen.findByText("Nov 2026");
    expect(screen.queryByRole("group", { name: "Fondo" })).not.toBeInTheDocument();
  });

  it("con movimientos del fondo, enseña lo que entra y lo que sale", async () => {
    svc.summary.mockResolvedValue({ ...summary(), fund: { inCents: 20000, outCents: 5000 } });
    renderSection();
    const fund = await screen.findByRole("group", { name: "Fondo" });
    expect(fund).toHaveTextContent("Entran 200,00 €");
    expect(fund).toHaveTextContent("salen 50,00 €");
    // El resultado no cambia
    expect(stat("Resultado")).toHaveTextContent("+543,00 €");
  });

  it("un periodo fuera del plazo de conservación enseña el motivo del back", async () => {
    svc.summary.mockRejectedValue(
      new ApiError("El periodo empieza antes del plazo de conservación de las cuentas (2020-01-01): elige un periodo posterior", 400, "INVALID_QUERY_PARAM"),
    );
    renderSection();
    expect(await screen.findByText("No se pudo cargar el resumen")).toBeInTheDocument();
    expect(screen.getByText(/antes del plazo de conservación/)).toBeInTheDocument();
  });

  it("un fallo que no es un 400 no enseña el mensaje técnico", async () => {
    svc.summary.mockRejectedValue(new ApiError("connect ECONNREFUSED", 500));
    renderSection();
    expect(await screen.findByText("No se pudo cargar el resumen")).toBeInTheDocument();
    expect(screen.queryByText(/ECONNREFUSED/)).not.toBeInTheDocument();
  });

  it("ingresos por fuente: sin las que están a 0, con el contrato aparte y los apuntes por categoría", async () => {
    renderSection();
    const block = await screen.findByRole("region", { name: "Ingresos por fuente" });
    expect(within(block).getByText("Reservas")).toBeInTheDocument();
    expect(within(block).getByText("1.100,00 €")).toBeInTheDocument();
    expect(within(block).getByText("De ellas, contrato de pistas")).toBeInTheDocument();
    expect(within(block).getByText("Ingresos apuntados a mano: Patrocinios")).toBeInTheDocument();
    expect(within(block).queryByText("Inscripciones de torneos")).not.toBeInTheDocument();
    expect(within(block).queryByText("Clases privadas")).not.toBeInTheDocument();
  });

  it("gastos: categorías, entrenadores, compras de la tienda y datáfono", async () => {
    renderSection();
    const block = await screen.findByRole("region", { name: "Gastos" });
    for (const label of ["Alquiler de la instalación", "Entrenadores (horas dadas)", "Compras de la tienda", "Comisión del datáfono"])
      expect(within(block).getByText(label)).toBeInTheDocument();
    expect(within(block).getByText(/Los pagos a entrenadores no son gasto/)).toBeInTheDocument();
  });

  it("márgenes por actividad, con la nota del coste de lo vendido y el resultado con signo", async () => {
    renderSection();
    const block = await screen.findByRole("region", { name: "Márgenes por actividad" });
    expect(within(block).getByText(/el gasto es el coste de lo vendido \(40,00 €\)/)).toBeInTheDocument();
    expect(within(block).getByRole("row", { name: /Pistas/ })).toHaveTextContent("−550,00 €");
    expect(within(block).getByRole("row", { name: /Academia/ })).toHaveTextContent("+625,00 €");
  });

  it("cómo se ha cobrado: por método, el Bizum por receptor con el del club primero y los apuntes por forma de cobro", async () => {
    renderSection();
    const block = await screen.findByRole("region", { name: "Cómo se ha cobrado" });
    expect(within(block).getByText("Efectivo")).toBeInTheDocument();
    // «Club» (el back de hoy) sale antes que los socios, que van por nombre
    const receivers = within(block).getAllByText(/^Móvil de /).map((el) => el.textContent);
    expect(receivers).toEqual(["Móvil de Club", "Móvil de Marta"]);
    expect(within(block).getByText("Banco")).toBeInTheDocument();
  });

  it("con el back nuevo, el móvil del club («Móvil del club») también va primero y no se repite el «Móvil de»", async () => {
    svc.summary.mockResolvedValue(
      summary({
        byMethod: {
          totalsByMethod: { BIZUM: 15000 },
          bizumByReceiver: { Marta: 9000, "Móvil del club": 6000, Ana: 100 },
          ledgerIncomeByPayment: {},
        },
      }),
    );
    renderSection();
    const block = await screen.findByRole("region", { name: "Cómo se ha cobrado" });
    expect(within(block).getAllByText(/^Móvil de/).map((el) => el.textContent)).toEqual([
      "Móvil del club", "Móvil de Ana", "Móvil de Marta",
    ]);
  });

  it("sin cobros, lo dice", async () => {
    svc.summary.mockResolvedValue(
      summary({ byMethod: { totalsByMethod: {}, bizumByReceiver: {}, ledgerIncomeByPayment: {} } }),
    );
    renderSection();
    expect(await screen.findByText("No se ha cobrado nada en este periodo.")).toBeInTheDocument();
  });

  it("el gráfico se describe con los 6 periodos para quien no lo ve", async () => {
    renderSection();
    const chart = await screen.findByRole("img", { name: /Jun 2026: ingresos 1000,00 €, gastos 500,00 €/ });
    expect(chart).toHaveAccessibleName(/Nov 2026: ingresos 6000,00 €, gastos 3000,00 €/);
  });

  it("los avisos del resumen (entrenadores sin tarifa...) salen en una lista", async () => {
    svc.summary.mockResolvedValue(summary({ warnings: ["Entrenadores sin tarifa: hay clases sin tarifa"] }));
    renderSection();
    const list = await screen.findByRole("list", { name: "Avisos del resumen" });
    expect(within(list).getByText(/Entrenadores sin tarifa/)).toBeInTheDocument();
  });

  describe("requiere atención", () => {
    it("arriba, con gravedad, importe, detalle y enlaces", async () => {
      svc.attention.mockResolvedValue(sampleAttention);
      renderSection();
      const block = await screen.findByRole("region", { name: "Requiere atención" });
      const overdue = within(block).getByRole("link", { name: /Cuotas de la escuela atrasadas/ });
      expect(overdue).toHaveAttribute("href", "/mi-club/escuela");
      expect(overdue).toHaveTextContent("3");
      expect(overdue).toHaveTextContent("Urgente");
      expect(overdue).toHaveTextContent("150,00 €");
      expect(within(block).getByText("Ana · Iniciación 2026-10")).toBeInTheDocument();
      expect(within(block).getByRole("link", { name: /Gastos sin justificante/ })).not.toHaveTextContent("Urgente");
      // El aviso de justificantes lleva a la pestaña de gastos de las propias cuentas
      expect(within(block).getByRole("link", { name: /Gastos sin justificante/ })).toHaveAttribute("href", "/mi-club/cuentas?tab=gastos");
    });

    it("sin avisos, el bloque no sale", async () => {
      renderSection();
      await screen.findByText("Nov 2026");
      expect(screen.queryByRole("region", { name: "Requiere atención" })).not.toBeInTheDocument();
    });

    it("si no llegan los avisos, lo dice sin esconder el resumen", async () => {
      svc.attention.mockRejectedValue(new Error("boom"));
      renderSection();
      expect(await screen.findByText("No se pudieron cargar los avisos")).toBeInTheDocument();
      expect(await screen.findByText("Nov 2026")).toBeInTheDocument();
    });
  });

  describe("periodo", () => {
    it("cambiar a trimestre pide el trimestre de hoy; las flechas van de periodo en periodo", async () => {
      renderSection();
      await screen.findByText("Nov 2026");
      fireEvent.click(screen.getByRole("button", { name: "Trimestre" }));
      await waitFor(() => expect(svc.summary).toHaveBeenLastCalledWith("club-1", "quarter", "2026-11-24"));
      fireEvent.click(screen.getByRole("button", { name: "Periodo anterior" }));
      await waitFor(() => expect(svc.summary).toHaveBeenLastCalledWith("club-1", "quarter", "2026-08-01"));
    });

    it("no se puede ir a un periodo que no ha empezado", async () => {
      renderSection();
      await screen.findByText("Nov 2026");
      expect(screen.getByRole("button", { name: "Periodo siguiente" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Periodo anterior" }));
      await waitFor(() => expect(svc.summary).toHaveBeenLastCalledWith("club-1", "month", "2026-10-01"));
      expect(screen.getByRole("button", { name: "Periodo siguiente" })).toBeEnabled();
    });

    it("un fallo no se pinta como un resumen a cero", async () => {
      svc.summary.mockRejectedValue(new Error("boom"));
      renderSection();
      expect(await screen.findByText("No se pudo cargar el resumen")).toBeInTheDocument();
      expect(screen.queryByText("0,00 €")).not.toBeInTheDocument();
    });
  });

  describe("descargas", () => {
    it("«Descargar Excel» pide el periodo y el día y guarda el fichero", async () => {
      const file = { blob: new Blob(["x"]), fileName: "Cuentas Club Nov 2026.xlsx" };
      svc.excel.mockResolvedValue(file);
      renderSection();
      await screen.findByText("Nov 2026");
      fireEvent.click(screen.getByRole("button", { name: /Descargar Excel/ }));
      await waitFor(() => expect(svc.excel).toHaveBeenCalledWith("club-1", "month", "2026-11-24"));
      await waitFor(() => expect(saved).toHaveBeenCalledWith(file));
    });

    it("por semana no hay Excel y se dice por qué", async () => {
      renderSection();
      await screen.findByText("Nov 2026");
      fireEvent.click(screen.getByRole("button", { name: "Semana" }));
      await waitFor(() => expect(svc.summary).toHaveBeenLastCalledWith("club-1", "week", "2026-11-24"));
      expect(screen.getByRole("button", { name: /Descargar Excel/ })).toBeDisabled();
      expect(screen.getByText("El Excel es de un mes, un trimestre o un año.")).toBeInTheDocument();
    });

    it("«Justificantes del mes (ZIP)» pide el mes del periodo", async () => {
      const file = { blob: new Blob(["z"]), fileName: "Justificantes 2026-11.zip" };
      svc.receipts.mockResolvedValue(file);
      renderSection();
      await screen.findByText("Nov 2026");
      fireEvent.click(screen.getByRole("button", { name: /Justificantes del mes/ }));
      await waitFor(() => expect(svc.receipts).toHaveBeenCalledWith("club-1", "2026-11"));
      await waitFor(() => expect(saved).toHaveBeenCalledWith(file));
    });

    it("si la descarga falla, lo dice con el mensaje del error", async () => {
      svc.receipts.mockRejectedValue(Object.assign(new Error("Hay 301"), { code: "LEDGER_TOO_MANY_RECEIPTS" }));
      renderSection();
      await screen.findByText("Nov 2026");
      fireEvent.click(screen.getByRole("button", { name: /Justificantes del mes/ }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ese mes tiene más de 300 justificantes y no caben en un ZIP."));
      expect(saved).not.toHaveBeenCalled();
    });
  });
});
