/**
 * La sección «Cobro» de la ficha A (R2a E3-5):
 * - sin partes: la ventana de cobro en línea con el camino rápido (Efectivo
 *   cobra a un toque) y el aviso con «Deshacer»; las dos formas del cobro entero
 *   (con Cuentas sin importe, sin Cuentas con él); Bizum con su receptor; otro
 *   importe; «Bono» como método; «Repartir por jugadores» con Cuentas;
 * - cobrada: «Deshacer el cobro» y «Quitar el bono» con su confirmación, o «Se
 *   cobró otro día…» para recepción;
 * - con partes: «Cobrar lo que queda», una parte a un toque con «Deshacer» en el
 *   aviso, «⋯ Deshacer» con su confirmación, el Bizum de una parte y los totales;
 * - el entrenador, en solo lectura.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[], accounts: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const markPaid = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: { bookings: { markPaid } },
}));
const parts = vi.hoisted(() => ({
  view: vi.fn(), split: vi.fn(), removeAll: vi.fn(), update: vi.fn(), pay: vi.fn(),
  invite: vi.fn(), debt: vi.fn(), undo: vi.fn(), undoPayments: vi.fn(), refund: vi.fn(),
}));
vi.mock("@/lib/services/booking-parts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-parts")>()),
  bookingPartsService: parts,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
const vouchers = vi.hoisted(() => ({ booking: { usable: vi.fn(), use: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));

import { BookingPaymentSection } from "@/components/admin/reservas-a/booking-payment-section";
import { ApiError } from "@/lib/api";
import { clubVouchersQK } from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import type { BookingPart, BookingPartsView } from "@/lib/services/booking-parts";
import type { Booking } from "@/types/bookings";

/** Guarda de cobro (E1b): cobrar solo si sigue sin cobrar. */
const UNPAID = { expected: { method: "PENDING", amountCents: 2000 } };
const NOW = "2026-10-28T10:00:00.000Z";
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa la reserva", 409, "PAYMENT_CHANGED");

const BOOKING = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", courtId: "p1", status: "CONFIRMED", matchMode: "ADMIN_MANUAL",
  startsAt: "2026-10-28T17:00:00.000Z", endsAt: "2026-10-28T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null, partsSummary: null,
  bizumPartnerName: null, clubCustomerId: "cc1", clubCustomer: { id: "cc1", name: "Carlos Fernández", phone: "612345678" },
  participants: [], court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
} as unknown as Booking;

const part = (n: number, patch: Partial<BookingPart> = {}): BookingPart => ({
  id: `p${n}`, position: n, kind: "NORMAL", partPriceId: null, partPriceName: null, priceCents: 500, reason: null,
  status: "PENDING", clubCustomerId: null, customerName: null, label: null, isStudent: false, isMember: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null,
  refundedAt: null, refundAmountCents: null, debtId: null, debtStatus: null, ...patch,
});

/** Ana ya pagó hoy en efectivo; Luis y dos sin nombre, sin cobrar. */
const PARTS = [
  part(1, { status: "PAID", customerName: "Ana", paymentMethod: "CASH", paidAt: "2026-10-28T08:00:00.000Z", paidByName: "Marta" }),
  part(2, { customerName: "Luis" }),
  part(3),
  part(4),
];

const view = (patch: Partial<BookingPartsView> = {}): BookingPartsView => ({
  bookingId: "b1", priceCents: 2000, courtType: "DOUBLES", defaultCount: 4, status: "CONFIRMED",
  startsAt: "2026-10-28T17:00:00.000Z", parts: PARTS,
  totals: { partsCents: 2000, discountCents: 0, collectedCents: 500, pendingCents: 1500, debtCents: 0, invitedCents: 0, adjustmentCents: 0 },
  priceOptions: [], member: { discountPercent: 10, offered: false },
  ...patch,
});

const WITH_PARTS = { ...BOOKING, partsSummary: { count: 4, paid: 1, pending: 3, debt: 0, invited: 0 } } as Booking;

/** La hoja tras cobrar esas partes ahora: lo que devuelve el back, y lo que deshace su «Deshacer». */
const paidNow = (ids: string[], patch: Partial<BookingPart> = {}): BookingPartsView =>
  view({
    parts: PARTS.map((p) => (ids.includes(p.id) ? { ...p, status: "PAID", paymentMethod: "CASH", paidAt: NOW, ...patch } : p)),
  });

function renderSection(booking: Booking = BOOKING) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onChanged = vi.fn();
  const user = userEvent.setup();
  const tree = (b: Booking) => (
    <QueryClientProvider client={qc}>
      {/* Como en la ficha: dentro del armazón del tema A (sus ventanas dicen «Volver», no «Cancelar») */}
      <div data-ui="a">
        <BookingPaymentSection
          clubId="c1"
          booking={b}
          timeZone="Europe/Madrid"
          accountsOn={state.accounts}
          treasuryOn={false}
          onChanged={onChanged}
        />
      </div>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(booking));
  return { user, onChanged, qc, update: (b: Booking) => rerender(tree(b)) };
}

/** Lo último que se pasó a `toast.undo`: el texto y su «Deshacer». */
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];
const partRow = (n: number) => screen.getByRole("listitem", { name: `Parte ${n}` });

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.roles = ["OWNER"];
  state.accounts = true;
  admin.clubs.findOne.mockImplementation(async () => ({ id: "c1", timezone: "Europe/Madrid", accountsEnabled: state.accounts }));
  accounts.partners.list.mockResolvedValue([
    { id: "s1", name: "Marta", active: true },
    { id: "s2", name: "Antiguo", active: false },
  ]);
  markPaid.mockResolvedValue({ id: "b1" });
  parts.view.mockResolvedValue(view());
  parts.pay.mockResolvedValue(view());
  parts.undo.mockResolvedValue(view());
  parts.undoPayments.mockResolvedValue(view());
  parts.split.mockResolvedValue(view());
  customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 6 });
  vouchers.booking.usable.mockResolvedValue([]);
  vouchers.booking.use.mockResolvedValue({ id: "b1" });
});

describe("Cobro de una reserva sin partes", () => {
  it("con Cuentas, Efectivo cobra a un toque sin mandar el importe y avisa con «Deshacer», que deshace ese cobro y no otro", async () => {
    markPaid.mockResolvedValueOnce({ ...BOOKING, paymentMethod: "CASH", paidAt: NOW, paidAmountCents: 2000 });
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH", ...UNPAID }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 20,00 € en efectivo · Reserva de Carlos Fernández",
      href: "/mi-club/reservas/bookings/b1",
    });
    expect(onChanged).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();

    await lastUndo().onUndo();
    expect(markPaid).toHaveBeenLastCalledWith("b1", {
      method: "PENDING", expected: { method: "CASH", amountCents: 2000, paidAt: NOW },
    });
  });

  it("la hoja de cobro ofrece los cinco métodos del mostrador (y «Bono» solo si su cliente tiene uno)", async () => {
    renderSection();
    // Con Cuentas, el Bizum espera a los socios: llegan los cinco
    await screen.findByRole("radio", { name: "Bizum" });
    const methods = screen.getAllByRole("radio");
    expect(methods.map((m) => m.getAttribute("aria-label") ?? m.textContent)).toEqual(
      expect.arrayContaining(["Efectivo", "Tarjeta", "Bizum", "Transferencia", "Otro"]),
    );
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });

  it("sin Cuentas, Efectivo cobra a un toque con el importe (la otra forma del cobro entero)", async () => {
    state.accounts = false;
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 2000, ...UNPAID }));
    expect(screen.queryByRole("button", { name: "Repartir por jugadores" })).not.toBeInTheDocument();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó (solo socios activos) y cobra al elegirlo", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    const receivers = screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receivers).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Marta"]);
    expect(markPaid).not.toHaveBeenCalled();

    await user.click(within(receivers).getByRole("radio", { name: "Marta" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "BIZUM", bizumPartnerId: "s1", ...UNPAID }));
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos Fernández"));
  });

  it("otro importe: con el importe cambiado, el método solo elige y «Cobrar 15,00 €» lo manda", async () => {
    const { user } = renderSection();
    const amount = await screen.findByRole("textbox", { name: "Importe de Carlos Fernández" });
    await user.clear(amount);
    await user.type(amount, "15");
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(markPaid).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cobrar 15,00 €" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 1500, ...UNPAID }));
  });

  it("ya cobrada en otro aparato (409): el mensaje del back una sola vez, en el aviso y no en la ventana; sin aviso de cobro, y recarga la reserva", async () => {
    markPaid.mockRejectedValueOnce(CHANGED);
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(CHANGED.message)).not.toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("otro error: lo dice dentro de la ventana, en llano, sin recargar ni avisar", async () => {
    markPaid.mockRejectedValueOnce(new ApiError("Booking has parts", 409, "BOOKING_HAS_PARTS"));
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    expect(await screen.findByText(/Esta reserva se cobra por partes/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("«Bono» es un método si su cliente tiene uno: lo paga sin «Deshacer» en el aviso", async () => {
    vouchers.booking.usable.mockResolvedValue([
      { id: "v1", name: "Bono 5 pistas", remainingSessions: 3, sessions: 5, expiresAt: null, paid: true },
    ]);
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));

    await waitFor(() => expect(vouchers.booking.use).toHaveBeenCalledWith("c1", "b1", "v1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado con bono · Reserva de Carlos Fernández"));
    // Un solo aviso: el de A, sin el «Reserva cobrada con bono» de la ficha anterior
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.undo).not.toHaveBeenCalled();
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("con Cuentas, «Repartir por jugadores» reparte entre los de la pista (4 en dobles)", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Repartir por jugadores" }));
    await waitFor(() => expect(parts.split).toHaveBeenCalledWith("c1", "b1", 4));
  });
});

describe("Cobro de una reserva ya cobrada", () => {
  const PAID = { ...BOOKING, paymentMethod: "CASH", paidAt: "2026-10-28T09:30:00.000Z", paidAmountCents: 2000 } as Booking;

  it("«Deshacer el cobro» manda el cobro que se veía al abrir la confirmación, aunque la ficha se refresque con otro", async () => {
    const { user, update } = renderSection(PAID);
    await user.click(screen.getByRole("button", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });

    // Otro aparato la cobra de nuevo con tarjeta y 18 € y la ficha se refresca
    update({ ...PAID, paymentMethod: "CARD", paidAmountCents: 1800, paidAt: "2026-10-28T09:45:00.000Z" } as Booking);
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));

    await waitFor(() =>
      expect(markPaid).toHaveBeenCalledWith("b1", {
        method: "PENDING", expected: { method: "CASH", amountCents: 2000, paidAt: "2026-10-28T09:30:00.000Z" },
      }),
    );
  });

  it("si al confirmar el cobro ya había cambiado (409): cierra la confirmación, avisa con el mensaje del back y recarga", async () => {
    markPaid.mockRejectedValueOnce(CHANGED);
    const { user, onChanged } = renderSection(PAID);
    await user.click(screen.getByRole("button", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onChanged).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalledWith("Cobro deshecho");
  });

  it("dice cómo y cuándo, y «Deshacer el cobro» pide confirmación antes de dejarla sin cobrar", async () => {
    const { user } = renderSection(PAID);
    expect(screen.getByText("Cobrada · 20,00 € · Efectivo · hoy, 10:30")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    expect(markPaid).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    // Con el cobro que se ve: si otro aparato ya lo ha cambiado, el back da 409 y no toca nada
    await waitFor(() =>
      expect(markPaid).toHaveBeenCalledWith("b1", {
        method: "PENDING", expected: { method: "CASH", amountCents: 2000, paidAt: "2026-10-28T09:30:00.000Z" },
      }),
    );
  });

  it("recepción no deshace un cobro de otro día: lo dice en vez de ofrecerlo", () => {
    state.roles = ["RECEPTION"];
    renderSection({ ...PAID, paidAt: "2026-10-27T17:00:00.000Z" } as Booking);
    expect(screen.getByText("Se cobró otro día: deshacer el cobro es del propietario o el gestor.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
  });

  it("con bono, «Quitar el bono» con su confirmación", async () => {
    const { user } = renderSection({ ...PAID, paymentMethod: "VOUCHER" } as Booking);
    await user.click(screen.getByRole("button", { name: "Quitar el bono" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar el bono de la reserva?" });
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    // Como deshacer un cobro: `PATCH payment` a pendiente con el cobro que se ve (la guarda)
    await waitFor(() =>
      expect(markPaid).toHaveBeenCalledWith("b1", {
        method: "PENDING", expected: { method: "VOUCHER", amountCents: 2000, paidAt: "2026-10-28T09:30:00.000Z" },
      }),
    );
  });
});

describe("Cobro en solo lectura", () => {
  it("el entrenador solo ve cómo está: ni métodos, ni deshacer, ni repartir", () => {
    state.roles = ["COACH"];
    renderSection();
    expect(screen.getByText("Sin cobrar · 20,00 €")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(parts.view).not.toHaveBeenCalled();
  });
});

describe("Cobro de una reserva con partes", () => {
  it("«Cobrar lo que queda» cobra las partes pendientes que se ven, con sus partIds, y el aviso las deshace todas a la vez", async () => {
    parts.pay.mockResolvedValue(paidNow(["p2", "p3", "p4"]));
    const { user } = renderSection(WITH_PARTS);
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    expect(within(rest).getByRole("list", { name: "A quién se cobra" })).toHaveTextContent("Luis");
    await user.click(within(rest).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2", "p3", "p4"], method: "CASH" }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo().message).toBe("Cobrado: 15,00 € en efectivo · Reserva de Carlos Fernández");
    expect(toast.success).not.toHaveBeenCalled();

    // Todas o ninguna, y solo si siguen como quedaron
    await lastUndo().onUndo();
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", ["p2", "p3", "p4"].map((partId) => ({
      partId, expected: { method: "CASH", amountCents: 500, paidAt: NOW },
    })));
  });

  it("«Cobrar lo que queda» con un 409 (otro aparato ha tocado una parte): el mensaje del back una sola vez, en el aviso y no en la ventana", async () => {
    const locked = new ApiError("Alguna parte ya no está pendiente: no se ha cobrado ninguna", 409, "BOOKING_PARTS_LOCKED");
    parts.pay.mockRejectedValue(locked);
    const { user, onChanged } = renderSection(WITH_PARTS);
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    await user.click(within(rest).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(locked.message));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(within(rest).queryByText(locked.message)).not.toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("«Cobrar lo que queda» con otro error: lo dice la ventana, en llano", async () => {
    parts.pay.mockRejectedValue(new ApiError("Booking has parts", 409, "BOOKING_HAS_PARTS"));
    const { user, onChanged } = renderSection(WITH_PARTS);
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    await user.click(within(rest).getByRole("radio", { name: "Efectivo" }));

    expect(await within(rest).findByText(/Esta reserva se cobra por partes/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("sin nada pendiente, «Cobrar lo que queda» no ofrece métodos: lo dice", async () => {
    parts.view.mockResolvedValue(view({ parts: PARTS.map((p) => ({ ...p, status: "PAID", paymentMethod: "CASH", paidAt: NOW })) }));
    renderSection(WITH_PARTS);
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    expect(within(rest).getByText("No queda nada por cobrar: todas las partes están resueltas.")).toBeInTheDocument();
    expect(within(rest).queryByRole("radio")).not.toBeInTheDocument();
  });

  it("una parte se cobra a un toque y el aviso deshace ese cobro y no otro", async () => {
    parts.pay.mockResolvedValue(paidNow(["p2"]));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 2" });
    await user.click(within(partRow(2)).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2"], method: "CASH" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 5,00 € en efectivo · Parte de Luis",
      href: "/mi-club/reservas/bookings/b1",
    });
    await lastUndo().onUndo();
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
      { partId: "p2", expected: { method: "CASH", amountCents: 500, paidAt: NOW } },
    ]);
    expect(parts.undo).not.toHaveBeenCalled();
  });

  it("una parte que otro aparato ya ha cobrado (409): el mensaje del back una sola vez y sin aviso de cobro", async () => {
    parts.pay.mockRejectedValue(new ApiError("Alguna parte ya no está pendiente: no se ha cobrado ninguna", 409, "BOOKING_PARTS_LOCKED"));
    const { user, onChanged } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 2" });
    await user.click(within(partRow(2)).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Alguna parte ya no está pendiente: no se ha cobrado ninguna"));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("«⋯ Deshacer» de una parte cobrada pide su confirmación y la deshace solo si sigue como se ve", async () => {
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(partRow(1)).getByText("Efectivo · cobró Marta")).toBeInTheDocument();

    await user.click(within(partRow(1)).getByRole("button", { name: "Más acciones de la parte 1 (Ana)" }));
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la parte?" });
    expect(parts.undoPayments).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
        { partId: "p1", expected: { method: "CASH", amountCents: 500, paidAt: "2026-10-28T08:00:00.000Z" } },
      ]),
    );
    // Nunca el deshacer sin guarda
    expect(parts.undo).not.toHaveBeenCalled();
  });

  it("un doble toque en el método de una parte cobra una sola vez, aunque el segundo llegue antes de que React vuelva a pintar", async () => {
    let finish!: (v: BookingPartsView) => void;
    parts.pay.mockImplementation(() => new Promise<BookingPartsView>((resolve) => (finish = resolve)));
    renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 2" });
    const cash = within(partRow(2)).getByRole("radio", { name: "Efectivo" });
    // Los dos toques en el mismo pintado: solo la guarda de la fila los distingue
    act(() => {
      cash.click();
      cash.click();
    });
    await waitFor(() => expect(parts.pay).toHaveBeenCalled());
    finish(paidNow(["p2"]));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(parts.pay).toHaveBeenCalledTimes(1);
  });

  it("el texto de «⋯ Deshacer» de una parte cobrada dice método e importe, y manda lo que se veía al abrirlo aunque la hoja cambie", async () => {
    const { user, qc } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await user.click(within(partRow(1)).getByRole("button", { name: "Más acciones de la parte 1 (Ana)" }));
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la parte?" });
    expect(within(dialog).getByText("Se borra el cobro de 5,00 € (Efectivo) y la parte vuelve a quedar sin cobrar.")).toBeInTheDocument();

    // Otro aparato corrige la parte: ahora es un Bizum de 7 €
    parts.view.mockResolvedValue(view({
      parts: [{ ...PARTS[0], paymentMethod: "BIZUM", priceCents: 700, paidAt: "2026-10-28T09:00:00.000Z" }, ...PARTS.slice(1)],
    }));
    await qc.invalidateQueries({ queryKey: ["booking-parts", "c1", "b1"] });
    await waitFor(() => expect(parts.view).toHaveBeenCalledTimes(2));
    expect(within(dialog).getByText("Se borra el cobro de 5,00 € (Efectivo) y la parte vuelve a quedar sin cobrar.")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", [
        { partId: "p1", expected: { method: "CASH", amountCents: 500, paidAt: "2026-10-28T08:00:00.000Z" } },
      ]),
    );
  });

  it.each([
    ["DEBT", "¿Quitar la deuda de la parte?", "Quitar la deuda"],
    ["INVITED", "¿Quitar la invitación de la parte?", "Quitar la invitación"],
  ] as const)(
    "quitar una parte %s que otro aparato ya había cambiado (409): avisa con el mensaje del back, recarga y cierra la confirmación",
    async (status, title, confirmLabel) => {
      parts.undo.mockRejectedValue(CHANGED);
      parts.view.mockResolvedValue(view({
        parts: [part(1, { status, customerName: "Ana", ...(status === "DEBT" ? { debtId: "d1", debtStatus: "OPEN" } : { reason: "Cortesía" }) }), ...PARTS.slice(1)],
      }));
      const { user, onChanged } = renderSection(WITH_PARTS);
      await screen.findByRole("listitem", { name: "Parte 1" });
      await user.click(within(partRow(1)).getByRole("button", { name: "Más acciones de la parte 1 (Ana)" }));
      await user.click(await screen.findByRole("menuitem", { name: "Deshacer" }));
      const dialog = await screen.findByRole("alertdialog", { name: title });
      await user.click(within(dialog).getByRole("button", { name: confirmLabel }));

      await waitFor(() => expect(parts.undo).toHaveBeenCalledWith("c1", "b1", "p1", { status }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
      expect(onChanged).toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    },
  );

  it("«⋯ Deshacer» de una parte a deber no es un cobro: quita la deuda con la guarda del estado visto", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "DEBT", customerName: "Ana", debtId: "d1", debtStatus: "OPEN" }), ...PARTS.slice(1)] }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await user.click(within(partRow(1)).getByRole("button", { name: "Más acciones de la parte 1 (Ana)" }));
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar la deuda de la parte?" });
    await user.click(within(dialog).getByRole("button", { name: "Quitar la deuda" }));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledWith("c1", "b1", "p1", { status: "DEBT" }));
    expect(parts.undoPayments).not.toHaveBeenCalled();
  });

  it("recepción no deshace ni devuelve la parte que se cobró otro día", async () => {
    state.roles = ["RECEPTION"];
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "PAID", customerName: "Ana", paymentMethod: "CASH", paidAt: "2026-10-27T17:00:00.000Z" }), ...PARTS.slice(1)] }));
    renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(partRow(1)).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("el Bizum de una parte pregunta el móvil en su fila y cobra al elegirlo", async () => {
    parts.pay.mockResolvedValue(paidNow(["p3"], { paymentMethod: "BIZUM", bizumPartnerId: null }));
    const { user } = renderSection(WITH_PARTS);
    await waitFor(() => expect(within(partRow(3)).getByRole("radio", { name: "Bizum" })).toBeInTheDocument());
    await user.click(within(partRow(3)).getByRole("radio", { name: "Bizum" }));
    const receivers = within(partRow(3)).getByRole("radiogroup", { name: "¿A qué móvil llegó el Bizum de parte 3?" });
    await user.click(within(receivers).getByRole("radio", { name: "Móvil del club" }));

    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p3"], method: "BIZUM", bizumPartnerId: null }),
    );
    await waitFor(() =>
      expect(lastUndo().message).toBe("Cobrado: 5,00 € por Bizum al móvil del club · Parte 3 · Reserva de Carlos Fernández"),
    );
  });

  it("abajo, los totales con «Por cobrar»", async () => {
    renderSection(WITH_PARTS);
    const totals = await screen.findByLabelText("Totales de la reserva");
    expect(within(totals).getByText("Por cobrar").nextSibling).toHaveTextContent("15,00 €");
    expect(within(totals).getByText("Cobrado").nextSibling).toHaveTextContent("5,00 €");
  });
});

// ── Las reglas de cada acción de una parte (las que probaba el cobro anterior) ──

describe("Partes: precio, deuda, invitación y devolución", () => {
  const PRICE_OPTIONS = [{ partPriceId: "pp-alumno", name: "Alumno", kind: "STUDENT" as const, perCourt: false, priceCents: 350 }];
  const menuOf = (user: ReturnType<typeof userEvent.setup>, n: number) =>
    user.click(within(partRow(n)).getByRole("button", { name: new RegExp(`^Más acciones de la parte ${n}`) }));
  const choose = async (user: ReturnType<typeof userEvent.setup>, n: number, item: string) => {
    await menuOf(user, n);
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  /** Cuatro partes sin cobrar y sin nombre, como las deja «Repartir». */
  const allPending = (patch: Partial<BookingPartsView> = {}) => view({ parts: [part(1), part(2), part(3), part(4)], ...patch });
  const PAID_TODAY = part(1, { status: "PAID", customerName: "Ana", paymentMethod: "CASH", paidAt: "2026-10-28T08:00:00.000Z", paidByName: "Marta" });

  beforeEach(() => {
    parts.update.mockResolvedValue(view());
    parts.invite.mockResolvedValue(view());
    parts.debt.mockResolvedValue(view());
    parts.refund.mockResolvedValue(view());
    parts.removeAll.mockResolvedValue(view({ parts: [] }));
  });

  it("una parte de un alumno ofrece, con un toque, el precio de alumno; las demás no", async () => {
    parts.view.mockResolvedValue(
      allPending({ priceOptions: PRICE_OPTIONS, parts: [part(1, { isStudent: true, customerName: "Lucía" }), part(2)] }),
    );
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(partRow(1)).getByText("Alumno")).toBeInTheDocument();

    await menuOf(user, 2);
    expect(screen.queryByRole("menuitem", { name: /Precio de alumno/ })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await menuOf(user, 1);
    await user.click(await screen.findByRole("menuitem", { name: "Precio de alumno · 3,50 €" }));
    await waitFor(() =>
      expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { kind: "SPECIAL", partPriceId: "pp-alumno" }),
    );
  });

  it("el precio Socio solo se ofrece si el back lo ofrece; los precios con nombre del club, siempre", async () => {
    parts.view.mockResolvedValue(allPending({ priceOptions: PRICE_OPTIONS, member: { discountPercent: 10, offered: true } }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Otro precio");
    const dialog = await screen.findByRole("dialog", { name: "Precio de la parte 1" });
    const price = within(dialog).getByRole("combobox", { name: "Precio" });
    expect(within(price).getByRole("option", { name: "Socio (−10 %)" })).toBeInTheDocument();
    expect(within(price).getByRole("option", { name: "Alumno · 3,50 €" })).toBeInTheDocument();
  });

  it("sin el precio Socio ofrecido, el selector no lo trae", async () => {
    parts.view.mockResolvedValue(allPending({ priceOptions: PRICE_OPTIONS, member: { discountPercent: 10, offered: false } }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Otro precio");
    const price = within(await screen.findByRole("dialog", { name: "Precio de la parte 1" })).getByRole("combobox", { name: "Precio" });
    expect(within(price).queryByRole("option", { name: /Socio/ })).not.toBeInTheDocument();
  });

  it("«Otro precio» pide importe y motivo, y no se aplica sin motivo", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Otro precio");
    const dialog = await screen.findByRole("dialog", { name: "Precio de la parte 1" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Precio" }), "Otro precio…");

    const amount = within(dialog).getByLabelText("Importe");
    await user.clear(amount);
    await user.type(amount, "3,25");
    await user.click(within(dialog).getByRole("button", { name: "Aplicar precio" }));
    expect(parts.update).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Motivo")).toHaveAccessibleDescription(expect.stringContaining("Escribe el motivo del otro precio"));

    await user.type(within(dialog).getByLabelText("Motivo"), "Cuadre");
    await user.click(within(dialog).getByRole("button", { name: "Aplicar precio" }));
    await waitFor(() =>
      expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { kind: "CUSTOM", priceCents: 325, reason: "Cuadre" }),
    );
  });

  it("«Queda a deber» en una parte con nombre apunta la deuda sin preguntar; si nace vencida, avisa de que va a largo plazo y por qué", async () => {
    parts.view.mockResolvedValue(allPending({ parts: [part(1, { customerName: "Ana", clubCustomerId: "cc1" }), part(2), part(3), part(4)] }));
    parts.debt.mockResolvedValue(view({ debtNotice: { longTermAuto: true, expiryDays: 10 } }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Queda a deber");

    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", {}));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("Se apunta como de largo plazo porque ya ha pasado el plazo de 10 días"),
    );
  });

  it("«Queda a deber» en una parte sin nadie pide quién debe", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Queda a deber");
    expect(parts.debt).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });
    const confirm = within(dialog).getByRole("button", { name: "Apuntar la deuda" });
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByRole("combobox", { name: /Quién debe/ }), "Pepe");
    await user.click(await screen.findByRole("option", { name: 'Usar "Pepe" sin ficha' }));
    // Elegido, pero aún sin apuntar
    expect(parts.debt).not.toHaveBeenCalled();
    await user.click(confirm);
    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", { personName: "Pepe" }));
  });

  it("«Queda a deber» con un nombre de más de 80 letras no se manda: el back lo rechazaría", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Queda a deber");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });

    const long = "A".repeat(81);
    await user.click(within(dialog).getByRole("combobox", { name: /Quién debe/ }));
    await user.paste(long);
    await user.click(await screen.findByRole("option", { name: /sin ficha/ }));
    expect(within(dialog).getByText("El nombre admite hasta 80 letras")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Apuntar la deuda" });
    expect(confirm).toBeDisabled();
    expect(parts.debt).not.toHaveBeenCalled();

    // Con otro nombre que sí cabe, se puede apuntar
    await user.click(within(dialog).getByRole("button", { name: "Cambiar Quién debe" }));
    await user.type(within(dialog).getByRole("combobox", { name: /Quién debe/ }), "Pepe");
    await user.click(await screen.findByRole("option", { name: 'Usar "Pepe" sin ficha' }));
    expect(confirm).toBeEnabled();
  });

  it("«Queda a deber»: elegir un cliente de la lista no apunta la deuda hasta pulsar «Apuntar la deuda»", async () => {
    customers.list.mockResolvedValue({ items: [{ id: "cc9", name: "Marta Ruiz", phone: "600" }], total: 1, page: 1, pageSize: 6 });
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Queda a deber");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });

    await user.type(within(dialog).getByRole("combobox", { name: /Quién debe/ }), "Marta");
    await user.click(await screen.findByRole("option", { name: /^Marta Ruiz/ }));
    // Elegido, pero aún sin apuntar
    expect(parts.debt).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole("button", { name: "Apuntar la deuda" });
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", { clubCustomerId: "cc9" }));
  });

  it("«Poner nombre»: elegir un cliente del club lo pone en la parte al pulsar «Guardar»", async () => {
    customers.list.mockResolvedValue({ items: [{ id: "cc9", name: "Marta Ruiz", phone: "600" }], total: 1, page: 1, pageSize: 6 });
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Poner nombre");
    const dialog = await screen.findByRole("dialog", { name: "Quién es la parte 1" });

    await user.type(within(dialog).getByRole("combobox", { name: /Cliente o nombre/ }), "Marta");
    await user.click(await screen.findByRole("option", { name: /^Marta Ruiz/ }));
    expect(parts.update).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { clubCustomerId: "cc9", label: null }));
  });

  it("«Poner nombre»: un nombre sin ficha va como nombre de la parte, sin cliente", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Poner nombre");
    const dialog = await screen.findByRole("dialog", { name: "Quién es la parte 1" });

    await user.type(within(dialog).getByRole("combobox", { name: /Cliente o nombre/ }), "Pepe");
    await user.click(await screen.findByRole("option", { name: 'Usar "Pepe" sin ficha' }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { label: "Pepe", clubCustomerId: null }));
  });

  it("«Poner nombre»: «Guardar» sin elegir a nadie lo dice y no manda nada; con más de 60 letras tampoco", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Poner nombre");
    const dialog = await screen.findByRole("dialog", { name: "Quién es la parte 1" });

    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(within(dialog).getByText("Escribe el nombre o elige un cliente")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("combobox", { name: /Cliente o nombre/ }));
    await user.paste("B".repeat(61));
    await user.click(await screen.findByRole("option", { name: /sin ficha/ }));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(within(dialog).getByText("El nombre admite hasta 60 letras")).toBeInTheDocument();
    expect(parts.update).not.toHaveBeenCalled();
  });

  it("«Cambiar el nombre» ofrece «Quitar el nombre», que deja la parte sin nadie", async () => {
    parts.view.mockResolvedValue(allPending({ parts: [part(1, { customerName: "Ana" }), part(2), part(3), part(4)] }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Cambiar el nombre");
    const dialog = await screen.findByRole("dialog", { name: "Quién es la parte 1" });
    await user.click(within(dialog).getByRole("button", { name: "Quitar el nombre" }));
    await waitFor(() => expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { clubCustomerId: null, label: null }));
  });

  it("«Invitar» pide el motivo (3 caracteres como mínimo) y no confirma al abrir", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Invitar");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Invitar a la parte 1?" });
    const reason = within(dialog).getByLabelText("Motivo");
    const confirm = within(dialog).getByRole("button", { name: "Marcar como invitada" });
    expect(confirm).toBeDisabled();

    await user.type(reason, "ab");
    expect(confirm).toBeDisabled();
    await user.type(reason, "c");
    expect(confirm).toBeEnabled();
    await user.clear(reason);
    await user.type(reason, "Cumpleaños");
    await user.click(confirm);
    await waitFor(() => expect(parts.invite).toHaveBeenCalledWith("c1", "b1", "p1", "Cumpleaños"));
  });

  it("«Devolver» pide el motivo (3 caracteres como mínimo) y manda el importe", async () => {
    parts.view.mockResolvedValue(view({ parts: [PAID_TODAY, ...PARTS.slice(1)] }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await choose(user, 1, "Devolver");
    const dialog = await screen.findByRole("alertdialog", { name: "¿Devolver dinero de esta parte?" });
    const confirm = within(dialog).getByRole("button", { name: "Devolver" });
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByLabelText("Motivo de la devolución"), "ab");
    expect(confirm).toBeDisabled();
    await user.clear(within(dialog).getByLabelText("Motivo de la devolución"));
    await user.type(within(dialog).getByLabelText("Motivo de la devolución"), "Cobro por error");
    const amount = within(dialog).getByLabelText("Importe a devolver");
    await user.clear(amount);
    await user.type(amount, "2");
    await user.click(confirm);
    await waitFor(() => expect(parts.refund).toHaveBeenCalledWith("c1", "b1", "p1", 200, "Cobro por error"));
  });

  it("recepción deshace un cobro de hoy y una parte invitada; el cobro sin fecha (lo borró el plazo) solo lo deshace quien tiene Cuentas", async () => {
    state.roles = ["RECEPTION"];
    parts.view.mockResolvedValue(
      view({ parts: [PAID_TODAY, part(2, { status: "INVITED", reason: "Cumpleaños" }), part(3, { status: "PAID", paymentMethod: "CASH", paidAt: null }), part(4)] }),
    );
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });

    await menuOf(user, 1);
    expect(await screen.findByRole("menuitem", { name: "Deshacer" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await menuOf(user, 2);
    expect(await screen.findByRole("menuitem", { name: "Deshacer" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(within(partRow(3)).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("un cobro de hoy se devuelve con la caja: recepción, sin el área Cuentas, también ve «Devolver»", async () => {
    state.roles = ["RECEPTION"];
    parts.view.mockResolvedValue(view({ parts: [PAID_TODAY, ...PARTS.slice(1)] }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await menuOf(user, 1);
    expect(await screen.findByRole("menuitem", { name: "Devolver" })).toBeInTheDocument();
  });

  it("el cobro sin fecha lo deshace el gestor (área Cuentas)", async () => {
    state.roles = ["MANAGER"];
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "PAID", customerName: "Ana", paymentMethod: "CASH", paidAt: null }), ...PARTS.slice(1)] }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await menuOf(user, 1);
    expect(await screen.findByRole("menuitem", { name: "Deshacer" })).toBeInTheDocument();
  });

  it("«Volver a cobrar entera» pide confirmación (con el foco en «Volver») y quita las partes; con una parte cobrada no se ofrece", async () => {
    parts.view.mockResolvedValue(allPending());
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    await user.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Volver a cobrar la reserva entera?" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus());
    expect(parts.removeAll).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Cobrar entera" }));
    await waitFor(() => expect(parts.removeAll).toHaveBeenCalledWith("c1", "b1"));
  });

  it("con una parte ya cobrada no se ofrece volver a cobrar entera", async () => {
    renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(screen.queryByRole("button", { name: "Volver a cobrar entera" })).not.toBeInTheDocument();
  });

  it("un error del back al cobrar una parte se enseña con su mensaje en castellano", async () => {
    parts.pay.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_DISABLED" }));
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 2" });
    await user.click(within(partRow(2)).getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/no está activado en este club/)));
  });

  describe("con el módulo apagado y partes ya creadas", () => {
    beforeEach(() => {
      state.accounts = false;
    });

    it("la hoja sigue ahí y se puede cobrar, pero no repartir de nuevo ni pedir socios", async () => {
      parts.view.mockResolvedValue(allPending());
      const { user } = renderSection(WITH_PARTS);
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(screen.queryByRole("button", { name: "Cambiar el reparto" })).not.toBeInTheDocument();
      expect(accounts.partners.list).not.toHaveBeenCalled();

      await user.click(within(partRow(2)).getByRole("radio", { name: "Efectivo" }));
      await waitFor(() => expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2"], method: "CASH" }));
    });

    it("quitar el reparto sigue permitido", async () => {
      parts.view.mockResolvedValue(allPending());
      const { user } = renderSection(WITH_PARTS);
      await screen.findByRole("listitem", { name: "Parte 1" });
      await user.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cobrar entera" }));
      await waitFor(() => expect(parts.removeAll).toHaveBeenCalledWith("c1", "b1"));
    });
  });

  describe("el reparto («Repartir por jugadores» y «Cambiar el reparto»)", () => {
    beforeEach(() => {
      parts.view.mockResolvedValue(view({ parts: [], totals: { ...view().totals, partsCents: 0, collectedCents: 0, pendingCents: 0 } }));
    });

    it("sale con 4 jugadores y se puede cambiar el número", async () => {
      const { user } = renderSection(BOOKING);
      const players = await screen.findByLabelText("Jugadores");
      expect(players).toHaveValue(4);
      await user.clear(players);
      await user.type(players, "3");
      await user.click(screen.getByRole("button", { name: "Repartir por jugadores" }));
      await waitFor(() => expect(parts.split).toHaveBeenCalledWith("c1", "b1", 3));
    });

    it.each(["9", "0"])("no deja repartir entre %s jugadores: dice entre cuántos se puede y no manda nada", async (n) => {
      const { user } = renderSection(BOOKING);
      const players = await screen.findByLabelText("Jugadores");
      await user.clear(players);
      await user.type(players, n);
      await user.click(screen.getByRole("button", { name: "Repartir por jugadores" }));
      expect(parts.split).not.toHaveBeenCalled();
      expect(players).toHaveAccessibleDescription(expect.stringContaining("Pon entre 1 y 8 jugadores."));
    });
  });
});

// ── Deshacer el cobro y quitar el bono: la confirmación y sus consecuencias (lo que probaba la ficha de hoy, E0-3 y E0-3b) ──

describe("Deshacer el cobro de la reserva: la confirmación", () => {
  const PAID = { ...BOOKING, paymentMethod: "CASH", paidAt: "2026-10-27T10:00:00.000Z", paidAmountCents: 1800 } as Booking;
  const GUARD = { method: "CASH", amountCents: 1800, paidAt: "2026-10-27T10:00:00.000Z" };
  const openUndo = async (booking: Booking = PAID) => {
    const view = renderSection(booking);
    await view.user.click(screen.getByRole("button", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    return { ...view, dialog };
  };

  it("al pulsarlo no manda nada: dice el importe cobrado, el método y qué pasa con la caja y el cierre del día", async () => {
    const { dialog } = await openUndo();
    expect(dialog).toHaveAccessibleDescription(
      "Cobro de 18,00 € (Efectivo). La reserva vuelve a quedar sin cobrar. " +
        "Ese cobro deja de salir en la caja del día en que se cobró; no se apunta como una devolución. " +
        "Si ese día ya estaba cerrado, su cierre saldrá como «Ha cambiado después del cierre». " +
        "Podrás volver a cobrarla.",
    );
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("el foco inicial va a «Volver», la opción segura (no a «Deshacer el cobro»)", async () => {
    const { dialog } = await openUndo();
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus());
    expect(within(dialog).getByRole("button", { name: "Deshacer el cobro" })).not.toHaveFocus();
  });

  it("«Volver» cierra sin tocar el cobro", async () => {
    const { user, dialog } = await openUndo();
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("«Deshacer el cobro» la deja pendiente en el back, avisa y cierra el diálogo", async () => {
    const { user, dialog, onChanged } = await openUndo();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: GUARD }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Cobro deshecho");
    expect(onChanged).toHaveBeenCalled();
  });

  it("un Bizum lleva también a qué móvil llegó, para no deshacer uno que otro corrigió", async () => {
    const { user, dialog } = await openUndo({ ...PAID, paymentMethod: "BIZUM", bizumPartnerId: "s9", bizumPartnerName: "Socio B" } as Booking);
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining("Cobro de 18,00 € (Bizum · Socio B)."));
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: { ...GUARD, method: "BIZUM", bizumPartnerId: "s9" } }),
    );
  });

  it("sin fecha de cobro (reserva antigua), con la guarda y `paidAt: null`; no habla de la caja ni del cierre", async () => {
    const { user, dialog } = await openUndo({ ...PAID, paidAt: null } as Booking);
    expect(dialog).toHaveAccessibleDescription("Cobro de 18,00 € (Efectivo). La reserva vuelve a quedar sin cobrar. Podrás volver a cobrarla.");
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: { ...GUARD, paidAt: null } }),
    );
  });

  it("si el back falla, avisa con el motivo del back y el diálogo se cierra (la sección sigue cobrada, a la vista)", async () => {
    markPaid.mockRejectedValue(new ApiError("El día está cerrado", 400));
    const { user, dialog } = await openUndo();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El día está cerrado"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(markPaid).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    // No se perdió nada de vista: sigue cobrada y se puede volver a intentar
    expect(screen.getByRole("button", { name: "Deshacer el cobro" })).toBeInTheDocument();
  });

  it("si la reserva cambia con el diálogo abierto y ya no está cobrada, el diálogo se cierra y no se deshace nada", async () => {
    const { dialog, update } = await openUndo();
    expect(dialog).toBeInTheDocument();
    // Otro gestor la deja pendiente y la ficha se refresca
    update({ ...PAID, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null } as Booking);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("si después la reserva vuelve a estar cobrada, el diálogo no se abre solo", async () => {
    const { update } = await openUndo();
    update({ ...PAID, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null } as Booking);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    // Alguien la vuelve a cobrar: vuelve el botón, pero no el diálogo
    update(PAID);
    expect(await screen.findByRole("button", { name: "Deshacer el cobro" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(markPaid).not.toHaveBeenCalled();
  });
});

describe("Quitar el bono de la reserva: la confirmación", () => {
  const WITH_VOUCHER = { ...BOOKING, paymentMethod: "VOUCHER", paidAt: "2026-10-27T10:00:00.000Z", paidAmountCents: 0 } as Booking;
  // Quitar el bono es dejar la reserva pendiente (`PATCH payment`) con el cobro que se veía, como deshacer un cobro
  const GUARD = { method: "VOUCHER", amountCents: 0, paidAt: "2026-10-27T10:00:00.000Z" };
  const openRemove = async (booking: Booking = WITH_VOUCHER) => {
    const view = renderSection(booking);
    expect(screen.queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
    await view.user.click(screen.getByRole("button", { name: "Quitar el bono" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quitar el bono de la reserva?" });
    return { ...view, dialog };
  };

  it("al pulsarlo no manda nada: explica que la sesión vuelve al bono, que la reserva queda sin cobrar y que la caja no cambia", async () => {
    const { dialog } = await openRemove();
    expect(dialog).toHaveAccessibleDescription(
      "Reserva de 20,00 € pagada con una sesión de un bono. La sesión vuelve al bono y la reserva queda sin cobrar. El bono no movió dinero, así que la caja no cambia de importe. Podrás volver a cobrarla.",
    );
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("el foco inicial va a «Volver», la opción segura", async () => {
    const { dialog } = await openRemove();
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus());
  });

  it("«Volver» cierra sin quitar nada", async () => {
    const { user, dialog } = await openRemove();
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(markPaid).not.toHaveBeenCalled();
  });

  it("«Quitar el bono» la deja pendiente por `PATCH payment` con el bono que se veía como guarda; avisa, recarga (también los bonos) y cierra", async () => {
    const { user, dialog, onChanged, qc } = await openRemove();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: GUARD }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(markPaid).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Bono quitado"));
    expect(onChanged).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: clubVouchersQK.all("c1") });
  });

  it("manda el bono tal como se veía al abrir el diálogo, no el de la ficha recargada después", async () => {
    const { user, dialog, update } = await openRemove();
    // Otro gestor se lo quitó y le puso otro bono: la ficha se refresca con otra fecha de cobro, aún con bono
    update({ ...WITH_VOUCHER, paidAt: "2026-10-28T08:00:00.000Z" } as Booking);
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledTimes(1));
    expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: GUARD });
  });

  it("un bono sin fecha de cobro (reserva antigua) va con `paidAt: null`", async () => {
    const { user, dialog } = await openRemove({ ...WITH_VOUCHER, paidAt: null } as Booking);
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: { ...GUARD, paidAt: null } }));
  });

  it("409 PAYMENT_CHANGED (otro aparato le quitó o cambió el bono): recarga la reserva, su hoja y los bonos, dice el mensaje del back y cierra", async () => {
    markPaid.mockRejectedValue(CHANGED);
    const { user, dialog, onChanged, qc } = await openRemove();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onChanged).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: clubVouchersQK.all("c1") });
    expect(toast.success).not.toHaveBeenCalled();
    expect(markPaid).toHaveBeenCalledTimes(1);
  });

  it("si el back lo rechaza por otra causa, enseña su motivo y no recarga como si hubiera cambiado", async () => {
    markPaid.mockRejectedValue(new ApiError("El día está cerrado", 400));
    const { user, dialog, onChanged } = await openRemove();
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El día está cerrado"));
    expect(onChanged).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si la reserva cambia con el diálogo abierto y ya no está pagada con bono, el diálogo se cierra y no se quita nada", async () => {
    const { update } = await openRemove();
    // Otro gestor le quita el bono y la ficha se refresca
    update({ ...WITH_VOUCHER, paymentMethod: "PENDING", paidAt: null } as Booking);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Quitar el bono" })).not.toBeInTheDocument();
    expect(markPaid).not.toHaveBeenCalled();
  });
});

describe("Quién deshace un cobro y cómo se lee uno ya hecho", () => {
  const PAID = { ...BOOKING, paymentMethod: "CASH_AT_VENUE", paidAmountCents: null } as Booking;
  const LOCKED_HINT = "Se cobró otro día: deshacer el cobro es del propietario o el gestor.";

  it("el entrenador ve la reserva cobrada, pero sin «Deshacer el cobro»", () => {
    state.roles = ["COACH"];
    renderSection({ ...PAID, paidAt: "2026-10-27T10:00:00.000Z" } as Booking);
    expect(screen.getByText(/Cobrada · 20,00 € · En el club/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deshacer el cobro/ })).not.toBeInTheDocument();
  });

  it.each([
    ["de otro día", "2026-10-27T10:00:00.000Z"],
    ["sin fecha", null],
  ])("una cobrada %s, Recepción: sin «Deshacer el cobro» y dice de quién es", (_n, paidAt) => {
    state.roles = ["RECEPTION"];
    renderSection({ ...PAID, paidAt } as Booking);
    expect(screen.getByText(LOCKED_HINT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
  });

  it("una cobrada hoy, Recepción: «Deshacer el cobro»", () => {
    state.roles = ["RECEPTION"];
    renderSection({ ...PAID, paidAt: "2026-10-28T08:00:00.000Z" } as Booking);
    expect(screen.getByRole("button", { name: "Deshacer el cobro" })).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_HINT)).not.toBeInTheDocument();
  });

  it("una cobrada otro día, Gestor: «Deshacer el cobro»", () => {
    state.roles = ["MANAGER"];
    renderSection({ ...PAID, paidAt: "2026-10-27T10:00:00.000Z" } as Booking);
    expect(screen.getByRole("button", { name: "Deshacer el cobro" })).toBeInTheDocument();
    expect(screen.queryByText(LOCKED_HINT)).not.toBeInTheDocument();
  });

  it("sin datos de cobro (el back los borra a los 6 años): lo dice, sin «()» ni botones de pago", () => {
    renderSection({ ...BOOKING, paymentMethod: null, paidAt: null } as unknown as Booking);
    expect(screen.getByText("Sin datos de cobro")).toBeInTheDocument();
    expect(screen.queryByText("()")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deshacer el cobro/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("una cobrada entera por Bizum dice a qué móvil llegó", () => {
    renderSection({
      ...BOOKING, paymentMethod: "BIZUM", paidAt: "2026-10-28T08:00:00.000Z", bizumPartnerName: "Socio B", paidAmountCents: 2000,
    } as Booking);
    expect(screen.getByText(/Cobrada · 20,00 € · Bizum · Socio B/)).toBeInTheDocument();
  });

  it("cobrada por partes, quien solo lee: con algo a deber no pone «cobrada» a secas, dice lo que queda a deber; sin deuda, lo cobrado", () => {
    state.roles = ["COACH"];
    const byParts = {
      ...BOOKING, paymentMethod: "MIXED", paidAt: "2026-10-28T08:00:00.000Z", paidAmountCents: 1500,
      partsSummary: { count: 4, paid: 3, pending: 0, debt: 1, invited: 0, debtCents: 550 },
    } as unknown as Booking;
    const { update } = renderSection(byParts);
    expect(screen.getByText("Cobrada · 5,50 € a deber")).toBeInTheDocument();
    // Cobrada por partes: ni cobrar entera, ni bono, ni deshacer el cobro
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    update({ ...byParts, partsSummary: { count: 4, paid: 3, pending: 0, debt: 0, invited: 1 } } as unknown as Booking);
    expect(screen.getByText("3 cobradas, 1 invitada")).toBeInTheDocument();
  });

  it("cobrada por partes, con Cuentas: se opera con su hoja y no se ofrece ni cobrar entera, ni bono, ni deshacer el cobro", async () => {
    const byParts = {
      ...BOOKING, paymentMethod: "MIXED", paidAt: "2026-10-28T08:00:00.000Z", paidAmountCents: 1500,
      partsSummary: { count: 4, paid: 3, pending: 0, debt: 1, invited: 0, debtCents: 550 },
    } as unknown as Booking;
    renderSection(byParts);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(screen.queryByRole("button", { name: /Deshacer el cobro|Quitar el bono/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });
});

describe("Pagar la reserva entera con un bono (lo que probaba «Pagar con bono» de hoy)", () => {
  const V1 = { id: "v1", name: "Bono 10", sessions: 10, remainingSessions: 7, expiresAt: "2026-12-18T22:59:59.999Z", paid: true };
  const V2 = { id: "v2", name: "Bono 5", sessions: 5, remainingSessions: 1, expiresAt: null, paid: false };
  const chooseVoucherMethod = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    return screen.getByRole("radiogroup", { name: "¿Qué bono?" });
  };

  it("pide los bonos de ESA reserva y enseña saldo, caducidad y si falta cobrarlos", async () => {
    vouchers.booking.usable.mockResolvedValue([V1, V2]);
    const { user } = renderSection();
    const group = await chooseVoucherMethod(user);
    expect(vouchers.booking.usable).toHaveBeenCalledWith("c1", "b1");
    expect(within(group).getByText("Bono 10")).toBeInTheDocument();
    expect(within(group).getByText("7 de 10 sesiones · Caduca el 18/12/2026")).toBeInTheDocument();
    expect(within(group).getByText("1 de 5 sesiones · Sin caducidad · sin cobrar")).toBeInTheDocument();
  });

  it("sin elegir bono no se puede pagar; al elegir uno, descuenta de ese y avisa", async () => {
    vouchers.booking.usable.mockResolvedValue([V1, V2]);
    const { user } = renderSection();
    await chooseVoucherMethod(user);
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(vouchers.booking.use).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: /Bono 5/ }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    await waitFor(() => expect(vouchers.booking.use).toHaveBeenCalledWith("c1", "b1", "v2"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado con bono · Reserva de Carlos Fernández"));
  });

  it("con un solo bono que sirve, no hay que elegir: sale ya elegido y se paga sin más", async () => {
    vouchers.booking.usable.mockResolvedValue([V1]);
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    expect(screen.queryByRole("radiogroup", { name: "¿Qué bono?" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    await waitFor(() => expect(vouchers.booking.use).toHaveBeenCalledWith("c1", "b1", "v1"));
  });

  it("con varios bonos que sirven, ninguno sale elegido y «Cobrar con bono» no manda nada", async () => {
    vouchers.booking.usable.mockResolvedValue([V1, V2]);
    const { user } = renderSection();
    const group = await chooseVoucherMethod(user);
    expect(within(group).getByRole("radio", { name: /Bono 10/ })).not.toBeChecked();
    expect(within(group).getByRole("radio", { name: /Bono 5/ })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));
    expect(vouchers.booking.use).not.toHaveBeenCalled();
  });

  it("sin ningún bono válido, no se ofrece «Bono» (queda cobrar con un método)", async () => {
    vouchers.booking.usable.mockResolvedValue([]);
    renderSection();
    await screen.findByRole("radio", { name: "Efectivo" });
    await waitFor(() => expect(vouchers.booking.usable).toHaveBeenCalled());
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });

  it("si el back lo rechaza (agotado, caducado...), enseña su mensaje, no avisa de cobro y deja volver a probar", async () => {
    vouchers.booking.usable.mockResolvedValue([V1]);
    vouchers.booking.use.mockRejectedValue(new ApiError("Ese bono está agotado", 409));
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Bono" }));
    await user.click(screen.getByRole("button", { name: "Cobrar con bono" }));

    expect(await screen.findByText("Ese bono está agotado")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cobrar con bono" })).toBeEnabled();
  });

  it("sin cliente del club no hay bono que elegir: no se pide ninguno y queda cobrar con un método", async () => {
    vouchers.booking.usable.mockResolvedValue([V1]);
    renderSection({ ...BOOKING, clubCustomerId: null, clubCustomer: null } as Booking);
    await screen.findByRole("radio", { name: "Efectivo" });
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
    expect(vouchers.booking.usable).not.toHaveBeenCalled();
  });

  it("quien no tiene caja ni reservas no ve ni cobrar ni bono", async () => {
    state.roles = ["COACH"];
    vouchers.booking.usable.mockResolvedValue([V1]);
    renderSection();
    expect(screen.queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
    expect(vouchers.booking.usable).not.toHaveBeenCalled();
  });
});
