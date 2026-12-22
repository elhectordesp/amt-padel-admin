/**
 * Las ventas de la tienda en A (R2b E3, spec §5.3 y §5.4): la sección «Tienda»
 * de la ficha de una reserva y la lista del día (`SaleList`, que usará la Caja).
 * Cobrar las pendientes con la ventana de cobro, anular según el estado, quién
 * puede hacerlo y los 409. Mismos casos que `shop-sales-lists.test.tsx`, con los
 * controles de A (la fila lleva su acción principal y «⋯»).
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const flags = vi.hoisted(() => ({ on: true, cashWrite: true, accounts: true, settingsWrite: true }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => flags.on,
  useClubAccounts: () => ({ on: flags.on, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    known: true,
    can: (area: string, level = "read") =>
      area === "cash" && level === "write" ? flags.cashWrite
      : area === "accounts" && level === "write" ? flags.accounts
      : area === "settings" && level === "write" ? flags.settingsWrite
      : true,
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { list: vi.fn(), sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const vouchers = vi.hoisted(() => ({ types: { list: vi.fn() }, customer: { sell: vi.fn() }, setPayment: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: { list: vi.fn().mockResolvedValue({ items: [], total: 0 }), create: vi.fn() },
}));

import { BookingSales } from "@/components/admin/sale/booking-sales";
import { SaleList } from "@/components/admin/sale/sale-list";
import { SellButton } from "@/components/admin/sale/sell-button";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { ShopSale } from "@/lib/services/shop";

const sale = (patch: Partial<ShopSale> = {}): ShopSale => ({
  id: "s1", productName: "Bolas", quantity: 2, unitPriceCents: 600, amountCents: 1200, bookingId: "b1",
  personName: null, status: "PAID", paymentMethod: "CASH", bizumPartnerName: null, paidAt: "2026-11-20T10:00:00.000Z",
  debtId: null, debtStatus: null, cancelledAt: null, refundAmountCents: null, soldByName: "Recepción", createdAt: "2026-11-20T10:00:00.000Z",
  ...patch,
});
const PENDING = sale({ id: "s2", status: "PENDING", paymentMethod: null, paidAt: null, productName: "Grips", quantity: 1, amountCents: 300 });
const DEBT = sale({ id: "s3", status: "DEBT", paymentMethod: null, paidAt: null, debtId: "d1", debtStatus: "OPEN", productName: "Cuerdas", personName: "Pablo" });
const CANCELLED = sale({ id: "s4", productName: "Bote", cancelledAt: "2026-11-20T11:00:00.000Z", refundAmountCents: 1200 });

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { user, invalidate };
}

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

describe("«Tienda» en la ficha de la reserva", () => {
  const onChanged = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    flags.on = true;
    flags.cashWrite = true;
    flags.accounts = true;
    flags.settingsWrite = true;
    // El «hoy» de estas pruebas es el día de las ventas
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-20T18:00:00.000Z") });
    shop.sales.list.mockResolvedValue([sale(), PENDING, DEBT, CANCELLED]);
    shop.products.list.mockResolvedValue([]);
    accounts.partners.list.mockResolvedValue([]);
    vouchers.types.list.mockResolvedValue([]);
    shop.sales.cancel.mockResolvedValue(sale());
    shop.sales.pay.mockResolvedValue(sale());
  });
  afterEach(() => vi.useRealTimers());

  const renderBooking = (status: "CONFIRMED" | "CANCELLED" = "CONFIRMED") =>
    wrap(<BookingSales clubId="c1" bookingId="b1" status={status} onChanged={onChanged} />);

  it("pide las ventas de esa reserva y enseña cada una con su hora, su cliente, su importe y su estado", async () => {
    renderBooking();
    expect(await screen.findByText(/2 × Bolas/)).toBeInTheDocument();
    expect(shop.sales.list).toHaveBeenCalledWith("c1", { bookingId: "b1" });
    expect(screen.getAllByText(/11:00 · vendió Recepción/)).toHaveLength(4);
    expect(screen.getByText("Pablo")).toBeInTheDocument();
    // El importe de la cobrada, el de la a deber y el de la anulada; la pendiente, 3,00 €
    expect(screen.getAllByText("12,00 €")).toHaveLength(3);
    expect(screen.getByText("3,00 €")).toBeInTheDocument();
    expect(screen.getByText("Cobrada · Efectivo")).toBeInTheDocument();
    expect(screen.getByText("Sin cobrar")).toBeInTheDocument();
    expect(screen.getByText("A deber")).toBeInTheDocument();
    expect(screen.getByText("Anulada")).toBeInTheDocument();
    expect(screen.getByText("Devueltos 12,00 €")).toBeInTheDocument();
  });

  it("solo la pendiente se cobra; las anuladas no se pueden anular otra vez", async () => {
    renderBooking();
    await screen.findByText(/2 × Bolas/);
    expect(screen.getAllByRole("button", { name: /^Cobrar / })).toHaveLength(1);
    // Con una sola acción, «Anular» es el botón de la fila; la pendiente lo lleva en «⋯»
    expect(screen.getAllByRole("button", { name: /^Anular / })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Anular 2 × Bote/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Más acciones de la venta/ })).toHaveLength(1);
  });

  it("cobrar una pendiente: sin método dice cómo, y con Bizum pregunta a qué móvil y cobra al elegirlo", async () => {
    accounts.partners.list.mockResolvedValue([{ id: "m1", name: "Marta", active: true }]);
    const { user } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Cobrar 1 × Grips/ }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar la venta" });
    expect(dialog).toHaveAccessibleDescription("1 × Grips");
    // El principal siempre responde: sin método, dice qué falta y no cobra
    await user.click(within(dialog).getByRole("button", { name: "Cobrar 3,00 €" }));
    expect(within(dialog).getByText("Elige cómo paga")).toBeInTheDocument();
    expect(shop.sales.pay).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    expect(shop.sales.pay).not.toHaveBeenCalled();
    await user.click(await within(dialog).findByRole("radio", { name: "Marta" }));

    await waitFor(() => expect(shop.sales.pay).toHaveBeenCalledWith("c1", "s2", { method: "BIZUM", bizumPartnerId: "m1" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Cobrado");
    // Cobrar una pendiente no se deshace desde un aviso: no hay «quitar el cobro», solo anular
    expect(toast.undo).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar la venta" })).not.toBeInTheDocument());
  });

  it("cobrar una pendiente en efectivo con un toque, y el doble toque es una sola petición", async () => {
    let release!: (value: unknown) => void;
    shop.sales.pay.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Cobrar 1 × Grips/ }));
    const cash = await screen.findByRole("radio", { name: "Efectivo" });
    fireEvent.click(cash);
    fireEvent.click(cash);
    await waitFor(() => expect(shop.sales.pay).toHaveBeenCalledTimes(1));
    expect(shop.sales.pay).toHaveBeenCalledWith("c1", "s2", { method: "CASH" });
    release(sale());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(shop.sales.pay).toHaveBeenCalledTimes(1);
  });

  it("si otra persona ya la cobró o la anuló (409), recarga, dice el mensaje del back y cierra la ventana", async () => {
    shop.sales.pay.mockRejectedValue(new ApiError("La venta ya está anulada", 409, "ACCOUNTS_SALE_LOCKED"));
    const { user, invalidate } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Cobrar 1 × Grips/ }));
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La venta ya está anulada"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar la venta" })).not.toBeInTheDocument());
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey));
    expect(keys).toEqual(expect.arrayContaining([JSON.stringify(["club-shop", "c1"]), JSON.stringify(["club-cash"])]));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("anular una cobrada pide confirmación, dice qué pasa con el dinero y exige el motivo (3 letras)", async () => {
    const { user } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Anular 2 × Bolas/ }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Anular la venta?" });
    expect(within(dialog).getByText(/Se devolverán 12,00/)).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Anular venta" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Motivo de la anulación"), "ab");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Motivo de la anulación"), "c");
    await user.click(confirm);

    await waitFor(() => expect(shop.sales.cancel).toHaveBeenCalledWith("c1", "s1", "abc"));
    expect(toast.success).toHaveBeenCalledWith("Venta anulada");
    expect(onChanged).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("el motivo se recorta y el doble toque en «Anular venta» es una sola petición", async () => {
    let release!: (value: unknown) => void;
    shop.sales.cancel.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const { user } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Anular 2 × Bolas/ }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("Motivo de la anulación"), "  Cobrada por error  ");
    const confirm = within(dialog).getByRole("button", { name: "Anular venta" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(shop.sales.cancel).toHaveBeenCalledTimes(1));
    expect(shop.sales.cancel).toHaveBeenCalledWith("c1", "s1", "Cobrada por error");
    release(sale());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(shop.sales.cancel).toHaveBeenCalledTimes(1);
  });

  it("anular una pendiente va en «⋯», no pide motivo y dice que no hay nada que devolver", async () => {
    const { user } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: "Más acciones de la venta 1 × Grips · 3,00 €" }));
    await user.click(await screen.findByRole("menuitem", { name: "Anular" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Anular la venta?" });
    expect(within(dialog).getByText(/No se había cobrado: no hay nada que devolver/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Motivo de la anulación")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Anular venta" }));
    await waitFor(() => expect(shop.sales.cancel).toHaveBeenCalledWith("c1", "s2", undefined));
  });

  it("si el back dice que ya no se puede anular (409), recarga y enseña su mensaje", async () => {
    shop.sales.cancel.mockRejectedValue(new ApiError("La deuda de la venta ya se ha cobrado o cerrado", 409, "ACCOUNTS_SALE_LOCKED"));
    const { user, invalidate } = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await user.click(screen.getByRole("button", { name: /^Anular 2 × Cuerdas/ }));
    const dialog = await screen.findByRole("alertdialog");
    // Una a deber no pide motivo
    expect(within(dialog).queryByLabelText("Motivo de la anulación")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Se borra su deuda, solo si sigue sin cobrar/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Anular venta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La deuda de la venta ya se ha cobrado o cerrado"));
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey));
    expect(keys).toEqual(expect.arrayContaining([JSON.stringify(["club-shop", "c1"]), JSON.stringify(["club-cash"])]));
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("una venta cobrada otro día solo se anula con el área accounts; una pendiente o a deber, con la caja", async () => {
    flags.accounts = false;
    shop.sales.list.mockResolvedValue([
      sale({ paidAt: "2026-11-19T10:00:00.000Z" }),
      sale({ id: "s5", productName: "Grips", paidAt: "2026-11-20T10:00:00.000Z" }),
      PENDING, DEBT,
    ]);
    renderBooking();
    await screen.findByText(/2 × Bolas/);
    expect(screen.queryByRole("button", { name: /^Anular 2 × Bolas/ })).not.toBeInTheDocument();
    expect(screen.getByText("Se cobró otro día: anularla es del propietario o el gestor.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Anular 2 × Grips/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Más acciones de la venta 1 × Grips/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Anular 2 × Cuerdas/ })).toBeInTheDocument();
  });

  it("una venta a deber con la deuda cobrada, perdonada o perdida lo dice y no ofrece anular", async () => {
    shop.sales.list.mockResolvedValue([
      { ...DEBT, id: "s6", productName: "Cuerdas", debtStatus: "PAID" },
      { ...DEBT, id: "s7", productName: "Overgrips", debtStatus: "FORGIVEN" },
      { ...DEBT, id: "s8", productName: "Pelotas", debtStatus: "LOST" },
    ]);
    renderBooking();
    await screen.findByText(/2 × Cuerdas/);
    expect(screen.getByText("Deuda cobrada")).toBeInTheDocument();
    expect(screen.getByText("Deuda perdonada")).toBeInTheDocument();
    expect(screen.getByText("Deuda perdida")).toBeInTheDocument();
    expect(screen.queryByText("A deber")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Anular/ })).not.toBeInTheDocument();
  });

  it("quien solo lee ve lo vendido pero no vende, cobra ni anula", async () => {
    flags.cashWrite = false;
    renderBooking();
    await screen.findByText(/2 × Bolas/);
    expect(screen.queryByRole("button", { name: /Vender/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cobrar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Anular/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
  });

  it("sin permiso para vender y sin nada vendido, la sección sobra", async () => {
    flags.cashWrite = false;
    shop.sales.list.mockResolvedValue([]);
    renderBooking();
    await waitFor(() => expect(shop.sales.list).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Tienda")).not.toBeInTheDocument());
  });

  it("«Vender en esta reserva» abre la ventana de venta de la reserva", async () => {
    const first = renderBooking();
    await screen.findByText(/2 × Bolas/);
    await first.user.click(screen.getByRole("button", { name: "Vender en esta reserva" }));
    expect(await screen.findByRole("dialog", { name: "Vender en esta reserva" })).toBeInTheDocument();
  });

  it("en una reserva cancelada solo se ve lo que hubo: sin «Vender en esta reserva»", async () => {
    renderBooking("CANCELLED");
    await screen.findByText(/2 × Bolas/);
    expect(screen.queryByRole("button", { name: /Vender en esta reserva/ })).not.toBeInTheDocument();
  });

  it("con el módulo apagado no pinta nada ni pide nada", () => {
    flags.on = false;
    renderBooking();
    expect(screen.queryByText("Tienda")).not.toBeInTheDocument();
    expect(shop.sales.list).not.toHaveBeenCalled();
  });

  it("mientras llegan las ventas, tabla de esqueleto con un solo «Cargando…»", async () => {
    shop.sales.list.mockReturnValue(new Promise(() => {}));
    renderBooking();
    expect(await screen.findByRole("status")).toHaveTextContent("Cargando…");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("«Tienda» sin ventas ni errores en la ficha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.on = true;
    flags.cashWrite = true;
    flags.accounts = true;
    shop.products.list.mockResolvedValue([]);
    accounts.partners.list.mockResolvedValue([]);
  });

  it("una reserva sin ventas lo dice", async () => {
    shop.sales.list.mockResolvedValue([]);
    wrap(<BookingSales clubId="c1" bookingId="b1" status="CONFIRMED" onChanged={vi.fn()} />);
    expect(await screen.findByText("Nada vendido en esta reserva.")).toBeInTheDocument();
  });

  it("si no cargan las ventas, el error con «Reintentar»", async () => {
    shop.sales.list.mockRejectedValueOnce(new Error("sin red"));
    const { user } = wrap(<BookingSales clubId="c1" bookingId="b1" status="CONFIRMED" onChanged={vi.fn()} />);
    expect(await screen.findByText("No se pudieron cargar las ventas")).toBeInTheDocument();
    shop.sales.list.mockResolvedValue([sale()]);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/2 × Bolas/)).toBeInTheDocument();
  });
});

describe("«Tienda» del día (`SaleList` y «Vender»)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.on = true;
    flags.cashWrite = true;
    flags.accounts = true;
    flags.settingsWrite = true;
    shop.sales.list.mockResolvedValue([sale()]);
    shop.products.list.mockResolvedValue([]);
    vouchers.types.list.mockResolvedValue([]);
    accounts.partners.list.mockResolvedValue([]);
  });

  it("pide las ventas del día", async () => {
    wrap(<SaleList clubId="c1" scope={{ date: "2026-11-20" }} canWrite />);
    expect(await screen.findByText(/2 × Bolas/)).toBeInTheDocument();
    expect(shop.sales.list).toHaveBeenCalledWith("c1", { date: "2026-11-20" });
  });

  it("un día sin ventas lo dice", async () => {
    shop.sales.list.mockResolvedValue([]);
    wrap(<SaleList clubId="c1" scope={{ date: "2026-11-20" }} canWrite emptyText="No se ha vendido nada este día." />);
    expect(await screen.findByText("No se ha vendido nada este día.")).toBeInTheDocument();
  });

  it("«Vender» abre la ventana de venta", async () => {
    const { user } = wrap(<SellButton clubId="c1" />);
    await user.click(screen.getByRole("button", { name: "Vender" }));
    expect(await screen.findByRole("dialog", { name: "Vender" })).toBeInTheDocument();
  });

  it("sin permiso de cobro no sale «Vender»", () => {
    flags.cashWrite = false;
    wrap(<SellButton clubId="c1" />);
    expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
  });

  it("sin el módulo Cuentas, «Vender» sale (solo bonos) y abre sin pestañas", async () => {
    flags.on = false;
    const { user } = wrap(<SellButton clubId="c1" />);
    await user.click(screen.getByRole("button", { name: "Vender" }));
    expect(await screen.findByRole("dialog", { name: "Vender" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(shop.products.list).not.toHaveBeenCalled();
  });
});
