/**
 * Dorados del dinero de las reservas, columna del tema actual que queda tras
 * R2b E0: la Caja («Sin cobrar», `CajaDebts`), que sigue con su aspecto de hoy
 * hasta que R2b E7 la pase a A. Cada fila de `booking-money-rows.ts` de la Caja
 * se hace con los botones de hoy y se compara lo que sale hacia el back, lo que
 * se recarga y lo que dice el aviso.
 *
 * La ficha y el alta de hoy se borraron con sus páginas (R2b E0): sus filas, y
 * las de permisos de la ficha, se prueban ya solo en A (`tema-a.test.tsx`).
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

const admin = vi.hoisted(() => ({
  clubs: { findOne: vi.fn() },
  registrations: { updatePayment: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({ bookings: { markPaid: vi.fn() } }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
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

import { CajaDebts } from "@/components/admin/caja-debts";
import { ApiError } from "@/lib/api";
import {
  CAJA_DEBTS, CLUB_ID, CONFLICT_ROWS, NOW, PARTNERS, ROWS, bookingFor,
  type GoldenContext, type GoldenRow,
} from "./booking-money-rows";

/** Las escrituras que se vigilan, con el nombre que llevan en las filas. */
const WRITES = {
  "bookings.markPaid":           svc.bookings.markPaid,
  "registrations.updatePayment": admin.registrations.updatePayment,
};

const METHOD_LABEL = { CASH: "Efectivo", CARD: "Tarjeta", BIZUM: "Bizum", TRANSFER: "Transferencia", OTHER: "Otro" } as const;

/** Las filas de la Caja: lo único que queda con el aspecto de hoy. */
const CAJA_ROWS = ROWS.filter((row) => row.screen === "caja");
const CAJA_CONFLICT_ROWS = CONFLICT_ROWS.filter((row) => row.screen === "caja");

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
  svc.bookings.markPaid.mockResolvedValue(bookingFor(c));
  accounts.partners.list.mockResolvedValue(PARTNERS);
  cash.debts.mockResolvedValue(CAJA_DEBTS);
  admin.registrations.updatePayment.mockResolvedValue({});
}

/** Pinta la Caja y espera a que esté lista; devuelve lo que se recarga desde ese momento. */
async function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const setData = vi.spyOn(qc, "setQueryData");
  await act(async () => {
    render(
      <QueryClientProvider client={qc}>
        <Suspense fallback={null}>
          <CajaDebts clubId={CLUB_ID} timeZone="Europe/Madrid" />
        </Suspense>
      </QueryClientProvider>,
    );
  });
  await screen.findByText("Carlos");
  invalidate.mockClear();
  setData.mockClear();
  return {
    refreshed: () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: readonly unknown[] }).queryKey),
    stored: () => setData.mock.calls.map(([key]) => key as readonly unknown[]),
  };
}

// ── Los botones de hoy ──────────────────────────────────────────────────────

const click = (el: HTMLElement) => fireEvent.click(el);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

/** La ventana de un cobro (`CollectModal`): método, a qué móvil, importe y «Cobrar». */
async function fillCollectModal(title: string, method: keyof typeof METHOD_LABEL, euros?: string, receiver?: string) {
  const dialog = await screen.findByRole("dialog", { name: title });
  click(within(dialog).getByRole("button", { name: METHOD_LABEL[method] }));
  if (receiver) click(within(dialog).getByRole("button", { name: receiver }));
  if (euros !== undefined) type(within(dialog).getByLabelText("Importe cobrado"), euros);
  click(within(dialog).getByRole("button", { name: "Cobrar" }));
}

/** Hace la acción como la haría el club hoy: en la Caja, «Cobrar» y la ventana de cobro. */
async function perform(row: GoldenRow) {
  const a = row.action;
  if (a.kind !== "collect") throw new Error(`La Caja solo cobra: la fila «${row.name}» pide otra acción`);
  click(screen.getByRole("button", { name: "Cobrar" }));
  return fillCollectModal("Cobrar", a.method, undefined, a.receiver);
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

describe("Dorados del dinero de las reservas: tema actual (la Caja)", () => {
  it.each(CAJA_ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    serve(row.context);
    const tracked = await open();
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

describe("Dorados de la guarda de cobro, el 409: tema actual (la Caja)", () => {
  it.each(CAJA_CONFLICT_ROWS.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    serve(row.context);
    WRITES[row.rejects.service as keyof typeof WRITES].mockRejectedValue(
      new ApiError(row.rejects.message, 409, row.rejects.code),
    );
    const tracked = await open();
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
