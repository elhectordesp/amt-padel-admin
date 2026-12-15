/**
 * Dorados del dinero de las reservas, columna del tema actual (R2a, E1): cada
 * fila de `booking-money-rows.ts` se hace con los botones de hoy (la ficha con
 * su hoja de partes, la Caja y el alta) y se compara lo que sale hacia el back,
 * lo que se recarga y lo que dice el aviso. Así, mover la lógica a los hooks
 * comunes no puede cambiar nada sin que falle una fila.
 *
 * Los servicios están simulados: se mira la llamada, no la red. Hoy es el
 * 28/10/2026 a las 11:00 de Madrid (solo el reloj; los temporizadores son los
 * de verdad, para React Query y los `findBy`).
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/admin/header", () => ({
  Header: ({ title }: { title: string }) => <div data-testid="header">{title}</div>,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/mi-club/reservas/bookings/b1",
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({
  clubs: { findOne: vi.fn() },
  courts: { list: vi.fn() },
  players: { search: vi.fn() },
  registrations: { updatePayment: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({
  bookings: { detail: vi.fn(), markPaid: vi.fn(), create: vi.fn() },
  courtDurations: { list: vi.fn() },
  availability: vi.fn(),
}));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const parts = vi.hoisted(() => ({
  view: vi.fn(), split: vi.fn(), removeAll: vi.fn(), update: vi.fn(), pay: vi.fn(),
  invite: vi.fn(), debt: vi.fn(), undo: vi.fn(), refund: vi.fn(),
}));
vi.mock("@/lib/services/booking-parts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-parts")>()),
  bookingPartsService: parts,
}));
const vouchers = vi.hoisted(() => ({ booking: { usable: vi.fn(), use: vi.fn(), remove: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
const series = vi.hoisted(() => ({ preview: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/booking-series", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-series")>()),
  bookingSeriesService: series,
}));
const cash = vi.hoisted(() => ({ debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cash,
}));
const shop = vi.hoisted(() => ({ sales: { list: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));

import BookingDetailPage from "../../../app/(admin)/mi-club/reservas/bookings/[id]/page";
import { BookingCreateDialog } from "@/components/admin/booking-create-dialog";
import { CajaDebts } from "@/components/admin/caja-debts";
import { ApiError } from "@/lib/api";
import {
  BOOKING_ID, CAJA_DEBTS, CLUB_ID, CONFLICT_ROWS, CUSTOMERS, NOW, PARTNERS, PART_PERMISSION_ROWS, PERMISSION_ROWS, ROWS,
  SERIES_PREVIEW, SLOT, USABLE_VOUCHERS, bookingFor, partsViewFor,
  type GoldenAction, type GoldenContext, type GoldenRow, type PartOffer, type PaymentOffer, type Receiver,
} from "./booking-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "bookings.markPaid":           svc.bookings.markPaid,
  "bookings.create":             svc.bookings.create,
  "parts.split":                 parts.split,
  "parts.removeAll":             parts.removeAll,
  "parts.update":                parts.update,
  "parts.pay":                   parts.pay,
  "parts.invite":                parts.invite,
  "parts.debt":                  parts.debt,
  "parts.undo":                  parts.undo,
  "parts.refund":                parts.refund,
  "vouchers.use":                vouchers.booking.use,
  "vouchers.remove":             vouchers.booking.remove,
  "series.preview":              series.preview,
  "series.create":               series.create,
  "registrations.updatePayment": admin.registrations.updatePayment,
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
    [["success", vi.mocked(toast.success)], ["error", vi.mocked(toast.error)], ["info", vi.mocked(toast.info)]],
    (kind, args) => [kind, args[0]],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();

function asRole(role: GoldenContext["role"]) {
  return {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [role] }],
  };
}

/** Los datos que da el back para esa entrada. */
function serve(c: GoldenContext) {
  me.data = asRole(c.role);
  admin.clubs.findOne.mockResolvedValue({
    id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: c.accounts, treasuryEnabled: false,
  });
  svc.bookings.detail.mockResolvedValue(bookingFor(c));
  svc.bookings.markPaid.mockResolvedValue(bookingFor(c));
  svc.bookings.create.mockResolvedValue({ id: "b9" });
  for (const fn of [parts.view, parts.split, parts.removeAll, parts.update, parts.pay, parts.invite, parts.debt, parts.undo, parts.refund]) {
    fn.mockResolvedValue(partsViewFor(c));
  }
  vouchers.booking.usable.mockResolvedValue(USABLE_VOUCHERS);
  vouchers.booking.use.mockResolvedValue({ id: BOOKING_ID });
  vouchers.booking.remove.mockResolvedValue({ id: BOOKING_ID });
  accounts.partners.list.mockResolvedValue(PARTNERS);
  customers.list.mockResolvedValue({ items: CUSTOMERS, total: CUSTOMERS.length, page: 1, pageSize: 6 });
  series.preview.mockResolvedValue(SERIES_PREVIEW);
  series.create.mockResolvedValue({ series: { id: "s1" }, occurrences: SERIES_PREVIEW.occurrences });
  cash.debts.mockResolvedValue(CAJA_DEBTS);
  shop.sales.list.mockResolvedValue([]);
  admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true, type: "DOUBLES" }]);
  admin.registrations.updatePayment.mockResolvedValue({});
  svc.courtDurations.list.mockResolvedValue([{ id: "d", courtId: "p1", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue([{
    courtId: "p1", courtName: "Pista 1", courtType: "DOUBLES", isIndoor: false, startsAt: SLOT, endsAt: SLOT,
    startsAtLocal: "18:00", durationMinutes: 90, priceCents: 2000, basePriceCents: 2000,
    priceBreakdown: { slot: 2000, extras: [] },
  }]);
}

/** La pantalla pintada ahora: su cliente de consultas y cómo olvidar lo recargado hasta aquí. */
let opened: { qc: QueryClient; clear: () => void } | null = null;

/** Pinta la pantalla de la fila y espera a que esté lista; devuelve lo que se recarga desde ese momento. */
async function open(screenName: GoldenRow["screen"]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const setData = vi.spyOn(qc, "setQueryData");
  const ui =
    screenName === "ficha" ? <BookingDetailPage params={Promise.resolve({ id: BOOKING_ID })} />
    : screenName === "caja" ? <CajaDebts clubId={CLUB_ID} timeZone="Europe/Madrid" />
    : <BookingCreateDialog open onClose={vi.fn()} clubId={CLUB_ID} timeZone="Europe/Madrid" initial={{ courtId: "p1", date: "2026-11-02", startsAt: SLOT }} />;
  // `use(params)` de la ficha suspende hasta que se resuelve la promesa: dentro de act
  await act(async () => {
    render(
      <QueryClientProvider client={qc}>
        <Suspense fallback={null}>{ui}</Suspense>
      </QueryClientProvider>,
    );
  });
  if (screenName === "ficha") await screen.findByRole("heading", { name: "Resumen" });
  else if (screenName === "caja") await screen.findByText("Carlos");
  else await screen.findByDisplayValue("18:00");
  invalidate.mockClear();
  setData.mockClear();
  opened = { qc, clear: () => (invalidate.mockClear(), setData.mockClear()) };
  return {
    refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    stored: () => setData.mock.calls.map(([key]) => key as readonly unknown[]),
  };
}

// ── Los botones de hoy ──────────────────────────────────────────────────────

const click = (el: HTMLElement) => fireEvent.click(el);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

/** La sección «Cobro» de la ficha: la hoja de partes. */
const sheet = async () => (await screen.findByRole("heading", { name: "Cobro" })).parentElement as HTMLElement;
const partRow = (n: number) => screen.findByRole("listitem", { name: `Parte ${n}` });

async function pickReceiver(receiver: Receiver | undefined, where: HTMLElement) {
  if (receiver) click(within(where).getByRole("button", { name: receiver }));
}

/** La ventana de un cobro (`CollectModal`): método, a qué móvil, importe y «Cobrar». */
async function fillCollectModal(title: string, method: keyof typeof METHOD_LABEL, euros?: string, receiver?: Receiver) {
  const dialog = await screen.findByRole("dialog", { name: title });
  click(within(dialog).getByRole("button", { name: METHOD_LABEL[method] }));
  await pickReceiver(receiver, dialog);
  if (euros !== undefined) type(within(dialog).getByLabelText("Importe cobrado"), euros);
  click(within(dialog).getByRole("button", { name: "Cobrar" }));
}

async function confirm(title: string, button: string) {
  const dialog = await screen.findByRole("alertdialog", { name: title });
  click(within(dialog).getByRole("button", { name: button }));
}

/**
 * Otro aparato cambia la reserva y sus partes mientras la confirmación sigue
 * abierta: la pantalla se refresca con lo nuevo y lo que se recarga hasta aquí
 * no cuenta (es de la prueba, no del club).
 */
async function changeOutside(c: GoldenContext) {
  svc.bookings.detail.mockResolvedValue(bookingFor(c));
  parts.view.mockResolvedValue(partsViewFor(c));
  await act(async () => {
    await opened!.qc.invalidateQueries({ queryKey: ["bookings", "detail", BOOKING_ID] });
    await opened!.qc.invalidateQueries({ queryKey: ["booking-parts", CLUB_ID, BOOKING_ID] });
  });
  opened!.clear();
}

async function pickCustomer(name: string, where: HTMLElement = document.body) {
  type(within(where).getByLabelText("Buscar cliente"), name);
  click(await within(where).findByRole("button", { name: new RegExp(name) }));
}

/** Hace la acción como la haría el club hoy, en la pantalla de la fila. */
async function perform(row: GoldenRow) {
  const a: GoldenAction = row.action;
  const c = row.context;
  switch (a.kind) {
    case "collect":
      if (row.screen === "caja") {
        click(screen.getByRole("button", { name: "Cobrar" }));
        return fillCollectModal("Cobrar", a.method, undefined, a.receiver);
      }
      if (!c.accounts) {
        click(screen.getByRole("button", { name: "Cobrar" }));
        return fillCollectModal("Cobrar reserva", a.method);
      }
      // Con Cuentas: la pestaña «Cobrar todo» de la hoja y un toque al método
      click(await within(await sheet()).findByRole("tab", { name: "Cobrar todo" }));
      click(within(await sheet()).getByRole("button", { name: METHOD_LABEL[a.method] }));
      if (a.method === "BIZUM") await pickReceiver(a.receiver, await screen.findByRole("dialog", { name: "Bizum" }));
      return;
    case "collectAmount":
      if (c.accounts) {
        click(await within(await sheet()).findByRole("button", { name: "Cobrar otro importe…" }));
      } else {
        click(screen.getByRole("button", { name: "Cobrar" }));
      }
      return fillCollectModal("Cobrar reserva", a.method, a.euros, a.receiver);
    case "undo":
      click(screen.getByRole("button", { name: "Deshacer el cobro" }));
      await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
      if (a.changedTo) await changeOutside(a.changedTo);
      return confirm("¿Deshacer el cobro de la reserva?", "Deshacer el cobro");
    case "voucherUse": {
      click(screen.getByRole("button", { name: "Pagar con bono" }));
      const dialog = await screen.findByRole("dialog", { name: "Pagar con bono" });
      click(await within(dialog).findByLabelText(new RegExp(a.voucher)));
      click(within(dialog).getByRole("button", { name: /Pagar con bono/ }));
      return;
    }
    case "voucherRemove":
      click(screen.getByRole("button", { name: "Quitar el bono" }));
      return confirm("¿Quitar el bono de la reserva?", "Quitar el bono");
    case "split": {
      const s = await sheet();
      if (c.parts === "none") {
        click(await within(s).findByRole("tab", { name: "Por jugadores" }));
        type(within(s).getByLabelText("Número de partes"), String(a.count));
        click(within(s).getByRole("button", { name: "Repartir por jugadores" }));
      } else {
        await partRow(1);
        type(within(s).getByLabelText("Número de partes"), String(a.count));
        click(within(s).getByRole("button", { name: "Cambiar el reparto" }));
      }
      return;
    }
    case "partPay": {
      const r = await partRow(a.part);
      click(within(r).getByRole("button", { name: METHOD_LABEL[a.method] }));
      if (a.method === "BIZUM") await pickReceiver(a.receiver, await screen.findByRole("dialog", { name: "Bizum" }));
      return;
    }
    case "partsPayAll":
      await partRow(1);
      click(screen.getByRole("button", { name: a.method === "CASH" ? "Todos efectivo" : "Todos tarjeta" }));
      return;
    case "partDebt": {
      click(within(await partRow(a.part)).getByRole("button", { name: "Debe" }));
      if (!a.personName && !a.customer) return;
      const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });
      if (a.personName) type(within(dialog).getByLabelText("Nombre de quien debe"), a.personName);
      if (a.customer) await pickCustomer(a.customer, dialog);
      click(within(dialog).getByRole("button", { name: "Apuntar la deuda" }));
      return;
    }
    case "partInvite": {
      click(within(await partRow(a.part)).getByRole("button", { name: "Invitado" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Invitar esta parte" });
      type(within(dialog).getByLabelText("Motivo de la invitación"), a.reason);
      click(within(dialog).getByRole("button", { name: "Marcar como invitada" }));
      return;
    }
    case "partUndo":
      click(within(await partRow(a.part)).getByRole("button", { name: "Deshacer" }));
      await screen.findByRole("alertdialog", { name: "¿Deshacer esta parte?" });
      if (a.changedTo) await changeOutside(a.changedTo);
      return confirm("¿Deshacer esta parte?", "Sí, deshacer");
    case "partRefund": {
      click(within(await partRow(a.part)).getByRole("button", { name: "Devolver" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Devolver dinero de esta parte" });
      type(within(dialog).getByLabelText("Importe a devolver"), a.euros);
      type(within(dialog).getByLabelText("Motivo de la devolución"), a.reason);
      click(within(dialog).getByRole("button", { name: "Devolver" }));
      return;
    }
    case "partPrice": {
      const r = await partRow(a.part);
      const select = within(r).getByLabelText(`Precio de la parte ${a.part}`);
      if (a.price === "member") {
        type(select, "member");
        return;
      }
      type(select, "custom");
      type(within(r).getByLabelText("Importe del otro precio"), a.price.euros);
      type(within(r).getByLabelText("Motivo del otro precio"), a.price.reason);
      click(within(r).getByRole("button", { name: "Aplicar" }));
      return;
    }
    case "partsWhole":
      await partRow(1);
      click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
      return confirm("¿Volver a cobrar la reserva entera?", "Sí, cobrar entera");
    case "create":
      if (a.customer) await pickCustomer(a.customer);
      if (a.open) {
        click(screen.getByRole("radio", { name: /Abierta/ }));
        type(screen.getByLabelText(/Nivel mín/), a.open.minLspa);
      }
      if (a.payNow) {
        click(screen.getByRole("checkbox", { name: /Cobrada ahora/ }));
        type(screen.getByLabelText("Cómo se ha cobrado"), a.payNow.method);
        if (a.payNow.euros) type(screen.getByLabelText("Importe cobrado"), a.payNow.euros);
      }
      click(screen.getByRole("button", { name: "Crear reserva" }));
      return;
    case "series":
      await pickCustomer(a.customer);
      click(screen.getByRole("checkbox", { name: "Repetir cada semana" }));
      click(screen.getByRole("button", { name: "Ver fechas" }));
      if (a.create) click(await screen.findByRole("button", { name: "Crear 1 reserva" }));
      return;
  }
}

/** Lo que la ficha ofrece para cobrar, tal y como se ve. */
function visibleOffers(): PaymentOffer[] {
  const offers: PaymentOffer[] = [];
  if (screen.queryByRole("heading", { name: "Cobro" })) offers.push("sheet");
  if (screen.queryByRole("button", { name: "Cobrar" })) offers.push("collect");
  if (screen.queryByRole("button", { name: "Pagar con bono" })) offers.push("voucher");
  if (screen.queryByRole("button", { name: "Quitar el bono" })) offers.push("removeVoucher");
  if (screen.queryByRole("button", { name: "Deshacer el cobro" })) offers.push("undo");
  if (screen.queryByText("Se cobró otro día: deshacer el cobro es del propietario o el gestor.")) offers.push("undoLocked");
  return offers;
}

const label = (c: GoldenContext) =>
  `${c.role} · ${c.accounts ? "con" : "sin"} Cuentas · ${c.booking}${c.parts === "none" ? "" : ` · partes ${c.parts}`}`;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Dorados del dinero de las reservas: tema actual", () => {
  it.each(ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    serve(row.context);
    const tracked = await open(row.screen);
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.info).mockClear();

    await perform(row);

    await waitFor(() => expect(sentCalls()).toEqual(row.calls));
    await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(row.refresh)));
    // Nada más llega después: ni otra escritura, ni otra recarga, ni otro aviso
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(sentCalls()).toEqual(row.calls);
    expect(keys(tracked.refreshed())).toEqual(keys(row.refresh));
    expect(keys(tracked.stored())).toEqual(keys(row.stored ?? []));
    expect(toastCalls()).toEqual(row.toasts);
  });
});

describe("Dorados de la guarda de cobro, el 409: tema actual", () => {
  it.each(CONFLICT_ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    serve(row.context);
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValue(
      new ApiError(row.rejects.message, 409, row.rejects.code),
    );
    const tracked = await open(row.screen);
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.info).mockClear();

    await perform(row);

    await waitFor(() => expect(sentCalls()).toEqual(row.calls));
    await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(row.refresh)));
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(sentCalls()).toEqual(row.calls);
    expect(keys(tracked.refreshed())).toEqual(keys(row.refresh));
    expect(tracked.stored()).toEqual([]);
    expect(toastCalls()).toEqual(row.toasts);
    // Ni la ventana de cobro ni la confirmación se quedan abiertas con lo de antes
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("Dorados de permisos de cobro de la ficha: tema actual", () => {
  it.each(PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("%s", async (_name, row) => {
    serve(row.context);
    await open("ficha");
    expect(visibleOffers()).toEqual(row.offers);
    expect(sentCalls()).toEqual([]);
  });

  it.each(PART_PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("parte cobrada: %s", async (_name, row) => {
    serve(row.context);
    await open("ficha");
    const r = await partRow(1);
    const offers: PartOffer[] = [];
    if (within(r).queryByRole("button", { name: "Devolver" })) offers.push("refund");
    if (within(r).queryByRole("button", { name: "Deshacer" })) offers.push("undo");
    expect(offers).toEqual(row.offers);
  });
});
