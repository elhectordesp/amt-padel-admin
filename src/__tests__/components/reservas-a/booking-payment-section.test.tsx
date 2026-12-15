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
import { render, screen, waitFor, within } from "@testing-library/react";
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

import { BookingPaymentSection } from "@/components/admin/reservas-a/booking-payment-section";
import { toast } from "@/lib/toast";
import type { BookingPart, BookingPartsView } from "@/lib/services/booking-parts";
import type { Booking } from "@/types/bookings";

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

function renderSection(booking: Booking = BOOKING) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onChanged = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <BookingPaymentSection
        clubId="c1"
        booking={booking}
        timeZone="Europe/Madrid"
        accountsOn={state.accounts}
        treasuryOn={false}
        onChanged={onChanged}
      />
    </QueryClientProvider>,
  );
  return { user, onChanged };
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
  parts.split.mockResolvedValue(view());
  vouchers.booking.usable.mockResolvedValue([]);
  vouchers.booking.use.mockResolvedValue({ id: "b1" });
  vouchers.booking.remove.mockResolvedValue({ id: "b1" });
});

describe("Cobro de una reserva sin partes", () => {
  it("con Cuentas, Efectivo cobra a un toque sin mandar el importe y avisa con «Deshacer», que la deja sin cobrar", async () => {
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 20,00 € en efectivo · Reserva de Carlos Fernández",
      href: "/mi-club/reservas/bookings/b1",
    });
    expect(onChanged).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();

    await lastUndo().onUndo();
    expect(markPaid).toHaveBeenLastCalledWith("b1", { method: "PENDING" });
  });

  it("sin Cuentas, Efectivo cobra a un toque con el importe (la otra forma del cobro entero)", async () => {
    state.accounts = false;
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 2000 }));
    expect(screen.queryByRole("button", { name: "Repartir por jugadores" })).not.toBeInTheDocument();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó (solo socios activos) y cobra al elegirlo", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    const receivers = screen.getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receivers).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Móvil del club", "Marta"]);
    expect(markPaid).not.toHaveBeenCalled();

    await user.click(within(receivers).getByRole("radio", { name: "Marta" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "BIZUM", bizumPartnerId: "s1" }));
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
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 1500 }));
  });

  it("si falla, lo dice dentro de la ventana, sin aviso de cobro, y recarga la reserva", async () => {
    markPaid.mockRejectedValueOnce(new Error("Este cobro ha cambiado"));
    const { user, onChanged } = renderSection();
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));
    expect(await screen.findByText("Este cobro ha cambiado")).toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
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

  it("dice cómo y cuándo, y «Deshacer el cobro» pide confirmación antes de dejarla sin cobrar", async () => {
    const { user } = renderSection(PAID);
    expect(screen.getByText("Cobrada · 20,00 € · Efectivo · hoy, 10:30")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    expect(markPaid).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "PENDING" }));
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
    await waitFor(() => expect(vouchers.booking.remove).toHaveBeenCalledWith("c1", "b1"));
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
  it("«Cobrar lo que queda» cobra las partes pendientes que se ven, con sus partIds, sin «Deshacer» de varias", async () => {
    const { user } = renderSection(WITH_PARTS);
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    expect(within(rest).getByRole("list", { name: "A quién se cobra" })).toHaveTextContent("Luis");
    await user.click(within(rest).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2", "p3", "p4"], method: "CASH" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Cobrado: 15,00 € en efectivo · Reserva de Carlos Fernández"),
    );
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("una parte se cobra a un toque y el aviso la deja deshacer", async () => {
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
    expect(parts.undo).toHaveBeenCalledWith("c1", "b1", "p2");
  });

  it("«⋯ Deshacer» de una parte cobrada pide su confirmación", async () => {
    const { user } = renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(partRow(1)).getByText("Efectivo · cobró Marta")).toBeInTheDocument();

    await user.click(within(partRow(1)).getByRole("button", { name: "Más acciones de la parte 1 (Ana)" }));
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la parte?" });
    expect(parts.undo).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledWith("c1", "b1", "p1"));
  });

  it("recepción no deshace ni devuelve la parte que se cobró otro día", async () => {
    state.roles = ["RECEPTION"];
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "PAID", customerName: "Ana", paymentMethod: "CASH", paidAt: "2026-10-27T17:00:00.000Z" }), ...PARTS.slice(1)] }));
    renderSection(WITH_PARTS);
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(partRow(1)).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("el Bizum de una parte pregunta el móvil en su fila y cobra al elegirlo", async () => {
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
