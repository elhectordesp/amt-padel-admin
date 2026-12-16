/**
 * Dorados de la venta, columna A (R2b E3): las filas de `club-money-rows.ts`
 * que son de la ventana de venta y de la lista de ventas (grupo «Ventas» y la
 * venta de un bono del grupo «Bonos») se hacen con los botones de A —la
 * ventana «Vender» con sus pestañas y las filas de la lista— y se compara lo
 * que sale hacia el back, lo que se recarga y lo que dice el aviso con
 * `hoy` más lo que cambia `a`.
 *
 * Quedan fuera las filas de bonos que son de la ficha del cliente (cobrar,
 * quitar el cobro, cancelar: E6) y las de deudas, caja y cierre (E6, E7).
 * «Deshacer» el cobro de un bono vendido no existe: un bono vendido se cancela
 * con su confirmación (§9 del contrato), así que no hay fila de eso aquí.
 *
 * Los servicios están simulados: se mira la llamada, no la red. Hoy es el
 * 28/10/2026 a las 11:00 de Madrid (solo el reloj; los temporizadores son los
 * de verdad, para React Query y los `findBy`).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/mi-club/reservas/calendario",
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const vouchers = vi.hoisted(() => ({ types: { list: vi.fn() }, customer: { sell: vi.fn() } }));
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
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));

import { SaleDialog } from "@/components/admin/sale/sale-dialog";
import { SaleRows } from "@/components/admin/sale/sale-list";
import { ApiError } from "@/lib/api";
import type { ClubCustomer } from "@/lib/services/club-customers";
import {
  CLUB_ID, NOW, PARTNERS, PRODUCTS, ROWS, SALE_CUSTOMERS, VOUCHER_TYPES, paidVoucherOf, saleOf,
  type MoneyContext, type MoneyRow, type Receiver, type ToastA,
} from "./club-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "vouchers.sell": vouchers.customer.sell,
  "shop.sell":     shop.sales.sell,
  "shop.pay":      shop.sales.pay,
  "shop.cancel":   shop.sales.cancel,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;
/** A qué móvil llegó un Bizum, como lo dice A. */
const RECEIVER_LABEL: Record<Receiver, string> = { Marta: "Marta", Club: "Móvil del club" };
/** El cliente de la ficha de la que se vende el bono (el de las filas de bonos: `cc1`). */
const CUSTOMER = {
  id: "cc1", name: "Carlos", phone: null, email: null, archivedAt: null, hasAccount: true, isMember: false, isMinor: false,
} as ClubCustomer;

type User = ReturnType<typeof userEvent.setup>;
type ToastKind = "success" | "error" | "info" | "warning" | "undo";

/** Todas las llamadas de una lista de simulaciones, en el orden en que se hicieron. */
function inOrder<T>(entries: [string, ReturnType<typeof vi.fn>][], map: (name: string, args: unknown[]) => T): T[] {
  return entries
    .flatMap(([name, fn]) => fn.mock.calls.map((args, i) => ({ at: fn.mock.invocationCallOrder[i], item: map(name, args) })))
    .sort((a, b) => a.at - b.at)
    .map((c) => c.item);
}

const sentCalls = () => inOrder(Object.entries(WRITES), (name, args) => [name, ...args]);
const toastCalls = (): [ToastKind, string | null][] =>
  inOrder(
    [
      ["success", vi.mocked(toast.success)], ["error", vi.mocked(toast.error)],
      ["info", vi.mocked(toast.info)], ["warning", vi.mocked(toast.warning)], ["undo", vi.mocked(toast.undo)],
    ],
    // `toast.undo` recibe el aviso entero: su texto es de la pantalla, no de lo que se fija aquí
    (kind, args) => [kind as ToastKind, kind === "undo" ? null : (args[0] as string)],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();

/** Lo que espera A de una fila: lo de su columna `a` y, lo que no dice, lo de hoy. */
function inA(row: MoneyRow) {
  return {
    calls:   row.a?.calls ?? row.hoy?.calls ?? [],
    refresh: row.a?.refresh ?? row.hoy?.refresh ?? [],
    toasts:  (row.a?.toasts ?? row.hoy?.toasts ?? []) as ToastA[],
  };
}

const clubOf = (c: MoneyContext) => ({
  id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: c.accounts, treasuryEnabled: false,
});

/**
 * Los datos que da el back para esa entrada. La venta simulada sale siempre
 * PAGADA, también a «Queda a deber» y «Con la reserva»: el aviso con «Deshacer»
 * se decide por lo que se pidió, no por lo que contesta el servicio.
 */
function serve(row: MoneyRow) {
  const c = row.context;
  me.data = {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [c.role] }],
  };
  admin.clubs.findOne.mockResolvedValue(clubOf(c));
  accounts.partners.list.mockResolvedValue(PARTNERS);
  vouchers.types.list.mockResolvedValue(VOUCHER_TYPES);
  vouchers.customer.sell.mockResolvedValue(paidVoucherOf("CASH"));
  shop.products.list.mockResolvedValue(PRODUCTS);
  shop.sales.sell.mockResolvedValue({ sale: saleOf("paidToday", { id: "s1" }), stockAfter: 47 });
  shop.sales.pay.mockResolvedValue(saleOf("paidToday"));
  shop.sales.cancel.mockResolvedValue(saleOf(c.state, { cancelledAt: NOW }));
  customers.list.mockResolvedValue({ items: SALE_CUSTOMERS, total: SALE_CUSTOMERS.length, page: 1, pageSize: 6 });
  if (row.rejects) {
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValue(new ApiError(row.rejects.message, 409, row.rejects.code));
  }
}

/** La pantalla pintada ahora: su cliente de consultas, para saber qué se recarga. */
async function open(row: MoneyRow) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", CLUB_ID], clubOf(row.context));
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const inBooking = row.action.kind === "saleSell" ? row.action.inBooking : undefined;
  const ui =
    row.screen === "venta"
      ? <SaleDialog
          open clubId={CLUB_ID} bookingId={inBooking ? "b1" : undefined} bookingHasCustomer={inBooking?.hasCustomer} onClose={vi.fn()}
        />
    : row.screen === "ficha-bonos" ? <SaleDialog open clubId={CLUB_ID} defaultTab="vouchers" defaultCustomer={CUSTOMER} onClose={vi.fn()} />
    : <SaleRows clubId={CLUB_ID} sales={[saleOf(row.context.state)]} canWrite onChanged={vi.fn()} />;
  await act(async () => {
    render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  });
  // Lista cuando se ve lo que la fila va a tocar
  if (row.screen === "venta") await screen.findByRole("button", { name: /Bolas/ });
  else if (row.screen === "ficha-bonos") await screen.findByRole("radio", { name: /Bono 10/ });
  else await screen.findByText(/Bolas/);
  invalidate.mockClear();
  return { refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey) };
}

// ── Los botones de A ────────────────────────────────────────────────────────

/** Un toque al método y, si es un Bizum con su móvil, otro al móvil. */
async function pickMethod(user: User, where: HTMLElement, method: keyof typeof METHOD_LABEL, receiver?: Receiver) {
  await user.click(await within(where).findByRole("radio", { name: METHOD_LABEL[method] }));
  if (receiver) await user.click(await within(where).findByRole("radio", { name: RECEIVER_LABEL[receiver] }));
}

/** La persona de la venta: un cliente del club por su nombre, o un nombre sin ficha. */
async function pickWho(user: User, who: { customer: string } | { label: string }) {
  const box = screen.getByRole("combobox", { name: /^Cliente/ });
  if ("customer" in who) {
    await user.type(box, who.customer);
    // «Dar de alta a "X"» sale desde el primer momento: la persona es la fila que empieza por su nombre
    await user.click(await screen.findByRole("option", { name: new RegExp(`^${who.customer}`) }));
  } else {
    await user.type(box, who.label);
    await user.click(await screen.findByRole("option", { name: `Usar "${who.label}" sin ficha` }));
  }
}

/** Hace la acción como la haría el club en A, en la pantalla de la fila. */
async function perform(user: User, row: MoneyRow) {
  const a = row.action;
  switch (a.kind) {
    case "saleSell": {
      await user.click(screen.getByRole("button", { name: /Bolas/ }));
      if (a.who) await pickWho(user, a.who);
      const dialog = screen.getByRole("dialog");
      if (a.way === "PENDING") {
        await user.click(within(dialog).getByRole("radio", { name: /Con la reserva/ }));
        await user.click(within(dialog).getByRole("button", { name: "Vender sin cobrar" }));
      } else if (a.way === "DEBT") {
        await user.click(within(dialog).getByRole("radio", { name: "Queda a deber" }));
        await user.click(within(dialog).getByRole("button", { name: /^Apuntar deuda de/ }));
      } else {
        // Un toque al método cobra
        await pickMethod(user, dialog, a.way, a.receiver);
      }
      return;
    }
    case "voucherSell": {
      await user.click(await screen.findByRole("radio", { name: /Bono 10/ }));
      const dialog = screen.getByRole("dialog");
      if (a.pay) await pickMethod(user, dialog, a.pay.method, a.pay.receiver);
      else {
        await user.click(within(dialog).getByRole("radio", { name: /Cobrar más tarde/ }));
        await user.click(within(dialog).getByRole("button", { name: "Vender sin cobrar" }));
      }
      return;
    }
    case "saleCollect": {
      await user.click(screen.getByRole("button", { name: /^Cobrar 1 × Bolas/ }));
      const dialog = await screen.findByRole("dialog", { name: "Cobrar la venta" });
      await pickMethod(user, dialog, a.method);
      return;
    }
    case "saleCancel": {
      await user.click(screen.getByRole("button", { name: /^Anular 1 × Bolas/ }));
      const dialog = await screen.findByRole("alertdialog", { name: "¿Anular la venta?" });
      if (a.reason) await user.type(within(dialog).getByLabelText("Motivo de la anulación"), a.reason);
      await user.click(within(dialog).getByRole("button", { name: "Anular venta" }));
      return;
    }
    default:
      throw new Error(`«${row.name}» no es de la venta: ${a.kind}`);
  }
}

/** El «Deshacer» del aviso del cobro: el único `toast.undo`. */
async function toastUndo(): Promise<() => Promise<unknown>> {
  await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
  return vi.mocked(toast.undo).mock.calls[0][0].onUndo;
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

/** Las filas que son de esta pantalla: las ventas y la venta de un bono (el resto de los bonos, de la ficha: E6). */
const mine = ROWS.filter((row) => row.group === "Ventas" || (row.group === "Bonos" && row.action.kind === "voucherSell"));
const undoRows = mine.filter((row) => row.action.kind === "payThenUndo");
const plainRows = mine.filter((row) => row.action.kind !== "payThenUndo");

describe("Dorados de la venta: tema A", () => {
  it("cubre todas las filas de ventas y las tres ventas de bono de los dorados", () => {
    expect(mine.map((row) => `${row.group} · ${row.name}`)).toEqual([
      "Bonos · vender cobrado en efectivo",
      "Bonos · vender por Bizum a un socio",
      "Bonos · vender «más tarde»",
      "Ventas · producto en efectivo, sin persona",
      "Ventas · con cliente",
      "Ventas · con texto libre",
      "Ventas · a deber con cliente",
      "Ventas · en una reserva, «con la reserva»",
      "Ventas · a deber en una reserva sin elegir a nadie",
      "Ventas · cobrar una pendiente",
      "Ventas · anular una cobrada con motivo",
      "Ventas · «Deshacer» (motivo fijo)",
      "Ventas · 409 ACCOUNTS_SALE_LOCKED al anular",
    ]);
  });

  it.each(plainRows.map((row) => [`${row.group} · ${row.name}`, row] as const))("%s", async (_name, row) => {
    serve(row);
    const tracked = await open(row);
    const user = userEvent.setup();

    await perform(user, row);

    await expectOutcome(tracked, inA(row));
  });

  it.each(undoRows.map((row) => [`${row.group} · ${row.name}`, row] as const))("%s", async (_name, row) => {
    serve(row);
    const tracked = await open(row);
    const user = userEvent.setup();

    // Cobrar con un toque y, desde el aviso, «Deshacer»: la venta se anula con el motivo fijo
    await perform(user, { ...row, action: { kind: "saleSell", way: "CASH" } });
    const undo = await toastUndo();
    await act(() => undo() as Promise<void>);

    await expectOutcome(tracked, inA(row));
  });

  it("todas las diferencias de A llevan su porqué", () => {
    for (const row of mine) if (row.a) expect(row.a.why.length, row.name).toBeGreaterThan(20);
  });
});
