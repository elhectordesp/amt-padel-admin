/**
 * El contacto y el cobro de los jugadores en la pestaña de inscripciones de la
 * ficha de un torneo (y en Inscripciones, que monta la misma pestaña): quien
 * escribe en los torneos o en la caja los ve (totales de cobro, columna y filtro
 * «Sin cobrar», columnas de pago y de email del CSV, columna «Pago» de la hoja
 * impresa); Resultados, que recibe las inscripciones sin esos campos, no ve
 * ninguno de ellos en lugar de verlos vacíos o a cero.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import type { AdminRegistration, Tournament } from "@/types";

const registrations = vi.hoisted(() => ({
  list: vi.fn(), payPair: vi.fn(), updatePayment: vi.fn(), bulkStatus: vi.fn(), moveCategory: vi.fn(), replacePartner: vi.fn(),
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, players: { create: vi.fn(), setMissingGender: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const csv = vi.hoisted(() => ({ downloadCsv: vi.fn() }));
vi.mock("@/lib/utils/csv", async (orig) => ({ ...(await orig<typeof import("@/lib/utils/csv")>()), downloadCsv: csv.downloadCsv }));
const print = vi.hoisted(() => ({ printRegistrations: vi.fn() }));
vi.mock("@/lib/utils/print", async (orig) => ({ ...(await orig<typeof import("@/lib/utils/print")>()), printRegistrations: print.printRegistrations }));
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
import { useTournamentRegistrations } from "@/lib/use-tournament-registrations";
import { withoutPrivateData } from "../../golden/registration-money-rows";
import { renderA } from "../inscripciones-a/render-a";

/** Ana pagó 10 € en efectivo; Bea, que es su compañera, no ha pagado. A 20 € la pareja. */
const PAIR = {
  id: "p1",
  tournamentId: "t1",
  categoryId: "k1",
  userId: "u-ana",
  partnerId: "u-bea",
  user: { name: "Ana López", email: "ana@x.es", categoryLevel: "3a", spaPoints: 900, gender: null },
  partner: { name: "Bea Ruiz", email: "bea@x.es", categoryLevel: "3a", spaPoints: 800, gender: null },
  category: { gender: "F", level: "3a", price: 20 },
  status: "CONFIRMED",
  paid: true,
  paymentMethod: "CASH",
  paidAmountCents: 1000,
  partnerPayment: { paid: false },
  createdAt: "2026-12-01T10:00:00Z",
} as AdminRegistration;

const TOURNAMENT = {
  id: "t1",
  name: "Open Navidad",
  kind: "TOURNAMENT",
  status: "OPEN",
  club: { id: "club-1", name: "Helike" },
  categories: [{ id: "k1", gender: "F", level: "3a", totalSpots: 16, occupiedCount: 1, confirmedCount: 1, waitlistCount: 0, price: 20 }],
} as Tournament;

/** La pestaña con la lista de verdad (`useTournamentRegistrations`), como la monta la ficha. */
function Harness() {
  const reg = useTournamentRegistrations(TOURNAMENT.id, true);
  return <TournamentRegistrationsTab tournament={TOURNAMENT} registrations={reg} onAvailability={() => undefined} />;
}

async function renderTab(regs: AdminRegistration[]) {
  registrations.list.mockResolvedValue(regs);
  const ctx = renderA(<Harness />);
  await screen.findByRole("group", { name: "Filtrar inscripciones" });
  return ctx;
}

const csvColumns = () => Object.keys(csv.downloadCsv.mock.calls[0][1][0]);

describe("Inscripciones de un torneo: contacto y cobro de los jugadores", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.role = "OWNER";
  });

  it.each(["OWNER", "MANAGER", "TOURNAMENTS", "RECEPTION"])("%s ve los totales de cobro, la columna Cobro y el filtro «Sin cobrar»", async (role) => {
    access.role = role;
    await renderTab([PAIR]);
    const totals = screen.getByRole("group", { name: "Cobros del torneo" });
    expect(totals).toHaveTextContent("Cobrado 10,00 €");
    expect(totals).toHaveTextContent("Sin cobrar 10,00 €");
    expect(totals).toHaveTextContent("Total 20,00 €");
    expect(screen.getByRole("columnheader", { name: "Cobro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sin cobrar 1" })).toBeInTheDocument();
    const chips = within(screen.getByRole("list", { name: "Cobro de Ana López y Bea Ruiz" })).getAllByRole("listitem");
    expect(chips.map((li) => li.textContent)).toEqual(["Ana López · Cobrado (Efectivo)", "Bea Ruiz · Sin cobrar"]);
  });

  it("Resultados no ve ni totales, ni columna Cobro, ni «Sin cobrar», ni chips de cobro; sí la lista de parejas y su estado", async () => {
    access.role = "RESULTS";
    await renderTab([withoutPrivateData(PAIR)]);
    expect(screen.queryByRole("group", { name: "Cobros del torneo" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Cobro" })).toBeNull();
    expect(screen.queryByText(/Sin cobrar|Cobrado|0,00 €/)).toBeNull();
    const filters = within(screen.getByRole("group", { name: "Filtrar inscripciones" })).getAllByRole("button");
    expect(filters.map((b) => b.textContent)).toEqual(["Todas 1", "Confirmadas 1", "Por confirmar 0", "En espera 0"]);
    expect(screen.getByText("1 pareja inscrita")).toBeInTheDocument();
    expect(screen.getByText("Ana López")).toBeInTheDocument();
    expect(screen.getByText("Bea Ruiz")).toBeInTheDocument();
    expect(screen.getByText("Confirmada")).toBeInTheDocument();
  });

  it.each(["OWNER", "TOURNAMENTS", "RECEPTION"])("%s: el CSV lleva el pago de cada jugador y el email, y la hoja impresa, la columna de pago", async (role) => {
    access.role = role;
    const { user } = await renderTab([PAIR]);
    await user.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(csvColumns()).toEqual([
      "Jugador1", "Email J1", "Nivel J1", "SPA J1", "Jugador2", "Email J2", "Nivel J2", "SPA J2", "Categoría", "Estado", "Pago J1", "Pago J2", "Fecha",
    ]);
    const [, rows] = csv.downloadCsv.mock.calls[0];
    expect(rows[0]).toMatchObject({ "Pago J1": "Sí", "Pago J2": "No", "Email J1": "ana@x.es", "Email J2": "bea@x.es" });

    await user.click(screen.getByRole("button", { name: "Imprimir lista" }));
    expect(print.printRegistrations).toHaveBeenCalledTimes(1);
    expect(print.printRegistrations.mock.calls[0][2]).toBe(true);
  });

  it("Resultados: el CSV no lleva ninguna columna de pago ni de email, y la hoja impresa va sin la de pago", async () => {
    access.role = "RESULTS";
    const { user } = await renderTab([withoutPrivateData(PAIR)]);
    await user.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(csvColumns()).toEqual([
      "Jugador1", "Nivel J1", "SPA J1", "Jugador2", "Nivel J2", "SPA J2", "Categoría", "Estado", "Fecha",
    ]);

    await user.click(screen.getByRole("button", { name: "Imprimir lista" }));
    expect(print.printRegistrations).toHaveBeenCalledTimes(1);
    expect(print.printRegistrations.mock.calls[0][2]).toBe(false);
  });
});
