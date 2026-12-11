/**
 * Bonos en la ficha de un cliente (B14): ver su saldo, su caducidad y sus
 * usos; vender uno del catálogo (cobrado o sin cobrar); marcarlo
 * cobrado o quitarle el cobro; y cancelarlo con una devolución que no pase de
 * lo que costó. Sin acceso de escritura a la caja, solo se lee.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can }) }));

// Los socios a cuyo móvil puede llegar un Bizum (undefined: el módulo Cuentas apagado)
const bizum = vi.hoisted(() => ({ receivers: undefined as { id: string; name: string; active: boolean }[] | undefined }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => bizum.receivers }));

const svc = vi.hoisted(() => ({
  types: { list: vi.fn() },
  customer: { list: vi.fn(), sell: vi.fn() },
  setPayment: vi.fn(),
  cancel: vi.fn(),
  manualUse: { add: vi.fn(), remove: vi.fn() },
}));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: svc,
}));

import { CustomerVouchersSection } from "@/components/admin/customer-vouchers-section";
import { toast } from "@/lib/toast";

const VOUCHER = {
  id: "v1", clubId: "c1", typeId: "t1", clubCustomerId: "cc1", name: "Bono 10", sessions: 10, priceCents: 12000,
  paymentMethod: null, paidAt: null, expiresAt: "2026-12-18T22:59:59.999Z", cancelledAt: null,
  refundAmountCents: null, cancelNotes: null, soldById: "u1", createdAt: "2026-11-18T09:00:00.000Z",
  paid: false, archived: false, usedSessions: 3, remainingSessions: 7, status: "ACTIVE",
  uses: [{ id: "u-1", bookingId: "b1", usedAt: "2026-11-20T10:00:00.000Z", startsAt: "2026-11-25T17:00:00.000Z", courtName: "Pista 2" }],
};
const PAID = { ...VOUCHER, paymentMethod: "CARD", paid: true, paidAt: "2026-11-18T09:05:00.000Z" };

const TYPES = [
  { id: "t1", clubId: "c1", name: "Bono 10", sessions: 10, priceCents: 12000, validDays: 30, active: true },
  { id: "t2", clubId: "c1", name: "Bono antiguo", sessions: 5, priceCents: 7000, validDays: null, active: false },
];

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CustomerVouchersSection clubId="c1" customerId="cc1" timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
}

describe("CustomerVouchersSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bizum.receivers = undefined;
    accessMock.can.mockReturnValue(true);
    svc.customer.list.mockResolvedValue([VOUCHER]);
    svc.types.list.mockResolvedValue(TYPES);
    svc.customer.sell.mockResolvedValue(VOUCHER);
    svc.setPayment.mockResolvedValue(PAID);
    svc.cancel.mockResolvedValue({ ...PAID, status: "CANCELLED" });
  });

  it("enseña el bono con su saldo, su estado, su cobro, su caducidad en hora del club y sus usos", async () => {
    renderSection();
    await screen.findByText("Bono 10");
    expect(screen.getByText("Activo")).toBeInTheDocument();
    expect(screen.getByText("7 de 10 sesiones")).toBeInTheDocument();
    const detail = screen.getByText(/Vendido el 18\/11\/2026/);
    expect(detail).toHaveTextContent("120,00 €");
    expect(detail).toHaveTextContent("Sin cobrar");
    // 22:59:59.999Z del 18-12 es el 18-12 a las 23:59 en Madrid
    expect(detail).toHaveTextContent("Caduca el 18/12/2026");
    expect(screen.getByRole("link", { name: /Pista 2 · 25\/11\/2026, 18:00/ })).toHaveAttribute(
      "href",
      "/mi-club/reservas/bookings/b1",
    );
  });

  it("sin bonos, lo dice", async () => {
    svc.customer.list.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("No tiene bonos.")).toBeInTheDocument();
  });

  describe("vender", () => {
    async function openSell() {
      renderSection();
      await screen.findByText("Bono 10");
      fireEvent.click(screen.getByRole("button", { name: /Vender bono/ }));
      return within(await screen.findByRole("dialog", { name: "Vender bono" }));
    }

    it("ofrece solo los tipos activos y, sin cobrarlo, lo vende sin cobrar", async () => {
      const dialog = await openSell();
      expect(await dialog.findByText("Bono 10 · 10 sesiones · 120,00 €")).toBeInTheDocument();
      expect(dialog.queryByText(/Bono antiguo/)).not.toBeInTheDocument();
      expect(dialog.getByText(/Si no lo cobras ahora, el bono ya se puede gastar; lo marcas cobrado cuando el cliente pague\./)).toBeInTheDocument();
      // Sin elegir bono, no se puede vender
      expect(dialog.getByRole("button", { name: "Vender bono" })).toBeDisabled();

      fireEvent.click(dialog.getByRole("radio"));
      fireEvent.click(dialog.getByRole("button", { name: "Vender bono" }));

      await waitFor(() => expect(svc.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1" }));
      expect(toast.success).toHaveBeenCalledWith("Bono vendido, sin cobrar");
    });

    it("cobrado en el momento: pide el método y lo manda", async () => {
      const dialog = await openSell();
      fireEvent.click(await dialog.findByRole("radio"));
      fireEvent.click(dialog.getByLabelText("Cobrarlo ahora"));
      // Cobrarlo exige método
      expect(dialog.getByRole("button", { name: "Vender bono" })).toBeDisabled();
      fireEvent.click(dialog.getByRole("button", { name: "Efectivo" }));
      fireEvent.click(dialog.getByRole("button", { name: "Vender bono" }));

      await waitFor(() =>
        expect(svc.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "CASH" }),
      );
    });

    it("con el módulo Cuentas, un Bizum cobrado ahora pide el móvil y manda el socio", async () => {
      bizum.receivers = [{ id: "s1", name: "Ana", active: true }];
      const dialog = await openSell();
      fireEvent.click(await dialog.findByRole("radio"));
      fireEvent.click(dialog.getByLabelText("Cobrarlo ahora"));
      fireEvent.click(dialog.getByRole("button", { name: "Bizum" }));
      // Sin elegir a qué móvil llegó, no se vende
      expect(dialog.getByRole("button", { name: "Vender bono" })).toBeDisabled();
      fireEvent.click(dialog.getByRole("button", { name: "Ana" }));
      fireEvent.click(dialog.getByRole("button", { name: "Vender bono" }));

      await waitFor(() =>
        expect(svc.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM", bizumPartnerId: "s1" }),
      );
    });

    it("sin el módulo Cuentas, un Bizum se vende sin preguntar el móvil", async () => {
      const dialog = await openSell();
      fireEvent.click(await dialog.findByRole("radio"));
      fireEvent.click(dialog.getByLabelText("Cobrarlo ahora"));
      fireEvent.click(dialog.getByRole("button", { name: "Bizum" }));
      expect(dialog.queryByRole("group", { name: "Móvil al que llegó el Bizum" })).not.toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Vender bono" }));
      await waitFor(() =>
        expect(svc.customer.sell).toHaveBeenCalledWith("c1", "cc1", { typeId: "t1", method: "BIZUM" }),
      );
    });

    it("sin tipos activos en el catálogo, manda a crearlos", async () => {
      svc.types.list.mockResolvedValue([TYPES[1]]);
      const dialog = await openSell();
      expect(await dialog.findByText(/No hay bonos en el catálogo/)).toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Vender bono" })).toBeDisabled();
    });

    it("si el back rechaza la venta, enseña su mensaje y no cierra", async () => {
      svc.customer.sell.mockRejectedValue({ response: { data: { message: "Este tipo de bono está dado de baja" } } });
      const dialog = await openSell();
      fireEvent.click(await dialog.findByRole("radio"));
      fireEvent.click(dialog.getByRole("button", { name: "Vender bono" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Este tipo de bono está dado de baja"));
      expect(screen.getByRole("dialog", { name: "Vender bono" })).toBeInTheDocument();
    });
  });

  describe("cobrar", () => {
    it("«Marcar cobrado» manda el método elegido", async () => {
      renderSection();
      await screen.findByText("Bono 10");
      fireEvent.click(screen.getByRole("button", { name: "Marcar cobrado" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Cobrar bono" }));
      expect(dialog.getByRole("button", { name: "Marcar cobrado" })).toBeDisabled();
      fireEvent.click(dialog.getByRole("button", { name: "Tarjeta" }));
      fireEvent.click(dialog.getByRole("button", { name: "Marcar cobrado" }));
      await waitFor(() => expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "CARD"));
    });

    it("con el módulo Cuentas, cobrar por Bizum pide el móvil y manda «Club» como null", async () => {
      bizum.receivers = [{ id: "s1", name: "Ana", active: true }];
      renderSection();
      await screen.findByText("Bono 10");
      fireEvent.click(screen.getByRole("button", { name: "Marcar cobrado" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Cobrar bono" }));
      fireEvent.click(dialog.getByRole("button", { name: "Bizum" }));
      expect(dialog.getByRole("button", { name: "Marcar cobrado" })).toBeDisabled();
      fireEvent.click(dialog.getByRole("button", { name: "Club" }));
      fireEvent.click(dialog.getByRole("button", { name: "Marcar cobrado" }));
      await waitFor(() => expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "BIZUM", null));
    });

    it("uno cobrado ofrece quitar el cobro (con confirmación) y lo manda como PENDING", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByText(/Cobrado · Tarjeta/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Marcar cobrado" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      fireEvent.click(dialog.getByRole("button", { name: "Quitar el cobro" }));
      await waitFor(() => expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "PENDING"));
    });

    it("al abrir «Quitar el cobro del bono», el foco va a «Cancelar», no a «Quitar el cobro»", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      renderSection();
      await screen.findByText("Bono 10");
      fireEvent.click(screen.getByRole("button", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog", { name: "Quitar el cobro del bono" }));
      expect(dialog.getByRole("button", { name: "Cancelar" })).toHaveFocus();
      expect(dialog.getByRole("button", { name: "Quitar el cobro" })).not.toHaveFocus();
    });
  });

  describe("quitar el cobro sin el área accounts (recepción)", () => {
    const LOCKED = /Se cobró otro día: quitar el cobro es del propietario o el gestor/;
    beforeEach(() => {
      accessMock.can.mockImplementation((area: string) => area !== "accounts");
    });

    it("cobrado hoy: puede quitar el cobro y no hay aviso", async () => {
      svc.customer.list.mockResolvedValue([{ ...PAID, paidAt: new Date().toISOString() }]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByRole("button", { name: "Quitar el cobro" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("cobrado otro día: no hay botón y la línea dice de quién es; lo demás sigue", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.queryByRole("button", { name: "Quitar el cobro" })).not.toBeInTheDocument();
      expect(screen.getByText(LOCKED)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancelar bono" })).toBeInTheDocument();
    });

    it("cobrado sin fecha: cuenta como de otro día", async () => {
      svc.customer.list.mockResolvedValue([{ ...PAID, paidAt: null }]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.queryByRole("button", { name: "Quitar el cobro" })).not.toBeInTheDocument();
      expect(screen.getByText(LOCKED)).toBeInTheDocument();
    });

    it("sin cobrar: puede cobrarlo aunque el bono sea viejo, sin aviso", async () => {
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByRole("button", { name: "Marcar cobrado" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("con el área accounts, el de otro día se puede quitar y no hay aviso", async () => {
      accessMock.can.mockReturnValue(true);
      svc.customer.list.mockResolvedValue([PAID]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByRole("button", { name: "Quitar el cobro" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });
  });

  describe("un bono archivado (de antes del plazo de conservación, 6 años)", () => {
    // Sin método ni fecha: el barrido de retención se los vació y parece sin cobrar
    const ARCHIVED = { ...VOUCHER, archived: true, createdAt: "2019-11-18T09:00:00.000Z" };
    const LOCKED = /Se cobró otro día/;

    it("sale «Archivado» con su explicación, sin «sin cobrar» y sin «Marcar cobrado»", async () => {
      svc.customer.list.mockResolvedValue([ARCHIVED]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByText("Archivado")).toBeInTheDocument();
      expect(screen.getByText("Más de 6 años: ya no se guardan sus datos de cobro")).toBeInTheDocument();
      expect(screen.getByText(/Vendido el 18\/11\/2019/)).toHaveTextContent("Sin datos de cobro");
      expect(screen.queryByText(/Sin cobrar/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Marcar cobrado" })).not.toBeInTheDocument();
    });

    it.each([
      ["propietario o gestor (con el área accounts)", () => accessMock.can.mockReturnValue(true)],
      ["recepción (sin el área accounts)", () => accessMock.can.mockImplementation((a: string) => a !== "accounts")],
    ])("con cobro apuntado, %s tampoco puede quitarlo", async (_who, setAccess) => {
      setAccess();
      svc.customer.list.mockResolvedValue([{ ...PAID, archived: true }]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByText("Archivado")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Quitar el cobro" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Marcar cobrado" })).not.toBeInTheDocument();
      // No es «se cobró otro día»: no se promete que lo pueda hacer otro rol
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("lo demás sigue: cancelar el bono", async () => {
      svc.customer.list.mockResolvedValue([ARCHIVED]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByRole("button", { name: "Cancelar bono" })).toBeInTheDocument();
    });

    it("uno que no está archivado no lleva la etiqueta y se cobra como siempre", async () => {
      svc.customer.list.mockResolvedValue([{ ...VOUCHER, archived: false }]);
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.queryByText("Archivado")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Marcar cobrado" })).toBeInTheDocument();
    });
  });

  describe("cancelar y devolver", () => {
    async function openCancel(voucher: typeof PAID | typeof VOUCHER = PAID) {
      svc.customer.list.mockResolvedValue([voucher]);
      renderSection();
      await screen.findByText("Bono 10");
      fireEvent.click(screen.getByRole("button", { name: "Cancelar bono" }));
      return within(await screen.findByRole("alertdialog"));
    }

    // Fechas fijas lejos de hoy: lo gastado ya empezó (2020) o aún no ha empezado (2099)
    const PAST_USE = { id: "u-1", bookingId: "b1", usedAt: "2020-11-20T10:00:00.000Z", startsAt: "2020-11-25T17:00:00.000Z", courtName: "Pista 2" };
    const FUTURE_USE = { ...PAST_USE, id: "u-2", bookingId: "b2", startsAt: "2099-11-25T17:00:00.000Z" };

    it("propone devolver lo proporcional a las sesiones que quedan, avisa de que lo gastado se queda y manda el importe en céntimos", async () => {
      const dialog = await openCancel({ ...PAID, uses: [PAST_USE] });
      expect(dialog.getByText(/La sesión ya gastada se queda|Las 3 sesiones ya gastadas se quedan/)).toBeInTheDocument();
      const amount = dialog.getByLabelText("Importe devuelto (a mano)");
      // 7 de 10 sesiones sin gastar: 70 % de 120 €
      expect(amount).toHaveValue("84,00");

      fireEvent.change(amount, { target: { value: "60" } });
      fireEvent.change(dialog.getByLabelText("Notas de la cancelación"), { target: { value: "Se lesionó" } });
      fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));

      await waitFor(() =>
        expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", { refundAmountCents: 6000, notes: "Se lesionó" }),
      );
    });

    it("las reservas que aún no han empezado vuelven al bono: el texto lo dice y la devolución las cuenta como sin gastar", async () => {
      const dialog = await openCancel({ ...PAID, usedSessions: 3, remainingSessions: 7, uses: [PAST_USE, PAST_USE, FUTURE_USE] });
      expect(dialog.getByText(/Las 2 sesiones ya gastadas se quedan/)).toBeInTheDocument();
      expect(dialog.getByText(/La reserva que aún no ha empezado vuelve al bono y queda sin cobrar/)).toBeInTheDocument();
      expect(dialog.getByText(/Las 8 sesiones sin gastar se pierden/)).toBeInTheDocument();
      // 7 sin gastar + 1 que vuelve = 8 de 10: 96 €
      expect(dialog.getByLabelText("Importe devuelto (a mano)")).toHaveValue("96,00");
    });

    it("una devolución mayor que el precio no se manda y dice por qué", async () => {
      const dialog = await openCancel();
      fireEvent.change(dialog.getByLabelText("Importe devuelto (a mano)"), { target: { value: "200" } });
      expect(dialog.getByText(/No se puede devolver más de lo que costó el bono \(120,00 €\)/)).toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      expect(svc.cancel).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalled();
    });

    it("sin importe, cancela sin devolución (no manda refundAmountCents)", async () => {
      const dialog = await openCancel();
      fireEvent.change(dialog.getByLabelText("Importe devuelto (a mano)"), { target: { value: "" } });
      fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
    });

    it("uno sin cobrar no ofrece devolver nada", async () => {
      const dialog = await openCancel(VOUCHER);
      expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
    });

    describe("cuando el back no admite devolver", () => {
      const OTHER_DAY_TEXT = /Se cobró otro día: devolverlo es del propietario o el gestor\. Puedes cancelarlo sin devolver\./;
      const ARCHIVED_TEXT = /Archivado: sin datos de cobro, no se puede devolver dinero\. Puedes cancelarlo sin devolver\./;
      const PROPOSAL = /La devolución que se propone es proporcional/;

      it("recepción, cobrado otro día: no se ofrece devolver, dice de quién es y cancela sin devolver", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const dialog = await openCancel(PAID);
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.queryByText(PROPOSAL)).not.toBeInTheDocument();
        expect(dialog.getByText(OTHER_DAY_TEXT)).toBeInTheDocument();

        fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("recepción, cobrado hoy: se ofrece devolver como siempre", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const dialog = await openCancel({ ...PAID, paidAt: new Date().toISOString() });
        expect(dialog.getByLabelText("Importe devuelto (a mano)")).toBeInTheDocument();
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();
      });

      it("con el área accounts, el de otro día sí se devuelve", async () => {
        const dialog = await openCancel(PAID);
        expect(dialog.getByLabelText("Importe devuelto (a mano)")).toBeInTheDocument();
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();
      });

      it.each([
        ["con el área accounts", () => accessMock.can.mockReturnValue(true)],
        ["sin el área accounts", () => accessMock.can.mockImplementation((a: string) => a !== "accounts")],
      ])("archivado con cobro apuntado, %s: no se ofrece devolver, dice «archivado» y cancela sin devolver", async (_who, setAccess) => {
        setAccess();
        const dialog = await openCancel({ ...PAID, archived: true });
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.queryByText(PROPOSAL)).not.toBeInTheDocument();
        expect(dialog.getByText(ARCHIVED_TEXT)).toBeInTheDocument();
        // No es «se cobró otro día»: no se promete que lo pueda hacer otro rol
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();

        fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("archivado sin cobro apuntado (lo vació el barrido): también lo dice y cancela sin devolver", async () => {
        const dialog = await openCancel({ ...VOUCHER, archived: true });
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.getByText(ARCHIVED_TEXT)).toBeInTheDocument();

        fireEvent.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("uno sin cobrar y sin archivar no dice nada de devoluciones bloqueadas", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const dialog = await openCancel(VOUCHER);
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();
        expect(dialog.queryByText(ARCHIVED_TEXT)).not.toBeInTheDocument();
      });
    });
  });

  it("un bono cancelado no admite acciones y dice lo que se devolvió", async () => {
    svc.customer.list.mockResolvedValue([
      { ...PAID, status: "CANCELLED", cancelledAt: "2026-11-22T10:00:00.000Z", refundAmountCents: 6000 },
    ]);
    renderSection();
    await screen.findByText("Bono 10");
    expect(screen.getByText("Cancelado")).toBeInTheDocument();
    expect(screen.getByText(/Cancelado el 22\/11\/2026 · devuelto 60,00 €/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar bono" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar el cobro" })).not.toBeInTheDocument();
  });

  it("un bono de clases privadas lo dice y enseña las clases en que se gastó (sin enlace de reserva)", async () => {
    svc.customer.list.mockResolvedValue([
      {
        ...PAID,
        name: "Bono 8 clases",
        kind: "PRIVATE_CLASS",
        uses: [
          { id: "u-1", bookingId: null, privateClassId: "pc1", usedAt: "2026-11-20T10:00:00.000Z", startsAt: "2026-11-25T17:00:00.000Z", courtName: "Pista 2" },
          { id: "u-2", bookingId: null, privateClassId: "pc2", usedAt: "2026-11-21T10:00:00.000Z", startsAt: "2026-11-26T17:00:00.000Z", courtName: null },
        ],
      },
    ]);
    renderSection();
    await screen.findByText("Bono 8 clases");
    expect(screen.getByText("Clases privadas")).toBeInTheDocument();
    expect(screen.getByText("Clases privadas cobradas con este bono (2)")).toBeInTheDocument();
    expect(screen.getByText("Clase privada · Pista 2 · 25/11/2026, 18:00")).toBeInTheDocument();
    // Si la clase se quedó sin pista, no se inventa una
    expect(screen.getByText("Clase privada · 26/11/2026, 18:00")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("sin permiso de escritura en la caja, se lee pero no hay botones", async () => {
    accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
    renderSection();
    await screen.findByText("Bono 10");
    expect(screen.queryByRole("button", { name: /Vender bono/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar cobrado" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar bono" })).not.toBeInTheDocument();
  });
});

describe("CustomerVouchersSection: bono de clases de la escuela (F8-C3)", () => {
  const SCHOOL = {
    ...PAID,
    id: "v7", name: "Bono 4 clases", kind: "SCHOOL_CLASS", sessions: 4, usedSessions: 2, remainingSessions: 2,
    uses: [
      {
        id: "u-1", type: "GROUP_CLASS", bookingId: null, privateClassId: null, usedAt: "2026-11-10T19:00:00.000Z",
        startsAt: "2026-11-10T17:00:00.000Z", courtName: null, groupName: "Iniciación", manualDate: null, note: null,
      },
      {
        id: "u-2", type: "MANUAL", bookingId: null, privateClassId: null, usedAt: "2026-11-12T09:00:00.000Z",
        startsAt: null, courtName: null, groupName: null, manualDate: "2026-11-11", note: "Clase suelta",
      },
      {
        id: "u-3", type: "MANUAL", bookingId: null, privateClassId: null, usedAt: "2026-11-14T09:00:00.000Z",
        startsAt: null, courtName: null, groupName: null, manualDate: "2026-11-13", note: null,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    accessMock.can.mockReturnValue(true);
    svc.customer.list.mockResolvedValue([SCHOOL]);
    svc.types.list.mockResolvedValue(TYPES);
    svc.manualUse.add.mockResolvedValue(SCHOOL);
    svc.manualUse.remove.mockResolvedValue(SCHOOL);
  });

  it("lo dice y enseña cada clase gastada según de dónde salió: pasar lista o a mano, con su nota", async () => {
    renderSection();
    await screen.findByText("Bono 4 clases");
    expect(screen.getByText("Clases de escuela")).toBeInTheDocument();
    expect(screen.getByText("Clases gastadas con este bono (3)")).toBeInTheDocument();
    expect(screen.getByText("Clase de grupo · Iniciación · 10/11/2026, 18:00")).toBeInTheDocument();
    expect(screen.getByText("A mano · 11/11/2026 · Clase suelta")).toBeInTheDocument();
    expect(screen.getByText("A mano · 13/11/2026")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("«+1 clase»: la fecha de hoy por defecto y una nota; no puede ser un día futuro", async () => {
    renderSection();
    await screen.findByText("Bono 4 clases");
    fireEvent.click(screen.getByRole("button", { name: "+1 clase" }));
    const dialog = await screen.findByRole("dialog", { name: "Apuntar una clase" });
    const date = within(dialog).getByLabelText("Día de la clase") as HTMLInputElement;
    expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const today = date.value;
    fireEvent.change(within(dialog).getByLabelText("Nota (opcional)"), { target: { value: " Recupera " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apuntar clase" }));
    await waitFor(() => expect(svc.manualUse.add).toHaveBeenCalledWith("c1", "v7", { date: today, note: "Recupera" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Clase apuntada: se descuenta del bono"));
  });

  it("«Quitar la última» quita el último uso a mano (el más reciente)", async () => {
    renderSection();
    await screen.findByText("Bono 4 clases");
    fireEvent.click(screen.getByRole("button", { name: "Quitar la última" }));
    await waitFor(() => expect(svc.manualUse.remove).toHaveBeenCalledWith("c1", "v7", "u-3"));
  });

  it("sin usos a mano no hay «Quitar la última»; un bono de pista no tiene «+1 clase»", async () => {
    svc.customer.list.mockResolvedValue([{ ...SCHOOL, uses: [SCHOOL.uses[0]] }, { ...PAID, id: "v8", name: "Bono pista", kind: "COURT" }]);
    renderSection();
    await screen.findByText("Bono pista");
    expect(screen.queryByRole("button", { name: "Quitar la última" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "+1 clase" })).toHaveLength(1);
  });

  it("sin clases en el bono no se puede apuntar otra", async () => {
    svc.customer.list.mockResolvedValue([{ ...SCHOOL, remainingSessions: 0, status: "EXHAUSTED" }]);
    renderSection();
    await screen.findByText("Bono 4 clases");
    expect(screen.queryByRole("button", { name: "+1 clase" })).not.toBeInTheDocument();
  });

  it("al cancelarlo, sus clases ya dadas se quedan", async () => {
    renderSection();
    await screen.findByText("Bono 4 clases");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar bono" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/Las 2 sesiones ya gastadas se quedan \(sus clases siguen cobradas\)/);
  });
});
