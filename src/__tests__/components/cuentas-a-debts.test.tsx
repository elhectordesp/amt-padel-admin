/**
 * «Deudas» de Cuentas en el tema A: lista por persona con filtro por estado,
 * cobrar una o todas con la ventana de cobro de A (método y receptor del Bizum,
 * aviso con «Deshacer»), deshacer el cobro con la guarda del cobro que se veía,
 * largo plazo, concepto y nota, perdonar con doble confirmación, reabrir, «Nueva
 * deuda», los permisos (caja, área «accounts» y el cobro de otro día) y los 409.
 * Mismos casos que `accounts-debts-section.test.tsx`, con los controles de A
 * (la fila lleva su acción principal y «⋯»).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const access = vi.hoisted(() => ({ cash: true, accountsWrite: true, accountsRead: true }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: ["OWNER"],
    can: (area: string, level = "read") =>
      area === "accounts" ? (level === "write" ? access.accountsWrite : access.accountsRead) : area === "cash" ? access.cash : true,
  }),
}));
const zone = vi.hoisted(() => ({ isError: false, timeZone: "Europe/Madrid" as string | null, refetch: vi.fn() }));
vi.mock("@/lib/use-club-time-zone", () => ({ useClubTimeZone: () => zone }));
vi.mock("@/lib/use-accounts-enabled", () => ({
  useAccountsEnabled: () => true,
  useClubAccounts: () => ({ on: true, treasuryOn: false, known: true, isError: false, refetch: vi.fn() }),
}));
const debts = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), pay: vi.fn(), undoPayMany: vi.fn(), update: vi.fn(), forgive: vi.fn(), reopen: vi.fn(),
}));
vi.mock("@/lib/services/club-debts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-debts")>()),
  clubDebtsService: debts,
}));
vi.mock("@/lib/services/accounts-config", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts-config")>()),
  accountsConfigService: { get: vi.fn().mockResolvedValue({ debtExpiryDays: 10, debtWarnDays: [5], cardFeeBps: 0 }) },
}));
const partners = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: { partners },
}));
const ledger = vi.hoisted(() => ({ openAccounts: { list: vi.fn(), set: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/components/admin/booking-customer-picker", () => ({
  BookingCustomerPicker: ({ onChange }: { onChange: (c: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ id: "cc9", name: "Rodri" })}>Elegir cliente</button>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() } }));

import { Debts } from "@/components/admin/cuentas-a/debts";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const debt = (extra: Record<string, unknown> = {}) => ({
  id: "d1", origin: "MANUAL", concept: "Bolas", amountCents: 450, debtDate: "2026-12-01", status: "OPEN",
  longTerm: false, notes: null, dayNumber: 5, expiresOn: "2026-12-10", warnToday: false, lastDay: false,
  paymentMethod: null, bizumPartnerName: null, paidAt: null, paidByName: null, closedAt: null,
  bookingId: null, saleId: null, createdByName: "Recepción", ...extra,
});
const ana = (ds: ReturnType<typeof debt>[]) => ({
  key: "customer:c1", name: "Ana", clubCustomerId: "c1",
  openCents: ds.filter((d) => d.status === "OPEN").reduce((s, d) => s + d.amountCents, 0), debts: ds,
});
const PAID_AT = "2026-12-02T10:00:00.000Z";
const paid = (extra: Record<string, unknown> = {}) => debt({ status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, paidByName: "Recepción", ...extra });

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <Debts clubId="club-1" />
    </QueryClientProvider>,
  );
  return { user, invalidate };
}

beforeAll(() => {
  // jsdom no trae matchMedia (el PC: segmentados, ventanas centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  access.cash = true;
  access.accountsWrite = true;
  access.accountsRead = true;
  zone.isError = false;
  zone.timeZone = "Europe/Madrid";
  debts.list.mockResolvedValue([ana([debt()])]);
  partners.list.mockResolvedValue([{ id: "p1", name: "Marta", active: true }]);
  ledger.openAccounts.list.mockResolvedValue([]);
});

/** Abre el «⋯» de una deuda (por su concepto) y devuelve el menú. */
async function openMenu(user: ReturnType<typeof userEvent.setup>, concept = "Bolas") {
  await user.click(await screen.findByRole("button", { name: `Más acciones de la deuda ${concept}` }));
}
const lastUndo = () => vi.mocked(toast.undo).mock.calls.at(-1)![0];

describe("lista", () => {
  it("lista por persona con la píldora «Día n de N», el total abierto y el origen de cada deuda", async () => {
    renderSection();
    const table = await screen.findByRole("table", { name: "Deudas de Ana" });
    expect(debts.list).toHaveBeenCalledWith("club-1", "OPEN");
    expect(within(table).getByRole("rowheader")).toHaveTextContent("Bolas");
    expect(within(table).getByRole("rowheader")).toHaveTextContent("1/12/2026 · Apuntada a mano");
    await waitFor(() => expect(screen.getByText("Día 5 de 10")).toBeInTheDocument());
    expect(screen.getByText(/Total abierto: 4,50/)).toBeInTheDocument();
    expect(screen.getByText("1 persona", { exact: false })).toBeInTheDocument();
  });

  it("«Último día» y «Largo plazo» van en la píldora", async () => {
    debts.list.mockResolvedValue([ana([debt({ lastDay: true }), debt({ id: "d2", concept: "Pelotas", longTerm: true })])]);
    renderSection();
    expect(await screen.findByText("Último día")).toBeInTheDocument();
    expect(screen.getByText("Largo plazo")).toBeInTheDocument();
  });

  it("una deuda de una reserva enlaza a la reserva y la nota se ve", async () => {
    debts.list.mockResolvedValue([ana([debt({ origin: "BOOKING_PART", bookingId: "b7", notes: "Pagará el viernes" })])]);
    renderSection();
    const link = await screen.findByRole("link", { name: "Abrir la reserva" });
    expect(link).toHaveAttribute("href", "/mi-club/reservas/bookings/b7");
    expect(screen.getByText("Nota: Pagará el viernes")).toBeInTheDocument();
  });

  it("el filtro pide el estado elegido y enseña el cobro de una cobrada", async () => {
    debts.list.mockResolvedValue([ana([paid({ paymentMethod: "BIZUM", bizumPartnerName: "Marta" })])]);
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobradas" }));
    await waitFor(() => expect(debts.list).toHaveBeenCalledWith("club-1", "PAID"));
    expect(await screen.findByText(/El 2\/12\/2026 · Bizum · Marta · Recepción/)).toBeInTheDocument();
    expect(screen.getByText("Cobrada")).toBeInTheDocument();
  });

  it("una perdonada o perdida dice el día en que se cerró", async () => {
    debts.list.mockResolvedValue([ana([debt({ status: "LOST", closedAt: "2026-12-11T09:00:00.000Z" })])]);
    renderSection();
    expect(await screen.findByText("Perdida")).toBeInTheDocument();
    expect(screen.getByText("El 11/12/2026")).toBeInTheDocument();
  });

  it("sin deudas abiertas lo dice, y con otro filtro cambia el texto", async () => {
    debts.list.mockResolvedValue([]);
    const { user } = renderSection();
    expect(await screen.findByText("Nadie debe nada al club")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Perdidas" }));
    expect(await screen.findByText("No hay deudas en este estado")).toBeInTheDocument();
  });

  it("mientras carga enseña el esqueleto", async () => {
    debts.list.mockReturnValueOnce(new Promise(() => {}));
    renderSection();
    expect(screen.getAllByText("Cargando…").length).toBeGreaterThan(0);
  });

  it("si la lista falla, dice qué no ha cargado y «Reintentar» la pide otra vez", async () => {
    debts.list.mockRejectedValueOnce(new Error("x"));
    const { user } = renderSection();
    expect(await screen.findByText("No se pudieron cargar las deudas")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("table", { name: "Deudas de Ana" })).toBeInTheDocument();
  });

  it("si no llega la zona horaria del club, no se queda cargando para siempre", async () => {
    zone.isError = true;
    zone.timeZone = null;
    renderSection();
    expect(await screen.findByText("No se pudo cargar la hora del club")).toBeInTheDocument();
  });
});

describe("cobrar", () => {
  it("Efectivo cobra a un toque la deuda, avisa con «Deshacer» y el aviso enlaza a las deudas", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid()] });
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user, invalidate } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Ana · Bolas");
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));

    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1"], method: "CASH" }));
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(lastUndo()).toMatchObject({
      message: "Cobrado: 4,50 € en efectivo · Deuda de Ana",
      href: "/mi-club/cuentas?tab=deudas",
      hrefLabel: "Abrir las deudas",
      place: "la lista de deudas",
    });
    // Recarga las deudas, la Caja y las cuentas abiertas
    const keys = invalidate.mock.calls.map(([f]) => JSON.stringify((f as { queryKey: unknown }).queryKey));
    expect(keys).toEqual(expect.arrayContaining(['["club-debts","club-1"]', '["club-cash"]', '["ledger","club-1","open-accounts"]']));
    // Y el «Deshacer» quita ese cobro, solo si sigue siendo el que se hizo
    await lastUndo().onUndo();
    expect(debts.undoPayMany).toHaveBeenCalledWith("club-1", [{ debtId: "d1", expected: { method: "CASH", paidAt: PAID_AT } }]);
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

    await waitFor(() =>
      expect(debts.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: "p1" }),
    );
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 4,50 € por Bizum a Marta · Deuda de Ana"));
  });

  it("el Bizum al móvil del club manda el receptor vacío (null)", async () => {
    debts.pay.mockResolvedValue({ paid: 1, totalCents: 450, debts: [paid({ paymentMethod: "BIZUM", bizumPartnerId: null })] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Bizum" }));
    await user.click(await within(dialog).findByRole("radio", { name: "Móvil del club" }));
    await waitFor(() =>
      expect(debts.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1"], method: "BIZUM", bizumPartnerId: null }),
    );
  });

  it("no ofrece «Bono» ni «Queda a deber»: no valen para una deuda", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(within(dialog).queryByRole("radio", { name: "Bono" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("radio", { name: "Queda a deber" })).not.toBeInTheDocument();
  });

  it("«Cobrar todo» manda los ids de las abiertas de la persona con el total", async () => {
    debts.list.mockResolvedValue([ana([debt({ id: "d1" }), debt({ id: "d2", concept: "Pelotas", amountCents: 900 }), debt({ id: "d3", status: "PAID", concept: "Agua" })])]);
    debts.pay.mockResolvedValue({ paid: 2, totalCents: 1350, debts: [paid({ id: "d1" }), paid({ id: "d2", amountCents: 900 })] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar todo lo de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    expect(dialog).toHaveAccessibleDescription("Ana · 2 deudas");
    expect(within(dialog).getByRole("button", { name: "Cobrar 13,50 €" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    await waitFor(() => expect(debts.pay).toHaveBeenCalledWith("club-1", { debtIds: ["d1", "d2"], method: "CASH" }));
    await waitFor(() => expect(lastUndo().message).toBe("Cobrado: 13,50 € en efectivo · 2 deudas de Ana"));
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
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-debts", "club-1"] });
  });

  it("otro error del back se queda dentro de la ventana, con su texto en llano", async () => {
    debts.pay.mockRejectedValueOnce(new ApiError("Cuentas no está activado", 403, "ACCOUNTS_DISABLED"));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobrar la deuda Bolas" }));
    const dialog = await screen.findByRole("dialog", { name: "Cobrar deuda" });
    await user.click(within(dialog).getByRole("radio", { name: "Efectivo" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("sin acceso a la caja no hay «Cobrar» ni «Nueva deuda»", async () => {
    access.cash = false;
    renderSection();
    await screen.findByRole("table", { name: "Deudas de Ana" });
    expect(screen.queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nueva deuda" })).not.toBeInTheDocument();
  });
});

describe("largo plazo, concepto y nota", () => {
  it("largo plazo: alterna el marcador", async () => {
    debts.update.mockResolvedValue(debt({ longTerm: true }));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Largo plazo" }));
    await waitFor(() => expect(debts.update).toHaveBeenCalledWith("club-1", "d1", { longTerm: true }));
  });

  it("una de largo plazo ofrece quitarlo", async () => {
    debts.list.mockResolvedValue([ana([debt({ longTerm: true })])]);
    debts.update.mockResolvedValue(debt());
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Quitar largo plazo" }));
    await waitFor(() => expect(debts.update).toHaveBeenCalledWith("club-1", "d1", { longTerm: false }));
  });

  it("«Concepto y nota» manda solo lo que cambia", async () => {
    debts.update.mockResolvedValue(debt({ notes: "Pagará el viernes" }));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Concepto y nota" }));
    const dialog = await screen.findByRole("dialog", { name: "Concepto y nota de la deuda" });
    expect(within(dialog).getByLabelText("Concepto")).toHaveValue("Bolas");
    await user.type(within(dialog).getByLabelText(/^Nota/), "Pagará el viernes");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(debts.update).toHaveBeenCalledWith("club-1", "d1", { notes: "Pagará el viernes" }));
    expect(toast.success).toHaveBeenCalledWith("Deuda actualizada");
  });

  it("un concepto vacío no se guarda y dice qué falta", async () => {
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Concepto y nota" }));
    const dialog = await screen.findByRole("dialog", { name: "Concepto y nota de la deuda" });
    await user.clear(within(dialog).getByLabelText("Concepto"));
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Escribe el concepto")).toBeInTheDocument();
    expect(debts.update).not.toHaveBeenCalled();
  });

  it("si la deuda ya no está abierta (409), recarga, avisa y cierra", async () => {
    debts.update.mockRejectedValueOnce(new ApiError("La deuda ya no está abierta", 409, "CLUB_DEBT_STATE"));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Concepto y nota" }));
    const dialog = await screen.findByRole("dialog", { name: "Concepto y nota de la deuda" });
    await user.type(within(dialog).getByLabelText(/^Nota/), "x");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La deuda ya no está abierta"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Concepto y nota de la deuda" })).not.toBeInTheDocument());
  });
});

describe("perdonar y reabrir", () => {
  it("perdonar pide el motivo y una segunda confirmación antes de llamar", async () => {
    debts.forgive.mockResolvedValue(debt({ status: "FORGIVEN" }));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Perdonar" }));
    const first = await screen.findByRole("alertdialog");
    const next = within(first).getByRole("button", { name: "Continuar" });
    expect(next).toBeDisabled();
    await user.type(within(first).getByLabelText("Motivo"), "Es del club");
    await user.click(next);
    expect(debts.forgive).not.toHaveBeenCalled();
    const second = await screen.findByRole("alertdialog");
    expect(second).toHaveTextContent("¿Perdonar de verdad?");
    expect(second).toHaveTextContent("Se dejan de cobrar 4,50 € a Ana");
    await user.click(within(second).getByRole("button", { name: "Perdonar la deuda" }));
    await waitFor(() => expect(debts.forgive).toHaveBeenCalledWith("club-1", "d1", "Es del club"));
    expect(toast.success).toHaveBeenCalledWith("Deuda perdonada");
  });

  it("un motivo de menos de 3 letras no deja continuar", async () => {
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Perdonar" }));
    const first = await screen.findByRole("alertdialog");
    await user.type(within(first).getByLabelText("Motivo"), "ab");
    expect(within(first).getByRole("button", { name: "Continuar" })).toBeDisabled();
  });

  it("si perdonar falla por otra cosa, el diálogo sigue con el motivo escrito", async () => {
    debts.forgive.mockRejectedValueOnce(new Error("Se ha caído"));
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Perdonar" }));
    const first = await screen.findByRole("alertdialog");
    await user.type(within(first).getByLabelText("Motivo"), "Es del club");
    await user.click(within(first).getByRole("button", { name: "Continuar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Perdonar la deuda" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Se ha caído"));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("sin el área accounts no hay Perdonar ni Reabrir, y los cobros siguen", async () => {
    access.accountsWrite = false;
    debts.list.mockResolvedValue([ana([debt(), debt({ id: "d2", concept: "Pelotas", status: "LOST" })])]);
    const { user } = renderSection();
    await openMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Largo plazo" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Perdonar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reabrir/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar la deuda Bolas" })).toBeInTheDocument();
  });

  it("reabrir una perdida", async () => {
    debts.list.mockResolvedValue([ana([debt({ status: "LOST", closedAt: "2026-12-11T09:00:00.000Z" })])]);
    debts.reopen.mockResolvedValue(debt({ longTerm: true }));
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Reabrir la deuda Bolas" }));
    await waitFor(() => expect(debts.reopen).toHaveBeenCalledWith("club-1", "d1"));
    expect(toast.success).toHaveBeenCalledWith("Deuda reabierta");
  });
});

describe("deshacer el cobro", () => {
  it("pide confirmación y deshace con la guarda del cobro que se veía (método y fecha)", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Cobradas" }));
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    // Pide confirmación antes de llamar
    const dialog = await screen.findByRole("alertdialog", { name: "Deshacer el cobro" });
    expect(dialog).toHaveTextContent("Ana · Bolas · 4,50 €");
    expect(debts.undoPayMany).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(debts.undoPayMany).toHaveBeenCalledWith("club-1", [{ debtId: "d1", expected: { method: "CASH", paidAt: PAID_AT } }]),
    );
    expect(toast.success).toHaveBeenCalledWith("Cobro deshecho: la deuda vuelve a estar abierta");
  });

  it("un cobro por Bizum se deshace con el receptor que se veía", async () => {
    debts.list.mockResolvedValue([ana([paid({ paymentMethod: "BIZUM", bizumPartnerId: "p1", bizumPartnerName: "Marta" })])]);
    debts.undoPayMany.mockResolvedValue({ undone: 1, totalCents: 450, debts: [debt()] });
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(debts.undoPayMany).toHaveBeenCalledWith("club-1", [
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
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(debts.undoPayMany).not.toHaveBeenCalled();
  });

  it("si otro aparato ha cambiado el cobro (409), lo dice con el mensaje del back y recarga", async () => {
    debts.list.mockResolvedValue([ana([paid()])]);
    debts.undoPayMany.mockRejectedValueOnce(new ApiError("El cobro ha cambiado: revísalo", 409, "PAYMENT_CHANGED"));
    const { user, invalidate } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El cobro ha cambiado: revísalo"));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-debts", "club-1"] });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("una cobrada sin los datos de su cobro (más de 6 años) no se deshace a ciegas: lo dice y no llama", async () => {
    debts.list.mockResolvedValue([ana([paid({ paymentMethod: null, paidAt: null })])]);
    const { user } = renderSection();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Deshacer el cobro" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deshacer el cobro" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta deuda ya no tiene los datos de su cobro: no se puede deshacer."),
    );
    expect(debts.undoPayMany).not.toHaveBeenCalled();
  });

  describe("sin el área accounts (recepción)", () => {
    const LOCKED = /Se cobró otro día: deshacer el cobro es del propietario o el gestor/;
    beforeEach(() => {
      access.accountsWrite = false;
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

    it("cobrada sin fecha: cuenta como de otro día", async () => {
      debts.list.mockResolvedValue([ana([paid({ paymentMethod: null, paidAt: null })])]);
      renderSection();
      expect(await screen.findByText(LOCKED)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    });

    it("con el área accounts, la de otro día se puede deshacer y no hay aviso", async () => {
      access.accountsWrite = true;
      debts.list.mockResolvedValue([ana([paid({ paidAt: "2020-01-02T10:00:00.000Z" })])]);
      const { user } = renderSection();
      await openMenu(user);
      expect(await screen.findByRole("menuitem", { name: "Deshacer el cobro" })).toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });

    it("sin acceso a la caja, ni acción ni aviso", async () => {
      access.cash = false;
      debts.list.mockResolvedValue([ana([paid({ paidAt: "2020-01-02T10:00:00.000Z" })])]);
      renderSection();
      await screen.findByText("Bolas");
      expect(screen.queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
      expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
    });
  });
});

describe("nueva deuda", () => {
  /** Rellena la deuda de «Otra persona» y la envía. */
  async function fillOther(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Nueva deuda" }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva deuda" });
    await user.click(within(dialog).getByRole("button", { name: "Otra persona" }));
    await user.type(within(dialog).getByLabelText("Nombre"), "Pablo");
    await user.type(within(dialog).getByLabelText("Concepto"), "Cañas");
    await user.type(within(dialog).getByLabelText("Importe"), "9,50");
    return dialog;
  }

  it("de otra persona: nombre, concepto e importe en céntimos", async () => {
    debts.create.mockResolvedValue({ ...debt(), longTermAuto: false, expiryDays: 10 });
    const { user } = renderSection();
    const dialog = await fillOther(user);
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    await waitFor(() =>
      expect(debts.create).toHaveBeenCalledWith(
        "club-1",
        expect.objectContaining({ personName: "Pablo", concept: "Cañas", amountCents: 950 }),
      ),
    );
    expect(debts.create.mock.calls[0][1]).not.toHaveProperty("longTerm");
    expect(toast.success).toHaveBeenCalledWith("Deuda apuntada");
    // Una deuda normal no avisa de largo plazo
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("de un cliente del club manda su id, con nota y largo plazo si se marcan", async () => {
    debts.create.mockResolvedValue({ ...debt(), longTermAuto: false, expiryDays: 10 });
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nueva deuda" }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva deuda" });
    await user.click(within(dialog).getByRole("button", { name: "Elegir cliente" }));
    await user.type(within(dialog).getByLabelText("Concepto"), "Clase");
    await user.type(within(dialog).getByLabelText("Importe"), "20");
    await user.type(within(dialog).getByLabelText(/^Nota/), "A fin de mes");
    await user.click(within(dialog).getByRole("checkbox", { name: /Largo plazo/ }));
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    await waitFor(() =>
      expect(debts.create).toHaveBeenCalledWith(
        "club-1",
        expect.objectContaining({ clubCustomerId: "cc9", concept: "Clase", amountCents: 2000, notes: "A fin de mes", longTerm: true }),
      ),
    );
  });

  it("una deuda que nace vencida avisa de que se apunta de largo plazo y por qué", async () => {
    debts.create.mockResolvedValue({ ...debt({ longTerm: true }), longTermAuto: true, expiryDays: 10 });
    const { user } = renderSection();
    const dialog = await fillOther(user);
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("Se apunta como de largo plazo porque ya ha pasado el plazo de 10 días"),
    );
  });

  it("sin nada rellenado no manda y dice qué falta en cada campo", async () => {
    const { user } = renderSection();
    await user.click(await screen.findByRole("button", { name: "Nueva deuda" }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva deuda" });
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    expect(await within(dialog).findByText("Elige el cliente")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe el concepto")).toBeInTheDocument();
    expect(within(dialog).getByText("Escribe un importe válido (por ejemplo 12,50)")).toBeInTheDocument();
    expect(debts.create).not.toHaveBeenCalled();
  });

  it("un importe a cero no se manda", async () => {
    const { user } = renderSection();
    const dialog = await fillOther(user);
    const amount = within(dialog).getByLabelText("Importe");
    await user.clear(amount);
    await user.type(amount, "0");
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    expect(await within(dialog).findByText("Escribe un importe válido (por ejemplo 12,50)")).toBeInTheDocument();
    expect(debts.create).not.toHaveBeenCalled();
  });

  it("si el back dice que no, lo enseña y la ventana sigue abierta", async () => {
    debts.create.mockRejectedValueOnce(new Error("No se ha podido apuntar"));
    const { user } = renderSection();
    const dialog = await fillOther(user);
    await user.click(within(dialog).getByRole("button", { name: "Apuntar deuda" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido apuntar"));
    expect(screen.getByRole("dialog", { name: "Nueva deuda" })).toBeInTheDocument();
  });
});

describe("cuentas abiertas dentro de Deudas", () => {
  it("se ven encima de las deudas con acceso a Cuentas", async () => {
    renderSection();
    expect(await screen.findByRole("region", { name: "Cuentas abiertas" })).toBeInTheDocument();
    expect(ledger.openAccounts.list).toHaveBeenCalledWith("club-1");
  });

  it("sin acceso a Cuentas no se ven ni se piden, y las deudas siguen", async () => {
    access.accountsRead = false;
    access.accountsWrite = false;
    renderSection();
    expect(await screen.findByRole("table", { name: "Deudas de Ana" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cuentas abiertas" })).not.toBeInTheDocument();
    expect(ledger.openAccounts.list).not.toHaveBeenCalled();
  });
});
