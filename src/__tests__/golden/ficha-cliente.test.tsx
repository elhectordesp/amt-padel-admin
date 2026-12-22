/**
 * Dorados del dinero de la ficha del cliente, columna del tema A (R2b, E6): las
 * filas de `club-money-rows.ts` que se hacen con las deudas y los bonos de la
 * ficha (`CustomerDebts` y `CustomerVouchers`) se hacen aquí con los botones de
 * A, y se compara lo mismo que en la columna «hoy»
 * (`club-money-hoy.test.tsx`), con lo que cambia en A según la columna `a` de
 * cada fila. Después, los permisos: qué ofrece la ficha a cada rol, con y sin
 * Cuentas y según el estado del cobro.
 *
 * Qué filas entran: las de los grupos «Deudas» y «Bonos», menos «vender» (la
 * venta de un bono es de `SaleDialog`, E3: aquí «Vender bono» solo avisa a quien
 * monta la ficha). Las filas de las deudas que hoy viven en la Caja (cobrar una,
 * por Bizum, el 409 y «deshacer desde el aviso») se hacen también en la ficha:
 * es el mismo cobro por la misma lógica común (`useDebtPayment`), y la ficha
 * también los ofrece. Las de la Caja de A las rehace E7.
 *
 * Los servicios están simulados: se mira la llamada, no la red. Al cobrar, el
 * back devuelve lo cobrado ahora con SU hora (`SOLD_AT`), que es lo que el
 * «Deshacer» del aviso manda como visto. Hoy es el 28/10/2026 a las 11:00 de
 * Madrid (solo el reloj; los temporizadores son los de verdad, para React Query
 * y los `findBy`).
 *
 * R2b E8 añade la ficha ENTERA (`CustomerDetail`, con sus secciones y su
 * `SaleDialog` de verdad): las mismas filas, hechas desde la ficha del cliente,
 * más las tres ventas de un bono, que se hacen con «Vender bono» de la sección
 * de bonos y abren la venta de E3 con este cliente ya elegido. Lo único que
 * cambia frente a la fila es lo que la ficha recarga al vender (sus deudas:
 * vender «a deber» en «Productos» le apunta una al cliente).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/mi-club/clientes/cc2",
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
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
// Solo la ficha entera los usa: el cliente, sus etiquetas y lo que enseña la ventana de venta
const customers = vi.hoisted(() => ({ detail: vi.fn(), tags: vi.fn(), list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { sell: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));

import { CustomerDebts } from "@/components/admin/clientes-a/customer-debts";
import { CustomerDetail } from "@/components/admin/clientes-a/customer-detail";
import { CustomerVouchers } from "@/components/admin/clientes-a/customer-vouchers";
import { ApiError } from "@/lib/api";
import type { ClubStaffRole } from "@/lib/club-permissions";
import {
  CLUB_ID, CUSTOMER_DEBTS, NOW, PARTNERS, PRODUCTS, ROWS, SALE_CUSTOMERS, VOUCHER_TYPES,
  paidCustomerDebtsOf, paidDebtsOf, paidVoucherOf, voucherOf, debtOf,
  type MoneyContext, type MoneyRow, type MoneyState, type ToastA,
} from "./club-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "debts.pay":            debts.pay,
  "debts.undoPayMany":    debts.undoPayMany,
  "vouchers.sell":        vouchers.customer.sell,
  "vouchers.setPayment":  vouchers.setPayment,
  "vouchers.cancel":      vouchers.cancel,
  "vouchers.manualUse.add":    vouchers.manualUse.add,
  "vouchers.manualUse.remove": vouchers.manualUse.remove,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;
/** A qué móvil llegó un Bizum, como lo dice A. */
const RECEIVER_LABEL = { Marta: "Marta", Club: "Móvil del club" } as const;

/** La ficha de Ana (sus deudas) y la de Carlos (sus bonos), como en las filas. */
const DEBTS_CUSTOMER = "cc2";
const VOUCHERS_CUSTOMER = "cc1";

type Where = "deudas" | "bonos";
type User = ReturnType<typeof userEvent.setup>;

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
      ["success", vi.mocked(toast.success)],
      ["error", vi.mocked(toast.error)],
      ["info", vi.mocked(toast.info)],
      ["undo", vi.mocked(toast.undo)],
    ],
    // `toast.undo` recibe el aviso entero: aquí solo se mira que sea ese aviso (su texto, más abajo)
    (kind, args) => [kind, kind === "undo" ? null : args[0]],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();
const keyOf = (row: MoneyRow) => `${row.group} · ${row.name}`;
const whereOf = (row: MoneyRow): Where => (row.group === "Deudas" ? "deudas" : "bonos");

// ── Qué filas se hacen aquí ─────────────────────────────────────────────────

/** Las filas de la ficha: deudas y bonos, menos la venta del bono (es de `SaleDialog`, E3). */
const isVoucherSale = (row: MoneyRow) => row.action.kind === "voucherSell";
const FICHA = ROWS.filter((row) => (row.group === "Deudas" || row.group === "Bonos") && !isVoucherSale(row));

/**
 * Lo que A hace distinto de lo que dice la fila, con su porqué. La fila de
 * «deshacer desde la ficha» dice que no hay aviso (`toasts: []`): A confirma
 * con un aviso de éxito porque es la única señal de que se ha hecho cuando la
 * confirmación se cierra (la fila de la tabla cambia de estado, y no se ve
 * dónde ha ido el cobro). Va con el texto de hoy en Cuentas.
 */
const OVERRIDES: Record<string, { toasts: ToastA[]; why: string }> = {
  "Deudas · deshacer desde la ficha (lote de 1)": {
    toasts: [["success", "Cobro deshecho: la deuda vuelve a estar abierta"]],
    why: "Quien deshace desde la ficha confirma antes y la confirmación se cierra: sin un aviso de éxito no ve que se ha hecho. Es el mismo texto que en Cuentas.",
  },
};

/** Lo que espera A de una fila: lo de su columna `a` y, lo que no dice, lo de hoy. */
function inA(row: MoneyRow) {
  const a = row.a;
  const hoy = row.hoy;
  return {
    calls:   a?.calls ?? hoy?.calls ?? [],
    refresh: a?.refresh ?? hoy?.refresh ?? [],
    toasts:  OVERRIDES[keyOf(row)]?.toasts ?? a?.toasts ?? hoy?.toasts ?? [],
  };
}

/** El texto de cada aviso «Deshacer» (lo fija la ventana de cobro con `paymentDoneMessage`), con el sitio al que enlaza. */
const NOTICE: Record<string, string> = {
  "Deudas · cobrar una en efectivo": "Cobrado: 6,00 € en efectivo · Deuda de Ana",
  "Deudas · cobrar por Bizum a un socio": "Cobrado: 6,00 € por Bizum a Marta · Deuda de Ana",
  "Deudas · cobrar por Bizum al móvil del club": "Cobrado: 6,00 € por Bizum al móvil del club · Deuda de Ana",
  "Deudas · «Cobrar todo» de 3": "Cobrado: 15,00 € en efectivo · 3 deudas de Ana",
  "Deudas · deshacer desde el aviso (lote con expected)": "Cobrado: 6,00 € en efectivo · Deuda de Ana",
  "Bonos · cobrar un pendiente (expected: PENDING)": "Cobrado: 120,00 € en efectivo · Bono 10",
  "Bonos · deshacer desde el aviso": "Cobrado: 120,00 € en efectivo · Bono 10",
};

// ── Los datos ───────────────────────────────────────────────────────────────

/** El cliente de la ficha entera: Ana (sus deudas) o Carlos (sus bonos). */
function customerOf(id: string) {
  return {
    id, clubId: CLUB_ID, userId: null, hasAccount: true, name: id === DEBTS_CUSTOMER ? "Ana" : "Carlos", phone: null, email: null,
    isMember: false, memberNumber: null, memberSince: null, notes: null, tags: [], source: "MANUAL", archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z", bookings: [], registrations: [],
  };
}

/** Los datos que da el back para esa entrada. */
function serve(c: MoneyContext) {
  me.data = {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [c.role] }],
  };
  admin.clubs.findOne.mockResolvedValue({
    id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: c.accounts, treasuryEnabled: false,
  });
  accounts.partners.list.mockResolvedValue(PARTNERS);
  debts.list.mockResolvedValue(c.state === "unpaid" ? CUSTOMER_DEBTS : paidCustomerDebtsOf(c.state));
  debts.pay.mockImplementation((_club: string, input: { debtIds: string[]; method: never; bizumPartnerId?: string | null }) =>
    Promise.resolve(paidDebtsOf(input.debtIds, input.method, input.bizumPartnerId)));
  debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 600, debts: [debtOf("d1", 600)] });
  vouchers.customer.list.mockResolvedValue([voucherOf(c.state)]);
  // Solo la ficha entera: el cliente, la venta de un bono y lo que enseña la ventana de venta
  customers.detail.mockImplementation((_club: string, id: string) => Promise.resolve(customerOf(id)));
  customers.tags.mockResolvedValue([]);
  customers.list.mockResolvedValue({ items: SALE_CUSTOMERS, total: SALE_CUSTOMERS.length, page: 1, pageSize: 6 });
  shop.products.list.mockResolvedValue(PRODUCTS);
  vouchers.types.list.mockResolvedValue(VOUCHER_TYPES);
  vouchers.customer.sell.mockResolvedValue(paidVoucherOf("CASH"));
  vouchers.setPayment.mockImplementation((_club: string, _id: string, method: string) =>
    Promise.resolve(method === "PENDING" ? voucherOf("unpaid") : paidVoucherOf(method as never)));
  vouchers.cancel.mockResolvedValue({ ...voucherOf(c.state), status: "CANCELLED" });
  vouchers.manualUse.add.mockResolvedValue(voucherOf(c.state));
  vouchers.manualUse.remove.mockResolvedValue(voucherOf(c.state));
}

/** La sección de la ficha, pintada, con su cliente de consultas (para saber qué se recarga). */
async function open(where: Where) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const ui =
    where === "deudas"
      ? <CustomerDebts clubId={CLUB_ID} customerId={DEBTS_CUSTOMER} timeZone="Europe/Madrid" />
      : <CustomerVouchers clubId={CLUB_ID} customerId={VOUCHERS_CUSTOMER} timeZone="Europe/Madrid" onSell={vi.fn()} />;
  await act(async () => {
    render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  });
  return {
    waitForData: () => screen.findByText(where === "deudas" ? "Bolas" : "Bono 10"),
    refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    clear: () => invalidate.mockClear(),
  };
}

/** La ficha entera del cliente de la fila (Ana para sus deudas, Carlos para sus bonos), con su cliente de consultas. */
async function openWhole(row: MoneyRow) {
  const where = whereOf(row);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  await act(async () => {
    render(
      <QueryClientProvider client={qc}>
        <CustomerDetail id={where === "deudas" ? DEBTS_CUSTOMER : VOUCHERS_CUSTOMER} />
      </QueryClientProvider>,
    );
  });
  return {
    waitForData: () => screen.findByText(where === "deudas" ? "Bolas" : "Bono 10"),
    refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    clear: () => invalidate.mockClear(),
  };
}

// ── Los botones de A ────────────────────────────────────────────────────────

/** Cobra con ese método desde la ventana de cobro: tocar el método cobra (y, con Bizum, el móvil al que llegó). */
async function payIn(user: User, opener: string, title: string, method: keyof typeof METHOD_LABEL, receiver?: keyof typeof RECEIVER_LABEL) {
  await user.click(await screen.findByRole("button", { name: opener }));
  const dialog = await screen.findByRole("dialog", { name: title });
  await user.click(within(dialog).getByRole("radio", { name: METHOD_LABEL[method] }));
  if (receiver) await user.click(await within(dialog).findByRole("radio", { name: RECEIVER_LABEL[receiver] }));
}

/** Elige una acción del «⋯» de una fila. */
async function viaMenu(user: User, trigger: string, item: string) {
  await user.click(await screen.findByRole("button", { name: trigger }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

async function confirm(user: User, title: string, button: string) {
  const dialog = await screen.findByRole("alertdialog", { name: title });
  await user.click(within(dialog).getByRole("button", { name: button }));
}

/** El «Deshacer» del aviso del cobro: el último `toast.undo`. */
async function toastUndo(): Promise<() => Promise<unknown>> {
  await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
  return vi.mocked(toast.undo).mock.calls[0][0].onUndo;
}

/** Hace la acción como la haría el club en la ficha. */
async function perform(user: User, row: MoneyRow): Promise<void> {
  const a = row.action;
  switch (a.kind) {
    case "debtPay":
      return payIn(user, "Cobrar la deuda Bolas", "Cobrar deuda", a.method, a.receiver);
    case "debtPayAll":
      return payIn(user, "Cobrar todo lo de Ana", "Cobrar deuda", a.method);
    case "voucherCollect":
      return payIn(user, "Cobrar el bono Bono 10", "Cobrar bono", a.method);
    case "debtUndoCard":
      await viaMenu(user, "Más acciones de la deuda Bolas", "Deshacer el cobro");
      return confirm(user, "Deshacer el cobro", "Deshacer el cobro");
    case "voucherUncollect":
      await viaMenu(user, "Más acciones del bono Bono 10", "Quitar el cobro");
      return confirm(user, "Quitar el cobro del bono", "Quitar el cobro");
    case "voucherCancel":
      await viaMenu(user, "Más acciones del bono Bono 10", "Cancelar bono");
      return confirm(user, "Cancelar el bono «Bono 10»", "Cancelar bono");
    case "payThenUndo": {
      if (a.what === "sale") throw new Error(`«${row.name}» es de la venta: no es de la ficha`);
      await perform(user, { ...row, action: a.what === "debt" ? { kind: "debtPay", method: a.method } : { kind: "voucherCollect", method: a.method } });
      const undo = await toastUndo();
      await act(() => undo());
      return;
    }
    case "absent": {
      // Lo que no se ofrece no está ni a la vista ni en el «⋯» de la fila (la ficha entera trae además el de la cabecera)
      const section = within(screen.getByRole("region", { name: whereOf(row) === "deudas" ? "Deudas" : "Bonos" }));
      const trigger = section.queryByRole("button", { name: /^Más acciones/ });
      if (trigger) {
        await user.click(trigger);
        const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
        expect(items).not.toContain(a.button);
        await user.keyboard("{Escape}");
      }
      expect(section.queryByRole("button", { name: a.button })).not.toBeInTheDocument();
      return;
    }
    case "voucherSell": {
      // Desde «Vender bono» de la sección de bonos: la venta se abre con este cliente y en «Bonos»
      await user.click(within(screen.getByRole("region", { name: "Bonos" })).getByRole("button", { name: "Vender bono" }));
      const dialog = await screen.findByRole("dialog");
      await user.click(await within(dialog).findByRole("radio", { name: /Bono 10/ }));
      if (a.pay) {
        await user.click(await within(dialog).findByRole("radio", { name: METHOD_LABEL[a.pay.method] }));
        if (a.pay.receiver) await user.click(await within(dialog).findByRole("radio", { name: RECEIVER_LABEL[a.pay.receiver] }));
      } else {
        await user.click(within(dialog).getByRole("radio", { name: /Cobrar más tarde/ }));
        await user.click(within(dialog).getByRole("button", { name: "Vender sin cobrar" }));
      }
      return;
    }
    default:
      throw new Error(`«${row.name}» no se hace en la ficha`);
  }
}

/** Espera lo que tiene que salir y que nada más llegue después: ni otra escritura, ni otra recarga, ni otro aviso. */
async function expectOutcome(
  tracked: Awaited<ReturnType<typeof open>>,
  want: { calls: unknown[]; refresh: (readonly unknown[])[]; toasts: unknown[] },
) {
  await waitFor(() => expect(sentCalls()).toEqual(want.calls));
  await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(want.refresh)));
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  expect(sentCalls()).toEqual(want.calls);
  expect(keys(tracked.refreshed())).toEqual(keys(want.refresh));
  expect(toastCalls()).toEqual(want.toasts);
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.resetAllMocks();
});

// ── Las filas ───────────────────────────────────────────────────────────────

/**
 * Una fila, hecha con los botones de A y comparada con lo que dice: en las
 * secciones sueltas o, con `whole`, en la ficha entera. Desde la ficha, vender
 * un bono recarga además lo que recarga ella al vender (`AFTER_SALE_IN_FICHA`).
 */
async function runRow(row: MoneyRow, whole: boolean) {
  serve(row.context);
  if (row.rejects) {
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValue(new ApiError(row.rejects.message, 409, row.rejects.code));
  }
  const tracked = whole ? await openWhole(row) : await open(whereOf(row));
  await tracked.waitForData();
  tracked.clear();
  const user = userEvent.setup();

  await perform(user, row);

  const want = inA(row);
  await expectOutcome(
    tracked,
    whole && isVoucherSale(row) ? { ...want, refresh: [...want.refresh, ...AFTER_SALE_IN_FICHA] } : want,
  );

  // Un 409 no deja ventana ni confirmación abierta: se recarga y se avisa
  if (row.rejects) {
    await waitFor(() => expect(screen.queryAllByRole("dialog")).toHaveLength(0));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  }

  // El aviso de un cobro dice lo que se ha cobrado y, si el «Deshacer» falla, lleva a la ficha donde se hace a mano
  if (want.toasts.some(([kind]) => kind === "undo")) {
    const customer = whereOf(row) === "deudas" ? DEBTS_CUSTOMER : VOUCHERS_CUSTOMER;
    expect(NOTICE[keyOf(row)], `falta el texto del aviso de «${keyOf(row)}»`).toBeDefined();
    expect(vi.mocked(toast.undo).mock.calls.at(-1)![0]).toMatchObject({
      message: NOTICE[keyOf(row)],
      href: `/mi-club/clientes/${customer}`,
      hrefLabel: "Abrir la ficha del cliente",
      place: "la ficha del cliente",
    });
  }
}

describe("Dorados del dinero de la ficha del cliente: tema A", () => {
  it.each(FICHA.map((row) => [keyOf(row), row] as const))("%s", (_name, row) => runRow(row, false));
});

/**
 * Lo que recarga la ficha entera tras una venta, además de lo de la venta
 * (`refreshDebtMoney`): las deudas, todas las cajas y las cuentas abiertas.
 * Vender «a deber» en «Productos» le apunta una deuda al cliente, y la ventana
 * es la misma para cualquier pestaña, así que se recarga siempre.
 */
const AFTER_SALE_IN_FICHA = [["club-debts", CLUB_ID], ["club-cash"], ["ledger", CLUB_ID, "open-accounts"], ["cash-closure", CLUB_ID]];

/** Las filas de la ficha entera: las de sus secciones y las tres ventas de un bono, que se hacen desde «Vender bono». */
const WHOLE = [...FICHA, ...ROWS.filter(isVoucherSale)];

describe("Dorados del dinero de la ficha del cliente entera (R2b E8): las mismas filas desde la ficha", () => {
  it("hace todas las filas de «Deudas» y «Bonos»: las de las secciones y las tres ventas de bono", () => {
    expect(WHOLE.map(keyOf).sort()).toEqual(
      ROWS.filter((row) => row.group === "Deudas" || row.group === "Bonos").map(keyOf).sort(),
    );
  });

  it.each(WHOLE.map((row) => [keyOf(row), row] as const))("%s", (_name, row) => runRow(row, true));
});

describe("Dorados del dinero de la ficha del cliente: lo que no se hace aquí y lo que cambia", () => {
  it("lo único que de los grupos «Deudas» y «Bonos» no se hace en sus secciones es vender un bono (es de la venta: se hace en la ficha entera, más abajo)", () => {
    const skipped = ROWS.filter((row) => (row.group === "Deudas" || row.group === "Bonos") && !FICHA.includes(row)).map(keyOf);
    expect(skipped).toEqual([
      "Bonos · vender cobrado en efectivo",
      "Bonos · vender por Bizum a un socio",
      "Bonos · vender «más tarde»",
    ]);
  });

  it("cada fila se hace con un botón que A conoce: ninguna se queda sin hacer", () => {
    const known = [
      "debtPay", "debtPayAll", "debtUndoCard", "voucherCollect", "voucherUncollect", "voucherCancel", "payThenUndo", "absent",
    ];
    for (const row of FICHA) expect(known, keyOf(row)).toContain(row.action.kind);
  });

  it("lo que A cambia con respecto a la fila lleva su porqué y existe en la fila", () => {
    for (const [name, override] of Object.entries(OVERRIDES)) {
      const row = FICHA.find((r) => keyOf(r) === name);
      expect(row, name).toBeDefined();
      expect(override.why.length, name).toBeGreaterThan(20);
      expect(override.toasts, name).not.toEqual(row?.a?.toasts ?? row?.hoy?.toasts);
    }
  });

  it("todo aviso con «Deshacer» de las filas tiene su texto fijado", () => {
    const withUndo = FICHA.filter((row) => inA(row).toasts.some(([kind]) => kind === "undo")).map(keyOf);
    expect(withUndo.sort()).toEqual(Object.keys(NOTICE).sort());
  });
});

// ── Permisos ────────────────────────────────────────────────────────────────

const ROLES: ClubStaffRole[] = ["OWNER", "MANAGER", "TOURNAMENTS", "RESULTS", "RECEPTION", "COACH"];
const STATES: MoneyState[] = ["unpaid", "paidToday", "paidYesterday"];
/** Los roles con la caja: el resto no ve ni las deudas ni los bonos de un cliente. */
const WITH_CASH: ClubStaffRole[] = ["OWNER", "MANAGER", "RECEPTION"];
/** Quien no lleva las cuentas (área «accounts»): solo deshace y quita los cobros de hoy. */
const WITHOUT_ACCOUNTS_AREA: ClubStaffRole[] = ["RECEPTION"];

/** Lo que ofrece la sección de deudas, o `null` si no sale. */
function expectedDebtOffers(role: ClubStaffRole, accounts: boolean, state: MoneyState): string[] | null {
  if (!accounts || !WITH_CASH.includes(role)) return null;
  if (state === "unpaid") return ["Cobrar"];
  if (state === "paidToday") return ["Deshacer el cobro"];
  return WITHOUT_ACCOUNTS_AREA.includes(role) ? ["Se cobró otro día"] : ["Deshacer el cobro"];
}

/** Lo que ofrece la sección de bonos, o `null` si no sale (los bonos no dependen de Cuentas). */
function expectedVoucherOffers(role: ClubStaffRole, state: MoneyState): string[] | null {
  if (!WITH_CASH.includes(role)) return null;
  if (state === "unpaid") return ["Vender bono", "Cobrar", "Cancelar bono"];
  if (state === "paidToday") return ["Vender bono", "Quitar el cobro", "Cancelar bono"];
  return WITHOUT_ACCOUNTS_AREA.includes(role)
    ? ["Vender bono", "Cancelar bono", "Se cobró otro día"]
    : ["Vender bono", "Quitar el cobro", "Cancelar bono"];
}

/** Lo que se ve en la sección: sus botones, lo que hay en el «⋯» (que se cierra después) y el aviso de «se cobró otro día». */
async function visibleOffers(user: User, section: HTMLElement): Promise<string[]> {
  const offers: string[] = [];
  const buttons = within(section).queryAllByRole("button");
  const trigger = buttons.find((b) => /^Más acciones/.test(b.getAttribute("aria-label") ?? ""));
  for (const b of buttons) {
    if (b === trigger) continue;
    const name = b.getAttribute("aria-label") ?? b.textContent ?? "";
    offers.push(/^Cobrar/.test(name) ? "Cobrar" : name);
  }
  if (trigger) {
    await user.click(trigger);
    for (const item of await screen.findAllByRole("menuitem")) offers.push(item.textContent ?? "");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem")).not.toBeInTheDocument());
  }
  if (within(section).queryByText(/Se cobró otro día/)) offers.push("Se cobró otro día");
  return offers;
}

const label = (role: ClubStaffRole, accounts: boolean, state: MoneyState) =>
  `${role} · ${accounts ? "con" : "sin"} Cuentas · ${state}`;

describe("Dorados de permisos de la ficha del cliente: tema A", () => {
  const cases = ROLES.flatMap((role) =>
    [true, false].flatMap((accounts) => STATES.map((state) => [label(role, accounts, state), role, accounts, state] as const)),
  );

  describe("deudas", () => {
    it.each(cases)("%s", async (_name, role, accounts, state) => {
      const context: MoneyContext = { role, accounts, state, closure: "open" };
      serve(context);
      // Una sola deuda abierta: con varias sale también «Cobrar todo», que no es de los permisos
      if (state === "unpaid") debts.list.mockResolvedValue([{ ...CUSTOMER_DEBTS[0], openCents: 600, debts: [CUSTOMER_DEBTS[0].debts[0]] }]);
      await open("deudas");
      const want = expectedDebtOffers(role, accounts, state);
      if (want === null) {
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(screen.queryByRole("region", { name: "Deudas" })).not.toBeInTheDocument();
        // Sin el módulo o sin la caja ni se piden
        expect(debts.list).not.toHaveBeenCalled();
      } else {
        await screen.findByText("Bolas");
        const section = screen.getByRole("region", { name: "Deudas" });
        expect(await visibleOffers(userEvent.setup(), section)).toEqual(want);
      }
      expect(sentCalls()).toEqual([]);
    });
  });

  describe("bonos", () => {
    it.each(cases)("%s", async (_name, role, accounts, state) => {
      const context: MoneyContext = { role, accounts, state, closure: "open" };
      serve(context);
      await open("bonos");
      const want = expectedVoucherOffers(role, state);
      if (want === null) {
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(screen.queryByRole("region", { name: "Bonos" })).not.toBeInTheDocument();
        expect(vouchers.customer.list).not.toHaveBeenCalled();
      } else {
        await screen.findByText("Bono 10");
        const section = screen.getByRole("region", { name: "Bonos" });
        expect(await visibleOffers(userEvent.setup(), section)).toEqual(want);
      }
      expect(sentCalls()).toEqual([]);
    });
  });
});
