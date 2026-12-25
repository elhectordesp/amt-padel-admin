/**
 * La hoja de la reserva en A (contrato de R2a, E3-3), punto a punto: título,
 * concepto y chips; sin cobrar, la ventana de cobro en línea (tocar Efectivo
 * cobra: 1 toque, 1 llamada y el aviso con «Deshacer»; con Cuentas sin importe,
 * sin Cuentas con él; Bizum con su receptor; «Otro importe» y «Bono», como la
 * ficha); con partes, el resumen y «Cobrar lo que queda» con los `partIds` de los
 * pagadores marcados; cobrada, cómo y cuándo y «Deshacer el cobro» con
 * confirmación sobre lo que se veía al abrirla (o por qué no); con bono, «Quitar
 * el bono»; el entrenador y Torneos, solo lectura y sin pedir las partes; el pie;
 * y lo nuevo si la reserva cambia por fuera.
 *
 * Datos de los dorados: hoy es el miércoles 28/10/2026 a las 11:00 de Madrid y
 * la reserva es la de Carlos, el lunes 2/11 de 18:00 a 19:30 en la Pista 1, de
 * 20,00 €. Los servicios están simulados: se mira la llamada, no la red.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import type { ClubStaffRole } from "@/lib/club-permissions";
import type { Booking } from "@/types/bookings";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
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

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({ bookings: { detail: vi.fn(), markPaid: vi.fn() } }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const parts = vi.hoisted(() => ({ view: vi.fn(), pay: vi.fn(), undoPayments: vi.fn() }));
vi.mock("@/lib/services/booking-parts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-parts")>()),
  bookingPartsService: parts,
}));
const vouchers = vi.hoisted(() => ({ booking: { usable: vi.fn(), use: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { BookingSheet } from "@/components/admin/reservas-a/booking-sheet";
import { ApiError } from "@/lib/api";
import type { BookingPartsView } from "@/lib/services/booking-parts";
import { bookingsQK } from "@/lib/services/bookings";
import { NOW, PARTNERS, bookingFor, partsViewFor, type BookingState, type PartsState } from "../../golden/booking-money-rows";

const BACK = "/mi-club/reservas/calendario?fecha=2026-11-02";
const FICHA = `/mi-club/reservas/bookings/b1?volver=${encodeURIComponent(BACK)}`;

/** Guarda de cobro (E1b): cobrar solo si sigue sin cobrar. */
const UNPAID = { expected: { method: "PENDING", amountCents: 2000 } };
/** El cobro de la reserva «cobrada hoy» de los dorados, tal como se ve: lo que manda deshacerlo. */
const PAID_TODAY = { method: "CASH", amountCents: 2000, paidAt: "2026-10-28T09:30:00.000Z" };
const CHANGED = new ApiError("Este cobro ha cambiado desde que lo viste: revisa la reserva", 409, "PAYMENT_CHANGED");
const LOCKED = new ApiError("Alguna parte ya no está pendiente: no se ha cobrado ninguna", 409, "BOOKING_PARTS_LOCKED");

function booking(state: BookingState = "pending", partsState: PartsState = "none"): Booking {
  return bookingFor({ role: "OWNER", accounts: true, booking: state, parts: partsState });
}

/** Su hoja de partes con las que faltaban ya cobradas en efectivo ahora: lo que devuelve el back tras «Cobrar lo que queda». */
function allPaid(partsState: PartsState): BookingPartsView {
  const v = partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: partsState });
  return {
    ...v,
    parts: v.parts.map((p) => (p.status === "PAID" ? p : { ...p, status: "PAID", paymentMethod: "CASH", paidAt: NOW })),
  };
}

/** La cuenta de quien mira (/auth/me) con ese rol en el club; sin rol (`null`), la que aún no ha llegado. */
function setMe(role: ClubStaffRole | null) {
  me.data = role
    ? { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }] }
    : undefined;
}

function renderSheet({
  b = booking(),
  detail = b,
  role = "OWNER",
  withAccounts = true,
}: { b?: Booking; detail?: Booking; role?: ClubStaffRole | null; withAccounts?: boolean } = {}) {
  const club = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: withAccounts, treasuryEnabled: false };
  admin.clubs.findOne.mockResolvedValue(club);
  svc.bookings.detail.mockResolvedValue(detail);
  setMe(role);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", "c1"], club);
  const onClose = vi.fn();
  const user = userEvent.setup();
  const tree = () => (
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <BookingSheet clubId="c1" booking={b} timeZone="Europe/Madrid" backHref={BACK} onClose={onClose} />
      </div>
    </QueryClientProvider>
  );
  const view = render(tree());
  /** Vuelve a pintar la hoja con la cuenta como esté ahora (`setMe`): lo que pasa cuando llega /auth/me. */
  const repaint = () => view.rerender(tree());
  return { user, onClose, qc, repaint };
}

const sheet = () => screen.getByRole("dialog");
const method = (name: string) => within(sheet()).getByRole("radio", { name });

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (React Query y los findBy)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  accounts.partners.list.mockResolvedValue(PARTNERS);
  vouchers.booking.usable.mockResolvedValue([]);
  svc.bookings.markPaid.mockImplementation(async (id: string, body: { method: string }) => ({
    ...booking(body.method === "PENDING" ? "pending" : "paidToday"),
    id,
  }));
});

describe("BookingSheet · cabecera", () => {
  it("el titular de título; pista, día, franja y duración debajo; el chip del cobro", async () => {
    renderSheet();
    const dialog = await screen.findByRole("dialog", { name: "Carlos" });
    expect(dialog).toHaveAccessibleDescription("Pista 1 · lun 2 nov, 18:00–19:30 · 90 min");
    expect(within(dialog).getByText("Sin cobrar · 20,00 €").closest("[data-slot=status-chip]")).toHaveAttribute("data-tone", "warning");
  });

  it("una fija lleva su chip, y el estado sale solo si no está confirmada", async () => {
    renderSheet({ b: { ...booking(), recurringGroupId: "s1", status: "PENDING_INVITES" } });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Fija")).toBeInTheDocument();
    expect(within(dialog).getByText("Esperando invitaciones")).toBeInTheDocument();
  });

  it("el pie: «Ver ficha» con la vuelta al calendario y «Cerrar»", async () => {
    const { user, onClose } = renderSheet();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("link", { name: "Ver ficha" })).toHaveAttribute("href", FICHA);
    // El aspa de la ventana y el del pie cierran igual; se pulsa el del pie
    const close = within(dialog).getAllByRole("button", { name: "Cerrar" });
    expect(close).toHaveLength(2);
    await user.click(close[1]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe("BookingSheet · sin cobrar", () => {
  it("con Cuentas, 1 toque sobre «Efectivo»: 1 llamada sin importe, se cierra y sale el aviso con «Deshacer»", async () => {
    const { user, onClose } = renderSheet();
    await screen.findByRole("dialog");
    await user.click(method("Efectivo"));

    expect(svc.bookings.markPaid).toHaveBeenCalledTimes(1);
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "CASH", ...UNPAID });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.undo).toHaveBeenCalledTimes(1);
    expect(toast.undo).toHaveBeenCalledWith({
      message: "Cobrado: 20,00 € en efectivo · Reserva de Carlos",
      onUndo: expect.any(Function),
      href: FICHA,
    });
    // Sin el «Cobrado» suelto del hook: el aviso es el de «Deshacer»
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Deshacer» del aviso deshace ese cobro y no otro: el que devolvió el back al cobrar", async () => {
    const { user } = renderSheet();
    await screen.findByRole("dialog");
    await user.click(method("Efectivo"));
    await waitFor(() => expect(toast.undo).toHaveBeenCalled());

    const { onUndo } = vi.mocked(toast.undo).mock.calls[0][0];
    await onUndo();
    expect(svc.bookings.markPaid).toHaveBeenLastCalledWith("b1", { method: "PENDING", expected: PAID_TODAY });
  });

  it("ya cobrada en otro aparato (409): el mensaje del back una sola vez (el aviso, no la ventana), sin aviso de cobro, y la hoja se cierra", async () => {
    svc.bookings.markPaid.mockRejectedValue(CHANGED);
    const { user, onClose } = renderSheet({ detail: booking("pending") });
    await screen.findByRole("dialog");
    svc.bookings.detail.mockResolvedValue(booking("paidToday"));
    await user.click(method("Efectivo"));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(CHANGED.message);
    expect(toast.error).toHaveBeenCalledTimes(1);
    // La ventana no lo pinta además: no se dice dos veces
    expect(screen.queryByText(CHANGED.message)).not.toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
    // Se ha recargado la reserva, para que lo nuevo se vea al volver a abrirla
    await waitFor(() => expect(svc.bookings.detail.mock.calls.length).toBeGreaterThan(1));
  });

  it("otro error al cobrar (no un 409 de la guarda): lo dice la ventana, en llano, y la hoja sigue abierta", async () => {
    svc.bookings.markPaid.mockRejectedValue(new ApiError("Booking has parts", 409, "BOOKING_HAS_PARTS"));
    const { user, onClose } = renderSheet({ detail: booking("pending") });
    await screen.findByRole("dialog");
    await user.click(method("Efectivo"));

    expect(await within(sheet()).findByText(/Esta reserva se cobra por partes/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("un doble toque cobra una sola vez", async () => {
    let finish!: (b: Booking) => void;
    svc.bookings.markPaid.mockImplementation(() => new Promise<Booking>((resolve) => (finish = resolve)));
    const { user } = renderSheet();
    await screen.findByRole("dialog");
    await user.click(method("Efectivo"));
    await user.click(method("Efectivo"));
    expect(svc.bookings.markPaid).toHaveBeenCalledTimes(1);
    finish(booking("paidToday"));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
  });

  it("sin Cuentas, la misma petición de hoy: método e importe", async () => {
    const { user } = renderSheet({ withAccounts: false });
    await screen.findByRole("dialog");
    await user.click(method("Tarjeta"));
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "CARD", amountCents: 2000, ...UNPAID });
    await waitFor(() =>
      expect(toast.undo).toHaveBeenCalledWith(expect.objectContaining({ message: "Cobrado: 20,00 € con tarjeta · Reserva de Carlos" })),
    );
  });

  it("Bizum con Cuentas: pregunta a qué móvil llegó (sin socios de baja) y elegirlo cobra", async () => {
    const { user } = renderSheet();
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();
    expect(within(sheet()).getByRole("radiogroup", { name: "¿A qué móvil llegó?" })).toBeInTheDocument();
    expect(within(sheet()).queryByRole("radio", { name: "Antiguo" })).not.toBeInTheDocument();

    await user.click(method("Marta"));
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "BIZUM", bizumPartnerId: "s1", ...UNPAID });
    await waitFor(() =>
      expect(toast.undo).toHaveBeenCalledWith(expect.objectContaining({ message: "Cobrado: 20,00 € por Bizum a Marta · Reserva de Carlos" })),
    );
  });

  it("«Otro importe»: con el importe cambiado, el método solo elige y «Cobrar 15,00 €» lo manda, con el precio visto en la guarda", async () => {
    const { user } = renderSheet();
    const amount = await within(await screen.findByRole("dialog")).findByRole("textbox", { name: "Importe de Carlos" });
    await user.clear(amount);
    await user.type(amount, "15");
    await user.click(method("Efectivo"));
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();

    await user.click(within(sheet()).getByRole("button", { name: "Cobrar 15,00 €" }));
    await waitFor(() =>
      expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 1500, ...UNPAID }),
    );
  });

  it("«Bono», si su cliente tiene uno que sirva: lo paga sin «Deshacer» en el aviso y sin tocar el cobro de la reserva", async () => {
    vouchers.booking.usable.mockResolvedValue([
      { id: "v1", name: "Bono 5 pistas", remainingSessions: 3, sessions: 5, expiresAt: null, paid: true },
    ]);
    vouchers.booking.use.mockResolvedValue({ id: "b1" });
    const { user, onClose } = renderSheet();
    await user.click(await within(await screen.findByRole("dialog")).findByRole("radio", { name: "Bono" }));
    await user.click(within(sheet()).getByRole("button", { name: "Cobrar con bono" }));

    await waitFor(() => expect(vouchers.booking.use).toHaveBeenCalledWith("c1", "b1", "v1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobrado con bono · Reserva de Carlos"));
    expect(toast.undo).not.toHaveBeenCalled();
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("sin bono que sirva, «Bono» no se ofrece", async () => {
    renderSheet();
    await screen.findByRole("radio", { name: "Efectivo" });
    await waitFor(() => expect(vouchers.booking.usable).toHaveBeenCalled());
    expect(within(sheet()).queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
  });

  it("Bizum sin Cuentas: no pregunta a qué móvil y cobra al tocarlo", async () => {
    const { user } = renderSheet({ withAccounts: false });
    await screen.findByRole("dialog");
    await user.click(method("Bizum"));
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "BIZUM", amountCents: 2000, ...UNPAID });
  });

  it("si el back dice que no, lo enseña en la hoja y no avisa de nada cobrado", async () => {
    svc.bookings.markPaid.mockRejectedValue(new Error("No tienes permiso para cobrar"));
    const { user, onClose } = renderSheet();
    await screen.findByRole("dialog");
    await user.click(method("Efectivo"));
    expect(await within(sheet()).findByText("No tienes permiso para cobrar")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.undo).not.toHaveBeenCalled();
  });
});

describe("BookingSheet · con partes", () => {
  it("el resumen y «Cobrar lo que queda» de un toque, con las partes que se ven, y el «Deshacer» de todas ellas", async () => {
    parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "paidToday" }));
    parts.pay.mockResolvedValue(allPaid("paidToday"));
    const { user, onClose } = renderSheet({ b: booking("pending", "paidToday") });

    expect(await screen.findByText("1 de 4 cobradas · 15,00 € por cobrar")).toBeInTheDocument();
    expect(within(sheet()).getByText("Cobrada en parte")).toBeInTheDocument();
    await user.click(method("Efectivo"));

    expect(parts.pay).toHaveBeenCalledTimes(1);
    expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2", "p3", "p4"], method: "CASH" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.undo).toHaveBeenCalledWith({
      message: "Cobrado: 15,00 € en efectivo · Reserva de Carlos",
      onUndo: expect.any(Function),
      href: FICHA,
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();

    // «Deshacer»: esas tres partes, todas o ninguna, solo si siguen como quedaron
    parts.undoPayments.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "paidToday" }));
    await vi.mocked(toast.undo).mock.calls[0][0].onUndo();
    expect(parts.undoPayments).toHaveBeenCalledWith("c1", "b1", ["p2", "p3", "p4"].map((partId) => ({
      partId, expected: { method: "CASH", amountCents: 500, paidAt: NOW },
    })));
  });

  it("si otro aparato ha tocado alguna parte (409): sale el mensaje del back una vez, sin aviso de cobro, y la hoja se cierra", async () => {
    parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    parts.pay.mockRejectedValue(LOCKED);
    const { user, onClose } = renderSheet({ b: booking("pending", "pending") });
    await user.click(await screen.findByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(LOCKED.message));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(LOCKED.message)).not.toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("«Cobrar lo que queda» deja desmarcar al que no paga ahora: solo se cobran las partes marcadas", async () => {
    parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    parts.pay.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    const { user } = renderSheet({ b: booking("pending", "pending") });
    const rest = await screen.findByRole("region", { name: "Cobrar lo que queda" });
    await user.click(within(rest).getByRole("checkbox", { name: "Parte 3" }));
    // Con un pagador desmarcado el método solo elige: cobra «Cobrar 15,00 €»
    await user.click(within(rest).getByRole("radio", { name: "Efectivo" }));
    expect(parts.pay).not.toHaveBeenCalled();
    await user.click(within(rest).getByRole("button", { name: "Cobrar 15,00 €" }));

    await waitFor(() => expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1", "p2", "p4"], method: "CASH" }));
  });

  it("con las partes todas resueltas no hay nada que cobrar: lo dice y no ofrece métodos", async () => {
    const resolved = partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" });
    parts.view.mockResolvedValue({
      ...resolved,
      parts: resolved.parts.map((p) => ({ ...p, status: "INVITED" })),
      totals: { ...resolved.totals, pendingCents: 0, invitedCents: 2000 },
    });
    renderSheet({ b: booking("pending", "pending") });
    expect(await screen.findByText("No queda nada por cobrar: todas las partes están resueltas.")).toBeInTheDocument();
    expect(within(sheet()).queryByRole("radio")).not.toBeInTheDocument();
  });

  it("el enlace a la ficha lleva a cobrar una parte, a deber o invitar", async () => {
    parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    renderSheet({ b: booking("pending", "pending") });
    const link = await screen.findByRole("link", { name: "Cobrar una parte, a deber o invitar, en la ficha" });
    expect(link).toHaveAttribute("href", FICHA);
  });

  it("Bizum por partes, con Cuentas: el receptor va en la petición", async () => {
    parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    parts.pay.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
    const { user } = renderSheet({ b: booking("pending", "pending") });
    await user.click(await screen.findByRole("radio", { name: "Bizum" }));
    expect(parts.pay).not.toHaveBeenCalled();
    await user.click(method("Móvil del club"));
    expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1", "p2", "p3", "p4"], method: "BIZUM", bizumPartnerId: null });
  });
});

describe("BookingSheet · cobrada", () => {
  it("dice cómo y cuándo, y «Deshacer el cobro» pide confirmación antes", async () => {
    const { user } = renderSheet({ b: booking("paidToday") });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Cobrada · 20,00 € · Efectivo · hoy, 10:30")).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio", { name: "Efectivo" })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Deshacer el cobro" }));
    // Con el cobro que se ve: si otro aparato ya lo ha cambiado, el back da 409 y no toca nada
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: PAID_TODAY });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro deshecho"));
  });

  it("deshace el cobro que se veía al abrir la confirmación, no el que haya al confirmar", async () => {
    const { user, qc } = renderSheet({ b: booking("paidToday") });
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });

    // Mientras tanto, otro aparato la cobra de nuevo con tarjeta y 18 €
    const changed = { ...booking("paidToday"), paymentMethod: "CARD", paidAmountCents: 1800 } as Booking;
    svc.bookings.detail.mockResolvedValue(changed);
    await qc.invalidateQueries({ queryKey: bookingsQK.bookingDetail("b1") });
    await waitFor(() => expect(svc.bookings.detail).toHaveBeenCalled());

    await user.click(within(confirm).getByRole("button", { name: "Deshacer el cobro" }));
    expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "PENDING", expected: PAID_TODAY });
  });

  it("si al confirmar el cobro ya había cambiado (409): cierra la confirmación, avisa y no deshace nada", async () => {
    svc.bookings.markPaid.mockRejectedValue(CHANGED);
    const { user } = renderSheet({ b: booking("paidToday") });
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Deshacer el cobro de la reserva?" });
    await user.click(within(confirm).getByRole("button", { name: "Deshacer el cobro" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).not.toHaveBeenCalledWith("Cobro deshecho");
  });

  it("recepción, con un cobro de otro día: no lo ofrece y dice por qué", async () => {
    renderSheet({ b: booking("paidOtherDay"), role: "RECEPTION" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
    expect(within(dialog).getByText("Se cobró otro día: deshacer el cobro es del propietario o el gestor.")).toBeInTheDocument();
  });

  it("con bono: «Quitar el bono» con su confirmación, por `PATCH payment` con el bono que se veía como guarda", async () => {
    const { user } = renderSheet({ b: booking("voucher") });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Con bono")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Quitar el bono de la reserva?" });
    expect(svc.bookings.markPaid).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Quitar el bono" }));
    await waitFor(() =>
      expect(svc.bookings.markPaid).toHaveBeenCalledWith("b1", {
        method: "PENDING", expected: { method: "VOUCHER", amountCents: 0, paidAt: PAID_TODAY.paidAt },
      }),
    );
  });

  it("quitar el bono con 409 (otro aparato ya lo había quitado): cierra la confirmación y avisa con el mensaje del back", async () => {
    svc.bookings.markPaid.mockRejectedValue(CHANGED);
    const { user } = renderSheet({ b: booking("voucher") });
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Quitar el bono" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Quitar el bono de la reserva?" });
    await user.click(within(confirm).getByRole("button", { name: "Quitar el bono" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(CHANGED.message));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("BookingSheet · permisos y cambios por fuera", () => {
  it.each(["COACH", "TOURNAMENTS"] as const)("%s: solo lectura, sin cobrar ni deshacer", async (role) => {
    renderSheet({ role });
    const dialog = await screen.findByRole("dialog", { name: "Carlos" });
    expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText("Sin cobrar · 20,00 €")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Ver ficha" })).toBeInTheDocument();
  });

  it.each(["COACH", "TOURNAMENTS"] as const)(
    "%s con una reserva con partes: ni se piden las partes (el back da 403) ni sale el enlace de cobrar; solo el resumen",
    async (role) => {
      renderSheet({ b: booking("pending", "pending"), role });
      const dialog = await screen.findByRole("dialog", { name: "Carlos" });
      expect(within(dialog).getByText("4 sin cobrar")).toBeInTheDocument();
      expect(within(dialog).queryByRole("region", { name: "Cobrar lo que queda" })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("link", { name: /Cobrar una parte/ })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
      expect(within(dialog).getByRole("link", { name: "Ver ficha" })).toBeInTheDocument();
      expect(parts.view).not.toHaveBeenCalled();
      // Tampoco los socios del Bizum: sin permiso de cobro, el back respondería 403
      expect(accounts.partners.list).not.toHaveBeenCalled();
    },
  );

  describe("mientras aún no se sabe qué puede quien mira (/auth/me sin llegar: `can` lo concede todo)", () => {
    /** Ni ventana de cobro ni nada de dinero pedido: partes, socios del Bizum o bonos (el back los niega con 403 al entrenador). */
    const noMoneyRequested = () => {
      expect(parts.view).not.toHaveBeenCalled();
      expect(accounts.partners.list).not.toHaveBeenCalled();
      expect(vouchers.booking.usable).not.toHaveBeenCalled();
    };

    it("sin partes: solo cómo está el cobro y ninguna petición de dinero; al llegar la cuenta, el gestor cobra y el entrenador no", async () => {
      const coach = renderSheet({ role: null });
      const dialog = await screen.findByRole("dialog", { name: "Carlos" });
      expect(within(dialog).getByText("Sin cobrar · 20,00 €")).toBeInTheDocument();
      expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
      noMoneyRequested();

      // Llega la cuenta de un entrenador: sigue sin nada de dinero
      setMe("COACH");
      coach.repaint();
      expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
      noMoneyRequested();
    });

    it("sin partes, al llegar la cuenta de un gestor: ofrece los cinco métodos y pide los socios del Bizum", async () => {
      const owner = renderSheet({ role: null });
      const dialog = await screen.findByRole("dialog", { name: "Carlos" });
      expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
      noMoneyRequested();

      setMe("OWNER");
      owner.repaint();
      for (const name of ["Efectivo", "Tarjeta", "Bizum", "Transferencia", "Otro"]) {
        expect(await within(dialog).findByRole("radio", { name })).toBeInTheDocument();
      }
      expect(accounts.partners.list).toHaveBeenCalledWith("c1");
    });

    it("con partes: el resumen, sin pedir las partes ni los socios; al llegar la cuenta, el gestor ve «Cobrar lo que queda»", async () => {
      parts.view.mockResolvedValue(partsViewFor({ role: "OWNER", accounts: true, booking: "pending", parts: "pending" }));
      const view = renderSheet({ b: booking("pending", "pending"), role: null });
      const dialog = await screen.findByRole("dialog", { name: "Carlos" });
      expect(within(dialog).getByText("4 sin cobrar")).toBeInTheDocument();
      expect(within(dialog).queryByRole("region", { name: "Cobrar lo que queda" })).not.toBeInTheDocument();
      noMoneyRequested();

      setMe("OWNER");
      view.repaint();
      expect(await within(dialog).findByRole("region", { name: "Cobrar lo que queda" })).toBeInTheDocument();
      expect(parts.view).toHaveBeenCalledWith("c1", "b1");
    });
  });

  it("entrenador con una cobrada: lo ve, pero no la deshace", async () => {
    renderSheet({ b: booking("paidToday"), role: "COACH" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Cobrada · 20,00 € · Efectivo · hoy, 10:30")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Deshacer el cobro" })).not.toBeInTheDocument();
  });

  it("si la reserva se ha cobrado por fuera, se pinta cobrada y sin la ventana de cobro", async () => {
    renderSheet({ b: booking("pending"), detail: booking("paidToday") });
    expect(await screen.findByText("Cobrada · 20,00 € · Efectivo · hoy, 10:30")).toBeInTheDocument();
    expect(within(sheet()).queryByRole("radio", { name: "Efectivo" })).not.toBeInTheDocument();
  });
});
