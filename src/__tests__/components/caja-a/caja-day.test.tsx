/**
 * «Caja del día» en A (R2b E7): lo cobrado por método y el total, el Bizum por
 * receptor (con «De baja»), cada movimiento con su hora del club y el enlace a
 * su reserva, la tienda del día y los estados (cargando, sin movimientos, error
 * con «Reintentar», sin cifras de otro día). Port de `caja-page.test.tsx`,
 * `caja-accounts.test.tsx` y `caja-shop.test.tsx` (la parte de la caja del día).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const flags = vi.hoisted(() => ({ accounts: false, cashWrite: true }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => flags.accounts,
  useClubAccounts: () => ({ on: flags.accounts, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: ["OWNER"],
    known: true,
    can: (area: string, level = "read") => (area === "cash" && level === "write" ? flags.cashWrite : true),
  }),
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const cashMock = vi.hoisted(() => ({ day: vi.fn(), debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cashMock,
}));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { list: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const closure = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/services/cash-closure", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash-closure")>()),
  cashClosureService: closure,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { CajaDay } from "@/components/admin/caja-a/caja-day";
import type { CashOfDay } from "@/lib/services/cash";

const DAY: CashOfDay = {
  date: "2026-11-10",
  timezone: "Europe/Madrid",
  movements: [
    { source: "BOOKING", refId: "b1", at: "2026-11-10T09:30:00.000Z", concept: "Reserva Pista 1", person: "Ana", method: "CARD", amountCents: 1800 },
    { source: "REGISTRATION", refId: "r1", at: "2026-11-10T10:00:00.000Z", concept: "Inscripción Open", person: "Luis", method: "CASH", amountCents: 1000 },
  ],
  totalsByMethod: { CARD: 1800, CASH: 1000 },
  totalCents: 2800,
};

function renderDay(date = "2026-11-10") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const ui = (d: string) => (
    <QueryClientProvider client={qc}>
      <CajaDay clubId="c1" date={d} today="2026-11-10" timeZone="Europe/Madrid" />
    </QueryClientProvider>
  );
  const view = render(ui(date));
  return { ...view, goTo: (d: string) => view.rerender(ui(d)) };
}

describe("«Caja del día»", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.accounts = false;
    flags.cashWrite = true;
    cashMock.day.mockResolvedValue(DAY);
    shop.sales.list.mockResolvedValue([]);
    shop.products.list.mockResolvedValue([]);
    accounts.partners.list.mockResolvedValue([]);
    closure.get.mockResolvedValue({
      date: "2026-11-10", closure: null, changedSinceClose: false, changes: [],
      current: { expectedByMethod: {}, expectedCashCents: 0, expectedCardCents: 0 },
    });
  });

  it("totales por método, total del día y cada movimiento con su hora del club", async () => {
    renderDay();
    expect(await screen.findByText("Reserva Pista 1")).toBeInTheDocument();
    expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-10");
    // Las cifras van antes que la tabla, que repite el método de cada movimiento
    expect(screen.getAllByText("Tarjeta")[0].nextElementSibling).toHaveTextContent("18,00");
    expect(screen.getAllByText("Efectivo")[0].nextElementSibling).toHaveTextContent("10,00");
    expect(screen.getByText("Total del día").nextElementSibling).toHaveTextContent("28,00");
    // Los métodos sin cobros no salen
    expect(screen.queryByText("Bizum")).not.toBeInTheDocument();
    expect(screen.getByText("10:30")).toBeInTheDocument();
    expect(screen.getByText("Luis")).toBeInTheDocument();
  });

  it("la tabla de movimientos lleva hora, concepto, persona, método e importe", async () => {
    renderDay();
    const table = await screen.findByRole("table", { name: "Movimientos del día" });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Hora", "Concepto", "Persona", "Método", "Importe"]);
    const row = within(table).getByText("Inscripción Open").closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("11:00");
    expect(row).toHaveTextContent("Luis");
    expect(row).toHaveTextContent("Efectivo");
    expect(row).toHaveTextContent("10,00");
  });

  it("la reserva entera y la parte de una reserva llevan a su reserva; una inscripción, no", async () => {
    cashMock.day.mockResolvedValue({
      ...DAY,
      movements: [
        { source: "BOOKING", refId: "b2", at: "2026-11-10T10:30:00.000Z", concept: "Reserva Pista 2", person: "Luis", method: "CASH", amountCents: 1800 },
        { source: "BOOKING_PART", refId: "p1", bookingId: "b7", at: "2026-11-10T09:30:00.000Z", concept: "Pista 1 · 10:30", person: "Ana", method: "CASH", amountCents: 500 },
        { source: "BOOKING_PART", refId: "p2", bookingId: "b7", at: "2026-11-10T09:35:00.000Z", concept: "Pista 1 · 10:30", person: "Pepe", method: "CASH", amountCents: 500 },
        { source: "REGISTRATION", refId: "r1", at: "2026-11-10T10:00:00.000Z", concept: "Inscripción Open", person: "Luis", method: "CASH", amountCents: 1000 },
      ],
    });
    renderDay();
    const parts = await screen.findAllByRole("link", { name: "Pista 1 · 10:30" });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toHaveAttribute("href", "/mi-club/reservas/bookings/b7");
    expect(screen.getByRole("link", { name: "Reserva Pista 2" })).toHaveAttribute("href", "/mi-club/reservas/bookings/b2");
    expect(screen.queryByRole("link", { name: "Inscripción Open" })).not.toBeInTheDocument();
  });

  it("la venta de una reserva lleva a ella; la devolución suelta, no; el Bizum dice el móvil", async () => {
    cashMock.day.mockResolvedValue({
      ...DAY,
      movements: [
        { source: "SALE", refId: "s1", bookingId: "b7", at: "2026-11-10T09:30:00.000Z", concept: "Tienda: 2 × Bolas", person: "Ana", method: "BIZUM", amountCents: 1200, bizumReceiver: "Marta" },
        { source: "SALE", refId: "s2", at: "2026-11-10T10:30:00.000Z", concept: "Devolución de la tienda: 1 × Grip", person: "Recepción", method: "CASH", amountCents: -300 },
      ],
      totalsByMethod: { BIZUM: 1200, CASH: -300 },
      bizumByReceiver: { Marta: 1200 },
      totalCents: 900,
    });
    renderDay();
    const link = await screen.findByRole("link", { name: "Tienda: 2 × Bolas" });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b7");
    expect(screen.getByText("Devolución de la tienda: 1 × Grip")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Devolución/ })).not.toBeInTheDocument();
    expect(screen.getByText("Bizum · Marta")).toBeInTheDocument();
  });

  it("el desglose «Bizum por receptor» enseña cada móvil con su importe, el del club primero", async () => {
    cashMock.day.mockResolvedValue({
      ...DAY,
      movements: [
        { source: "BOOKING_PART", refId: "p1", bookingId: "b7", at: "2026-11-10T09:30:00.000Z", concept: "Pista 1 · 10:30", person: "Ana", method: "BIZUM", amountCents: 500, bizumReceiver: "Marta" },
        { source: "BOOKING", refId: "b2", at: "2026-11-10T10:30:00.000Z", concept: "Reserva Pista 2", person: "Luis", method: "BIZUM", amountCents: 1800, bizumReceiver: "Móvil del club" },
      ],
      totalsByMethod: { BIZUM: 2300 },
      bizumByReceiver: { Marta: 500, "Móvil del club": 1800 },
    });
    renderDay();
    const block = await screen.findByLabelText("Bizum por receptor");
    const items = within(block).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Móvil del club");
    expect(items[0]).toHaveTextContent("18,00 €");
    expect(items[1]).toHaveTextContent("Marta");
    expect(items[1]).toHaveTextContent("5,00 €");
    expect(within(block).queryByText("De baja")).not.toBeInTheDocument();
  });

  it("un socio de baja lo dice «De baja» en el desglose", async () => {
    cashMock.day.mockResolvedValue({
      ...DAY,
      movements: [
        { source: "BOOKING", refId: "b2", at: "2026-11-10T10:30:00.000Z", concept: "Reserva Pista 2", person: "Luis", method: "BIZUM", amountCents: 1800, bizumReceiver: "Pedro", bizumReceiverInactive: true },
        { source: "BOOKING", refId: "b3", at: "2026-11-10T10:40:00.000Z", concept: "Reserva Pista 3", person: "Eva", method: "BIZUM", amountCents: 500, bizumReceiver: "Marta" },
      ],
      totalsByMethod: { BIZUM: 2300 },
      bizumByReceiver: { Pedro: 1800, Marta: 500 },
    });
    renderDay();
    const block = await screen.findByLabelText("Bizum por receptor");
    const [marta, pedro] = within(block).getAllByRole("listitem");
    expect(marta).toHaveTextContent("Marta");
    expect(within(marta).queryByText("De baja")).not.toBeInTheDocument();
    expect(pedro).toHaveTextContent("Pedro");
    expect(within(pedro).getByText("De baja")).toBeInTheDocument();
  });

  it("sin desglose (módulo apagado), no sale esa sección", async () => {
    cashMock.day.mockResolvedValue({ ...DAY, movements: [], bizumByReceiver: undefined, totalsByMethod: {}, totalCents: 0 });
    renderDay();
    await screen.findByText("Sin movimientos el mar 10 nov");
    expect(screen.queryByLabelText("Bizum por receptor")).not.toBeInTheDocument();
  });

  it("un día sin movimientos lo dice con su día, y el total sigue en 0", async () => {
    cashMock.day.mockResolvedValue({ ...DAY, date: "2026-12-14", movements: [], totalsByMethod: {}, totalCents: 0 });
    renderDay("2026-12-14");
    expect(await screen.findByText("Sin movimientos el lun 14 dic")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Movimientos del día" })).not.toBeInTheDocument();
    expect(screen.getByText("Total del día").nextElementSibling).toHaveTextContent("0,00");
  });

  it("lo cobrado en la escuela sale en la caja, con el bono a 0", async () => {
    cashMock.day.mockResolvedValue({
      ...DAY,
      movements: [
        { source: "SCHOOL_FEE", refId: "f1", at: "2026-11-10T09:30:00.000Z", concept: "Cuota Iniciación · 2026-11", person: "Marta", method: "CASH", amountCents: 4500 },
        { source: "PRIVATE_CLASS", refId: "st1", at: "2026-11-10T10:00:00.000Z", concept: "Clase privada · 2026-11-10 17:00", person: "Pablo", method: "VOUCHER", amountCents: 0 },
      ],
      totalsByMethod: { CASH: 4500, VOUCHER: 0 },
      totalCents: 4500,
    });
    renderDay();
    expect(await screen.findByText("Cuota Iniciación · 2026-11")).toBeInTheDocument();
    const row = screen.getByText("Clase privada · 2026-11-10 17:00").closest("tr") as HTMLElement;
    // Pagada con bono: método «Bono» e importe 0 (el dinero entró con la venta del bono)
    expect(within(row).getByText("Bono")).toBeInTheDocument();
    expect(row).toHaveTextContent("0,00");
    expect(screen.getByText("Total del día").nextElementSibling).toHaveTextContent("45,00");
  });

  it("mientras llega la caja, un esqueleto: ni cifras ni error", async () => {
    cashMock.day.mockReturnValue(new Promise(() => {}));
    const { container } = renderDay();
    expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
    expect(screen.queryByText("Total del día")).not.toBeInTheDocument();
    expect(screen.queryByText("No se pudo cargar la caja")).not.toBeInTheDocument();
  });

  it("si la caja no carga, lo dice y «Reintentar» la vuelve a pedir", async () => {
    cashMock.day.mockRejectedValueOnce(new Error("caído"));
    renderDay();
    expect(await screen.findByText("No se pudo cargar la caja")).toBeInTheDocument();
    expect(screen.queryByText("Total del día")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Reserva Pista 1")).toBeInTheDocument();
    expect(cashMock.day).toHaveBeenCalledTimes(2);
  });

  it("al cambiar de día no se queda con el dinero del anterior mientras llega el nuevo", async () => {
    const { goTo } = renderDay("2026-11-10");
    await screen.findByText("Reserva Pista 1");
    cashMock.day.mockReturnValue(new Promise(() => {}));
    goTo("2026-11-09");
    await waitFor(() => expect(cashMock.day).toHaveBeenCalledWith("c1", "2026-11-09"));
    expect(screen.queryByText("Reserva Pista 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Total del día")).not.toBeInTheDocument();
  });

  describe("la tienda del día", () => {
    it("con Cuentas y permiso de caja: «Tienda del día» con las ventas de ese día", async () => {
      flags.accounts = true;
      renderDay();
      expect(await screen.findByRole("region", { name: "Tienda del día" })).toBeInTheDocument();
      await waitFor(() => expect(shop.sales.list).toHaveBeenCalledWith("c1", { date: "2026-11-10" }));
      expect(await screen.findByText("No se ha vendido nada este día.")).toBeInTheDocument();
    });

    it("sin el módulo Cuentas, no sale ni pide nada", async () => {
      renderDay();
      await screen.findByText("Reserva Pista 1");
      expect(screen.queryByRole("region", { name: "Tienda del día" })).not.toBeInTheDocument();
      expect(shop.sales.list).not.toHaveBeenCalled();
    });

    it("sin permiso de cobro en la caja, no sale ni pide nada", async () => {
      flags.accounts = true;
      flags.cashWrite = false;
      renderDay();
      await screen.findByText("Reserva Pista 1");
      expect(screen.queryByRole("region", { name: "Tienda del día" })).not.toBeInTheDocument();
      expect(shop.sales.list).not.toHaveBeenCalled();
    });
  });

  it("con Cuentas, el cierre del día va encima de las cifras", async () => {
    flags.accounts = true;
    renderDay();
    expect(await screen.findByRole("button", { name: /Cerrar el día/ })).toBeInTheDocument();
    expect(closure.get).toHaveBeenCalledWith("c1", "2026-11-10");
  });
});
