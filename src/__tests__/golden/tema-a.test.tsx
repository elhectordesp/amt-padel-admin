/**
 * Dorados del dinero de las reservas, columna del tema A (R2a, E3): las filas de
 * `booking-money-rows.ts` se hacen con los botones de A (la ficha A con su
 * sección «Cobro», la hoja de la reserva del calendario en las filas con
 * `hoja`, y su alta) y se compara lo mismo que en el tema actual, con lo que
 * cambia en A según la columna `a` de cada fila. Las filas de la Caja las hace
 * `caja.test.tsx` (R2b E7). Después, lo que solo tiene A: el Bizum del alta con su móvil y el
 * «Deshacer» del aviso, también cuando otro aparato ha cambiado el cobro; y los
 * permisos de cobro de la ficha, de la hoja y de sus partes, por rol.
 *
 * Los servicios están simulados: se mira la llamada, no la red. Al cobrar, el
 * back devuelve la reserva o las partes cobradas ahora, con SU hora
 * (`BACK_PAID_AT`, que no es la del reloj de la pantalla), como haría: es lo que
 * el «Deshacer» del aviso manda como visto. Hoy es el 28/10/2026 a las 11:00 de
 * Madrid (solo el reloj; los temporizadores son los de verdad, para React Query
 * y los `findBy`).
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/mi-club/reservas/bookings/b1",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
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
  invite: vi.fn(), debt: vi.fn(), undo: vi.fn(), undoPayments: vi.fn(), refund: vi.fn(),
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
const shop = vi.hoisted(() => ({ sales: { list: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));

import BookingDetailAPage from "@/app/(a)/mi-club/reservas/bookings/[id]/page";
import { BookingCreateSheet } from "@/components/admin/reservas-a/booking-create-sheet";
import { BookingSheet } from "@/components/admin/reservas-a/booking-sheet";
import { ApiError } from "@/lib/api";
import type { PayPartsPayload } from "@/lib/services/booking-parts";
import {
  A_CONFLICT_ROWS, A_ROWS, BACK_PAID_AT, BOOKING_ID, CLUB_ID, CONFLICT_ROWS, CUSTOMERS, NOW, PARTNERS, PART_PERMISSION_ROWS,
  PERMISSION_ROWS, ROWS, SERIES_PREVIEW, SLOT, USABLE_VOUCHERS, bookingFor, partsViewFor,
  type GoldenAction, type GoldenContext, type GoldenRow, type PartOffer, type PaymentOffer, type Receiver,
} from "./booking-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "bookings.markPaid":  svc.bookings.markPaid,
  "bookings.create":    svc.bookings.create,
  "parts.split":        parts.split,
  "parts.removeAll":    parts.removeAll,
  "parts.update":       parts.update,
  "parts.pay":          parts.pay,
  "parts.invite":       parts.invite,
  "parts.debt":         parts.debt,
  "parts.undo":         parts.undo,
  "parts.undoPayments": parts.undoPayments,
  "parts.refund":       parts.refund,
  "vouchers.use":       vouchers.booking.use,
  "vouchers.remove":    vouchers.booking.remove,
  "series.preview":     series.preview,
  "series.create":      series.create,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;
/** A qué móvil llegó un Bizum, como lo dice A. */
const RECEIVER_LABEL: Record<Receiver, string> = { Marta: "Marta", Club: "Móvil del club" };
/** La vuelta de la hoja: el calendario de ese día. */
const CALENDAR = "/mi-club/reservas/calendario?fecha=2026-11-02";

type Where = "ficha" | "hoja" | "alta";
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
    // `toast.undo` recibe el aviso entero: se compara su texto
    (kind, args) => [kind, kind === "undo" ? (args[0] as { message: string }).message : args[0]],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();

const clubOf = (c: GoldenContext) => ({
  id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: c.accounts, treasuryEnabled: false,
});

/** Los datos que da el back para esa entrada. */
function serve(c: GoldenContext) {
  me.data = {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [c.role] }],
  };
  admin.clubs.findOne.mockResolvedValue(clubOf(c));
  svc.bookings.detail.mockResolvedValue(bookingFor(c));
  // Cobrar devuelve la reserva cobrada ahora (con Cuentas, el back pone el precio); deshacer, la de la fila
  svc.bookings.markPaid.mockImplementation(async (_id: string, body: { method: string; amountCents?: number; bizumPartnerId?: string | null }) =>
    body.method === "PENDING"
      ? bookingFor(c)
      : {
          ...bookingFor(c), paymentMethod: body.method, paidAt: BACK_PAID_AT, paidAmountCents: body.amountCents ?? 2000,
          bizumPartnerId: body.bizumPartnerId ?? null,
        },
  );
  svc.bookings.create.mockResolvedValue({ id: "b9" });
  for (const fn of [parts.view, parts.split, parts.removeAll, parts.update, parts.invite, parts.debt, parts.undo, parts.undoPayments, parts.refund]) {
    fn.mockResolvedValue(partsViewFor(c));
  }
  // Cobrar partes devuelve la hoja con esas partes cobradas ahora
  parts.pay.mockImplementation(async (_club: string, _booking: string, body: PayPartsPayload) => {
    const view = partsViewFor(c);
    return {
      ...view,
      parts: view.parts.map((p) =>
        body.partIds?.includes(p.id)
          ? { ...p, status: "PAID", paymentMethod: body.method, bizumPartnerId: body.bizumPartnerId ?? null, paidAt: BACK_PAID_AT, paidByName: "Equipo" }
          : p,
      ),
    };
  });
  vouchers.booking.usable.mockResolvedValue(USABLE_VOUCHERS);
  vouchers.booking.use.mockResolvedValue({ id: BOOKING_ID });
  vouchers.booking.remove.mockResolvedValue({ id: BOOKING_ID });
  accounts.partners.list.mockResolvedValue(PARTNERS);
  customers.list.mockResolvedValue({ items: CUSTOMERS, total: CUSTOMERS.length, page: 1, pageSize: 6 });
  series.preview.mockResolvedValue(SERIES_PREVIEW);
  series.create.mockResolvedValue({ series: { id: "s1" }, occurrences: SERIES_PREVIEW.occurrences });
  shop.sales.list.mockResolvedValue([]);
  admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true, type: "DOUBLES" }]);
  svc.courtDurations.list.mockResolvedValue([{ id: "d", courtId: "p1", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue([{
    courtId: "p1", courtName: "Pista 1", courtType: "DOUBLES", isIndoor: false, startsAt: SLOT, endsAt: SLOT,
    startsAtLocal: "18:00", durationMinutes: 90, priceCents: 2000, basePriceCents: 2000,
    priceBreakdown: { slot: 2000, extras: [] },
  }]);
}

/** La pantalla pintada ahora: su cliente de consultas y cómo olvidar lo recargado hasta aquí. */
let opened: { qc: QueryClient; clear: () => void } | null = null;

/** Pinta la pantalla de A y espera a que esté lista; devuelve lo que se recarga desde ese momento. */
async function open(where: Where, c: GoldenContext) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", CLUB_ID], clubOf(c));
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const setData = vi.spyOn(qc, "setQueryData");
  const ui =
    where === "ficha" ? <BookingDetailAPage params={Promise.resolve({ id: BOOKING_ID })} />
    : where === "hoja" ? <BookingSheet clubId={CLUB_ID} booking={bookingFor(c)} timeZone="Europe/Madrid" backHref={CALENDAR} onClose={vi.fn()} />
    : <BookingCreateSheet clubId={CLUB_ID} timeZone="Europe/Madrid" initial={{ courtId: "p1", date: "2026-11-02", startsAt: SLOT }} onClose={vi.fn()} />;
  // `use(params)` de la ficha suspende hasta que se resuelve la promesa: dentro de act
  await act(async () => {
    render(
      <QueryClientProvider client={qc}>
        <Suspense fallback={null}>{ui}</Suspense>
      </QueryClientProvider>,
    );
  });
  if (where === "ficha") await screen.findByRole("heading", { name: "Cobro" });
  else if (where === "hoja") await screen.findByRole("dialog", { name: "Carlos" });
  else await waitFor(() => expect(screen.getByRole("combobox", { name: "Hora de inicio" })).toHaveValue(SLOT));
  invalidate.mockClear();
  setData.mockClear();
  opened = { qc, clear: () => (invalidate.mockClear(), setData.mockClear()) };
  return {
    refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    stored: () => setData.mock.calls.map(([key]) => key as readonly unknown[]),
  };
}

// ── Los botones de A ────────────────────────────────────────────────────────

const partRow = (n: number) => screen.findByRole("listitem", { name: `Parte ${n}` });

/** Un toque al método y, si es un Bizum con su móvil, otro al móvil. */
async function pickMethod(user: User, where: HTMLElement, method: keyof typeof METHOD_LABEL, receiver?: Receiver) {
  await user.click(await within(where).findByRole("radio", { name: METHOD_LABEL[method] }));
  if (receiver) await user.click(await within(where).findByRole("radio", { name: RECEIVER_LABEL[receiver] }));
}

/** Donde se cobra: la hoja entera, o la ficha; con partes, «Cobrar lo que queda». */
async function collectArea(where: Where, c: GoldenContext): Promise<HTMLElement> {
  if (where === "hoja") {
    const hoja = await screen.findByRole("dialog", { name: "Carlos" });
    return c.parts === "none" ? hoja : within(hoja).findByRole("region", { name: "Cobrar lo que queda" });
  }
  return c.parts === "none" ? document.body : screen.findByRole("region", { name: "Cobrar lo que queda" });
}

async function confirm(user: User, title: string, button: string) {
  const dialog = await screen.findByRole("alertdialog", { name: title });
  await user.click(within(dialog).getByRole("button", { name: button }));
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

/** La confirmación de deshacer una parte según cómo estaba: cobrada, a deber o invitada. */
function undoPartDialog(c: GoldenContext): [title: string, button: string] {
  if (c.parts === "debt") return ["¿Quitar la deuda de la parte?", "Quitar la deuda"];
  if (c.parts === "invited") return ["¿Quitar la invitación de la parte?", "Quitar la invitación"];
  return ["¿Deshacer el cobro de la parte?", "Deshacer el cobro"];
}

/** «⋯» de una parte y una de sus acciones. */
async function partMenu(user: User, n: number, item: string) {
  const row = await partRow(n);
  await user.click(within(row).getByRole("button", { name: new RegExp(`^Más acciones de la parte ${n}\\b`) }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

async function replace(user: User, field: HTMLElement, value: string) {
  await user.clear(field);
  await user.type(field, value);
}

/** El selector de persona de A (§4.17): se escribe, sale la lista y se elige a quien empieza por ese nombre. */
async function pickCustomer(user: User, name: string, where: HTMLElement = document.body) {
  await user.type(within(where).getByRole("combobox", { name: /^(Cliente|Quién debe)/ }), name);
  await user.click(await screen.findByRole("option", { name: new RegExp(`^${name}`) }));
}

/** Hace la acción como la haría el club en A, en esa pantalla. */
async function perform(user: User, where: Where, a: GoldenAction, c: GoldenContext) {
  switch (a.kind) {
    case "collect":
      return pickMethod(user, await collectArea(where, c), a.method, a.receiver);
    case "collectAmount":
      // Con el importe cambiado, el método solo elige: cobra «Cobrar 15,00 €»
      await replace(user, await screen.findByRole("textbox", { name: "Importe de Carlos" }), a.euros);
      await pickMethod(user, document.body, a.method, a.receiver);
      await user.click(screen.getByRole("button", { name: `Cobrar ${a.euros},00 €` }));
      return;
    case "undo":
      await user.click(await screen.findByRole("button", { name: "Deshacer el cobro" }));
      await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
      if (a.changedTo) await changeOutside(a.changedTo);
      return confirm(user, "¿Deshacer el cobro de la reserva?", "Deshacer el cobro");
    case "voucherUse":
      // Con un solo bono, «Bono» ya lo elige
      await user.click(await screen.findByRole("radio", { name: "Bono" }));
      await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
      return;
    case "voucherRemove":
      await user.click(await screen.findByRole("button", { name: "Quitar el bono" }));
      return confirm(user, "¿Quitar el bono de la reserva?", "Quitar el bono");
    case "split":
      if (c.parts !== "none") await partRow(1);
      await replace(user, await screen.findByLabelText("Jugadores"), String(a.count));
      await user.click(screen.getByRole("button", { name: c.parts === "none" ? "Repartir por jugadores" : "Cambiar el reparto" }));
      return;
    case "partPay":
      return pickMethod(user, await partRow(a.part), a.method, a.receiver);
    case "partsPayAll":
      return pickMethod(user, await collectArea(where, c), a.method);
    case "partDebt": {
      await partMenu(user, a.part, "Queda a deber");
      if (!a.personName && !a.customer) return;
      const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });
      if (a.personName) {
        await user.type(within(dialog).getByRole("combobox", { name: /^Quién debe/ }), a.personName);
        await user.click(await screen.findByRole("option", { name: `Usar "${a.personName}" sin ficha` }));
      }
      if (a.customer) await pickCustomer(user, a.customer, dialog);
      await user.click(within(dialog).getByRole("button", { name: "Apuntar la deuda" }));
      return;
    }
    case "partInvite": {
      await partMenu(user, a.part, "Invitar");
      const dialog = await screen.findByRole("alertdialog", { name: `¿Invitar a la parte ${a.part}?` });
      await user.type(within(dialog).getByLabelText("Motivo"), a.reason);
      await user.click(within(dialog).getByRole("button", { name: "Marcar como invitada" }));
      return;
    }
    case "partUndo": {
      await partMenu(user, a.part, "Deshacer");
      const [title, button] = undoPartDialog(c);
      await screen.findByRole("alertdialog", { name: title });
      if (a.changedTo) await changeOutside(a.changedTo);
      return confirm(user, title, button);
    }
    case "partRefund": {
      await partMenu(user, a.part, "Devolver");
      const dialog = await screen.findByRole("alertdialog", { name: "¿Devolver dinero de esta parte?" });
      await replace(user, within(dialog).getByLabelText("Importe a devolver"), a.euros);
      await user.type(within(dialog).getByLabelText("Motivo de la devolución"), a.reason);
      await user.click(within(dialog).getByRole("button", { name: "Devolver" }));
      return;
    }
    case "partPrice": {
      await partMenu(user, a.part, "Otro precio");
      const dialog = await screen.findByRole("dialog", { name: `Precio de la parte ${a.part}` });
      await user.selectOptions(within(dialog).getByLabelText("Precio"), a.price === "member" ? "member" : "custom");
      if (a.price !== "member") {
        await replace(user, within(dialog).getByLabelText("Importe"), a.price.euros);
        await user.type(within(dialog).getByLabelText("Motivo"), a.price.reason);
      }
      await user.click(within(dialog).getByRole("button", { name: "Aplicar precio" }));
      return;
    }
    case "partsWhole":
      await partRow(1);
      await user.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
      return confirm(user, "¿Volver a cobrar la reserva entera?", "Cobrar entera");
    case "create":
      if (a.customer) await pickCustomer(user, a.customer);
      if (a.open) {
        await user.click(screen.getByRole("radio", { name: "Abierta" }));
        await user.type(screen.getByRole("spinbutton", { name: /Nivel mínimo/ }), a.open.minLspa);
      }
      if (a.payNow) {
        await pickMethod(user, document.body, a.payNow.method, a.payNow.receiver);
        if (a.payNow.euros) await replace(user, screen.getByLabelText("Importe cobrado"), a.payNow.euros);
      }
      await user.click(screen.getByRole("button", { name: "Crear reserva" }));
      return;
    case "series":
      await pickCustomer(user, a.customer);
      await user.click(screen.getByRole("checkbox", { name: "Repetir cada semana" }));
      await user.click(screen.getByRole("button", { name: "Ver fechas" }));
      if (a.create) await user.click(await screen.findByRole("button", { name: "Crear 1 reserva" }));
      return;
  }
}

/** El «Deshacer» del aviso del cobro: el único `toast.undo`. */
async function toastUndo(): Promise<() => Promise<unknown>> {
  await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
  return vi.mocked(toast.undo).mock.calls[0][0].onUndo;
}

/** Lo que espera A de una fila: lo de su columna `a` y, lo que no dice, lo del tema actual. */
function inA(row: GoldenRow) {
  const a = row.a ?? {};
  return {
    calls:   a.calls ?? row.calls,
    refresh: a.refresh ?? row.refresh,
    stored:  a.stored ?? row.stored ?? [],
    toasts:  a.toasts ?? row.toasts,
  };
}

/** Cada fila en su pantalla de A y, si lo dice, también en la hoja. */
function cases<R extends { name: string; screen: string }>(rows: R[], inSheet: (row: R) => boolean) {
  return rows.flatMap((row) => [
    [row.name, row.screen as Where, row] as const,
    ...(inSheet(row) ? [[`${row.name}, en la hoja del calendario`, "hoja" as Where, row] as const] : []),
  ]);
}

/** Espera lo que tiene que salir y que nada más llegue después: ni otra escritura, ni otra recarga, ni otro aviso. */
async function expectOutcome(
  tracked: Awaited<ReturnType<typeof open>>,
  want: { calls: unknown[]; refresh: (readonly unknown[])[]; stored: (readonly unknown[])[]; toasts: unknown[] },
) {
  await waitFor(() => expect(sentCalls()).toEqual(want.calls));
  await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(want.refresh)));
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  expect(sentCalls()).toEqual(want.calls);
  expect(keys(tracked.refreshed())).toEqual(keys(want.refresh));
  expect(keys(tracked.stored())).toEqual(keys(want.stored));
  expect(toastCalls()).toEqual(want.toasts);
}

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

describe("Dorados del dinero de las reservas: tema A", () => {
  const rows = ROWS.filter((row) => row.screen !== "caja");
  it.each(cases(rows, (row) => row.a?.hoja === true))("%s", async (_name, where, row) => {
    serve(row.context);
    const tracked = await open(where, row.context);
    const user = userEvent.setup();

    await perform(user, where, row.action, row.context);

    await expectOutcome(tracked, inA(row));
  });
});

describe("Dorados de la guarda de cobro, el 409: tema A", () => {
  const rows = CONFLICT_ROWS.filter((row) => row.screen !== "caja");
  it.each(cases(rows, (row) => row.a?.hoja === true))("%s", async (_name, where, row) => {
    serve(row.context);
    const rejects = row.a?.rejects ?? row.rejects;
    WRITES[rejects.service as keyof typeof WRITES].mockRejectedValue(new ApiError(rejects.message, 409, rejects.code));
    const tracked = await open(where, row.context);
    const user = userEvent.setup();

    await perform(user, where, row.action, row.context);

    // No se reescribe nada con lo de antes
    await expectOutcome(tracked, { ...inA(row), stored: [] });
    // Ninguna confirmación se queda abierta; la hoja sigue abierta, con lo nuevo, y la ficha no tiene ventanas
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("dialog")).toHaveLength(where === "hoja" ? 1 : 0);
  });
});

describe("Dorados de lo que solo tiene A", () => {
  it.each(cases(A_ROWS, (row) => row.hoja === true))("%s", async (_name, where, row) => {
    serve(row.context);
    const tracked = await open(where, row.context);
    const user = userEvent.setup();

    if (row.action.kind === "toastUndo") {
      await perform(user, where, row.action.after, row.context);
      const undo = await toastUndo();
      await act(() => undo());
    } else {
      await perform(user, where, row.action, row.context);
    }

    await expectOutcome(tracked, { ...row, stored: row.stored ?? [] });
  });

  it.each(cases(A_CONFLICT_ROWS, (row) => row.hoja === true))("%s", async (_name, where, row) => {
    serve(row.context);
    const tracked = await open(where, row.context);
    const user = userEvent.setup();

    await perform(user, where, row.action.after, row.context);
    const undo = await toastUndo();
    // Otro aparato cambia el cobro entre cobrar y tocar «Deshacer»
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValueOnce(
      new ApiError(row.rejects.message, 409, row.rejects.code),
    );
    // El aviso enseña el mensaje con que rechaza su «Deshacer»
    await act(() => expect(undo()).rejects.toThrow(row.rejects.message));

    await expectOutcome(tracked, { ...row, stored: row.stored ?? [] });
  });
});

// ── Permisos ────────────────────────────────────────────────────────────────

const label = (c: GoldenContext) =>
  `${c.role} · ${c.accounts ? "con" : "sin"} Cuentas · ${c.booking}${c.parts === "none" ? "" : ` · partes ${c.parts}`}`;

/**
 * Lo que A ofrece para cobrar una reserva entera, tal y como se ve. A no
 * distingue la hoja de cobro de «Cobrar»: las dos son los métodos en línea
 * («sheet»); lo demás se llama como en el tema actual.
 */
function visibleOffers(root: HTMLElement): PaymentOffer[] {
  const offers: PaymentOffer[] = [];
  if (within(root).queryByRole("radio", { name: "Efectivo" })) offers.push("sheet");
  if (within(root).queryByRole("radio", { name: "Bono" })) offers.push("voucher");
  if (within(root).queryByRole("button", { name: "Quitar el bono" })) offers.push("removeVoucher");
  if (within(root).queryByRole("button", { name: "Deshacer el cobro" })) offers.push("undo");
  if (within(root).queryByText("Se cobró otro día: deshacer el cobro es del propietario o el gestor.")) offers.push("undoLocked");
  return offers;
}

/** Lo mismo que dice la tabla de permisos, con «Cobrar» (sin Cuentas) como los métodos en línea. */
const asInA = (offers: PaymentOffer[]): PaymentOffer[] => [...new Set(offers.map((o) => (o === "collect" ? "sheet" : o)))];

describe("Dorados de permisos de cobro: tema A", () => {
  describe.each(["ficha", "hoja"] as const)("la reserva entera, en la %s", (where) => {
    it.each(PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("%s", async (_name, row) => {
      serve(row.context);
      await open(where, row.context);
      // Los métodos y el «Bono» salen cuando llegan los datos del club y sus bonos
      if (row.offers.includes("sheet") || row.offers.includes("collect")) await screen.findByRole("radio", { name: "Efectivo" });
      if (row.offers.includes("voucher")) await screen.findByRole("radio", { name: "Bono" });
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      const root = where === "hoja" ? screen.getByRole("dialog", { name: "Carlos" }) : document.body;
      expect(visibleOffers(root)).toEqual(asInA(row.offers));
      expect(sentCalls()).toEqual([]);
    });
  });

  it.each(PART_PERMISSION_ROWS.map((row) => [label(row.context), row] as const))("parte cobrada: %s", async (_name, row) => {
    serve(row.context);
    await open("ficha", row.context);
    const user = userEvent.setup();
    const offers: PartOffer[] = [];
    const trigger = within(await partRow(1)).queryByRole("button", { name: /^Más acciones de la parte 1\b/ });
    if (trigger) {
      await user.click(trigger);
      const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
      if (items.includes("Devolver")) offers.push("refund");
      if (items.includes("Deshacer")) offers.push("undo");
    }
    expect(offers).toEqual(row.offers);
  });
});
