/**
 * Dorados del dinero común de R2b, columna «hoy» (E2): cada fila de
 * `club-money-rows.ts` se hace con los botones de los componentes de hoy (la
 * Caja, la ficha del cliente con sus deudas y sus bonos, «Vender», la lista de
 * ventas y el cierre de caja) y se compara lo que sale hacia el back, lo que se
 * recarga y lo que dice el aviso. Fija lo que se manda HOY, antes de que nadie
 * reescriba esas pantallas: E3, E6, E7 y E8 hacen las mismas filas en las
 * suyas y comparan con esto más las diferencias de la columna `a`.
 *
 * Los servicios están simulados: se mira la llamada, no la red. Hoy es el
 * 28/10/2026 a las 11:00 de Madrid (solo el reloj; los temporizadores son los
 * de verdad, para React Query y los `findBy`).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/mi-club/caja",
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, registrations: { updatePayment: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const debts = vi.hoisted(() => ({ list: vi.fn(), pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
const vouchers = vi.hoisted(() => ({
  types: { list: vi.fn() },
  customer: { list: vi.fn(), sell: vi.fn() },
  setPayment: vi.fn(),
  cancel: vi.fn(),
  manualUse: { add: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const cash = vi.hoisted(() => ({ debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cash,
}));
const closure = vi.hoisted(() => ({ get: vi.fn(), close: vi.fn(), reopen: vi.fn() }));
vi.mock("@/lib/services/cash-closure", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash-closure")>()),
  cashClosureService: closure,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));

import { CajaDebts } from "@/components/admin/caja-debts";
import { CashClosurePanel } from "@/components/admin/cash-closure-panel";
import { CustomerDebtsSection } from "@/components/admin/customer-debts-section";
import { CustomerVouchersSection } from "@/components/admin/customer-vouchers-section";
import { ShopSaleList } from "@/components/admin/shop-sale-list";
import { ShopSellDialog } from "@/components/admin/shop-sell-dialog";
import { ApiError } from "@/lib/api";
import {
  CAJA_DEBTS, CLOSURE_DATE, CLUB_ID, CUSTOMER_DEBTS, NOW, PARTNERS, PRODUCTS, ROWS, SALE_CUSTOMERS, VOUCHER_TYPES,
  closureStateOf, paidDebtsOf, paidVoucherOf, saleOf, voucherOf,
  type MoneyAction, type MoneyContext, type MoneyRow, type Outcome, type Receiver,
} from "./club-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "debts.pay":            debts.pay,
  "debts.undoPayMany":    debts.undoPayMany,
  "vouchers.sell":        vouchers.customer.sell,
  "vouchers.setPayment":  vouchers.setPayment,
  "vouchers.cancel":      vouchers.cancel,
  "shop.sell":            shop.sales.sell,
  "shop.pay":             shop.sales.pay,
  "shop.cancel":          shop.sales.cancel,
  "closure.close":        closure.close,
  "closure.reopen":       closure.reopen,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;

/** Todas las llamadas de una lista de simulaciones, en el orden en que se hicieron. */
function inOrder<T>(entries: [string, ReturnType<typeof vi.fn>][], map: (name: string, args: unknown[]) => T): T[] {
  return entries
    .flatMap(([name, fn]) => fn.mock.calls.map((args, i) => ({ at: fn.mock.invocationCallOrder[i], item: map(name, args) })))
    .sort((a, b) => a.at - b.at)
    .map((c) => c.item);
}

const sentCalls = () => inOrder(Object.entries(WRITES), (name, args) => [name, ...args]);
const toastCalls = () =>
  inOrder(
    [
      ["success", vi.mocked(toast.success)], ["error", vi.mocked(toast.error)],
      ["info", vi.mocked(toast.info)], ["warning", vi.mocked(toast.warning)],
    ],
    (kind, args) => [kind, args[0]],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();

/** Los datos que da el back para esa entrada. */
function serve(row: MoneyRow) {
  const c: MoneyContext = row.context;
  me.data = {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [c.role] }],
  };
  admin.clubs.findOne.mockResolvedValue({
    id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: c.accounts, treasuryEnabled: false,
  });
  accounts.partners.list.mockResolvedValue(PARTNERS);
  cash.debts.mockResolvedValue(CAJA_DEBTS);
  debts.list.mockResolvedValue(CUSTOMER_DEBTS);
  debts.pay.mockImplementation((_club: string, input: { debtIds: string[]; method: never; bizumPartnerId?: string | null }) =>
    Promise.resolve(paidDebtsOf(input.debtIds, input.method, input.bizumPartnerId)));
  vouchers.types.list.mockResolvedValue(VOUCHER_TYPES);
  vouchers.customer.list.mockResolvedValue([voucherOf(c.state)]);
  vouchers.customer.sell.mockResolvedValue(paidVoucherOf("CASH"));
  vouchers.setPayment.mockImplementation((_club: string, _id: string, method: string) =>
    Promise.resolve(method === "PENDING" ? voucherOf("unpaid") : paidVoucherOf(method as never)));
  vouchers.cancel.mockResolvedValue({ ...voucherOf(c.state), status: "CANCELLED" });
  shop.products.list.mockResolvedValue(PRODUCTS);
  shop.sales.sell.mockResolvedValue({ sale: saleOf("paidToday", { id: "s1" }), stockAfter: 47 });
  shop.sales.pay.mockResolvedValue(saleOf("paidToday"));
  shop.sales.cancel.mockResolvedValue(saleOf(c.state, { cancelledAt: NOW }));
  closure.get.mockResolvedValue(closureStateOf(c.closure));
  closure.close.mockResolvedValue({});
  closure.reopen.mockResolvedValue({ reopened: true, date: CLOSURE_DATE });
  customers.list.mockResolvedValue({ items: SALE_CUSTOMERS, total: SALE_CUSTOMERS.length, page: 1, pageSize: 6 });
  if (row.rejects) {
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValue(
      new ApiError(row.rejects.message, 409, row.rejects.code),
    );
  }
}

/** La pantalla pintada ahora: su cliente de consultas, para saber qué se recarga. */
async function open(row: MoneyRow) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const inBooking = row.action.kind === "saleSell" ? row.action.inBooking : undefined;
  const ui =
    row.screen === "caja" ? <CajaDebts clubId={CLUB_ID} timeZone="Europe/Madrid" />
    : row.screen === "ficha-deudas" ? <CustomerDebtsSection clubId={CLUB_ID} customerId="cc2" />
    : row.screen === "ficha-bonos" ? <CustomerVouchersSection clubId={CLUB_ID} customerId="cc1" timeZone="Europe/Madrid" />
    : row.screen === "venta"
      ? <ShopSellDialog
          clubId={CLUB_ID} bookingId={inBooking ? "b1" : undefined} bookingHasCustomer={inBooking?.hasCustomer} onClose={vi.fn()}
        />
    : row.screen === "ventas" ? <ShopSaleList clubId={CLUB_ID} sales={[saleOf(row.context.state)]} canWrite />
    : <CashClosurePanel clubId={CLUB_ID} date={CLOSURE_DATE} timeZone="Europe/Madrid" />;
  await act(async () => {
    render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  });
  // Lista cuando se ve lo que la fila va a tocar
  if (row.screen === "caja") await screen.findByText("Ana");
  else if (row.screen === "ficha-deudas") await screen.findByRole("heading", { name: /Deudas/ });
  else if (row.screen === "ficha-bonos") await screen.findByText("Bono 10");
  else if (row.screen === "venta") await screen.findByRole("button", { name: /Bolas/ });
  else if (row.screen === "ventas") await screen.findByText(/Bolas/);
  else if (row.context.closure === "closed") await screen.findByText(/Día cerrado por/);
  else await screen.findByText("Este día aún no está cerrado.");
  invalidate.mockClear();
  return { refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey) };
}

// ── Los botones de hoy ──────────────────────────────────────────────────────

const click = (el: HTMLElement) => fireEvent.click(el);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

async function pickReceiver(receiver: Receiver | undefined, where: HTMLElement) {
  if (receiver) click(await within(where).findByRole("button", { name: receiver }));
}

/** Un diálogo con su selector de método (y, con Bizum, a qué móvil llegó) y su botón de cobrar. */
async function payInDialog(title: string, method: keyof typeof METHOD_LABEL, receiver: Receiver | undefined, submit: string) {
  const dialog = await screen.findByRole("dialog", { name: title });
  click(within(dialog).getByRole("button", { name: METHOD_LABEL[method] }));
  await pickReceiver(receiver, dialog);
  click(within(dialog).getByRole("button", { name: submit }));
}

async function confirm(title: string, button: string) {
  const dialog = await screen.findByRole("alertdialog", { name: title });
  click(within(dialog).getByRole("button", { name: button }));
  return dialog;
}

async function pickCustomer(name: string) {
  type(screen.getByLabelText("Buscar cliente"), name);
  click(await screen.findByRole("button", { name: new RegExp(name) }));
}

/** Hace la acción como la haría el club hoy, en la pantalla de la fila. */
async function perform(row: MoneyRow) {
  const a: MoneyAction = row.action;
  switch (a.kind) {
    case "debtPay":
      click(await screen.findByRole("button", { name: "Cobrar" }));
      return payInDialog("Cobrar deuda", a.method, a.receiver, "Cobrar");
    case "debtPayAll":
      click(await screen.findByRole("button", { name: "Cobrar todo" }));
      return payInDialog("Cobrar deuda", a.method, undefined, "Cobrar");
    case "voucherSell": {
      click(screen.getByRole("button", { name: "Vender bono" }));
      const dialog = await screen.findByRole("dialog", { name: "Vender bono" });
      click(await within(dialog).findByRole("radio"));
      if (a.pay) {
        click(within(dialog).getByRole("checkbox", { name: "Cobrarlo ahora" }));
        click(within(dialog).getByRole("button", { name: METHOD_LABEL[a.pay.method] }));
        await pickReceiver(a.pay.receiver, dialog);
      }
      click(within(dialog).getByRole("button", { name: "Vender bono" }));
      return;
    }
    case "voucherCollect":
      click(screen.getByRole("button", { name: "Marcar cobrado" }));
      return payInDialog("Cobrar bono", a.method, undefined, "Marcar cobrado");
    case "voucherUncollect":
      click(screen.getByRole("button", { name: "Quitar el cobro" }));
      await confirm("Quitar el cobro del bono", "Quitar el cobro");
      return;
    case "voucherCancel":
      click(screen.getByRole("button", { name: "Cancelar bono" }));
      await confirm("Cancelar el bono «Bono 10»", "Cancelar bono");
      return;
    case "saleSell": {
      click(screen.getByRole("button", { name: /Bolas/ }));
      if (a.who && "customer" in a.who) await pickCustomer(a.who.customer);
      if (a.who && "label" in a.who) type(screen.getByLabelText("Nombre de quien compra"), a.who.label);
      const group = screen.getByRole("group", { name: "Cómo se cobra" });
      const choice = a.way === "DEBT" ? "Debe" : a.way === "PENDING" ? "Sin cobrar" : METHOD_LABEL[a.way];
      click(within(group).getByRole("button", { name: choice }));
      await pickReceiver(a.receiver, screen.getByRole("dialog", { name: "Vender" }));
      const submit = a.way === "DEBT" ? "Dejar a deber" : a.way === "PENDING" ? "Dejar sin cobrar" : "Cobrar";
      click(screen.getByRole("button", { name: submit }));
      return;
    }
    case "saleCollect":
      click(screen.getByRole("button", { name: "Cobrar" }));
      return payInDialog("Cobrar la venta", a.method, undefined, "Cobrar");
    case "saleCancel": {
      click(screen.getByRole("button", { name: /^Anular / }));
      const dialog = await screen.findByRole("alertdialog", { name: "Anular la venta" });
      if (a.reason) type(within(dialog).getByLabelText("Motivo de la anulación"), a.reason);
      click(within(dialog).getByRole("button", { name: "Anular venta" }));
      return;
    }
    case "closeDay": {
      click(screen.getByRole("button", { name: "Cerrar el día" }));
      const dialog = await screen.findByRole("dialog", { name: "Cerrar el día" });
      type(within(dialog).getByLabelText("Efectivo contado"), a.counted);
      if (a.note) type(within(dialog).getByLabelText("Nota del cierre"), a.note);
      click(within(dialog).getByRole("button", { name: "Confirmar cierre" }));
      // Con descuadre, el cierre pide confirmarlo antes de guardarse
      if (a.note) click(await within(dialog).findByRole("button", { name: "Cerrar igualmente" }));
      return;
    }
    case "closeDayNoNote": {
      click(screen.getByRole("button", { name: "Cerrar el día" }));
      const dialog = await screen.findByRole("dialog", { name: "Cerrar el día" });
      type(within(dialog).getByLabelText("Efectivo contado"), a.counted);
      click(within(dialog).getByRole("button", { name: "Confirmar cierre" }));
      // Sin la nota del descuadre, el botón no se deja pulsar
      expect(within(dialog).getByRole("button", { name: "Confirmar cierre" })).toBeDisabled();
      return;
    }
    case "reopenDay":
      click(screen.getByRole("button", { name: "Reabrir el día" }));
      await confirm("Reabrir el día", "Reabrir");
      return;
    case "absent":
      expect(screen.queryByRole("button", { name: a.button })).not.toBeInTheDocument();
      return;
    case "payThenUndo":
    case "debtUndoCard":
      // Hoy no existen: sus filas llevan `hoy: null` y no llegan aquí
      throw new Error(`«${row.name}» no existe hoy`);
  }
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.resetAllMocks();
});

const today = ROWS.filter((row): row is MoneyRow & { hoy: Outcome } => row.hoy !== null);

describe("Dorados del dinero común: componentes de hoy", () => {
  it.each(today.map((row) => [`${row.group} · ${row.name}`, row] as const))("%s", async (_name, row) => {
    serve(row);
    const tracked = await open(row);
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();

    await perform(row);

    await waitFor(() => expect(sentCalls()).toEqual(row.hoy.calls));
    await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(row.hoy.refresh)));
    // Nada más llega después: ni otra escritura, ni otra recarga, ni otro aviso
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(sentCalls()).toEqual(row.hoy.calls);
    expect(keys(tracked.refreshed())).toEqual(keys(row.hoy.refresh));
    expect(toastCalls()).toEqual(row.hoy.toasts);
  });
});

describe("Dorados del dinero común: las filas que hoy no existen", () => {
  it("son solo el «Deshacer» y lo que hoy no ofrece el botón, y cada una dice en `a` lo que tiene que pasar", () => {
    const missing = ROWS.filter((row) => row.hoy === null);
    expect(missing.map((row) => `${row.group} · ${row.name}`)).toEqual([
      "Deudas · deshacer desde el aviso (lote con expected)",
      "Deudas · deshacer desde la ficha (lote de 1)",
      "Deudas · recepción, cobro de ayer: sin «Deshacer el cobro»",
      "Bonos · deshacer desde el aviso",
      "Ventas · «Deshacer» (motivo fijo)",
    ]);
    for (const row of missing) {
      expect(row.a, row.name).toBeDefined();
      expect(row.a?.calls, row.name).toBeDefined();
      expect(row.a?.refresh, row.name).toBeDefined();
      expect(row.a?.toasts, row.name).toBeDefined();
    }
  });

  it("todas las diferencias de A llevan su porqué", () => {
    for (const row of ROWS) if (row.a) expect(row.a.why.length, row.name).toBeGreaterThan(20);
  });

  it("los nombres de las filas no se repiten dentro de un grupo", () => {
    const names = ROWS.map((row) => `${row.group} · ${row.name}`);
    expect(new Set(names).size).toBe(names.length);
  });
});
