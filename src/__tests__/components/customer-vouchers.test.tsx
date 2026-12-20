/**
 * Bonos de un cliente en la ficha, en el tema A (R2b, E6): ver su saldo, su
 * caducidad y sus usos; cobrarlo con la ventana de cobro (solo si sigue sin
 * cobrar) o quitarle el cobro (el que se veía); cancelarlo con una devolución
 * que no pase de lo que costó; apuntar y quitar clases de un bono de la
 * escuela. Sin la caja en lectura la sección no sale y, sin escritura, solo se
 * lee. Un 409 de las guardas recarga y avisa.
 *
 * Son los casos de `customer-vouchers-section.test.tsx`, con los controles de A
 * (la fila lleva su acción principal y «⋯»; la ventana de cobro y las
 * confirmaciones son las de A). Lo que cambia a propósito en cada caso va dicho
 * en él. «Vender bono» ya no abre aquí su ventana: llama a `onSell` y la venta
 * es de `SaleDialog` (E3), cuyos tests cubren lo que probaban los 6 casos de
 * «vender» de aquel fichero (tipos activos, cobrar ahora con su método y el
 * receptor del Bizum, sin Cuentas no se pregunta el móvil, sin tipos en el
 * catálogo y el rechazo del back sin cerrar).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const accessMock = vi.hoisted(() => ({ can: vi.fn(), known: true }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: accessMock.known }) }));

// Los socios a cuyo móvil puede llegar un Bizum (undefined: el módulo Cuentas apagado)
const bizum = vi.hoisted(() => ({ receivers: undefined as { id: string; name: string; active: boolean }[] | undefined }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => bizum.receivers }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => bizum.receivers !== undefined,
  useClubAccounts: () => ({ on: bizum.receivers !== undefined, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));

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

import { CustomerVouchers } from "@/components/admin/clientes-a/customer-vouchers";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const VOUCHER = {
  id: "v1", clubId: "c1", typeId: "t1", clubCustomerId: "cc1", name: "Bono 10", kind: "COURT", sessions: 10, priceCents: 12000,
  paymentMethod: null, paidAt: null, bizumPartnerId: null, expiresAt: "2026-12-18T22:59:59.999Z", cancelledAt: null,
  refundAmountCents: null, cancelNotes: null, soldById: "u1", createdAt: "2026-11-18T09:00:00.000Z",
  paid: false, archived: false, usedSessions: 3, remainingSessions: 7, status: "ACTIVE",
  uses: [{ id: "u-1", bookingId: "b1", usedAt: "2026-11-20T10:00:00.000Z", startsAt: "2026-11-25T17:00:00.000Z", courtName: "Pista 2" }],
};
const PAID_AT = "2026-11-18T09:05:00.000Z";
const PAID = { ...VOUCHER, paymentMethod: "CARD", paid: true, paidAt: PAID_AT };

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  const onSell = vi.fn();
  const view = render(
    <QueryClientProvider client={qc}>
      <CustomerVouchers clubId="c1" customerId="cc1" timeZone="Europe/Madrid" onSell={onSell} />
    </QueryClientProvider>,
  );
  return { user, onSell, invalidate, view };
}
type User = ReturnType<typeof userEvent.setup>;

/** La fila de un bono (por su nombre). */
const rowOf = (name: string) => screen.getByRole("rowheader", { name: new RegExp(name) }).closest("tr") as HTMLElement;

/** Abre el «⋯» de un bono (por su nombre). */
async function openMenu(user: User, name = "Bono 10") {
  await user.click(await screen.findByRole("button", { name: `Más acciones del bono ${name}` }));
}

/** Lo que ofrece una fila: su acción principal y lo que hay en «⋯» (que se cierra después). */
async function offersOf(user: User, row: HTMLElement): Promise<string[]> {
  const offers: string[] = [];
  const buttons = within(row).queryAllByRole("button");
  const trigger = buttons.find((b) => b.getAttribute("aria-label")?.startsWith("Más acciones"));
  for (const b of buttons) if (b !== trigger) offers.push(b.textContent ?? "");
  if (trigger) {
    await user.click(trigger);
    for (const item of await screen.findAllByRole("menuitem")) offers.push(item.textContent ?? "");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem")).not.toBeInTheDocument());
  }
  return offers;
}

/** Cobra el bono de la fila con ese método (el camino rápido cobra al tocarlo). */
async function collectWith(user: User, method: string, name = "Bono 10") {
  await user.click(await screen.findByRole("button", { name: `Cobrar el bono ${name}` }));
  const dialog = await screen.findByRole("dialog", { name: "Cobrar bono" });
  await user.click(within(dialog).getByRole("radio", { name: method }));
  return dialog;
}

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  bizum.receivers = undefined;
  accessMock.can.mockReturnValue(true);
  accessMock.known = true;
  svc.customer.list.mockResolvedValue([VOUCHER]);
  svc.types.list.mockResolvedValue([]);
  svc.setPayment.mockResolvedValue(PAID);
  svc.cancel.mockResolvedValue({ ...PAID, status: "CANCELLED" });
});

describe("CustomerVouchers", () => {
  it("enseña el bono con su saldo, su estado, su cobro, su caducidad en hora del club y sus usos", async () => {
    renderSection();
    await screen.findByText("Bono 10");
    const row = rowOf("Bono 10");
    expect(within(row).getByText("Activo")).toBeInTheDocument();
    // Cambia a propósito: «Quedan 7 de 10» (contrato E6) en vez de «7 de 10 sesiones»
    expect(within(row).getByText("Quedan 7 de 10")).toBeInTheDocument();
    expect(within(row).getByText(/Vendido el 18\/11\/2026/)).toHaveTextContent("120,00 €");
    expect(within(row).getByText("Sin cobrar")).toBeInTheDocument();
    // 22:59:59.999Z del 18-12 es el 18-12 a las 23:59 en Madrid
    expect(within(row).getByText("Caduca el 18/12/2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Pista 2 · 25\/11\/2026, 18:00/ })).toHaveAttribute(
      "href",
      "/mi-club/reservas/bookings/b1",
    );
  });

  it("sin bonos, lo dice (cambia el texto: «Sin bonos»)", async () => {
    svc.customer.list.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("Sin bonos")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto y, si falla, dice qué no ha cargado y «Reintentar» lo pide otra vez", async () => {
    svc.customer.list.mockReturnValueOnce(new Promise(() => {}));
    const first = renderSection();
    expect(screen.getAllByText("Cargando…").length).toBeGreaterThan(0);
    first.view.unmount();

    svc.customer.list.mockRejectedValueOnce(new Error("caído"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar los bonos del cliente")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Bono 10")).toBeInTheDocument();
  });

  describe("vender", () => {
    it("«Vender bono» llama a onSell: la venta no se abre aquí", async () => {
      const { user, onSell } = renderSection();
      await screen.findByText("Bono 10");
      await user.click(screen.getByRole("button", { name: "Vender bono" }));
      expect(onSell).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(svc.customer.sell).not.toHaveBeenCalled();
    });

    it("también sin bonos se puede vender el primero", async () => {
      svc.customer.list.mockResolvedValue([]);
      const { user, onSell } = renderSection();
      await screen.findByText("Sin bonos");
      await user.click(screen.getByRole("button", { name: "Vender bono" }));
      expect(onSell).toHaveBeenCalledTimes(1);
    });
  });

  describe("cobrar", () => {
    it("«Cobrar» abre la ventana de cobro, no cobra hasta elegir método y, al elegirlo, manda «solo si sigue sin cobrar»", async () => {
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      await user.click(screen.getByRole("button", { name: "Cobrar el bono Bono 10" }));
      const dialog = await screen.findByRole("dialog", { name: "Cobrar bono" });
      expect(dialog).toHaveAccessibleDescription("Bono 10 · 120,00 €");
      // Sin método no se cobra: el principal sigue activo y dice qué falta
      await user.click(within(dialog).getByRole("button", { name: "Cobrar 120,00 €" }));
      expect(await within(dialog).findByText("Elige cómo paga")).toBeInTheDocument();
      expect(svc.setPayment).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("radio", { name: "Tarjeta" }));
      await waitFor(() => expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "CARD", undefined, { method: "PENDING" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar bono" })).not.toBeInTheDocument());
    });

    it("avisa con «Deshacer» (y con el enlace a la ficha) y el «Deshacer» quita ese cobro, tal como lo dijo el back", async () => {
      const { user, invalidate } = renderSection();
      await screen.findByText("Bono 10");
      await collectWith(user, "Tarjeta");
      await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
      const notice = vi.mocked(toast.undo).mock.calls[0][0];
      expect(notice).toMatchObject({
        message: "Cobrado: 120,00 € con tarjeta · Bono 10",
        href: "/mi-club/clientes/cc1",
        hrefLabel: "Abrir la ficha del cliente",
        place: "la ficha del cliente",
      });
      // Recarga los bonos del club y todas las cajas
      const keys = invalidate.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey));
      expect(keys).toEqual(expect.arrayContaining(['["club-vouchers","c1"]', '["club-cash"]']));

      svc.setPayment.mockResolvedValue(VOUCHER);
      await notice.onUndo();
      expect(svc.setPayment).toHaveBeenLastCalledWith("c1", "v1", "PENDING", undefined, { method: "CARD", paidAt: PAID_AT });
    });

    it("con el módulo Cuentas, cobrar por Bizum pide el móvil y manda «Móvil del club» como null", async () => {
      bizum.receivers = [{ id: "s1", name: "Ana", active: true }];
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const dialog = await collectWith(user, "Bizum");
      // Sin elegir a qué móvil llegó, no se cobra
      expect(svc.setPayment).not.toHaveBeenCalled();
      await user.click(await within(dialog).findByRole("radio", { name: "Móvil del club" }));
      await waitFor(() =>
        expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "BIZUM", null, { method: "PENDING" }),
      );
    });

    it("con el módulo Cuentas, un Bizum a un socio manda su id", async () => {
      bizum.receivers = [{ id: "s1", name: "Ana", active: true }];
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const dialog = await collectWith(user, "Bizum");
      await user.click(await within(dialog).findByRole("radio", { name: "Ana" }));
      await waitFor(() =>
        expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "BIZUM", "s1", { method: "PENDING" }),
      );
    });

    it("sin el módulo Cuentas, un Bizum se cobra sin preguntar el móvil", async () => {
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      await collectWith(user, "Bizum");
      await waitFor(() => expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "BIZUM", undefined, { method: "PENDING" }));
    });

    it("no ofrece «Bono» ni «Queda a deber»: no valen para cobrar un bono", async () => {
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      await user.click(screen.getByRole("button", { name: "Cobrar el bono Bono 10" }));
      const dialog = await screen.findByRole("dialog", { name: "Cobrar bono" });
      expect(within(dialog).queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("radio", { name: "Queda a deber" })).not.toBeInTheDocument();
    });

    it("uno cobrado ofrece quitar el cobro (con confirmación) y lo manda como PENDING con el cobro que se ve", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(screen.getByText(/Cobrado · Tarjeta/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Cobrar el bono Bono 10" })).not.toBeInTheDocument();
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(svc.setPayment).not.toHaveBeenCalled();
      await user.click(dialog.getByRole("button", { name: "Quitar el cobro" }));
      await waitFor(() =>
        expect(svc.setPayment).toHaveBeenCalledWith("c1", "v1", "PENDING", undefined, { method: "CARD", paidAt: PAID_AT }),
      );
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro quitado: el bono vuelve a estar sin cobrar"));
    });

    it("la confirmación de «Quitar el cobro del bono» es la de peligro (la acción destructiva es la del pie, nunca la primera)", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog", { name: "Quitar el cobro del bono" }));
      const labelled = dialog.getAllByRole("button").map((b) => b.textContent).filter(Boolean);
      expect(labelled).toEqual(["Volver", "Quitar el cobro"]);
    });

    // Port de «al abrir "Quitar el cobro del bono", el foco va a "Cancelar"», que E6 dejó fuera: el
    // menú «⋯» devolvía el foco a su botón y no a la ventana que abría (`ReturnFocus`, `components/ui/menu.tsx`)
    it("el foco del «⋯»: Escape lo devuelve al botón y «Quitar el cobro del bono» lo deja en «Volver» (la opción segura), no en «Quitar el cobro» ni en el botón del menú; al cancelar, vuelve al botón", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const trigger = await screen.findByRole("button", { name: "Más acciones del bono Bono 10" });
      // Sin elegir nada, el menú devuelve el foco a su botón (`ReturnFocus`)
      await user.click(trigger);
      await screen.findByRole("menu");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
      // Eligiendo «Quitar el cobro», el foco se queda en la ventana que abre (`finalFocus={false}` del menú)
      await user.click(trigger);
      await user.click(await screen.findByRole("menuitem", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog", { name: "Quitar el cobro del bono" }));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(dialog.getByRole("button", { name: "Volver" })).toHaveFocus();
      expect(dialog.getByRole("button", { name: "Quitar el cobro" })).not.toHaveFocus();
      expect(trigger).not.toHaveFocus();

      await user.click(dialog.getByRole("button", { name: "Volver" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(svc.setPayment).not.toHaveBeenCalled();
    });
  });

  describe("la guarda del dinero: doble toque y 409", () => {
    it("un doble toque en el método = un solo cobro", async () => {
      svc.setPayment.mockReturnValue(new Promise(() => {}));
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const dialog = await collectWith(user, "Efectivo");
      await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
      await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
      expect(svc.setPayment).toHaveBeenCalledTimes(1);
    });

    it("un doble toque en «Quitar el cobro» de la confirmación = una sola petición", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      svc.setPayment.mockReturnValue(new Promise(() => {}));
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Quitar el cobro" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      const confirm = dialog.getByRole("button", { name: "Quitar el cobro" });
      await user.dblClick(confirm);
      expect(svc.setPayment).toHaveBeenCalledTimes(1);
    });

    it("si otro aparato ya lo cobró (409), dice el mensaje del back, recarga, cierra la ventana y no avisa de cobro", async () => {
      svc.setPayment.mockRejectedValueOnce(new ApiError("Este cobro ha cambiado desde que lo viste: revisa el bono", 409, "PAYMENT_CHANGED"));
      const { user, invalidate } = renderSection();
      await screen.findByText("Bono 10");
      await collectWith(user, "Efectivo");
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Este cobro ha cambiado desde que lo viste: revisa el bono"));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar bono" })).not.toBeInTheDocument());
      expect(toast.undo).not.toHaveBeenCalled();
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-vouchers", "c1"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    });

    it("otro error del back se queda dentro de la ventana de cobro, con su texto", async () => {
      svc.setPayment.mockRejectedValueOnce(new ApiError("Tu rol en este club no permite esta acción", 403, "CLUB_ROLE_FORBIDDEN"));
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const dialog = await collectWith(user, "Efectivo");
      expect(await within(dialog).findByText(/Tu rol en este club no permite esta acción/)).toBeInTheDocument();
      expect(toast.undo).not.toHaveBeenCalled();
    });

    it("si otro aparato ya había quitado el cobro (409) al confirmar «Quitar el cobro», recarga, avisa y cierra la confirmación", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      svc.setPayment.mockRejectedValueOnce(new ApiError("Este cobro ha cambiado desde que lo viste: revisa el bono", 409, "PAYMENT_CHANGED"));
      const { user, invalidate } = renderSection();
      await screen.findByText("Bono 10");
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Quitar el cobro" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitar el cobro" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Este cobro ha cambiado desde que lo viste: revisa el bono"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(toast.success).not.toHaveBeenCalled();
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-vouchers", "c1"] });
    });

    it("si otro aparato ya lo canceló (409) al cancelar, recarga, avisa y cierra", async () => {
      svc.customer.list.mockResolvedValue([VOUCHER]);
      svc.cancel.mockRejectedValueOnce(new ApiError("El bono ya está cancelado", 409, "CLUB_VOUCHER_CANCELLED"));
      const { user, invalidate } = renderSection();
      await screen.findByText("Bono 10");
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Cancelar bono" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar bono" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El bono ya está cancelado"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-vouchers", "c1"] });
    });
  });

  describe("quitar el cobro sin el área accounts (recepción)", () => {
    const LOCKED = /Se cobró otro día: quitar el cobro es del propietario o el gestor/;
    beforeEach(() => {
      accessMock.can.mockImplementation((area: string) => area !== "accounts");
    });

    it("cobrado hoy: puede quitar el cobro y no hay aviso", async () => {
      svc.customer.list.mockResolvedValue([{ ...PAID, paidAt: new Date().toISOString() }]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toContain("Quitar el cobro");
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("cobrado otro día: no se ofrece y la línea dice de quién es; lo demás sigue", async () => {
      svc.customer.list.mockResolvedValue([PAID]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Cancelar bono"]);
      expect(screen.getByText(LOCKED)).toBeInTheDocument();
    });

    it("cobrado sin fecha: cuenta como de otro día", async () => {
      svc.customer.list.mockResolvedValue([{ ...PAID, paidAt: null }]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Cancelar bono"]);
      expect(screen.getByText(LOCKED)).toBeInTheDocument();
    });

    it("sin cobrar: puede cobrarlo aunque el bono sea viejo, sin aviso", async () => {
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Cobrar", "Cancelar bono"]);
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("con el área accounts, el de otro día se puede quitar y no hay aviso", async () => {
      accessMock.can.mockReturnValue(true);
      svc.customer.list.mockResolvedValue([PAID]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Quitar el cobro", "Cancelar bono"]);
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });
  });

  describe("un bono archivado (de antes del plazo de conservación, 6 años)", () => {
    // Sin método ni fecha: el barrido de retención se los vació y parece sin cobrar
    const ARCHIVED = { ...VOUCHER, archived: true, createdAt: "2019-11-18T09:00:00.000Z" };
    const LOCKED = /Se cobró otro día/;

    it("sale «Archivado» con su explicación, sin «sin cobrar» y sin «Cobrar»", async () => {
      svc.customer.list.mockResolvedValue([ARCHIVED]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      const row = rowOf("Bono 10");
      expect(within(row).getByText("Archivado")).toBeInTheDocument();
      expect(within(row).getByText("Más de 6 años: ya no se guardan sus datos de cobro")).toBeInTheDocument();
      expect(within(row).getByText(/Vendido el 18\/11\/2019/)).toBeInTheDocument();
      expect(within(row).getByText("Sin datos de cobro")).toBeInTheDocument();
      expect(screen.queryByText(/Sin cobrar/)).not.toBeInTheDocument();
      expect(await offersOf(user, row)).not.toContain("Cobrar");
    });

    it.each([
      ["propietario o gestor (con el área accounts)", () => accessMock.can.mockReturnValue(true)],
      ["recepción (sin el área accounts)", () => accessMock.can.mockImplementation((a: string) => a !== "accounts")],
    ])("con cobro apuntado, %s tampoco puede quitarlo", async (_who, setAccess) => {
      setAccess();
      svc.customer.list.mockResolvedValue([{ ...PAID, archived: true }]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(within(rowOf("Bono 10")).getByText("Archivado")).toBeInTheDocument();
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Cancelar bono"]);
      // No es «se cobró otro día»: no se promete que lo pueda hacer otro rol
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("lo demás sigue: cancelar el bono", async () => {
      svc.customer.list.mockResolvedValue([ARCHIVED]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(await offersOf(user, rowOf("Bono 10"))).toEqual(["Cancelar bono"]);
    });

    it("uno que no está archivado no lleva la etiqueta y se cobra como siempre", async () => {
      svc.customer.list.mockResolvedValue([{ ...VOUCHER, archived: false }]);
      const { user } = renderSection();
      await screen.findByText("Bono 10");
      expect(screen.queryByText("Archivado")).not.toBeInTheDocument();
      expect(await offersOf(user, rowOf("Bono 10"))).toContain("Cobrar");
    });
  });

  describe("cancelar y devolver", () => {
    async function openCancel(user: User) {
      await screen.findByText("Bono 10");
      await openMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Cancelar bono" }));
      return within(await screen.findByRole("alertdialog"));
    }
    const mount = (voucher: typeof PAID | typeof VOUCHER = PAID) => {
      svc.customer.list.mockResolvedValue([voucher]);
      return renderSection();
    };

    // Fechas fijas lejos de hoy: lo gastado ya empezó (2020) o aún no ha empezado (2099)
    const PAST_USE = { id: "u-1", bookingId: "b1", usedAt: "2020-11-20T10:00:00.000Z", startsAt: "2020-11-25T17:00:00.000Z", courtName: "Pista 2" };
    const FUTURE_USE = { ...PAST_USE, id: "u-2", bookingId: "b2", startsAt: "2099-11-25T17:00:00.000Z" };

    it("propone devolver lo proporcional a las sesiones que quedan, avisa de que lo gastado se queda y manda el importe en céntimos", async () => {
      const { user } = mount({ ...PAID, uses: [PAST_USE] });
      const dialog = await openCancel(user);
      expect(dialog.getByText(/La sesión ya gastada se queda|Las 3 sesiones ya gastadas se quedan/)).toBeInTheDocument();
      const amount = dialog.getByLabelText("Importe devuelto (a mano)");
      // 7 de 10 sesiones sin gastar: 70 % de 120 €
      expect(amount).toHaveValue("84,00");

      await user.clear(amount);
      await user.type(amount, "60");
      await user.type(dialog.getByLabelText(/Notas de la cancelación/), "Se lesionó");
      await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));

      await waitFor(() =>
        expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", { refundAmountCents: 6000, notes: "Se lesionó" }),
      );
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Bono cancelado"));
    });

    it("las reservas que aún no han empezado vuelven al bono: el texto lo dice y la devolución las cuenta como sin gastar", async () => {
      const voucher = { ...PAID, usedSessions: 3, remainingSessions: 7, uses: [PAST_USE, PAST_USE, FUTURE_USE] };
      const { user } = mount(voucher);
      const dialog = await openCancel(user);
      expect(dialog.getByText(/Las 2 sesiones ya gastadas se quedan/)).toBeInTheDocument();
      expect(dialog.getByText(/La reserva que aún no ha empezado vuelve al bono y queda sin cobrar/)).toBeInTheDocument();
      expect(dialog.getByText(/Las 8 sesiones sin gastar se pierden/)).toBeInTheDocument();
      // 7 sin gastar + 1 que vuelve = 8 de 10: 96 €
      expect(dialog.getByLabelText("Importe devuelto (a mano)")).toHaveValue("96,00");
    });

    it("una devolución mayor que el precio no se manda y dice por qué", async () => {
      const { user } = mount();
      const dialog = await openCancel(user);
      const amount = dialog.getByLabelText("Importe devuelto (a mano)");
      await user.clear(amount);
      await user.type(amount, "200");
      expect(dialog.getByText(/No se puede devolver más de lo que costó el bono \(120,00 €\)/)).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      expect(svc.cancel).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalled();
    });

    it("sin importe, cancela sin devolución (no manda refundAmountCents)", async () => {
      const { user } = mount();
      const dialog = await openCancel(user);
      await user.clear(dialog.getByLabelText("Importe devuelto (a mano)"));
      await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
    });

    it("uno sin cobrar no ofrece devolver nada", async () => {
      const { user } = mount(VOUCHER);
      const dialog = await openCancel(user);
      expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
      await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
    });

    it("un doble toque en «Cancelar bono» = una sola cancelación", async () => {
      svc.cancel.mockReturnValue(new Promise(() => {}));
      const { user } = mount(VOUCHER);
      const dialog = await openCancel(user);
      await user.dblClick(dialog.getByRole("button", { name: "Cancelar bono" }));
      expect(svc.cancel).toHaveBeenCalledTimes(1);
    });

    describe("cuando el back no admite devolver", () => {
      const OTHER_DAY_TEXT = /Se cobró otro día: devolverlo es del propietario o el gestor\. Puedes cancelarlo sin devolver\./;
      const ARCHIVED_TEXT = /Archivado: sin datos de cobro, no se puede devolver dinero\. Puedes cancelarlo sin devolver\./;
      const PROPOSAL = /La devolución que se propone es proporcional/;

      it("recepción, cobrado otro día: no se ofrece devolver, dice de quién es y cancela sin devolver", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const { user } = mount(PAID);
        const dialog = await openCancel(user);
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.queryByText(PROPOSAL)).not.toBeInTheDocument();
        expect(dialog.getByText(OTHER_DAY_TEXT)).toBeInTheDocument();

        await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("recepción, cobrado hoy: se ofrece devolver como siempre", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const today = { ...PAID, paidAt: new Date().toISOString() };
        const { user } = mount(today);
        const dialog = await openCancel(user);
        expect(dialog.getByLabelText("Importe devuelto (a mano)")).toBeInTheDocument();
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();
      });

      it("con el área accounts, el de otro día sí se devuelve", async () => {
        const { user } = mount(PAID);
        const dialog = await openCancel(user);
        expect(dialog.getByLabelText("Importe devuelto (a mano)")).toBeInTheDocument();
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();
      });

      it.each([
        ["con el área accounts", () => accessMock.can.mockReturnValue(true)],
        ["sin el área accounts", () => accessMock.can.mockImplementation((a: string) => a !== "accounts")],
      ])("archivado con cobro apuntado, %s: no se ofrece devolver, dice «archivado» y cancela sin devolver", async (_who, setAccess) => {
        setAccess();
        const archived = { ...PAID, archived: true };
        const { user } = mount(archived);
        const dialog = await openCancel(user);
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.queryByText(PROPOSAL)).not.toBeInTheDocument();
        expect(dialog.getByText(ARCHIVED_TEXT)).toBeInTheDocument();
        // No es «se cobró otro día»: no se promete que lo pueda hacer otro rol
        expect(dialog.queryByText(OTHER_DAY_TEXT)).not.toBeInTheDocument();

        await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("archivado sin cobro apuntado (lo vació el barrido): también lo dice y cancela sin devolver", async () => {
        const archived = { ...VOUCHER, archived: true };
        const { user } = mount(archived);
        const dialog = await openCancel(user);
        expect(dialog.queryByLabelText("Importe devuelto (a mano)")).not.toBeInTheDocument();
        expect(dialog.getByText(ARCHIVED_TEXT)).toBeInTheDocument();

        await user.click(dialog.getByRole("button", { name: "Cancelar bono" }));
        await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith("c1", "v1", {}));
      });

      it("uno sin cobrar y sin archivar no dice nada de devoluciones bloqueadas", async () => {
        accessMock.can.mockImplementation((area: string) => area !== "accounts");
        const { user } = mount(VOUCHER);
        const dialog = await openCancel(user);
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
    expect(within(rowOf("Bono 10")).queryAllByRole("button")).toHaveLength(0);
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

  describe("los permisos de la caja", () => {
    it("sin permiso de escritura en la caja, se lee pero no hay botones", async () => {
      accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
      renderSection();
      await screen.findByText("Bono 10");
      expect(screen.queryByRole("button", { name: /Vender bono/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    });

    it("sin la caja en lectura, la sección no sale y no pide los bonos", async () => {
      accessMock.can.mockImplementation((area: string) => area !== "cash");
      const { view } = renderSection();
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(view.container).toBeEmptyDOMElement();
      expect(svc.customer.list).not.toHaveBeenCalled();
    });

    it("sin saber aún qué puede quien mira (`can` lo concede todo) no pide los bonos: Torneos recibiría un 403", async () => {
      accessMock.known = false;
      renderSection();
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(svc.customer.list).not.toHaveBeenCalled();
    });
  });
});

describe("CustomerVouchers: bono de clases de la escuela (F8-C3)", () => {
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
    svc.customer.list.mockResolvedValue([SCHOOL]);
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

  it("«Apuntar una clase»: la fecha de hoy por defecto y una nota; manda lo escrito y recarga los bonos", async () => {
    const { user, invalidate } = renderSection();
    await screen.findByText("Bono 4 clases");
    // Cobrado y con clases: apuntar una clase es la acción principal de la fila
    await user.click(screen.getByRole("button", { name: "Apuntar una clase en el bono Bono 4 clases" }));
    const dialog = await screen.findByRole("dialog", { name: "Apuntar una clase" });
    expect(dialog).toHaveAccessibleDescription("Bono 4 clases · quedan 2");
    const date = within(dialog).getByLabelText("Día de la clase") as HTMLInputElement;
    expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const today = date.value;
    await user.type(within(dialog).getByLabelText("Nota (opcional)"), " Recupera ");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar clase" }));
    await waitFor(() => expect(svc.manualUse.add).toHaveBeenCalledWith("c1", "v7", { date: today, note: "Recupera" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Clase apuntada: se descuenta del bono"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-vouchers", "c1"] });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Apuntar una clase" })).not.toBeInTheDocument());
  });

  it("no se puede apuntar una clase de un día futuro", async () => {
    const { user } = renderSection();
    await screen.findByText("Bono 4 clases");
    await user.click(screen.getByRole("button", { name: /Apuntar una clase/ }));
    const dialog = await screen.findByRole("dialog", { name: "Apuntar una clase" });
    const date = within(dialog).getByLabelText("Día de la clase") as HTMLInputElement;
    expect(date).toHaveAttribute("max", date.value);
    expect(date.value <= date.max).toBe(true);
  });

  it("«Quitar la última clase» quita el último uso a mano (el más reciente)", async () => {
    const { user } = renderSection();
    await screen.findByText("Bono 4 clases");
    await openMenu(user, "Bono 4 clases");
    await user.click(await screen.findByRole("menuitem", { name: "Quitar la última clase" }));
    await waitFor(() => expect(svc.manualUse.remove).toHaveBeenCalledWith("c1", "v7", "u-3"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Clase quitada: vuelve al bono"));
  });

  it("sin usos a mano no hay «Quitar la última clase»; un bono de pista no tiene «Apuntar una clase»", async () => {
    svc.customer.list.mockResolvedValue([{ ...SCHOOL, uses: [SCHOOL.uses[0]] }, { ...PAID, id: "v8", name: "Bono pista", kind: "COURT" }]);
    const { user } = renderSection();
    await screen.findByText("Bono pista");
    expect(await offersOf(user, rowOf("Bono 4 clases"))).toEqual(["Apuntar una clase", "Quitar el cobro", "Cancelar bono"]);
    expect(await offersOf(user, rowOf("Bono pista"))).toEqual(["Quitar el cobro", "Cancelar bono"]);
  });

  it("sin clases en el bono no se puede apuntar otra", async () => {
    svc.customer.list.mockResolvedValue([{ ...SCHOOL, remainingSessions: 0, status: "EXHAUSTED" }]);
    const { user } = renderSection();
    await screen.findByText("Bono 4 clases");
    expect(await offersOf(user, rowOf("Bono 4 clases"))).not.toContain("Apuntar una clase");
  });

  it("al cancelarlo, sus clases ya dadas se quedan", async () => {
    const { user } = renderSection();
    await screen.findByText("Bono 4 clases");
    await openMenu(user, "Bono 4 clases");
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar bono" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/Las 2 sesiones ya gastadas se quedan \(sus clases siguen cobradas\)/);
  });
});
