/**
 * Dorados de la Caja, columna A (R2b E7): las filas de la Caja de
 * `booking-money-rows.ts` (cobrar una reserva de «Sin cobrar», y su 409) y de
 * `club-money-rows.ts` (cobrar una deuda del club, deshacer desde el aviso, el
 * 409 y el cierre del día) se hacen con los botones de A —«Sin cobrar» con su
 * ventana de cobro y el cierre con su ventana— y se compara lo que sale hacia el
 * back, lo que se recarga y lo que dice el aviso con lo que mandaba el
 * componente de hoy más lo que cambia la columna `a` de cada fila.
 *
 * Las filas de la Caja que son de la ficha del cliente («Cobrar todo» de la
 * ficha, deshacer desde ella) son de E8, y las de «Vender» y las ventas, de E3
 * (`venta.test.tsx`). El «Deshacer» de la deuda desde el aviso sí es de aquí.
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
  usePathname: () => "/caja",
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

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, registrations: { updatePayment: vi.fn() } }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: admin,
}));
const svc = vi.hoisted(() => ({ bookings: { markPaid: vi.fn() } }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const debts = vi.hoisted(() => ({ pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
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

import { CajaClosure } from "@/components/admin/caja-a/caja-closure";
import { CajaPending } from "@/components/admin/caja-a/caja-pending";
import { ApiError } from "@/lib/api";
import {
  CAJA_DEBTS as BOOKING_DEBTS, CONFLICT_ROWS, PARTNERS, ROWS as BOOKING_ROWS, type GoldenRow, type Receiver,
} from "./booking-money-rows";
import {
  CAJA_DEBTS as CLUB_DEBTS, CLOSURE_DATE, CLUB_ID, NOW, ROWS as CLUB_ROWS, closureStateOf, paidDebtsOf,
  type MoneyRow, type ToastA,
} from "./club-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "bookings.markPaid": svc.bookings.markPaid,
  "debts.pay":         debts.pay,
  "debts.undoPayMany": debts.undoPayMany,
  "closure.close":     closure.close,
  "closure.reopen":    closure.reopen,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;
/** A qué móvil llegó un Bizum, como lo dice A. */
const RECEIVER_LABEL: Record<Receiver, string> = { Marta: "Marta", Club: "Móvil del club" };

type User = ReturnType<typeof userEvent.setup>;
type ToastKind = "success" | "error" | "info" | "warning" | "undo";
/** Una fila de la Caja de cualquiera de los dos ficheros de filas. */
type Row =
  | { from: "reserva"; name: string; row: GoldenRow }
  | { from: "club"; name: string; row: MoneyRow };

/** Todas las llamadas de una lista de simulaciones, en el orden en que se hicieron. */
function inOrder<T>(entries: [string, ReturnType<typeof vi.fn>][], map: (name: string, args: unknown[]) => T): T[] {
  return entries
    .flatMap(([name, fn]) => fn.mock.calls.map((args, i) => ({ at: fn.mock.invocationCallOrder[i], item: map(name, args) })))
    .sort((a, b) => a.at - b.at)
    .map((c) => c.item);
}

const sentCalls = () => inOrder(Object.entries(WRITES), (name, args) => [name, ...args]);
/** Los avisos: el texto, salvo en el «Deshacer» de las filas del club, que no lo fijan (`null`). */
const toastCalls = (withUndoText: boolean): [ToastKind, string | null][] =>
  inOrder(
    [
      ["success", vi.mocked(toast.success)], ["error", vi.mocked(toast.error)],
      ["info", vi.mocked(toast.info)], ["warning", vi.mocked(toast.warning)], ["undo", vi.mocked(toast.undo)],
    ],
    (kind, args) => [kind as ToastKind, kind === "undo" ? (withUndoText ? (args[0] as { message: string }).message : null) : (args[0] as string)],
  );
const keys = (list: (readonly unknown[])[]) => list.map((k) => JSON.stringify(k)).sort();

/** Lo que espera A de una fila de reservas: lo de su columna `a` y, lo que no dice, lo de hoy. */
function inAOfBooking(row: GoldenRow) {
  const a = row.a ?? {};
  return { calls: a.calls ?? row.calls, refresh: a.refresh ?? row.refresh, toasts: (a.toasts ?? row.toasts) as ToastA[] };
}
/** Lo mismo para una fila del club. */
function inAOfClub(row: MoneyRow) {
  return {
    calls:   row.a?.calls ?? row.hoy?.calls ?? [],
    refresh: row.a?.refresh ?? row.hoy?.refresh ?? [],
    toasts:  (row.a?.toasts ?? row.hoy?.toasts ?? []) as ToastA[],
  };
}

/** El 409 con el que responde el back a la escritura de la fila, si lo hay. */
type Rejects = { service: string; code: string; message: string };
const rejectsOf = (row: Row): Rejects | undefined => (row.row as { rejects?: Rejects }).rejects;

/** Los datos que da el back para esa entrada. */
function serve(row: Row) {
  const { role, accounts: accountsOn } = row.row.context;
  me.data = {
    id: "staff", name: "Equipo", activeClubId: CLUB_ID,
    clubs: [{ clubId: CLUB_ID, clubName: "Club Centro", roles: [role] }],
  };
  admin.clubs.findOne.mockResolvedValue({
    id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: accountsOn, treasuryEnabled: false,
  });
  accounts.partners.list.mockResolvedValue(PARTNERS);
  cash.debts.mockResolvedValue(row.from === "reserva" ? BOOKING_DEBTS : CLUB_DEBTS);
  // El back contesta la reserva ya cobrada con SU hora: es lo que el «Deshacer» del aviso manda como visto
  svc.bookings.markPaid.mockResolvedValue({});
  debts.pay.mockImplementation((_club: string, input: { debtIds: string[]; method: never; bizumPartnerId?: string | null }) =>
    Promise.resolve(paidDebtsOf(input.debtIds, input.method, input.bizumPartnerId)));
  debts.undoPayMany.mockResolvedValue({});
  closure.get.mockResolvedValue(closureStateOf(row.from === "club" ? row.row.context.closure : "open"));
  closure.close.mockResolvedValue({});
  closure.reopen.mockResolvedValue({ reopened: true, date: CLOSURE_DATE });
  const rejects = rejectsOf(row);
  if (rejects) {
    WRITES[rejects.service as keyof typeof WRITES].mockRejectedValue(new ApiError(rejects.message, 409, rejects.code));
  }
}

/** La pantalla pintada ahora: su cliente de consultas, para saber qué se recarga. */
async function open(row: Row) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", CLUB_ID], {
    id: CLUB_ID, name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: row.row.context.accounts, treasuryEnabled: false,
  });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const isClosure = row.from === "club" && row.row.screen === "cierre";
  const ui = isClosure
    ? <CajaClosure clubId={CLUB_ID} date={CLOSURE_DATE} timeZone="Europe/Madrid" />
    : <CajaPending clubId={CLUB_ID} timeZone="Europe/Madrid" />;
  await act(async () => {
    render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  });
  // Lista cuando se ve lo que la fila va a tocar
  if (!isClosure) await screen.findAllByRole("button", { name: /^Cobrar / });
  else if (row.from === "club" && row.row.context.closure === "closed") await screen.findByText(/Día cerrado por/);
  else await screen.findByText("Este día aún no está cerrado.");
  invalidate.mockClear();
  return { refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey) };
}

// ── Los botones de A ────────────────────────────────────────────────────────

/** Un toque al método y, si es un Bizum con su móvil, otro al móvil. */
async function pickMethod(user: User, where: HTMLElement, method: keyof typeof METHOD_LABEL, receiver?: Receiver) {
  await user.click(await within(where).findByRole("radio", { name: METHOD_LABEL[method] }));
  if (receiver) await user.click(await within(where).findByRole("radio", { name: RECEIVER_LABEL[receiver] }));
}

/** El «Deshacer» del aviso del cobro: el único `toast.undo`. */
async function toastUndo(): Promise<() => Promise<unknown>> {
  await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
  return vi.mocked(toast.undo).mock.calls[0][0].onUndo;
}

/** Cobrar la línea que dice el texto, con su ventana, y elegir el método. */
async function collect(user: User, line: string, title: string, method: keyof typeof METHOD_LABEL, receiver?: Receiver) {
  await user.click(await screen.findByRole("button", { name: `Cobrar ${line}` }));
  await pickMethod(user, await screen.findByRole("dialog", { name: title }), method, receiver);
}

/** Hace la fila de reservas como la haría el club en A: cobrar la reserva entera con su ventana. */
async function performBooking(user: User, row: GoldenRow) {
  const a = row.action;
  if (a.kind !== "collect") throw new Error(`«${row.name}» no es un cobro de la Caja: ${a.kind}`);
  await collect(user, "Reserva · Pista 1", "Cobrar reserva", a.method, a.receiver);
}

/** Hace la fila del club como la haría el club en A, en la pantalla de la fila. */
async function performClub(user: User, row: MoneyRow) {
  const a = row.action;
  switch (a.kind) {
    case "debtPay":
      await collect(user, "Bolas", "Cobrar deuda", a.method, a.receiver);
      return;
    case "payThenUndo": {
      await collect(user, "Bolas", "Cobrar deuda", a.method);
      const undo = await toastUndo();
      await act(() => undo() as Promise<void>);
      return;
    }
    case "closeDay": {
      await user.click(screen.getByRole("button", { name: "Cerrar el día" }));
      const dialog = await screen.findByRole("dialog", { name: "Cerrar el día" });
      await user.type(within(dialog).getByLabelText("Efectivo contado"), a.counted);
      if (a.note) await user.type(within(dialog).getByLabelText(/^Nota del cierre/), a.note);
      await user.click(within(dialog).getByRole("button", { name: "Confirmar cierre" }));
      // Con descuadre, el cierre pide confirmarlo antes de guardarse
      if (a.note) await user.click(await within(dialog).findByRole("button", { name: "Cerrar igualmente" }));
      return;
    }
    case "closeDayNoNote": {
      await user.click(screen.getByRole("button", { name: "Cerrar el día" }));
      const dialog = await screen.findByRole("dialog", { name: "Cerrar el día" });
      await user.type(within(dialog).getByLabelText("Efectivo contado"), a.counted);
      // Sin la nota del descuadre, el botón no se deja pulsar
      expect(within(dialog).getByRole("button", { name: "Confirmar cierre" })).toBeDisabled();
      return;
    }
    case "reopenDay":
      await user.click(screen.getByRole("button", { name: "Reabrir el día" }));
      await user.click(within(await screen.findByRole("alertdialog", { name: "Reabrir el día" })).getByRole("button", { name: "Reabrir" }));
      return;
    case "absent":
      expect(screen.queryByRole("button", { name: a.button })).not.toBeInTheDocument();
      return;
    default:
      throw new Error(`«${row.name}» no es de la Caja: ${a.kind}`);
  }
}

/** Espera lo que tiene que salir y que nada más llegue después: ni otra escritura, ni otra recarga, ni otro aviso. */
async function expectOutcome(
  tracked: Awaited<ReturnType<typeof open>>,
  want: { calls: unknown[]; refresh: (readonly unknown[])[]; toasts: unknown[] },
  withUndoText: boolean,
) {
  await waitFor(() => expect(sentCalls()).toEqual(want.calls));
  await waitFor(() => expect(keys(tracked.refreshed())).toEqual(keys(want.refresh)));
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  expect(sentCalls()).toEqual(want.calls);
  expect(keys(tracked.refreshed())).toEqual(keys(want.refresh));
  expect(toastCalls(withUndoText)).toEqual(want.toasts);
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

const bookingRows = [...BOOKING_ROWS, ...CONFLICT_ROWS].filter((row) => row.screen === "caja");
/** Las filas de la Caja del club: las deudas cobradas desde «Sin cobrar» y el cierre (las de la ficha, E8). */
const clubRows = CLUB_ROWS.filter((row) => row.screen === "caja" || row.screen === "cierre");
const plainClubRows = clubRows.filter((row) => row.action.kind !== "payThenUndo");
const undoClubRows = clubRows.filter((row) => row.action.kind === "payThenUndo");

describe("Dorados de la Caja: tema A", () => {
  it("cubre todas las filas de la Caja de los dos ficheros de dorados", () => {
    expect(bookingRows.map((row) => row.name)).toEqual([
      "Caja, en efectivo",
      "Caja con Cuentas, por Bizum a un socio",
      "Caja sin Cuentas, por Bizum: no pregunta a qué móvil",
      "Caja, ya cobrada en otro aparato",
      "Caja, con el precio cambiado entretanto",
    ]);
    expect(clubRows.map((row) => `${row.group} · ${row.name}`)).toEqual([
      "Deudas · cobrar una en efectivo",
      "Deudas · cobrar por Bizum a un socio",
      "Deudas · cobrar por Bizum al móvil del club",
      "Deudas · deshacer desde el aviso (lote con expected)",
      "Deudas · 409 CLUB_DEBT_STATE al cobrar",
      "Cierre · cerrar sin descuadre",
      "Cierre · cerrar con descuadre y nota",
      "Cierre · descuadre sin nota (no envía)",
      "Cierre · reabrir con accounts",
      "Cierre · recepción, sin «Reabrir el día»",
    ]);
  });

  describe("cobrar una reserva de «Sin cobrar»", () => {
    it.each(bookingRows.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
      const r: Row = { from: "reserva", name: row.name, row };
      serve(r);
      const tracked = await open(r);
      const user = userEvent.setup();

      await performBooking(user, row);

      await expectOutcome(tracked, inAOfBooking(row), true);
      // Un 409 no deja ninguna ventana abierta: recarga, avisa y cierra
      if (rejectsOf(r)) expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  describe("deudas del club y cierre del día", () => {
    it.each(plainClubRows.map((row) => [`${row.group} · ${row.name}`, row] as const))("%s", async (_name, row) => {
      const r: Row = { from: "club", name: row.name, row };
      serve(r);
      const tracked = await open(r);
      const user = userEvent.setup();

      await performClub(user, row);

      await expectOutcome(tracked, inAOfClub(row), false);
      if (rejectsOf(r)) expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it.each(undoClubRows.map((row) => [`${row.group} · ${row.name}`, row] as const))("%s", async (_name, row) => {
      const r: Row = { from: "club", name: row.name, row };
      serve(r);
      const tracked = await open(r);
      const user = userEvent.setup();

      await performClub(user, row);

      await expectOutcome(tracked, inAOfClub(row), false);
    });
  });

  it("todas las diferencias de A de estas filas llevan su porqué (las del club)", () => {
    for (const row of clubRows) if (row.a) expect(row.a.why.length, row.name).toBeGreaterThan(20);
  });

  it("las filas de reservas de la Caja ya no son `null`: dicen en `a` lo que cambia (el aviso y la recarga)", () => {
    for (const row of bookingRows) {
      expect(row.a, row.name).toBeDefined();
      expect(row.a?.refresh, row.name).toBeDefined();
    }
  });
});
