/**
 * «Canceladas con cobro» en la pestaña de inscripciones de la ficha de un torneo
 * o una liga (la tarjeta de la rueda, `RuedaCancelledPayments`): aparece con una
 * pareja cancelada en la que alguien pagó, con quién, cuánto y cómo; no aparece
 * sin ellas (ni con una cancelada sin cobro); y «Corregir cobro de {nombre}»
 * abre la ventana de su cobro. Los mismos permisos que en la rueda: corrige quien
 * cobra inscripciones; quien solo las ve (Resultados) no recibe los cobros y no ve
 * la tarjeta.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { AdminRegistration, Tournament } from "@/types";

// La zona del club, ya sabida: sin las cuentas, solo se corrige el cobro de hoy en ella
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: "Europe/Madrid", isError: false, refetch: vi.fn() }),
}));
const registrations = vi.hoisted(() => ({
  list: vi.fn(), payPair: vi.fn(), updatePayment: vi.fn(), bulkStatus: vi.fn(), moveCategory: vi.fn(), replacePartner: vi.fn(),
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, players: { create: vi.fn(), setMissingGender: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const access = vi.hoisted(() => ({ role: "OWNER" as string }));
vi.mock("@/lib/use-club-access", async () => {
  const { canAccess } = await import("@/lib/club-permissions");
  return {
    useClubAccess: () => ({
      roles: null,
      can: (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
        canAccess([access.role as Parameters<typeof canAccess>[0][number]], area, level),
      known: true,
    }),
  };
});

import { TournamentRegistrationsTab } from "@/components/admin/torneo-a/tournament-registrations-tab";
import { registrationsQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { withoutPrivateData } from "../../golden/registration-money-rows";
import { renderA } from "../inscripciones-a/render-a";

const reg = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  tournamentId: "t1",
  categoryId: "k1",
  userId: `u-${id}`,
  partnerId: null,
  user: { name, email: `${id}@x.es`, gender: null },
  partner: null,
  category: { gender: "F", level: "3a", price: 20 },
  status: "CONFIRMED",
  paid: false,
  partnerPayment: null,
  createdAt: "2026-12-01T10:00:00Z",
  ...over,
}) as AdminRegistration;

const LIVE = reg("p1", "Ana López", { partnerId: "u-bea", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false } });
/** «Hoy» de las pruebas: el 16/12/2026 a las 12:00 de Madrid. */
const NOW = new Date("2026-12-16T11:00:00.000Z");
const TODAY = "2026-12-16T10:00:00.000Z";
const YESTERDAY = "2026-12-15T10:00:00.000Z";
/** Alba y Carmen pagaron 10 € cada una en efectivo, hoy, y la pareja se canceló. */
const CANCELLED_PAID = reg("x1", "Alba Ramos", {
  status: "CANCELLED", paid: true, paymentMethod: "CASH", paidAmountCents: 1000, paidAt: TODAY,
  partnerId: "u-carmen", partner: { name: "Carmen Ruiz" },
  partnerPayment: { paid: true, paymentMethod: "CASH", paidAmountCents: 1000, paidAt: TODAY },
});
const CANCELLED_UNPAID = reg("x2", "Paula Navarro", { status: "CANCELLED", partnerId: "u-nuria", partner: { name: "Nuria Sanz" }, partnerPayment: { paid: false } });

const TOURNAMENT = {
  id: "t1",
  name: "Open Navidad",
  kind: "TOURNAMENT",
  status: "OPEN",
  club: { id: "club-1", name: "Helike" },
  categories: [{ id: "k1", gender: "F", level: "3a", totalSpots: 16, occupiedCount: 1, confirmedCount: 1, waitlistCount: 0, price: 20 }],
} as Tournament;

/** La pestaña con la lista de verdad (`useTournamentRegistrations`), como la monta la ficha. */
function Harness({ tournament }: { tournament: Tournament }) {
  const reg = useTournamentRegistrations(tournament.id, true);
  return <TournamentRegistrationsTab tournament={tournament} registrations={reg} onAvailability={() => undefined} />;
}

async function renderTab(regs: AdminRegistration[], tournament: Tournament = TOURNAMENT) {
  registrations.list.mockResolvedValue(regs);
  const ctx = renderA(<Harness tournament={tournament} />);
  await screen.findByRole("group", { name: "Filtrar inscripciones" });
  return ctx;
}

const cancelledTable = () => within(screen.getByRole("table", { name: "Canceladas con cobro" }));

describe("Inscripciones de un torneo: «Canceladas con cobro»", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    access.role = "OWNER";
  });

  it("con una pareja cancelada con cobro sale su tarjeta: quién pagó, cuánto y cómo", async () => {
    await renderTab([LIVE, CANCELLED_PAID]);
    expect(screen.getByRole("heading", { name: "Canceladas con cobro (1)" })).toBeInTheDocument();
    expect(screen.getByText(/Cancelar no devuelve nada solo/)).toBeInTheDocument();
    const row = within(cancelledTable().getByText("Alba Ramos", { selector: "p" }).closest("tr")!);
    expect(row.getByText("Carmen Ruiz", { selector: "p" })).toBeInTheDocument();
    expect(row.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Alba Ramos · 10,00 € · Efectivo",
      "Carmen Ruiz · 10,00 € · Efectivo",
    ]);
  });

  it("sin ninguna cancelada, o con una cancelada en la que nadie pagó, no hay tarjeta", async () => {
    const live = await renderTab([LIVE]);
    expect(screen.queryByRole("heading", { name: /Canceladas con cobro/ })).toBeNull();
    expect(screen.queryByRole("table", { name: "Canceladas con cobro" })).toBeNull();
    live.unmount();

    await renderTab([LIVE, CANCELLED_UNPAID]);
    expect(screen.getByText(/1 cancelada/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Canceladas con cobro/ })).toBeNull();
  });

  it("sigue a la vista con la tabla filtrada (las canceladas no están en «Confirmadas»)", async () => {
    const { user } = await renderTab([LIVE, CANCELLED_PAID]);
    await user.click(within(screen.getByRole("group", { name: "Filtrar inscripciones" })).getByRole("button", { name: /^Confirmadas/ }));
    expect(screen.getByRole("heading", { name: "Canceladas con cobro (1)" })).toBeInTheDocument();
  });

  it("«Corregir cobro de Carmen Ruiz» abre la ventana de su cobro y quitarlo lo manda con su lado y su id", async () => {
    registrations.updatePayment.mockResolvedValue({});
    const { user, invalidate } = await renderTab([CANCELLED_PAID]);
    await user.click(cancelledTable().getByRole("button", { name: "Más acciones de Alba Ramos y Carmen Ruiz" }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Corregir cobro de Alba Ramos", "Corregir cobro de Carmen Ruiz"]);
    await user.click(screen.getByRole("menuitem", { name: "Corregir cobro de Carmen Ruiz" }));

    const dialog = await screen.findByRole("dialog", { name: "Corregir cobro" });
    expect(dialog).toHaveAccessibleDescription(/^Carmen Ruiz/);
    await user.click(within(dialog).getByRole("button", { name: "Quitar el cobro" }));
    await user.click(
      within(await screen.findByRole("alertdialog", { name: "Quitar el cobro de Carmen Ruiz" })).getByRole("button", { name: "Quitar el cobro" }),
    );
    // Con el cobro de Carmen tal como se veía (la guarda): método, fecha e importe crudos del listado
    await waitFor(() =>
      expect(registrations.updatePayment).toHaveBeenCalledWith("x1", expect.objectContaining({
        paid: false, player: "partner", playerId: "u-carmen",
        expected: { paid: true, method: "CASH", paidAt: TODAY, amountCents: 1000 },
      })),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: registrationsQK.list("t1") });
    expect(toast.success).toHaveBeenCalledWith("Cobro quitado");
  });

  it("en una liga también; quien cobra inscripciones (recepción) corrige las de hoy y quien solo las ve (Resultados) no ve la tarjeta: no recibe los cobros", async () => {
    access.role = "RECEPTION";
    const reception = await renderTab([CANCELLED_PAID], { ...TOURNAMENT, kind: "LEAGUE" });
    expect(cancelledTable().getByRole("button", { name: "Más acciones de Alba Ramos y Carmen Ruiz" })).toBeInTheDocument();
    reception.unmount();

    access.role = "RESULTS";
    await renderTab([withoutPrivateData(CANCELLED_PAID)]);
    expect(screen.queryByRole("heading", { name: /Canceladas con cobro/ })).toBeNull();
    expect(screen.queryByRole("table", { name: "Canceladas con cobro" })).toBeNull();
  });

  it("Recepción no corrige un cobro de otro día: lo dice, y solo ofrece el de hoy", async () => {
    access.role = "RECEPTION";
    const cancelled = { ...CANCELLED_PAID, partnerPayment: { ...CANCELLED_PAID.partnerPayment, paidAt: YESTERDAY } } as AdminRegistration;
    const { user } = await renderTab([cancelled]);
    await user.click(cancelledTable().getByRole("button", { name: "Más acciones de Alba Ramos y Carmen Ruiz" }));
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Corregir cobro de Alba Ramos"]);
    // En la tarjeta de canceladas (la fila de la tabla de arriba lo dice también)
    expect(cancelledTable().getByText("Se cobró otro día: corregir el cobro de Carmen Ruiz es del propietario o el gestor.")).toBeInTheDocument();
  });
});
