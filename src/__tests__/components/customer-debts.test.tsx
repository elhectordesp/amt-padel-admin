/**
 * Deudas de un cliente en la ficha, en el tema A (R2b, E6): todas las del
 * cliente con lo que sigue abierto; cobrar una o todas con la ventana de cobro
 * (todo o nada, aviso con «Deshacer» que enlaza a la ficha) y deshacer el cobro
 * de una cobrada con confirmación y con el cobro que se veía. Sin el módulo
 * Cuentas o sin la caja en lectura la sección no sale; sin escritura solo se
 * lee; recepción solo deshace los cobros de hoy. Un 409 recarga y avisa.
 *
 * Son los casos de `CustomerDebtsSection` de `club-debts-views.test.tsx` y los
 * de cobrar y deshacer de `cuentas-a-debts.test.tsx` que caben en la ficha, con
 * los controles de A. Cambia a propósito: un cliente sin deudas enseña «Sin
 * deudas» en vez de no enseñar la sección (E6: así se sabe que se ha mirado).
 * Perdonar, reabrir, largo plazo y «Nueva deuda» son de Cuentas y no salen aquí.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));

// Quién mira: la caja en ninguno / lectura / escritura, el área de cuentas y si el club tiene Cuentas
const access = vi.hoisted(() => ({ cash: "write" as "none" | "read" | "write", accounts: false, accountsOn: true, known: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: null,
    can: (area: string, level = "read") =>
      area === "cash"
        ? level === "write" ? access.cash === "write" : access.cash !== "none"
        : area === "accounts" ? access.accounts : true,
    known: access.known,
  }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => access.accountsOn,
  useClubAccounts: () => ({ on: access.accountsOn, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
// Los socios a cuyo móvil puede llegar un Bizum
vi.mock("@/lib/use-bizum-receivers", () => ({
  useBizumReceivers: () => [{ id: "p1", name: "Marta", active: true }],
}));

const debts = vi.hoisted(() => ({ list: vi.fn(), pay: vi.fn(), undoPayMany: vi.fn() }));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));

import { CustomerDebts } from "@/components/admin/clientes-a/customer-debts";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const debt = (extra: Record<string, unknown> = {}) => ({
  id: "d1", origin: "MANUAL", concept: "Bolas", amountCents: 450, debtDate: "2026-12-01", status: "OPEN",
  longTerm: false, notes: null, dayNumber: 5, expiresOn: "2026-12-10", warnToday: false, lastDay: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null, closedAt: null,
  bookingId: null, saleId: null, createdByName: "Recepción", ...extra,
});
const ana = (ds: ReturnType<typeof debt>[]) => ({
  key: "customer:cc1", name: "Ana", clubCustomerId: "cc1",
  openCents: ds.filter((d) => d.status === "OPEN").reduce((s, d) => s + d.amountCents, 0), debts: ds,
});
const PAID_AT = "2026-12-02T10:00:00.000Z";
const paid = (extra: Record<string, unknown> = {}) =>
  debt({ status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, paidByName: "Recepción", ...extra });

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <CustomerDebts clubId="c1" customerId="cc1" timeZone="Europe/Madrid" />
    </QueryClientProvider>,
  );
  return { user, invalidate, view };
}
type User = ReturnType<typeof userEvent.setup>;

/** Abre el «⋯» de una deuda (por su concepto). */
async function openMenu(user: User, concept = "Bolas") {
  await user.click(await screen.findByRole("button", { name: `Más acciones de la deuda ${concept}` }));
}
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.cash = "write";
  access.accounts = true;
  access.accountsOn = true;
  access.known = true;
  debts.list.mockResolvedValue([ana([debt()])]);
});

describe("lista", () => {
  it("enseña sus deudas, lo que sigue abierto y una cobrada con su cobro", async () => {
    debts.list.mockResolvedValue([ana([debt(), paid({ id: "d2", concept: "Cañas", amountCents: 900, debtDate: "2026-11-01" })])]);
    renderSection();
    expect(await screen.findByText("Bolas")).toBeInTheDocument();
    expect(debts.list).toHaveBeenCalledWith("c1", "ALL", "cc1");
    expect(screen.getByText("4,50 €", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("Cobrada")).toBeInTheDocument();
    expect(screen.getByText("1/12/2026")).toBeInTheDocument();
    expect(screen.getByText(/El 2\/12\/2026 · Efectivo · Recepción/)).toBeInTheDocument();
    // Sin el plazo del club a mano, la píldora de una abierta dice el día y no «de N»
    expect(screen.getByText("Día 5")).toBeInTheDocument();
  });

  it("«Último día» y «Largo plazo» van en la píldora", async () => {
    debts.list.mockResolvedValue([ana([debt({ lastDay: true }), debt({ id: "d2", concept: "Pelotas", longTerm: true })])]);
    renderSection();
    expect(await screen.findByText("Último día")).toBeInTheDocument();
    expect(screen.getByText("Largo plazo")).toBeInTheDocument();
  });

  it("una perdonada o perdida enseña su estado y ninguna acción de Cuentas", async () => {
    debts.list.mockResolvedValue([ana([debt({ status: "LOST" }), debt({ id: "d2", concept: "Pelotas", status: "FORGIVEN" })])]);
    renderSection();
    expect(await screen.findByText("Perdida")).toBeInTheDocument();
    expect(screen.getByText("Perdonada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reabrir|Perdonar/ })).not.toBeInTheDocument();
  });

  it("un cobro por Bizum dice a qué móvil llegó, y sin receptor, el del club", async () => {
    debts.list.mockResolvedValue([
      ana([
        paid({ paymentMethod: "BIZUM", bizumPartnerName: "Marta" }),
        paid({ id: "d2", concept: "Pelotas", paymentMethod: "BIZUM", bizumPartnerName: null }),
      ]),
    ]);
    renderSection();
    expect(await screen.findByText(/Bizum · Marta · Recepción/)).toBeInTheDocument();
    expect(screen.getByText(/Bizum · Móvil del club · Recepción/)).toBeInTheDocument();
  });

  it("un cliente sin deudas dice «Sin deudas» (cambia a propósito: la sección ya no se esconde)", async () => {
    debts.list.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("Sin deudas")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  });

  it("un cliente que vuelve sin deudas en la lista también dice «Sin deudas»", async () => {
    debts.list.mockResolvedValue([ana([])]);
    renderSection();
    expect(await screen.findByText("Sin deudas")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto", async () => {
    debts.list.mockReturnValueOnce(new Promise(() => {}));
    renderSection();
    expect(screen.getAllByText("Cargando…").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sin deudas")).not.toBeInTheDocument();
  });

  it("si la petición falla, enseña el error y no un «no debe nada»; «Reintentar» la pide otra vez", async () => {
    debts.list.mockRejectedValueOnce(new Error("caído"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar las deudas del cliente")).toBeInTheDocument();
    expect(screen.queryByText("Sin deudas")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Bolas")).toBeInTheDocument();
  });
});

describe("cuándo sale la sección", () => {
  it("sin el módulo Cuentas no sale ni pide nada", async () => {
    access.accountsOn = false;
    const { view } = renderSection();
    await new Promise((r) => setTimeout(r, 20));
    expect(view.container).toBeEmptyDOMElement();
    expect(debts.list).not.toHaveBeenCalled();
  });

  it("sin la caja en lectura no sale ni pide nada", async () => {
    access.cash = "none";
    const { view } = renderSection();
    await new Promise((r) => setTimeout(r, 20));
    expect(view.container).toBeEmptyDOMElement();
    expect(debts.list).not.toHaveBeenCalled();
  });

  it("sin saber aún qué puede quien mira (`can` lo concede todo) no pide las deudas: Torneos recibiría un 403", async () => {
    access.known = false;
    renderSection();
    await new Promise((r) => setTimeout(r, 20));
    expect(debts.list).not.toHaveBeenCalled();
  });

  it("con la caja solo en lectura se ven las deudas y no hay ningún botón", async () => {
    access.cash = "read";
    debts.list.mockResolvedValue([ana([debt(), debt({ id: "d2", concept: "Pelotas" }), paid({ id: "d3", concept: "Agua" })])]);
    renderSection();
    expect(await screen.findByText("Bolas")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    // Y no dice «se cobró otro día»: a quien solo lee no le toca
    expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
  });
});

describe("cobrar", () => {
  it("Efectivo cobra a un toque la deuda, avisa con «Deshacer» y el aviso enlaza a la ficha", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid()] });
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user, invalidate } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Ana · Bolas");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1"], method: "CASH" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 4,50 € en efectivo · Deuda de Ana",
      href: "/mi-club/clientes/cc1",
      hrefLabel: "Abrir la ficha del cliente",
      place: "la ficha del cliente",
    });
    // Recarga las deudas, la Caja y las cuentas abiertas
    const keys = invalidate.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey));
    expect(keys).toEqual(expect.arrayContaining(['["club-debts","c1"]', '["club-cash"]', '["ledger","c1","open-accounts"]']));
    // Y el «Deshacer» quita ese cobro, solo si sigue siendo el que se hizo
    await lastUndo().onUndo();
    expect(debts.undoPayMany).toHaveBeenCalledWith("c1", [{ debtId: "d1", expected: { method: "CASH", paidAt: PAID_AT } }]);
  });

  it("el «Deshacer» del aviso, si el cobro ya había cambiado (409), recarga y rechaza para que el aviso diga el mensaje del back", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid()] });
    debts.undoPayMany.mockRejectedValueOnce(new ApiError("El cobro ha cambiado: revísalo", 409, "PAYMENT_CHANGED"));
    const { user, invalidate } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Cobrar deuda" })).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    invalidate.mockClear();
    await expect(lastUndo().onUndo()).rejects.toThrow("El cobro ha cambiado: revísalo");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-debts", "c1"] });
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó y cobra al elegirlo", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid({ paymentMethod: "BIZUM", bizumPartnerId: "p1", bizumPartnerName: "Marta" })] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    const receivers = await within(dialog).findByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(debts.pay).not.toHaveBeenCalled();
    await user.click(within(receivers).getByRole("radio", { name: "Marta" }));

    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "p1" }));
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 4,50 € por Bizum a Marta · Deuda de Ana"));
  });

  it("el Bizum al móvil del club manda el receptor vacío (null)", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid({ paymentMethod: "BIZUM", bizumPartnerId: null })] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    await user.click(await within(dialog).findByRole("radio", { name: "Móvil del club" }));
    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: null }));
  });

  it("no ofrece «Bono» ni «Queda a deber»: no valen para una deuda", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(within(dialog).queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("radio", { name: "Queda a deber" })).not.toBeInTheDocument();
  });

  it("con una sola abierta no hay «Cobrar todo»; con varias, manda los ids de las abiertas con el total", async () => {
    debts.list.mockResolvedValue([ana([debt()])]);
    const first = renderSection();
    await screen.findByText("Bolas");
    expect(screen.queryByRole("button", { name: /Cobrar todo/ })).not.toBeInTheDocument();
    first.view.unmount();

    debts.list.mockResolvedValue([
      ana([debt({ id: "d1" }), debt({ id: "d2", concept: "Pelotas", amountCents: 900 }), paid({ id: "d3", concept: "Agua" })]),
    ]);
    debts.pay.mockResolvedValue({ paid: 2, totalCents: 1350, debts: [paid({ id: "d1" }), paid({ id: "d2", amountCents: 900 })] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar todo lo de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Ana · 2 deudas");
    expect(within(dialog).getByRole("button", { name: "Cobrar 13,50 €" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("c1", { debtIds: ["d1", "d2"], method: "CASH" }));
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 13,50 € en efectivo · 2 deudas de Ana"));
  });

  it("un doble toque en el método = un solo cobro", async () => {
    debts.pay.mockReturnValue(new Promise(() => {}));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    expect(debts.pay).toHaveBeenCalledTimes(1);
  });

  it("si otro aparato ya la cobró (409), lo dice con el mensaje del back, recarga, cierra y no avisa de cobro", async () => {
    debts.pay.mockRejectedValueOnce(new ApiError("La deuda ya no está abierta", 409, "CLUB_DEBT_STATE"));
    const { user, invalidate } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La deuda ya no está abierta"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cobrar deuda" })).not.toBeInTheDocument());
    expect(toast.undo).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-debts", "c1"] });
  });

  it("otro error del back se queda dentro de la ventana, con su texto en llano", async () => {
    debts.pay.mockRejectedValueOnce(new ApiError("Cuentas no está activado", 403, "ACCOUNTS_DISABLED"));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Cobrar deuda" })).toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
  });
});

describe("deshacer el cobro", () => {
  it("pide confirmación y deshace con la guarda del cobro que se veía (método y fecha)", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    // Pide confirmación antes de llamar
    const dialog = await screen.findByRole("alertdialog", { name: "Deshacer el cobro" });
    expect(dialog).toHaveTextContent("Bolas · 4,50 €");
    expect(debts.undoPayMany).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(debts.undoPayMany).toHaveBeenCalledWith("c1", [{ debtId: "d1", expected: { method: "CASH", paidAt: PAID_AT } }]),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobro deshecho: la deuda vuelve a estar abierta"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("un cobro por Bizum se deshace con el receptor que se veía", async () => {
    debts.list.mockResolvedValue([ana([paid({ paymentMethod: "BIZUM", bizumPartnerId: "p1", bizumPartnerName: "Marta" })])]);
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(debts.undoPayMany).toHaveBeenCalledWith("c1", [
        { debtId: "d1", expected: { method: "BIZUM", paidAt: PAID_AT, bizumPartnerId: "p1" } },
      ]),
    );
  });

  it("cancelar la confirmación no deshace el cobro", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(debts.undoPayMany).not.toHaveBeenCalled();
  });

  it("un doble toque en «Deshacer el cobro» de la confirmación = una sola petición", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    debts.undoPayMany.mockReturnValue(new Promise(() => {}));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    const confirm = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" });
    await user.click(confirm);
    await user.click(confirm);
    expect(debts.undoPayMany).toHaveBeenCalledTimes(1);
  });

  it("si otro aparato ha cambiado el cobro (409), lo dice con el mensaje del back, recarga y cierra la confirmación", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    debts.undoPayMany.mockRejectedValueOnce(new ApiError("El cobro ha cambiado: revísalo", 409, "PAYMENT_CHANGED"));
    const { user, invalidate } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ha cambiado: revísalo"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-debts", "c1"] });
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it.each([false, true])("una cobrada sin los datos de su cobro (más de 6 años) no ofrece deshacerla, ni dice «de otro día» (con accounts: %s)", async (accounts) => {
    access.accounts = accounts;
    debts.list.mockResolvedValue([ana([paid({ paymentMethod: null, paidAt: null })])]);
    renderSection();
    await screen.findByText("Bolas");
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
    expect(debts.undoPayMany).not.toHaveBeenCalled();
  });

  it("no ofrece nada a una abierta ni «Cobrar» a una cobrada", async () => {
    debts.list.mockResolvedValue([ana([debt(), paid({ id: "d2", concept: "Cañas", paidAt: new Date().toISOString() })])]);
    const { user } = renderSection();
    await screen.findByText("Cañas");
    expect(screen.queryByRole("button", { name: "Más acciones de la deuda Bolas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cobrar la deuda Cañas" })).not.toBeInTheDocument();
    await openMenu(user, "Cañas");
    expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
  });
});

describe("recepción: sin el área accounts solo deshace los cobros de hoy", () => {
  const LOCKED = /Se cobró otro día: deshacer el cobro es del propietario o el gestor/;
  beforeEach(() => {
    access.accounts = false;
  });

  it("cobrada hoy: puede deshacerla y no hay aviso", async () => {
    debts.list.mockResolvedValue([ana([paid({ paidAt: new Date().toISOString() })])]);
    const { user } = renderSection();
    await openMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Deshacer el cobro" })).toBeInTheDocument();
    expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
  });

  it("cobrada otro día: no hay acción y la línea dice de quién es", async () => {
    debts.list.mockResolvedValue([ana([paid({ paidAt: "2020-01-02T10:00:00.000Z" })])]);
    renderSection();
    expect(await screen.findByText(LOCKED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("cobrada sin fecha (pero con método): cuenta como de otro día", async () => {
    debts.list.mockResolvedValue([ana([paid({ paidAt: null })])]);
    renderSection();
    expect(await screen.findByText(LOCKED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it("con el área accounts, la de otro día se puede deshacer y no hay aviso", async () => {
    access.accounts = true;
    debts.list.mockResolvedValue([ana([paid({ paidAt: "2020-01-02T10:00:00.000Z" })])]);
    const { user } = renderSection();
    await openMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Deshacer el cobro" })).toBeInTheDocument();
    expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
  });

  it("el día se cuenta en la zona del club: a las 00:30 de Madrid un cobro de las 11:00 del día anterior ya es de otro día", async () => {
    // 23:30 UTC del 2-12 son las 00:30 del 3-12 en Madrid: el cobro de las 10:00 UTC del 2-12 es «de ayer» allí y «de hoy» en UTC
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-02T23:30:00.000Z"));
      debts.list.mockResolvedValue([ana([paid()])]);
      renderSection();
      expect(await screen.findByText(LOCKED)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
