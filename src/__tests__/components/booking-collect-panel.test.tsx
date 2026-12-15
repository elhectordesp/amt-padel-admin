/**
 * La «hoja de papel» del club para cobrar una reserva (módulo Cuentas, M1):
 * «Cobrar todo» con sus cinco botones, el reparto por jugadores, los atajos,
 * el aviso de alumno, el Bizum con su receptor y los totales.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const access = vi.hoisted(() => ({ accounts: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: null, can: (area: string) => (area === "accounts" ? access.accounts : true) }),
}));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const parts = vi.hoisted(() => ({
  view: vi.fn(), split: vi.fn(), removeAll: vi.fn(), update: vi.fn(), pay: vi.fn(),
  invite: vi.fn(), debt: vi.fn(), undo: vi.fn(), refund: vi.fn(),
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
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const markPaid = vi.hoisted(() => vi.fn());
vi.mock("@/lib/services/bookings", () => ({ bookingsService: { bookings: { markPaid } } }));

import { BookingCollectPanel } from "@/components/admin/booking-collect-panel";
import { toast } from "@/lib/toast";
import type { Booking } from "@/types/bookings";
import type { BookingPart, BookingPartsView } from "@/lib/services/booking-parts";

const part = (n: number, patch: Partial<BookingPart> = {}): BookingPart => ({
  id: `p${n}`, position: n, kind: "NORMAL", partPriceId: null, partPriceName: null, priceCents: 500, reason: null,
  status: "PENDING", clubCustomerId: null, customerName: null, label: null, isStudent: false, isMember: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null,
  refundedAt: null, refundAmountCents: null, debtId: null, debtStatus: null, ...patch,
});

const TOTALS = { partsCents: 2000, discountCents: 0, collectedCents: 0, pendingCents: 2000, debtCents: 0, invitedCents: 0, adjustmentCents: 0 };

const view = (patch: Partial<BookingPartsView> = {}): BookingPartsView => ({
  bookingId: "b1", priceCents: 2000, courtType: "DOUBLES", defaultCount: 4, status: "CONFIRMED",
  startsAt: "2026-11-21T09:00:00.000Z",
  parts: [part(1), part(2), part(3), part(4)],
  totals: TOTALS,
  priceOptions: [{ partPriceId: "pp-alumno", name: "Alumno", kind: "STUDENT", perCourt: false, priceCents: 350 }],
  member: { discountPercent: 10, offered: true },
  ...patch,
});

const BOOKING = { id: "b1", shortCode: "AMT-1", priceCents: 2000, court: { name: "Pista 1" }, partsSummary: null } as unknown as Booking;
const WITH_PARTS = { ...BOOKING, partsSummary: { count: 4, paid: 0, pending: 4, debt: 0, invited: 0 } } as unknown as Booking;

const onChanged = vi.fn();

function renderPanel(booking: Booking = WITH_PARTS, accountsOn = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <BookingCollectPanel clubId="c1" booking={booking} accountsOn={accountsOn} onChanged={onChanged} />
    </QueryClientProvider>,
  );
}

const row = (n: number) => screen.getByRole("listitem", { name: `Parte ${n}` });

describe("BookingCollectPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Propietario o gestor salvo que el caso diga otra cosa (no se arrastra de otro caso)
    access.accounts = true;
    parts.view.mockResolvedValue(view());
    parts.pay.mockImplementation(async () => view());
    parts.update.mockImplementation(async () => view());
    parts.split.mockImplementation(async () => view());
    parts.debt.mockImplementation(async () => view());
    parts.invite.mockImplementation(async () => view());
    parts.undo.mockImplementation(async () => view());
    parts.removeAll.mockImplementation(async () => view({ parts: [] }));
    accounts.partners.list.mockResolvedValue([
      { id: "s1", name: "Marta", active: true },
      { id: "s2", name: "Antiguo", active: false },
    ]);
    markPaid.mockResolvedValue({ id: "b1" });
  });

  it("con partes, enseña una fila por parte y los totales de la reserva", async () => {
    parts.view.mockResolvedValue(view({
      totals: { partsCents: 1800, discountCents: 200, collectedCents: 500, pendingCents: 1000, debtCents: 200, invitedCents: 100, adjustmentCents: -200 },
    }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    const totals = screen.getByLabelText("Totales de la reserva");
    expect(within(totals).getByText("Precio de la pista").nextSibling).toHaveTextContent("20,00 €");
    expect(within(totals).getByText("Invitaciones").nextSibling).toHaveTextContent("1,00 €");
    expect(within(totals).getByText("Otros precios").nextSibling).toHaveTextContent("−2,00 €");
    expect(within(totals).getByText("Total a cobrar").nextSibling).toHaveTextContent("17,00 €");
    expect(within(totals).getByText("Cobrado").nextSibling).toHaveTextContent("5,00 €");
    expect(within(totals).getByText("Por cobrar").nextSibling).toHaveTextContent("10,00 €");
    expect(within(totals).getByText("A deber").nextSibling).toHaveTextContent("2,00 €");
    // Cuadra: 20,00 = 17,00 a cobrar + 1,00 invitaciones + 2,00 de otros precios
    expect(screen.getByTestId("totals-equation")).toHaveTextContent(
      "Precio 20,00 € = total a cobrar 17,00 € + invitaciones 1,00 € + otros precios 2,00 €",
    );
  });

  // Guarda de cobro (R2a, E1b): con las pendientes que se ven, por su id; antes
  // sin ids, y el back cobraba las que le quedaran aunque otro aparato las tocara
  it("«Todos efectivo» y «Todos tarjeta» cobran todas las pendientes de golpe", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(screen.getByRole("button", { name: "Todos efectivo" }));
    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1", "p2", "p3", "p4"], method: "CASH" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Todos tarjeta" }));
    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1", "p2", "p3", "p4"], method: "CARD" }),
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("«Todos efectivo» manda solo las que se ven sin cobrar, no las cobradas ni las de a deber", async () => {
    parts.view.mockResolvedValue(view({
      parts: [part(1, { status: "PAID", paymentMethod: "CASH" }), part(2), part(3, { status: "DEBT" }), part(4)],
    }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(screen.getByRole("button", { name: "Todos efectivo" }));
    await waitFor(() => expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2", "p4"], method: "CASH" }));
  });

  it("sin nada pendiente, los atajos no se pueden pulsar", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "PAID", paymentMethod: "CASH" })] }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(screen.getByRole("button", { name: "Todos efectivo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Todos tarjeta" })).toBeDisabled();
  });

  it("efectivo en una parte cobra solo esa parte", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 2" });
    fireEvent.click(within(row(2)).getByRole("button", { name: "Efectivo" }));
    await waitFor(() => expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p2"], method: "CASH" }));
  });

  it("Bizum en una parte pregunta a qué móvil llegó (socios activos y «Club») y lo manda", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Bizum" }));
    const dialog = await screen.findByRole("dialog", { name: "Bizum" });
    expect(within(dialog).getByRole("button", { name: "Marta" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Antiguo" })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Marta" }));
    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1"], method: "BIZUM", bizumPartnerId: "s1" }),
    );
  });

  it("Bizum al «Club» manda null como receptor", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Bizum" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Bizum" })).getByRole("button", { name: "Club" }));
    await waitFor(() =>
      expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1"], method: "BIZUM", bizumPartnerId: null }),
    );
  });

  it("una parte de un alumno avisa y, con un toque, aplica el precio de alumno", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { isStudent: true, customerName: "Lucía" }), part(2)] }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(row(2)).queryByText(/Es alumno de la escuela/)).not.toBeInTheDocument();
    expect(within(row(1)).getByText(/Es alumno de la escuela/)).toBeInTheDocument();
    fireEvent.click(within(row(1)).getByRole("button", { name: /Aplicar precio de alumno \(3,50 €\)/ }));
    await waitFor(() =>
      expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { kind: "SPECIAL", partPriceId: "pp-alumno" }),
    );
  });

  it("el precio Socio solo se ofrece si el back lo ofrece", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(row(1)).getByRole("option", { name: /Socio \(−10 %\)/ })).toBeInTheDocument();
    expect(within(row(1)).getByRole("option", { name: /Alumno · 3,50 €/ })).toBeInTheDocument();
  });

  it("«Otro precio» pide importe y motivo, y no se aplica sin motivo", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.change(within(row(1)).getByLabelText("Precio de la parte 1"), { target: { value: "custom" } });
    const apply = within(row(1)).getByRole("button", { name: "Aplicar" });
    expect(apply).toBeDisabled();
    fireEvent.change(within(row(1)).getByLabelText("Importe del otro precio"), { target: { value: "3,25" } });
    fireEvent.change(within(row(1)).getByLabelText("Motivo del otro precio"), { target: { value: "Cuadre" } });
    fireEvent.click(apply);
    await waitFor(() =>
      expect(parts.update).toHaveBeenCalledWith("c1", "b1", "p1", { kind: "CUSTOM", priceCents: 325, reason: "Cuadre" }),
    );
  });

  it("«Debe» en una parte con nombre apunta la deuda sin preguntar", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { customerName: "Ana", clubCustomerId: "cc1" })] }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Debe" }));
    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", {}));
  });

  it("si la deuda nace ya vencida, avisa de que se apunta de largo plazo y por qué", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { customerName: "Ana", clubCustomerId: "cc1" })] }));
    parts.debt.mockImplementation(async () => view({ debtNotice: { longTermAuto: true, expiryDays: 10 } }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Debe" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("Se apunta como de largo plazo porque ya ha pasado el plazo de 10 días"),
    );
  });

  describe("devolver dinero de una parte cobrada", () => {
    const paid = (paidAt: string | null) =>
      view({ parts: [part(1, { status: "PAID", paymentMethod: "CASH", paidAt, priceCents: 500 })] });
    const NOW = new Date("2026-11-20T18:00:00.000Z");

    beforeEach(() => {
      access.accounts = true;
      vi.useFakeTimers({ toFake: ["Date"], now: NOW });
      parts.refund.mockImplementation(async () => view());
    });
    afterEach(() => vi.useRealTimers());

    it("pide el motivo (3 caracteres como mínimo) y lo manda con el importe", async () => {
      parts.view.mockResolvedValue(paid("2026-11-20T10:00:00.000Z"));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      fireEvent.click(within(row(1)).getByRole("button", { name: "Devolver" }));
      const confirm = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Devolver" });
      expect(confirm).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Motivo de la devolución"), { target: { value: "ab" } });
      expect(confirm).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Motivo de la devolución"), { target: { value: "Cobro por error" } });
      fireEvent.change(screen.getByLabelText("Importe a devolver"), { target: { value: "2" } });
      fireEvent.click(confirm);
      await waitFor(() => expect(parts.refund).toHaveBeenCalledWith("c1", "b1", "p1", 200, "Cobro por error"));
    });

    it("al abrirla, el foco va a «Cancelar» (la opción segura), no a «Devolver»", async () => {
      parts.view.mockResolvedValue(paid("2026-11-20T10:00:00.000Z"));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      fireEvent.click(within(row(1)).getByRole("button", { name: "Devolver" }));
      const dialog = within(await screen.findByRole("alertdialog", { name: "Devolver dinero de esta parte" }));
      expect(dialog.getByRole("button", { name: "Cancelar" })).toHaveFocus();
      expect(dialog.getByRole("button", { name: "Devolver" })).not.toHaveFocus();
    });

    it.each([
      ["de otro día", "2026-11-19T10:00:00.000Z"],
      ["sin fecha (la borró el plazo de conservación)", null],
    ])("un cobro %s solo se devuelve con el área accounts", async (_n, paidAt) => {
      access.accounts = false;
      parts.view.mockResolvedValue(paid(paidAt));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).queryByRole("button", { name: "Devolver" })).not.toBeInTheDocument();
      cleanup();

      access.accounts = true;
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).getByRole("button", { name: "Devolver" })).toBeInTheDocument();
    });

    it("un cobro de hoy se devuelve con la caja, sin el área accounts", async () => {
      access.accounts = false;
      parts.view.mockResolvedValue(paid("2026-11-20T10:00:00.000Z"));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).getByRole("button", { name: "Devolver" })).toBeInTheDocument();
    });
  });

  describe("deshacer el cobro de una parte: el de otro día, solo con el área accounts", () => {
    const paid = (paidAt: string | null) =>
      view({ parts: [part(1, { status: "PAID", paymentMethod: "CASH", paidAt, priceCents: 500 })] });
    // Viernes 20/11 a las 19:00 en Madrid
    const NOW = new Date("2026-11-20T18:00:00.000Z");

    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
    afterEach(() => vi.useRealTimers());

    it.each([
      ["de otro día", "2026-11-19T10:00:00.000Z"],
      ["sin fecha (la borró el plazo de conservación)", null],
    ])("recepción no ve «Deshacer» en un cobro %s; con accounts, sí", async (_n, paidAt) => {
      access.accounts = false;
      parts.view.mockResolvedValue(paid(paidAt));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
      cleanup();

      access.accounts = true;
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
    });

    it("recepción deshace un cobro de hoy y una parte invitada", async () => {
      access.accounts = false;
      parts.view.mockResolvedValue(view({
        parts: [
          part(1, { status: "PAID", paymentMethod: "CASH", paidAt: "2026-11-20T10:00:00.000Z", priceCents: 500 }),
          part(2, { status: "INVITED", reason: "Cumpleaños" }),
        ],
      }));
      renderPanel();
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(within(row(1)).getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
      expect(within(row(2)).getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
    });
  });

  it("«Debe» en una parte sin nadie pide quién debe", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Debe" }));
    expect(parts.debt).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });
    const confirm = within(dialog).getByRole("button", { name: "Apuntar la deuda" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Nombre de quien debe"), { target: { value: "Pepe" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", { personName: "Pepe" }));
  });

  it("«Debe»: al abrir «¿Quién debe esta parte?», el foco va a «Cancelar», no a «Apuntar la deuda»", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Debe" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" }));
    expect(dialog.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(dialog.getByRole("button", { name: "Apuntar la deuda" })).not.toHaveFocus();
  });

  it("«Debe»: elegir un cliente de la lista no apunta la deuda hasta pulsar «Apuntar la deuda»", async () => {
    customers.list.mockResolvedValue({ items: [{ id: "cc9", name: "Marta Ruiz", phone: "600" }], total: 1 });
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Debe" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Quién debe esta parte?" });
    const confirm = within(dialog).getByRole("button", { name: "Apuntar la deuda" });
    expect(confirm).toBeDisabled();

    fireEvent.change(within(dialog).getByPlaceholderText(/Buscar|nombre o teléfono/i), { target: { value: "Marta" } });
    fireEvent.click(await within(dialog).findByText("Marta Ruiz"));
    // Elegido, pero aún sin apuntar
    expect(parts.debt).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Apuntar la deuda" })).toBeEnabled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar la deuda" }));
    await waitFor(() => expect(parts.debt).toHaveBeenCalledWith("c1", "b1", "p1", { clubCustomerId: "cc9" }));
  });

  it("«Invitado» pide el motivo (3 caracteres como mínimo)", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Invitado" }));
    const confirm = await screen.findByRole("button", { name: "Marcar como invitada" });
    fireEvent.change(screen.getByLabelText("Motivo de la invitación"), { target: { value: "ab" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo de la invitación"), { target: { value: "Cumpleaños" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(parts.invite).toHaveBeenCalledWith("c1", "b1", "p1", "Cumpleaños"));
  });

  it("«Invitado»: al abrir «Invitar esta parte», el foco va a «Cancelar», no a «Marcar como invitada»", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Invitado" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Invitar esta parte" }));
    expect(dialog.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(dialog.getByRole("button", { name: "Marcar como invitada" })).not.toHaveFocus();
  });

  it("deshacer una parte cobrada pide confirmación antes", async () => {
    parts.view.mockResolvedValue(view({
      parts: [part(1, { status: "PAID", paymentMethod: "BIZUM", bizumPartnerName: "Marta", paidByName: "Recepción" })],
    }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(within(row(1)).getByText(/Bizum a Marta/)).toBeInTheDocument();
    fireEvent.click(within(row(1)).getByRole("button", { name: "Deshacer" }));
    expect(parts.undo).not.toHaveBeenCalled();
    // El texto lleva lo que se va a borrar (método e importe) y el back recibe el estado que se vio al abrirlo
    expect(await screen.findByText(/Se borra el cobro de 5,00 € \(Bizum · Marta\)/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, deshacer" }));
    await waitFor(() => expect(parts.undo).toHaveBeenCalledWith("c1", "b1", "p1", { status: "PAID" }));
  });

  it("si todas están sin cobrar, se puede volver a cobrar la reserva entera (con confirmación)", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sí, cobrar entera" }));
    await waitFor(() => expect(parts.removeAll).toHaveBeenCalledWith("c1", "b1"));
  });

  it("al abrir «¿Volver a cobrar la reserva entera?», el foco va a «No, volver», no a «Sí, cobrar entera»", async () => {
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "¿Volver a cobrar la reserva entera?" }));
    expect(dialog.getByRole("button", { name: "No, volver" })).toHaveFocus();
    expect(dialog.getByRole("button", { name: "Sí, cobrar entera" })).not.toHaveFocus();
  });

  it("con una parte ya cobrada no se ofrece volver a cobrar entera", async () => {
    parts.view.mockResolvedValue(view({ parts: [part(1, { status: "PAID", paymentMethod: "CASH" }), part(2)] }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(screen.queryByRole("button", { name: "Volver a cobrar entera" })).not.toBeInTheDocument();
  });

  // Antes con BOOKING_PARTS_LOCKED, que desde E1b es un 409 de la guarda (el caso de abajo)
  it("un error del back se enseña con su mensaje en castellano", async () => {
    parts.pay.mockRejectedValue(Object.assign(new Error("x"), { code: "ACCOUNTS_DISABLED" }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    fireEvent.click(within(row(1)).getByRole("button", { name: "Tarjeta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/no está activado en este club/)));
  });

  // Guarda de cobro (R2a, E1b): otro aparato ha tocado alguna parte. Antes salía
  // un texto fijo sobre el reparto y la hoja se quedaba con lo de antes
  it("con un 409 de la guarda, recarga la hoja y la reserva y enseña el mensaje del back", async () => {
    const message = "Alguna parte ya no está pendiente: no se ha cobrado ninguna";
    parts.pay.mockRejectedValue(Object.assign(new Error(message), { code: "BOOKING_PARTS_LOCKED" }));
    renderPanel();
    await screen.findByRole("listitem", { name: "Parte 1" });
    expect(parts.view).toHaveBeenCalledTimes(1);
    fireEvent.click(within(row(1)).getByRole("button", { name: "Tarjeta" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    await waitFor(() => expect(parts.view).toHaveBeenCalledTimes(2));
    expect(onChanged).toHaveBeenCalled();
  });

  describe("con el módulo apagado y partes ya creadas", () => {
    it("la hoja sigue ahí y se puede cobrar, pero no repartir de nuevo ni pedir socios", async () => {
      renderPanel(WITH_PARTS, false);
      await screen.findByRole("listitem", { name: "Parte 1" });
      expect(screen.getByRole("tab", { name: "Por jugadores" })).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByLabelText("Número de partes")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Cambiar el reparto" })).not.toBeInTheDocument();
      expect(accounts.partners.list).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Todos efectivo" }));
      // E1b: con las pendientes que se ven
      await waitFor(() =>
        expect(parts.pay).toHaveBeenCalledWith("c1", "b1", { partIds: ["p1", "p2", "p3", "p4"], method: "CASH" }),
      );
    });

    it("quitar el reparto sigue permitido y, sin partes, ya no se ofrece «Por jugadores»", async () => {
      renderPanel(WITH_PARTS, false);
      await screen.findByRole("listitem", { name: "Parte 1" });
      parts.view.mockResolvedValue(view({ parts: [], totals: { ...TOTALS, partsCents: 0, pendingCents: 0 } }));
      fireEvent.click(screen.getByRole("button", { name: "Volver a cobrar entera" }));
      fireEvent.click(await screen.findByRole("button", { name: "Sí, cobrar entera" }));
      await waitFor(() => expect(parts.removeAll).toHaveBeenCalledWith("c1", "b1"));
      await waitFor(() => expect(screen.queryByRole("tab", { name: "Por jugadores" })).not.toBeInTheDocument());
      expect(screen.getByRole("tab", { name: "Cobrar todo" })).toBeInTheDocument();
    });
  });
  describe("sin partes (cobrar todo)", () => {
    beforeEach(() => {
      parts.view.mockResolvedValue(view({ parts: [], totals: { ...TOTALS, partsCents: 0, pendingCents: 0 } }));
    });

    it("«Cobrar todo» tiene los cinco métodos y cobra la reserva entera", async () => {
      renderPanel(BOOKING);
      const all = await screen.findByRole("tab", { name: "Cobrar todo" });
      expect(all).toHaveAttribute("aria-selected", "true");
      for (const name of ["Efectivo", "Tarjeta", "Bizum", "Transferencia", "Otro"]) {
        expect(screen.getByRole("button", { name })).toBeInTheDocument();
      }
      fireEvent.click(screen.getByRole("button", { name: "Tarjeta" }));
      // E1b: solo si sigue sin cobrar (guarda de cobro)
      await waitFor(() => expect(markPaid).toHaveBeenCalledWith("b1", { method: "CARD", expected: { method: "PENDING", amountCents: 2000 } }));
    });

    it("Bizum pregunta a qué móvil llegó y lo manda con el cobro", async () => {
      renderPanel(BOOKING);
      fireEvent.click(await screen.findByRole("button", { name: "Bizum" }));
      fireEvent.click(within(await screen.findByRole("dialog", { name: "Bizum" })).getByRole("button", { name: "Marta" }));
      // E1b: solo si sigue sin cobrar (guarda de cobro)
      await waitFor(() =>
        expect(markPaid).toHaveBeenCalledWith("b1", { method: "BIZUM", bizumPartnerId: "s1", expected: { method: "PENDING", amountCents: 2000 } }),
      );
    });

    it("si otro aparato ya la ha cobrado (409), recarga la hoja y la reserva y enseña el mensaje del back", async () => {
      const message = "Este cobro ha cambiado desde que lo viste: revisa la reserva";
      markPaid.mockRejectedValue(Object.assign(new Error(message), { code: "PAYMENT_CHANGED" }));
      renderPanel(BOOKING);
      fireEvent.click(await screen.findByRole("button", { name: "Efectivo" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
      await waitFor(() => expect(parts.view).toHaveBeenCalledTimes(2));
      expect(onChanged).toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("«Por jugadores» reparte en 4 partes por defecto y se puede cambiar el número", async () => {
      renderPanel(BOOKING);
      fireEvent.click(await screen.findByRole("tab", { name: "Por jugadores" }));
      expect(screen.getByLabelText("Número de partes")).toHaveValue(4);
      fireEvent.change(screen.getByLabelText("Número de partes"), { target: { value: "3" } });
      fireEvent.click(screen.getByRole("button", { name: "Repartir por jugadores" }));
      await waitFor(() => expect(parts.split).toHaveBeenCalledWith("c1", "b1", 3));
    });

    it("no deja repartir en más de 8 ni en 0", async () => {
      renderPanel(BOOKING);
      fireEvent.click(await screen.findByRole("tab", { name: "Por jugadores" }));
      fireEvent.change(screen.getByLabelText("Número de partes"), { target: { value: "9" } });
      expect(screen.getByRole("button", { name: "Repartir por jugadores" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Número de partes"), { target: { value: "0" } });
      expect(screen.getByRole("button", { name: "Repartir por jugadores" })).toBeDisabled();
    });
  });
});
