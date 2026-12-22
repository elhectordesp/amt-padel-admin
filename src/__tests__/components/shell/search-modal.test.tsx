/**
 * La búsqueda del tema A (spec R1 §3.3 y R2b E9): Ctrl K y «/» la abren, los
 * resultados van agrupados (Clientes, Reservas, Torneos y ligas; Jugadores solo
 * para AMT), las flechas los recorren, Intro abre el elegido y Escape cierra.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid: «hoy» empieza el 27/10 a las 23:00 UTC.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  role: "club" as "club" | "admin",
  can: (() => true) as (area: string, level?: string) => boolean,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: state.role, clubId: state.role === "club" ? "c1" : null }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: state.can }) }));

const svc = vi.hoisted(() => ({
  listEveryKind: vi.fn(),
  players: vi.fn(),
  customers: vi.fn(),
  club: vi.fn(),
  bookings: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({
  adminService: {
    tournaments: { listEveryKind: svc.listEveryKind },
    players: { list: svc.players },
    clubs: { findOne: svc.club },
  },
}));
vi.mock("@/lib/services/bookings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/bookings")>()),
  bookingsService: { bookings: { list: svc.bookings } },
}));
vi.mock("@/lib/services/club-customers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: { list: svc.customers },
}));

import { ShellSearchModal } from "@/components/shell/search-modal";
import { SearchProvider } from "@/components/admin/search-context";
import type { BookingFiltersQuery } from "@/types/bookings";

const TOURNAMENTS = [
  { id: "t1", name: "Open Navidad Ribera", startDate: "2026-12-12T00:00:00Z", endDate: "2026-12-13T00:00:00Z", club: { name: "Club Ribera" } },
  { id: "l1", kind: "LEAGUE", name: "Liga Navidad", startDate: "2026-12-01T00:00:00Z", endDate: "2027-03-01T00:00:00Z", club: { name: "Club Ribera" } },
];

function renderSearch() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SearchProvider>
        <input aria-label="Otro campo" />
        <ShellSearchModal />
      </SearchProvider>
    </QueryClientProvider>,
  );
}

async function openAndType(text: string) {
  const user = userEvent.setup();
  renderSearch();
  await user.keyboard("{Control>}k{/Control}");
  const dialog = await screen.findByRole("dialog", { name: "Buscar" });
  const input = within(dialog).getByRole("combobox", { name: "Buscar" });
  await waitFor(() => expect(input).toHaveFocus());
  // Sin texto, solo se abre (para ver el campo y la pista)
  if (text) await user.type(input, text);
  return { user, dialog, input };
}

const TODAY_START = "2026-10-27T23:00:00.000Z";

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (los 300 ms, findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  state.role = "club";
  state.can = () => true;
  svc.club.mockResolvedValue({ id: "c1", timezone: "Europe/Madrid" });
  svc.bookings.mockResolvedValue({ items: [], total: 0 });
  svc.listEveryKind.mockResolvedValue(TOURNAMENTS);
  svc.players.mockResolvedValue({ data: [{ id: "p1", name: "Navidad Pérez", gender: "M", level: "4a", points: 1200 }] });
  svc.customers.mockResolvedValue({
    items: [{ id: "k1", name: "Nati Navarro", phone: "612345678", email: null }],
    total: 1, page: 1, pageSize: 4,
  });
});

describe("ShellSearchModal", () => {
  it("club: clientes y torneos y ligas, agrupados; sin jugadores", async () => {
    const { dialog } = await openAndType("Na");
    const list = within(dialog).getByRole("listbox", { name: "Resultados" });
    await within(list).findByRole("option", { name: /Nati Navarro/ });
    expect(within(list).getByRole("group", { name: "Clientes" })).toBeInTheDocument();
    expect(within(list).getByRole("group", { name: "Torneos y ligas" })).toBeInTheDocument();
    expect(within(list).queryByRole("group", { name: "Jugadores" })).not.toBeInTheDocument();
    expect(within(list).getByRole("option", { name: /Nati Navarro/ })).toHaveTextContent("612 345 678");
    expect(svc.customers).toHaveBeenCalledWith("c1", { q: "Na", pageSize: 4 });
    expect(svc.players).not.toHaveBeenCalled();
  });

  it("sin el área de clientes no los pide; sin la de torneos, tampoco los torneos", async () => {
    state.can = (area) => area !== "customers" && area !== "tournaments";
    await openAndType("Navidad");
    await screen.findByText("Sin resultados para «Navidad»");
    expect(svc.customers).not.toHaveBeenCalled();
    expect(svc.listEveryKind).not.toHaveBeenCalled();
  });

  it("AMT: torneos y jugadores, sin clientes", async () => {
    state.role = "admin";
    const { dialog } = await openAndType("Navidad");
    await within(dialog).findByRole("option", { name: /Navidad Pérez/ });
    expect(within(dialog).getByRole("group", { name: "Jugadores" })).toBeInTheDocument();
    expect(svc.customers).not.toHaveBeenCalled();
    // Su rama no cambia: ni reservas ni la zona de un club
    expect(svc.bookings).not.toHaveBeenCalled();
    expect(svc.club).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("combobox", { name: "Buscar" })).toHaveAttribute("placeholder", "Torneo, liga o jugador");
  });

  it("AMT: sin escribir, la pista habla de torneos, ligas y jugadores (ni clientes ni reservas)", async () => {
    state.role = "admin";
    const amt = await openAndType("");
    expect(within(amt.dialog).getByText("Escribe el nombre de un torneo, una liga o un jugador.")).toBeInTheDocument();
  });

  it("el club no ve a los jugadores de AMT ni los pide al servidor", async () => {
    // Aunque el servidor tuviera jugadores, su rama no los pide ni los pinta
    const club = await openAndType("Navidad");
    await within(club.dialog).findByRole("option", { name: /Open Navidad Ribera/ });
    expect(within(club.dialog).queryByRole("group", { name: "Jugadores" })).not.toBeInTheDocument();
    expect(svc.players).not.toHaveBeenCalled();
  });

  it("AMT: los jugadores se piden con 2 letras y 4 como máximo, y Intro abre /jugadores/:id; nunca pide clientes ni reservas", async () => {
    state.role = "admin";
    const { user, dialog, input } = await openAndType("N");
    // Con una sola letra ya se ven los torneos (se filtran aquí), pero al servidor no se le pregunta
    await within(dialog).findByRole("option", { name: /Open Navidad Ribera/ });
    await new Promise((r) => setTimeout(r, 400));
    expect(svc.players).not.toHaveBeenCalled();

    await user.type(input, "a");
    const player = await within(dialog).findByRole("option", { name: /Navidad Pérez/ });
    expect(svc.players).toHaveBeenCalledWith({ q: "Na", pageSize: 4 });
    expect(svc.customers).not.toHaveBeenCalled();
    expect(svc.bookings).not.toHaveBeenCalled();

    // Torneos primero, jugadores después: se llega al jugador con las flechas
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(player).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/jugadores/p1");
  });

  it.each([
    ["Open Navidad Ribera", "/torneos/t1"],
    ["Liga Navidad", "/ligas/l1"],
    ["Rueda Navidad", "/ruedas/r1"],
  ])("AMT: «%s» abre la ruta de su tipo (%s), no la de un club", async (name, href) => {
    state.role = "admin";
    svc.listEveryKind.mockResolvedValue([
      ...TOURNAMENTS,
      { id: "r1", kind: "RUEDA", name: "Rueda Navidad", startDate: "2026-12-20T00:00:00Z", endDate: "2026-12-20T00:00:00Z", club: { name: "Club Ribera" } },
    ]);
    const { user, dialog } = await openAndType("Navidad");
    await user.click(await within(dialog).findByRole("option", { name: new RegExp(name) }));
    expect(push).toHaveBeenCalledWith(href);
  });

  it("las flechas recorren los resultados e Intro abre el elegido", async () => {
    // Solo torneos: así el orden no depende de cuándo llegan los clientes
    state.can = (area) => area !== "customers";
    const { user, dialog, input } = await openAndType("Navidad");
    const first = await within(dialog).findByRole("option", { name: /Open Navidad Ribera/ });
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowDown}");
    const second = within(dialog).getByRole("option", { name: /Liga Navidad/ });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", second.id);

    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/ligas/l1");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
  });

  it("Escape cierra; Ctrl K la abre y la cierra", async () => {
    const { user } = await openAndType("x");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Buscar" })).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
  });

  it("«/» la abre, salvo si se está escribiendo en un campo", async () => {
    const user = userEvent.setup();
    renderSearch();
    await user.click(screen.getByRole("textbox", { name: "Otro campo" }));
    await user.keyboard("/");
    expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Otro campo" })).toHaveValue("/");

    (document.activeElement as HTMLElement).blur();
    await user.keyboard("/");
    expect(await screen.findByRole("dialog", { name: "Buscar" })).toBeInTheDocument();
  });
});

// ── R2b E9: el grupo «Reservas» ──

/** Una reserva con lo que usa la fila: titular, pista, hora y cobro. */
const booking = (id: string, holder: string, patch: Record<string, unknown> = {}) => ({
  id, shortCode: `AMT-${id}`, clubId: "c1", courtId: "p2", matchMode: "ADMIN_MANUAL", status: "CONFIRMED",
  startsAt: "2026-12-03T09:00:00.000Z", endsAt: "2026-12-03T10:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null, partsSummary: null,
  recurringGroupId: null, court: { id: "p2", name: "Pista 2", type: "DOUBLES", isIndoor: false },
  clubCustomer: { id: `cc-${id}`, name: holder, phone: null },
  participants: [],
  ...patch,
});

const U1 = booking("u1", "Carlos Fernández");
const U2 = booking("u2", "Carla Gil", { startsAt: "2026-12-10T16:00:00.000Z", endsAt: "2026-12-10T17:30:00.000Z", paymentMethod: "CASH", paidAt: "2026-10-01T10:00:00.000Z" });
const U3 = booking("u3", "Carmen Ruiz", { startsAt: "2026-12-11T16:00:00.000Z", endsAt: "2026-12-11T17:30:00.000Z" });
const P1 = booking("p1", "Carlos Soto", { startsAt: "2026-10-20T08:00:00.000Z", endsAt: "2026-10-20T09:30:00.000Z" });
const P2 = booking("p2", "Carolina Vega", { startsAt: "2026-10-10T08:00:00.000Z", endsAt: "2026-10-10T09:30:00.000Z" });

/** Lo que el back da según la consulta: las próximas llevan `fromDate`; las pasadas, `toDate`. */
function bookingsReturn(upcoming: object[], past: object[]) {
  svc.bookings.mockImplementation(async (filters: BookingFiltersQuery) => {
    const items = filters.fromDate ? upcoming : past;
    return { items, total: items.length };
  });
}

describe("ShellSearchModal: reservas", () => {
  it("con «bookings»: pide las próximas y las pasadas con el inicio de hoy del club y las enseña en su grupo", async () => {
    bookingsReturn([U1], [P1]);
    const { dialog } = await openAndType("Carlos");
    const group = await within(dialog).findByRole("group", { name: "Reservas" });
    expect(svc.club).toHaveBeenCalledWith("c1");
    expect(svc.bookings).toHaveBeenCalledTimes(2);
    expect(svc.bookings).toHaveBeenCalledWith({ clubId: "c1", q: "Carlos", fromDate: TODAY_START, order: "asc", limit: 4 });
    expect(svc.bookings).toHaveBeenCalledWith({ clubId: "c1", q: "Carlos", toDate: TODAY_START, limit: 4 });
    expect(within(group).getAllByRole("option")).toHaveLength(3);
  });

  it("sin «bookings» no pide reservas ni la zona del club, no pinta el grupo y el campo no las nombra", async () => {
    state.can = (area) => area !== "bookings";
    bookingsReturn([U1], [P1]);
    const { dialog, input } = await openAndType("Carlos");
    await within(dialog).findByRole("option", { name: /Nati Navarro/ });
    expect(within(dialog).queryByRole("group", { name: "Reservas" })).not.toBeInTheDocument();
    expect(svc.bookings).not.toHaveBeenCalled();
    expect(svc.club).not.toHaveBeenCalled();
    expect(input).toHaveAttribute("placeholder", "Cliente, torneo o liga");
  });

  it("el campo nombra lo que el rol puede leer", async () => {
    const { dialog, input } = await openAndType("");
    expect(input).toHaveAttribute("placeholder", "Cliente, reserva, torneo o liga");
    expect(within(dialog).getByText("Escribe el nombre de un cliente, una reserva, un torneo o una liga.")).toBeInTheDocument();
  });

  it("un entrenador (solo reservas) y un rol de resultados (solo torneos) ven su campo", async () => {
    state.can = (area) => area === "bookings";
    const coach = await openAndType("");
    expect(coach.input).toHaveAttribute("placeholder", "Reserva");
    expect(within(coach.dialog).getByText("Escribe el nombre de una reserva.")).toBeInTheDocument();
  });

  it("un rol de resultados (solo torneos) ve «Torneo o liga»", async () => {
    state.can = (area) => area === "tournaments";
    const { input } = await openAndType("");
    expect(input).toHaveAttribute("placeholder", "Torneo o liga");
  });

  it("espera 300 ms sin teclear y desde 2 letras", async () => {
    const user = userEvent.setup();
    renderSearch();
    await user.keyboard("{Control>}k{/Control}");
    const input = within(await screen.findByRole("dialog", { name: "Buscar" })).getByRole("combobox", { name: "Buscar" });
    await user.type(input, "C");
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    expect(svc.bookings).not.toHaveBeenCalled();
    expect(svc.club).not.toHaveBeenCalled();

    await user.type(input, "a");
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(svc.bookings).not.toHaveBeenCalled();
    await waitFor(() => expect(svc.bookings).toHaveBeenCalledTimes(2));
    expect(svc.bookings).toHaveBeenCalledWith(expect.objectContaining({ q: "Ca" }));
  });

  it("primero las próximas, luego las pasadas, sin repetir la del límite y 4 como máximo", async () => {
    // La del límite (empieza justo a las 00:00 de hoy) sale en las dos consultas
    bookingsReturn([U1, U2, U3], [U1, P1, P2]);
    const { dialog } = await openAndType("Car");
    const group = await within(dialog).findByRole("group", { name: "Reservas" });
    const options = within(group).getAllByRole("option");
    expect(options).toHaveLength(5);
    expect(options[0]).toHaveTextContent("Carlos Fernández");
    expect(options[1]).toHaveTextContent("Carla Gil");
    expect(options[2]).toHaveTextContent("Carmen Ruiz");
    expect(options[3]).toHaveTextContent("Carlos Soto");
    expect(within(group).queryByText("Carolina Vega")).not.toBeInTheDocument();
    expect(options[4]).toHaveTextContent('Ver todas las reservas con "Car"');
  });

  it("sin próximas, salen las pasadas, de la más reciente hacia atrás", async () => {
    bookingsReturn([], [P1, P2]);
    const { dialog } = await openAndType("Car");
    const group = await within(dialog).findByRole("group", { name: "Reservas" });
    const options = within(group).getAllByRole("option");
    expect(options[0]).toHaveTextContent("Carlos Soto");
    expect(options[1]).toHaveTextContent("Carolina Vega");
  });

  it("la fila dice titular, pista, día y hora del club y el cobro en un chip, y abre la ficha", async () => {
    bookingsReturn([U1, U2], []);
    const { user, dialog } = await openAndType("Car");
    const first = await within(dialog).findByRole("option", { name: /Carlos Fernández/ });
    expect(first).toHaveTextContent("Carlos Fernández");
    expect(first).toHaveTextContent("Pista 2 · jue 3 dic, 10:00");
    expect(first).toHaveTextContent("Sin cobrar · 20,00 €");
    expect(within(dialog).getByRole("option", { name: /Carla Gil/ })).toHaveTextContent("Cobrada");

    await user.click(first);
    expect(push).toHaveBeenCalledWith("/mi-club/reservas/bookings/u1");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument());
  });

  it("una cancelada lo dice (no lleva chip de cobro) y una sin titular no se queda en blanco", async () => {
    bookingsReturn(
      [booking("u9", "Ana Pérez", { status: "CANCELLED" }), booking("u8", "", { clubCustomer: null, creator: null })],
      [],
    );
    const { dialog } = await openAndType("Ana");
    expect(await within(dialog).findByRole("option", { name: /Ana Pérez/ })).toHaveTextContent("Cancelada");
    expect(within(dialog).getByRole("option", { name: /Sin titular/ })).toBeInTheDocument();
  });

  it("«Ver todas las reservas» lleva a la lista con todas y la búsqueda codificada", async () => {
    bookingsReturn([U1], []);
    state.can = (area) => area === "bookings";
    const { user, dialog } = await openAndType("Ana Pé");
    const all = await within(dialog).findByRole("option", { name: 'Ver todas las reservas con "Ana Pé"' });
    await user.click(all);
    expect(push).toHaveBeenCalledWith("/mi-club/reservas/bookings?vista=todas&q=Ana%20P%C3%A9");
  });

  it("con las flechas se llega al final del grupo y Intro abre «Ver todas…»", async () => {
    bookingsReturn([U1], []);
    state.can = (area) => area === "bookings";
    const { user, dialog } = await openAndType("Car");
    await within(dialog).findByRole("option", { name: /Ver todas las reservas/ });
    await user.keyboard("{ArrowDown}{Enter}");
    expect(push).toHaveBeenCalledWith("/mi-club/reservas/bookings?vista=todas&q=Car");
  });

  it("sin reservas que coincidan no hay grupo ni «Ver todas…»", async () => {
    state.can = (area) => area === "bookings";
    await openAndType("Zoe");
    await screen.findByText("Sin resultados para «Zoe»");
    expect(screen.queryByRole("group", { name: "Reservas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Ver todas/ })).not.toBeInTheDocument();
  });

  it("si falla una de las dos consultas, lo dice y no tapa los otros grupos ni enseña media lista", async () => {
    svc.bookings.mockImplementation(async (filters: BookingFiltersQuery) => {
      if (filters.fromDate) throw new Error("500");
      return { items: [P1], total: 1 };
    });
    const { dialog } = await openAndType("Na");
    await within(dialog).findByRole("option", { name: /Nati Navarro/ });
    expect(await within(dialog).findByText("No se pudieron buscar reservas")).toBeInTheDocument();
    expect(within(dialog).getByRole("group", { name: "Torneos y ligas" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "Reservas" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /Ver todas/ })).not.toBeInTheDocument();
  });

  it("si falla la de las pasadas, igual", async () => {
    svc.bookings.mockImplementation(async (filters: BookingFiltersQuery) => {
      if (!filters.fromDate) throw new Error("500");
      return { items: [U1], total: 1 };
    });
    const { dialog } = await openAndType("Na");
    expect(await within(dialog).findByText("No se pudieron buscar reservas")).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /Carlos Fernández/ })).not.toBeInTheDocument();
  });

  it("si no llega la zona del club, el mismo aviso y no se pide ninguna reserva", async () => {
    svc.club.mockRejectedValue(new Error("caído"));
    const { dialog } = await openAndType("Na");
    expect(await within(dialog).findByText("No se pudieron buscar reservas")).toBeInTheDocument();
    expect(svc.bookings).not.toHaveBeenCalled();
    await within(dialog).findByRole("option", { name: /Nati Navarro/ });
  });

  it("con el error de reservas y nada más, no dice «Sin resultados» (no se ha podido buscar en todo)", async () => {
    state.can = (area) => area === "bookings";
    svc.bookings.mockRejectedValue(new Error("500"));
    const { dialog } = await openAndType("Zoe");
    expect(await within(dialog).findByText("No se pudieron buscar reservas")).toBeInTheDocument();
    expect(screen.queryByText(/Sin resultados/)).not.toBeInTheDocument();
  });

  it("mientras no se sabe la zona del club, «Buscando…» y ninguna reserva pedida", async () => {
    state.can = (area) => area === "bookings";
    svc.club.mockReturnValue(new Promise(() => {}));
    const { dialog } = await openAndType("Car");
    await waitFor(() => expect(svc.club).toHaveBeenCalled());
    expect(await within(dialog).findByText("Buscando…")).toBeInTheDocument();
    expect(svc.bookings).not.toHaveBeenCalled();
  });
});
