/**
 * «Sin cobrar» de la Caja en A (R2b E7): lo que se debe, por persona, y el cobro
 * de cada origen con su ventana (reserva, inscripción, bono, venta, deudas del
 * club y, en la escuela, las cuotas y las clases privadas con las ventanas de
 * R4): quién puede cobrar qué, el aviso con «Deshacer» donde el cobro se
 * deshace, el doble toque (una petición), el 409 (recarga y avisa, nunca
 * reintenta) y el cobro en una inscripción cancelada. Port de `caja-page`,
 * `caja-accounts`, `caja-shop`, `caja-debts-cancelled-payment` y de las deudas
 * de `club-debts-views` (la parte de la Caja).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ClubArea, ClubStaffRole } from "@/lib/club-permissions";

const flags = vi.hoisted(() => ({ accounts: false, roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess: can } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: flags.roles,
      known: true,
      can: (area: ClubArea, level: "read" | "write" = "read") => can(flags.roles as ClubStaffRole[], area, level),
    }),
  };
});
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const admin = vi.hoisted(() => ({
  clubs: { findOne: vi.fn() },
  registrations: { updatePayment: vi.fn(), transferPayment: vi.fn() },
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: admin,
}));
const cashMock = vi.hoisted(() => ({ day: vi.fn(), debts: vi.fn() }));
vi.mock("@/lib/services/cash", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/cash")>()),
  cashService: cashMock,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const bookings = vi.hoisted(() => ({ markPaid: vi.fn() }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: { bookings },
}));
const vouchers = vi.hoisted(() => ({ setPayment: vi.fn() }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
const shop = vi.hoisted(() => ({ products: { list: vi.fn() }, sales: { list: vi.fn(), pay: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/lib/services/shop", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/shop")>()),
  shopService: shop,
}));
const debtsSvc = vi.hoisted(() => ({ pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debtsSvc,
}));
const school = vi.hoisted(() => ({
  fees: { collect: vi.fn(), undoCollection: vi.fn() },
  privateClasses: { vouchers: vi.fn(), pay: vi.fn(), unpay: vi.fn() },
}));
vi.mock("@/lib/services/school-billing", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/school-billing")>()),
  schoolBillingService: school,
}));

import { CajaPending, pendingCount } from "@/components/admin/caja-a/caja-pending";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { Debts } from "@/lib/services/cash";
import type { SchoolFeePayment } from "@/types/school-billing";
import { paidDebtsOf, paidVoucherOf } from "../../golden/club-money-rows";
import { feeOf } from "../../golden/school-fee-rows";

const asRole = (...roles: string[]) => {
  flags.roles = roles;
};

const BOOKING_LINE = { source: "BOOKING", refId: "b9", concept: "Reserva Pista 2", date: "2026-11-09T09:00:00.000Z", amountCents: 1800 } as const;
const REGISTRATION_LINE = {
  source: "REGISTRATION", refId: "r9", concept: "Inscripción Open", date: "2026-11-14T00:00:00.000Z", amountCents: 1000,
  slot: "partner", playerId: "u-eva",
} as const;
const DEBTS: Debts = {
  totalCents: 2800,
  people: [{
    key: "user:u1", name: "Luis", userId: "u1", customerId: null, totalCents: 2800,
    items: [BOOKING_LINE, REGISTRATION_LINE],
  }],
};

const clubDebtItem = (extra: Record<string, unknown> = {}) => ({
  source: "CLUB_DEBT", refId: "d1", concept: "Bolas", date: "2026-12-01T00:00:00.000Z", amountCents: 450,
  dayNumber: 5, lastDay: false, expiryDays: 10, longTerm: false, ...extra,
});
const debtsOf = (...items: Record<string, unknown>[]): Debts => ({
  people: [{
    key: "customer:c1", name: "Ana", userId: null, customerId: "c1",
    totalCents: items.reduce((s, i) => s + (i.amountCents as number), 0), items: items as never,
  }],
  totalCents: items.reduce((s, i) => s + (i.amountCents as number), 0),
});

const SCHOOL_DEBTS: Debts = {
  totalCents: 7500,
  people: [{
    key: "customer:cc9", name: "Marta", userId: null, customerId: "cc9", totalCents: 7500,
    items: [
      { source: "SCHOOL_FEE", refId: "f9", concept: "Cuota Iniciación · 2026-11", date: "2026-10-31T23:00:00.000Z", amountCents: 4500 },
      { source: "PRIVATE_CLASS", refId: "st9", concept: "Clase privada Pista 2", date: "2026-11-09T16:00:00.000Z", amountCents: 3000, privateClassId: "pc9" },
    ],
  }],
};

function renderPending() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <CajaPending clubId="club-1" timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
  const refreshed = () => invalidate.mock.calls.map(([filters]) => JSON.stringify((filters as { queryKey: unknown }).queryKey));
  return { user, invalidate, refreshed };
}

/** El «Cobrar» de la línea con ese concepto. */
const collectOf = (concept: string) => screen.findByRole("button", { name: `Cobrar ${concept}` });
/** Lo último que se pasó a `toast.undo`. */
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];

beforeEach(() => {
  vi.resetAllMocks();
  flags.accounts = false;
  flags.roles = ["OWNER"];
  admin.clubs.findOne.mockImplementation(async () => ({ id: "club-1", timezone: "Europe/Madrid", accountsEnabled: flags.accounts }));
  accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Marta", active: true }, { id: "s2", name: "Antiguo", active: false }]);
  cashMock.debts.mockResolvedValue(DEBTS);
  bookings.markPaid.mockResolvedValue({});
  admin.registrations.updatePayment.mockResolvedValue({});
  admin.registrations.transferPayment.mockResolvedValue({});
  school.privateClasses.vouchers.mockResolvedValue([]);
});

describe("lo que se debe", () => {
  it("agrupado por persona, con su total y el resumen de todo lo que se debe", async () => {
    renderPending();
    expect(await screen.findByRole("heading", { name: "Luis" })).toBeInTheDocument();
    expect(screen.getByText("Reserva Pista 2")).toBeInTheDocument();
    expect(screen.getByText("Inscripción Open")).toBeInTheDocument();
    expect(screen.getByText(/1 persona/)).toHaveTextContent("Total sin cobrar: 28,00 €");
    const table = screen.getByRole("table", { name: "Pendiente de Luis" });
    expect(within(table).getByText("18,00 €")).toBeInTheDocument();
    expect(within(table).getByText("10,00 €")).toBeInTheDocument();
    expect(cashMock.debts).toHaveBeenCalledWith("club-1");
  });

  it("nadie debe nada: lo dice", async () => {
    cashMock.debts.mockResolvedValue({ people: [], totalCents: 0 });
    renderPending();
    expect(await screen.findByText("Nada pendiente de cobro")).toBeInTheDocument();
  });

  it("mientras llega, un esqueleto; si falla, lo dice y «Reintentar» lo vuelve a pedir", async () => {
    cashMock.debts.mockRejectedValueOnce(new Error("caído"));
    renderPending();
    expect(await screen.findByText("No se pudo cargar lo que está sin cobrar")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Reserva Pista 2")).toBeInTheDocument();
    expect(cashMock.debts).toHaveBeenCalledTimes(2);
  });

  it("el número de la pestaña cuenta las líneas de todas las personas", () => {
    expect(pendingCount([])).toBe(0);
    expect(pendingCount([...DEBTS.people, ...SCHOOL_DEBTS.people])).toBe(4);
  });

  it("con un rol sin escritura en caja ni reservas (Entrenador): ve lo que se debe, sin «Cobrar»", async () => {
    asRole("COACH");
    renderPending();
    expect(await screen.findByText("Reserva Pista 2")).toBeInTheDocument();
    expect(screen.getByText("Inscripción Open")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
  });

  it("con Recepción: un «Cobrar» por cada deuda", async () => {
    asRole("RECEPTION");
    renderPending();
    await screen.findByText("Reserva Pista 2");
    expect(screen.getAllByRole("button", { name: /^Cobrar / })).toHaveLength(2);
  });

  it("la parte sin cobrar de una reserva se abre en su reserva: no tiene cobro suelto", async () => {
    cashMock.debts.mockResolvedValue({
      totalCents: 1000,
      people: [{
        key: "c:cc1", name: "Ana", userId: null, customerId: "cc1", totalCents: 1000,
        items: [{ source: "BOOKING_PART", refId: "p3", bookingId: "b8", concept: "Pista 3 · 09/11 18:00", date: "2026-11-09T17:00:00.000Z", amountCents: 1000 }],
      }],
    });
    renderPending();
    const link = await screen.findByRole("link", { name: /Abrir la reserva/ });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b8");
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  });
});

describe("las deudas del club", () => {
  it("la línea lleva «Día n de N» y el último día se resalta", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(clubDebtItem(), clubDebtItem({ refId: "d2", dayNumber: 10, lastDay: true })));
    renderPending();
    expect(await screen.findByText("Día 5 de 10")).toBeInTheDocument();
    expect(screen.getByText("Último día")).toBeInTheDocument();
  });

  it("el botón de la persona dice «Cobrar deudas (X €)» con lo que suman solo sus deudas del club", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(
      clubDebtItem(),
      clubDebtItem({ refId: "d2", amountCents: 900 }),
      { source: "VOUCHER", refId: "v1", concept: "Bono", date: "2026-11-01T00:00:00.000Z", amountCents: 5000 },
    ));
    renderPending();
    expect(await screen.findByRole("button", { name: /Cobrar deudas \(13,50/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar todo/ })).not.toBeInTheDocument();
  });

  it("cobrar las deudas de la persona cobra solo sus deudas del club, con un método, y avisa con «Deshacer»", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(
      clubDebtItem(),
      clubDebtItem({ refId: "d2", amountCents: 900 }),
      { source: "VOUCHER", refId: "v1", concept: "Bono", date: "2026-11-01T00:00:00.000Z", amountCents: 5000 },
    ));
    debtsSvc.pay.mockImplementation((_club: string, input: { debtIds: string[]; method: never }) =>
      Promise.resolve(paidDebtsOf(input.debtIds, input.method)));
    const { user, refreshed } = renderPending();
    await user.click(await screen.findByRole("button", { name: /Cobrar deudas/ }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() => expect(debtsSvc.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1", "d2"], method: "CARD" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({ href: "/mi-club/cuentas?tab=deudas", hrefLabel: "Abrir las deudas" });
    expect(refreshed()).toContain(JSON.stringify(["club-cash"]));
    expect(bookings.markPaid).not.toHaveBeenCalled();
  });

  it("«Cobrar» de una línea cobra solo esa deuda", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(clubDebtItem(), clubDebtItem({ refId: "d2", concept: "Grips", amountCents: 900 })));
    debtsSvc.pay.mockImplementation((_club: string, input: { debtIds: string[]; method: never }) =>
      Promise.resolve(paidDebtsOf(input.debtIds, input.method)));
    const { user } = renderPending();
    await user.click(await collectOf("Bolas"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Ana · Bolas");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(debtsSvc.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1"], method: "CASH" }));
  });

  it("sin deudas del club, no hay «Cobrar deudas»", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(
      { source: "VOUCHER", refId: "v1", concept: "Bono", date: "2026-11-01T00:00:00.000Z", amountCents: 5000 },
    ));
    renderPending();
    await screen.findByText("Bono");
    expect(screen.queryByRole("button", { name: /Cobrar (todo|deudas)/ })).not.toBeInTheDocument();
  });

  it("doble toque en el método: una sola petición", async () => {
    cashMock.debts.mockResolvedValue(debtsOf(clubDebtItem()));
    let finish: (value: unknown) => void = () => {};
    debtsSvc.pay.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { user } = renderPending();
    await user.click(await collectOf("Bolas"));
    const cash = within(await screen.findByRole("dialog", { name: "Cobrar deuda" })).getByRole("radio", { name: "Efectivo" });
    await user.click(cash);
    await user.click(cash);
    finish(paidDebtsOf(["d1"], "CASH"));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(debtsSvc.pay).toHaveBeenCalledTimes(1);
  });

  it("409 (otro aparato ya la cobró): recarga la Caja, dice el mensaje del back y cierra, sin reintentar", async () => {
    const message = "Alguna deuda ya no está abierta: no se ha cobrado ninguna";
    cashMock.debts.mockResolvedValue(debtsOf(clubDebtItem()));
    debtsSvc.pay.mockRejectedValue(new ApiError(message, 409, "CLUB_DEBT_STATE"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Bolas"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar deuda" })).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toContain(JSON.stringify(["club-cash"]));
    expect(debtsSvc.pay).toHaveBeenCalledTimes(1);
    expect(toast.undo).not.toHaveBeenCalled();
  });
});

describe("cobrar una reserva", () => {
  const PAID = { paymentMethod: "BIZUM", paidAmountCents: 1750, priceCents: 1800, paidAt: "2026-11-10T10:00:00.000Z", bizumPartnerId: "s1" };

  it("con otro importe y por Bizum a un socio: el método, el importe y la guarda de cobro, en markPaid", async () => {
    flags.accounts = true;
    bookings.markPaid.mockResolvedValue(PAID);
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Reserva Pista 2"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar reserva" });
    expect(dialog).toHaveAccessibleDescription("Luis · Reserva Pista 2");
    const amount = within(dialog).getByRole("textbox", { name: "Importe de Luis" });
    expect(amount).toHaveValue("18,00");
    await user.clear(amount);
    await user.type(amount, "17,50");
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    await user.click(await within(dialog).findByRole("radio", { name: "Marta" }));
    // Con el importe cambiado, el método solo elige: no se cobra solo
    expect(bookings.markPaid).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Cobrar 17,50 €" }));

    // Solo si sigue sin cobrar y con el precio que se veía
    await waitFor(() =>
      expect(bookings.markPaid).toHaveBeenCalledWith("b9", {
        method: "BIZUM", amountCents: 1750, bizumPartnerId: "s1", expected: { method: "PENDING", amountCents: 1800 },
      }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 17,50 € por Bizum a Marta · Reserva de Luis",
      href: "/mi-club/reservas/bookings/b9",
      hrefLabel: "Abrir la reserva",
    });
    expect(refreshed()).toEqual(expect.arrayContaining([
      JSON.stringify(["club-cash"]), JSON.stringify(["bookings", "list"]), JSON.stringify(["bookings", "detail", "b9"]),
    ]));
  });

  it("el «Deshacer» del aviso quita ese cobro y no otro: con lo que devolvió el back", async () => {
    bookings.markPaid.mockResolvedValueOnce({ paymentMethod: "CASH", paidAmountCents: 1800, priceCents: 1800, paidAt: "2026-11-10T10:00:00.000Z" });
    const { user } = renderPending();
    await user.click(await collectOf("Reserva Pista 2"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar reserva" })).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(bookings.markPaid).toHaveBeenCalledWith("b9", { method: "CASH", amountCents: 1800, expected: { method: "PENDING", amountCents: 1800 } });

    bookings.markPaid.mockResolvedValueOnce({});
    await lastUndo().onUndo();
    expect(bookings.markPaid).toHaveBeenLastCalledWith("b9", {
      method: "PENDING", expected: { method: "CASH", amountCents: 1800, paidAt: "2026-11-10T10:00:00.000Z" },
    });
  });

  it("sin Cuentas, el Bizum cobra a un toque y no pregunta a qué móvil", async () => {
    const { user } = renderPending();
    await user.click(await collectOf("Reserva Pista 2"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar reserva" });
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    await waitFor(() =>
      expect(bookings.markPaid).toHaveBeenCalledWith("b9", {
        method: "BIZUM", amountCents: 1800, expected: { method: "PENDING", amountCents: 1800 },
      }),
    );
  });

  it("409 (ya cobrada en otro aparato): recarga la reserva y la Caja, dice el mensaje del back y cierra", async () => {
    const message = "Esta reserva ya no está como la veías";
    bookings.markPaid.mockRejectedValue(new ApiError(message, 409, "PAYMENT_CHANGED"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Reserva Pista 2"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar reserva" })).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["bookings", "list"])]));
    // Nunca reintenta sobre lo de antes
    expect(bookings.markPaid).toHaveBeenCalledTimes(1);
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("si el back dice que no por otro motivo, la ventana lo enseña y sigue abierta", async () => {
    bookings.markPaid.mockRejectedValue(new ApiError("No se puede cobrar una reserva cancelada", 400));
    const { user } = renderPending();
    await user.click(await collectOf("Reserva Pista 2"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar reserva" });
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    expect(await within(dialog).findByText("No se puede cobrar una reserva cancelada")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("cobrar a un jugador de una inscripción", () => {
  it("updatePayment con su lado, su id, método e importe; avisa sin «Deshacer» y recarga la Caja y las inscripciones", async () => {
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar inscripción" });
    expect(dialog).toHaveAccessibleDescription("Luis · Inscripción Open");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() =>
      expect(admin.registrations.updatePayment).toHaveBeenCalledWith("r9", {
        paid: true, paymentMethod: "CASH", paidAmountCents: 1000, player: "partner", playerId: "u-eva",
        // Cobrar solo si sigue sin cobrar (la guarda): otro aparato que lo haya cobrado entretanto da 409
        expected: { paid: false },
      }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado: 10,00 € en efectivo · Inscripción de Luis"));
    expect(toast.undo).not.toHaveBeenCalled();
    // La Caja, su cierre (lo esperado incluye este cobro) y las inscripciones
    expect(refreshed()).toEqual(
      expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["cash-closure", "club-1"]), JSON.stringify(["registrations"])]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cobrar una parte: el importe se puede bajar", async () => {
    const { user } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar inscripción" });
    const amount = within(dialog).getByRole("textbox", { name: "Importe de Luis" });
    await user.clear(amount);
    await user.type(amount, "4");
    await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
    await user.click(within(dialog).getByRole("button", { name: "Cobrar 4,00 €" }));
    await waitFor(() =>
      expect(admin.registrations.updatePayment).toHaveBeenCalledWith("r9", expect.objectContaining({ paymentMethod: "CARD", paidAmountCents: 400 })),
    );
  });

  it("con Cuentas, un Bizum a un socio manda su móvil", async () => {
    flags.accounts = true;
    const { user } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar inscripción" });
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    await user.click(await within(dialog).findByRole("radio", { name: "Marta" }));
    await waitFor(() =>
      expect(admin.registrations.updatePayment).toHaveBeenCalledWith("r9", expect.objectContaining({ paymentMethod: "BIZUM", bizumPartnerId: "s1" })),
    );
  });

  it("409 «ya cobrada»: recarga, dice el mensaje del back y cierra, sin reintentar", async () => {
    const message = "Este jugador ya tiene el cobro hecho";
    admin.registrations.updatePayment.mockRejectedValue(new ApiError(message, 409, "PAYMENT_PLAYER_REQUIRED"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar inscripción" })).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["registrations"])]));
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
  });

  it("409 PAYMENT_CHANGED (la guarda: otro aparato cobró o cambió ese cobro): recarga, dice el mensaje del back y cierra, sin reintentar", async () => {
    const message = "El cobro de este jugador ha cambiado desde que lo viste: vuelve a cargarlo.";
    admin.registrations.updatePayment.mockRejectedValue(new ApiError(message, 409, "PAYMENT_CHANGED"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar inscripción" })).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["registrations"])]));
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("doble toque en el método: una sola petición", async () => {
    let finish: (value: unknown) => void = () => {};
    admin.registrations.updatePayment.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { user } = renderPending();
    await user.click(await collectOf("Inscripción Open"));
    const cash = within(await screen.findByRole("dialog", { name: "Cobrar inscripción" })).getByRole("radio", { name: "Efectivo" });
    await user.click(cash);
    await user.click(cash);
    finish({});
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
  });
});

describe("un jugador que ya pagó en una inscripción cancelada del torneo (409 PAYMENT_IN_CANCELLED_REGISTRATION)", () => {
  const ANA_OLD = {
    player: "titular", playerId: "u-ana", playerName: "Ana López",
    fromRegistrationId: "reg-old-ana", fromCategoryId: "cat-0", categoryLabel: "Femenina 3.ª",
    amountCents: 1500, paidAt: "2026-11-28T10:00:00.000Z", method: "CASH",
  };
  const BEA_OLD = {
    player: "partner", playerId: "u-bea", playerName: "Bea Ruiz",
    fromRegistrationId: "reg-old-bea", fromCategoryId: "cat-0", categoryLabel: "Femenina 3.ª",
    amountCents: 1200, paidAt: "2026-11-29T10:00:00.000Z", method: "BIZUM",
  };

  /** Abre «Cobrar» del titular de la inscripción pendiente y lo intenta cobrar en efectivo. */
  async function chargeAna(...payments: Record<string, unknown>[]) {
    admin.registrations.updatePayment.mockRejectedValueOnce(
      new ApiError("Ya pagó en una inscripción cancelada", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: payments }),
    );
    cashMock.debts.mockResolvedValue({
      people: [{
        key: "user:u-ana", name: "Ana López", userId: "u-ana", customerId: null, totalCents: 1500,
        items: [{
          source: "REGISTRATION", refId: "reg-1", slot: "titular", playerId: "u-ana", concept: "Torneo Navidad · Femenina 4.ª",
          date: "2026-12-10T10:00:00.000Z", amountCents: 1500,
        }],
      }],
      totalCents: 1500,
    });
    const view = renderPending();
    await view.user.click(await collectOf("Torneo Navidad · Femenina 4.ª"));
    await view.user.click(within(await screen.findByRole("dialog", { name: "Cobrar inscripción" })).getByRole("radio", { name: "Efectivo" }));
    const prompt = within(await screen.findByRole("dialog", { name: /Cobros? en (una inscripción|inscripciones) canceladas?/ }));
    return { ...view, prompt };
  }

  it("la ventana de cobro se cierra y sale el aviso con el cobro que ya consta", async () => {
    const { prompt } = await chargeAna(ANA_OLD);
    expect(prompt.getByText(/Ana López ya pagó/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Cobrar inscripción" })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("«Cobrar igualmente» repite el cobro con confirmNewPayment: true si no se traspasó nada", async () => {
    const { user, prompt } = await chargeAna(ANA_OLD);
    admin.registrations.updatePayment.mockResolvedValueOnce({});
    await user.click(prompt.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(2));
    expect(admin.registrations.updatePayment.mock.calls[0][1]).not.toHaveProperty("confirmNewPayment");
    expect(admin.registrations.updatePayment.mock.calls[1][1]).toEqual(expect.objectContaining({
      paid: true, paymentMethod: "CASH", player: "titular", playerId: "u-ana", confirmNewPayment: true,
      expected: { paid: false },
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado"));
    expect(admin.registrations.transferPayment).not.toHaveBeenCalled();
  });

  it("«Cobrar igualmente» con 409 PAYMENT_CHANGED (otro aparato lo cobró entretanto): recarga la Caja y las inscripciones y dice el mensaje", async () => {
    const message = "El cobro de este jugador ha cambiado desde que lo viste: vuelve a cargarlo.";
    const { user, prompt, refreshed } = await chargeAna(ANA_OLD);
    admin.registrations.updatePayment.mockRejectedValueOnce(new ApiError(message, 409, "PAYMENT_CHANGED"));
    await user.click(prompt.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["registrations"])]));
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Traspasar ese cobro aquí» lo mueve a esta inscripción, sin cobrar otra vez: avisa «Cobro traspasado»", async () => {
    const { user, prompt, refreshed } = await chargeAna(ANA_OLD);
    await user.click(prompt.getByRole("button", { name: "Traspasar ese cobro aquí" }));

    await waitFor(() =>
      expect(admin.registrations.transferPayment).toHaveBeenCalledWith("reg-1", {
        fromRegistrationId: "reg-old-ana", player: "titular", playerId: "u-ana",
      }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro traspasado"));
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["registrations"])]));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("«Cobrar igualmente» tras traspasar el cobro de ese lado NO lo vuelve a cobrar: avisa «Cobro traspasado»", async () => {
    // El cobro de Ana se traspasa y el de Bea falla: el aviso sigue abierto con Ana ya traspasada
    admin.registrations.transferPayment
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ApiError("El cobro ya no está en esa inscripción", 409));
    const { user, prompt } = await chargeAna(ANA_OLD, BEA_OLD);
    await user.click(prompt.getByRole("button", { name: "Traspasar esos cobros aquí" }));
    expect(await screen.findByText("El cobro ya no está en esa inscripción")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Ana López ya pagó/)).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Cobrar igualmente" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro traspasado"));
    // Solo el intento rechazado: no se reescribe el cobro traspasado
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
  });

  it("«Cancelar» deja las cosas como estaban: no cobra ni traspasa", async () => {
    const { user, prompt } = await chargeAna(ANA_OLD);
    await user.click(prompt.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(admin.registrations.updatePayment).toHaveBeenCalledTimes(1);
    expect(admin.registrations.transferPayment).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("cobrar un bono y una venta", () => {
  const VOUCHER_DEBTS: Debts = {
    totalCents: 9000,
    people: [{
      key: "customer:cc9", name: "Marta", userId: null, customerId: "cc9", totalCents: 9000,
      items: [{ source: "VOUCHER", refId: "v9", concept: "Bono Bono 10", date: "2026-11-01T10:00:00.000Z", amountCents: 9000 }],
    }],
  };
  const SALE_DEBTS: Debts = {
    totalCents: 1200,
    people: [{
      key: "customer:cc1", name: "Luis", userId: null, customerId: "cc1", totalCents: 1200,
      items: [{ source: "SALE", refId: "s9", bookingId: "b7", concept: "Tienda: 2 × Bolas", date: "2026-11-09T09:30:00.000Z", amountCents: 1200 }],
    }],
  };

  it("un bono vendido sin cobrar sale en lo pendiente y se cobra con su método, solo si sigue sin cobrar", async () => {
    cashMock.debts.mockResolvedValue(VOUCHER_DEBTS);
    vouchers.setPayment.mockResolvedValue(paidVoucherOf("CARD"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Bono Bono 10"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar bono" });
    await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() => expect(vouchers.setPayment).toHaveBeenCalledWith("club-1", "v9", "CARD", undefined, { method: "PENDING" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({ href: "/mi-club/clientes/cc9", hrefLabel: "Abrir la ficha del cliente" });
    expect(refreshed()).toContain(JSON.stringify(["club-cash"]));
  });

  it("la venta pendiente se cobra ahí mismo, por su id y con el método elegido, y su aviso no se deshace", async () => {
    cashMock.debts.mockResolvedValue(SALE_DEBTS);
    shop.sales.pay.mockResolvedValue({});
    const { user, refreshed } = renderPending();
    expect(await screen.findByText("Tienda: 2 × Bolas")).toBeInTheDocument();
    await user.click(await collectOf("Tienda: 2 × Bolas"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar la venta" });
    expect(within(dialog).getByRole("button", { name: "Cobrar 12,00 €" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(shop.sales.pay).toHaveBeenCalledWith("club-1", "s9", { method: "CASH" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado: 12,00 € en efectivo · Compra de Luis"));
    expect(toast.undo).not.toHaveBeenCalled();
    expect(refreshed()).toContain(JSON.stringify(["club-cash"]));
  });

  it("409 (la venta ya está anulada o cobrada): recarga, dice el mensaje del back y cierra", async () => {
    const message = "La venta ya está anulada";
    cashMock.debts.mockResolvedValue(SALE_DEBTS);
    shop.sales.pay.mockRejectedValue(new ApiError(message, 409, "ACCOUNTS_SALE_LOCKED"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Tienda: 2 × Bolas"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar la venta" })).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toEqual(expect.arrayContaining([JSON.stringify(["club-cash"]), JSON.stringify(["club-shop", "club-1"])]));
    expect(shop.sales.pay).toHaveBeenCalledTimes(1);
  });
});

describe("la escuela: cuotas y clases privadas, con las ventanas de Escuela", () => {
  const paymentOf = (collectionId: string, amountCents: number, method = "CASH"): SchoolFeePayment => ({
    id: `p-${collectionId}`, collectionId, amountCents, paymentMethod: method, bizumPartnerName: null,
    paidAt: "2026-11-10T10:00:00.000Z", paidByName: "Marta",
  });
  const collected = (...payments: SchoolFeePayment[]) => [{ ...feeOf("pending"), payments }];

  beforeEach(() => {
    cashMock.debts.mockResolvedValue(SCHOOL_DEBTS);
    school.fees.collect.mockResolvedValue(collected(paymentOf("col-1", 4500)));
    school.fees.undoCollection.mockResolvedValue([]);
    // Lo que devuelve el back al cobrar a Marta con tarjeta: la clase con su cobro apuntado
    school.privateClasses.pay.mockResolvedValue({
      id: "pc9", students: [{ id: "st9", paymentMethod: "CARD", paidAt: "2026-11-10T10:00:00.000Z" }],
    });
    school.privateClasses.unpay.mockResolvedValue({});
  });

  it("las cuotas y las clases privadas sin cobrar salen en lo pendiente de su persona", async () => {
    renderPending();
    expect(await screen.findByText("Cuota Iniciación · 2026-11")).toBeInTheDocument();
    expect(screen.getByText("Clase privada Pista 2")).toBeInTheDocument();
    expect(screen.getAllByText(/75,00/).length).toBeGreaterThan(0);
  });

  it("cobrar una cuota: lo que falta por defecto, el alumno de la persona y el «Deshacer» de ese cobro", async () => {
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Cuota Iniciación · 2026-11"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar cuota" });
    expect(dialog).toHaveAccessibleDescription("Marta · Iniciación · Noviembre de 2026");
    expect(within(dialog).getByRole("textbox", { name: "Importe de Marta" })).toHaveValue("45,00");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(school.fees.collect).toHaveBeenCalledWith("club-1", {
        clubCustomerId: "cc9", amountCents: 4500, paymentMethod: "CASH", feeIds: ["f9"],
      }),
    );
    expect(bookings.markPaid).not.toHaveBeenCalled();
    expect(admin.registrations.updatePayment).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    // La Caja se recarga: la cuota deja de estar sin cobrar
    expect(refreshed()).toContain(JSON.stringify(["club-cash", "club-1"]));

    await lastUndo().onUndo();
    expect(school.fees.undoCollection).toHaveBeenCalledWith("club-1", "col-1");
  });

  it("cobrar una parte de una cuota: el importe se puede bajar y no pasar de lo que falta", async () => {
    school.fees.collect.mockResolvedValue(collected(paymentOf("col-2", 1000, "CARD")));
    const { user } = renderPending();
    await user.click(await collectOf("Cuota Iniciación · 2026-11"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar cuota" });
    const amount = within(dialog).getByRole("textbox", { name: "Importe de Marta" });
    await user.clear(amount);
    await user.type(amount, "46");
    await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
    await user.click(within(dialog).getByRole("button", { name: "Cobrar 46,00 €" }));
    expect(await within(dialog).findByText("No puede pasar de lo que falta por cobrar (45,00 €)")).toBeInTheDocument();
    expect(school.fees.collect).not.toHaveBeenCalled();

    await user.clear(amount);
    await user.type(amount, "10");
    await user.click(within(dialog).getByRole("button", { name: "Cobrar 10,00 €" }));
    await waitFor(() =>
      expect(school.fees.collect).toHaveBeenCalledWith("club-1", {
        clubCustomerId: "cc9", amountCents: 1000, paymentMethod: "CARD", feeIds: ["f9"],
      }),
    );
  });

  it("doble toque en el método de una cuota: una sola petición", async () => {
    let finish: (value: unknown) => void = () => {};
    school.fees.collect.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { user } = renderPending();
    await user.click(await collectOf("Cuota Iniciación · 2026-11"));
    const cash = within(await screen.findByRole("dialog", { name: "Cobrar cuota" })).getByRole("radio", { name: "Efectivo" });
    await user.click(cash);
    await user.click(cash);
    finish(collected(paymentOf("col-1", 4500)));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(school.fees.collect).toHaveBeenCalledTimes(1);
  });

  it("409 en una cuota (ya cobrada en otro aparato): recarga la Caja, lo dice en llano, cierra y no reintenta", async () => {
    school.fees.collect.mockRejectedValue(new ApiError("La cuota ya está cobrada", 409, "SCHOOL_FEE_PAID"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Cuota Iniciación · 2026-11"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar cuota" })).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta cuota ya estaba cobrada: otro aparato la ha cobrado. Hemos recargado la lista."),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toContain(JSON.stringify(["club-cash", "club-1"]));
    expect(school.fees.collect).toHaveBeenCalledTimes(1);
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("cobrar a un alumno de una clase privada: con su clase y su alumno, en el servicio de la escuela", async () => {
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Clase privada Pista 2"));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar clase privada" });
    expect(dialog).toHaveAccessibleDescription(/^Marta · .*17:00 · Clase privada Pista 2$/);
    // El precio es el del alumno en la clase: no se cambia al cobrar
    expect(within(dialog).queryByRole("textbox", { name: "Importe de Marta" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() => expect(school.privateClasses.pay).toHaveBeenCalledWith("club-1", "pc9", "st9", { paymentMethod: "CARD" }));
    expect(bookings.markPaid).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(refreshed()).toContain(JSON.stringify(["club-cash", "club-1"]));
    // Y el cierre de caja: su esperado incluye la clase cobrada
    expect(refreshed()).toContain(JSON.stringify(["cash-closure", "club-1"]));

    // El «Deshacer» quita el cobro que apuntó el back, con el método y la fecha que devolvió (la guarda)
    await lastUndo().onUndo();
    expect(school.privateClasses.unpay).toHaveBeenCalledWith("club-1", "pc9", "st9", {
      method: "CARD", paidAt: "2026-11-10T10:00:00.000Z",
    });
  });

  it("409 en una clase privada (ya pagada o cancelada): recarga la Caja, lo dice y cierra", async () => {
    school.privateClasses.pay.mockRejectedValue(new ApiError("La clase ya está pagada", 409, "SCHOOL_PRIVATE_CLASS_PAID"));
    const { user, refreshed } = renderPending();
    await user.click(await collectOf("Clase privada Pista 2"));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar clase privada" })).getByRole("radio", { name: "Tarjeta" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Este alumno ya había pagado la clase: otro aparato la ha cobrado. Hemos recargado la lista."),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshed()).toContain(JSON.stringify(["club-cash", "club-1"]));
    expect(school.privateClasses.pay).toHaveBeenCalledTimes(1);
  });

  it("la escuela es del área «school»: la Recepción (con escritura) cobra las dos", async () => {
    asRole("RECEPTION");
    renderPending();
    await screen.findByText("Cuota Iniciación · 2026-11");
    expect(screen.getAllByRole("button", { name: /^Cobrar / })).toHaveLength(2);
  });

  it("un rol sin la escuela (Torneos) ve lo que se debe sin «Cobrar»", async () => {
    asRole("TOURNAMENTS");
    renderPending();
    await screen.findByText("Cuota Iniciación · 2026-11");
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  });

  it("un entrenador (lee la escuela, no la escribe) ve lo que se debe sin «Cobrar»", async () => {
    asRole("COACH");
    renderPending();
    await screen.findByText("Cuota Iniciación · 2026-11");
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  });

  it("una cuota de una persona sin cliente del club no tiene a quién cobrar: sin «Cobrar»", async () => {
    cashMock.debts.mockResolvedValue({
      totalCents: 4500,
      people: [{
        key: "user:u1", name: "Pablo", userId: "u1", customerId: null, totalCents: 4500,
        items: [{ source: "SCHOOL_FEE", refId: "f1", concept: "Cuota Iniciación · 2026-11", date: "2026-10-31T23:00:00.000Z", amountCents: 4500 }],
      }],
    });
    renderPending();
    await screen.findByText("Cuota Iniciación · 2026-11");
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  });
});
