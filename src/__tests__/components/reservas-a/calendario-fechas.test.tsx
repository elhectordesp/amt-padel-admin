/**
 * El calendario de A en lo que mira al reloj y a lo que llega del servidor: lo
 * que probaba el calendario anterior (borrado en R2b E0) y `calendario-page.test`
 * no cubre. Qué se pide y a qué horas (el día y la semana del club, también
 * con un club en Canarias y el navegador en otra zona), cuándo pasa «hoy» a ser
 * otro día, cómo se refresca solo, los fallos de carga, lo que ocupa una pista
 * sin ser una reserva y la hora que no cabe en el alta.
 *
 * Hoy es el domingo 25/10/2026 (cambio de hora) a las 11:00 de Madrid; el club
 * está en Madrid y el navegador en Canarias, así que lo esperado va en
 * literales: volver a la hora del navegador haría fallar los tests.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// La URL como la lleva Next: history.replaceState cambia lo que lee useSearchParams
const url = vi.hoisted(() => {
  let params = new URLSearchParams();
  const listeners = new Set<() => void>();
  return {
    get: () => params,
    set(search: string) {
      params = new URLSearchParams(search);
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
});
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSearchParams: () => useSyncExternalStore(url.subscribe, url.get),
    usePathname: () => "/mi-club/reservas/calendario",
    useRouter: () => ({ push, replace: vi.fn() }),
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));
const me = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("@/lib/use-me", () => ({ useMe: () => me }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, courts: { list: vi.fn() }, players: { search: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({
  operatingHours: { list: vi.fn() },
  exceptions: { list: vi.fn() },
  bookings: { listAll: vi.fn(), detail: vi.fn(), markPaid: vi.fn(), create: vi.fn() },
  occupations: { list: vi.fn() },
  courtDurations: { list: vi.fn() },
  availability: vi.fn(),
}));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));

import CalendarioPage from "@/app/(a)/mi-club/reservas/calendario/page";

const COURTS = [
  { id: "p1", clubId: "c1", name: "Pista 1", isIndoor: false, isCentral: false, order: 1, active: true, type: "DOUBLES" },
  { id: "p2", clubId: "c1", name: "Pista 2", isIndoor: false, isCentral: false, order: 2, active: true, type: "DOUBLES" },
];

// Huecos libres de la Pista 2 el 25/10: 17:30 y 18:00 en Madrid (ya en horario de invierno)
const SLOTS = [
  { t: "17:30", iso: "2026-10-25T16:30:00.000Z" },
  { t: "18:00", iso: "2026-10-25T17:00:00.000Z" },
].map(({ t, iso }) => ({
  courtId: "p2", courtName: "Pista 2", courtType: "DOUBLES", isIndoor: false,
  startsAt: iso, endsAt: iso, startsAtLocal: t, durationMinutes: 90,
  priceCents: 2000, basePriceCents: 2000, priceBreakdown: { slot: 2000, extras: [] },
}));

const booking = (over: object) => ({
  id: "b1", shortCode: "AMT-1", clubId: "c1", courtId: "p1", matchMode: "PRIVATE_AMT", status: "CONFIRMED",
  startsAt: "2026-10-25T17:00:00.000Z", endsAt: "2026-10-25T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null,
  participants: [], partsSummary: null, recurringGroupId: null,
  ...over,
});

const CLUB_MADRID = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: true, treasuryEnabled: false };
const CLUB_CANARIAS = { id: "c1", name: "Club Atlántico", timezone: "Atlantic/Canary", accountsEnabled: true, treasuryEnabled: false };

const asRole = (role: string) => ({
  id: "staff", name: "Equipo", activeClubId: "c1",
  clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }],
});

// staleTime: el del panel (components/providers.tsx) cuando lo que se prueba es cuándo se vuelve a pedir.
// club: ya en la caché (como al llegar desde Mi club), para que la rejilla se pinte en un solo paso;
// null para probar lo que se ve mientras no llega o si falla
function renderPage({
  staleTime = 0,
  club = CLUB_MADRID,
  role = "OWNER",
  search = "",
}: { staleTime?: number; club?: typeof CLUB_MADRID | null; role?: string; search?: string } = {}) {
  url.set(search);
  me.data = asRole(role);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime }, mutations: { retry: false } } });
  if (club) qc.setQueryData(["my-club", "c1"], club);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <CalendarioPage />
      </div>
    </QueryClientProvider>,
  );
  return { user, qc };
}

const NOW = new Date("2026-10-25T10:00:00.000Z"); // 11:00 en Madrid
const browserTz = process.env.TZ;
const realReplaceState = window.history.replaceState.bind(window.history);
const realMatchMedia = window.matchMedia;

/** Abierto todos los días entre `open` y `close`. */
const openEveryDay = (open: string, close: string) =>
  [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `h${d}`, clubId: "c1", dayOfWeek: d, openTime: open, closeTime: close, active: true }));

const grid = () => screen.findByRole("grid");
const slot = (court: string, day: string, time: string) => `${court}, ${day}, ${time}, libre`;
const SUNDAY = "domingo 25 de octubre";

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.TZ = "Atlantic/Canary";
});

afterAll(() => {
  process.env.TZ = browserTz;
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(pointer: fine)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, href) => {
    realReplaceState(data, unused, href);
    url.set(window.location.search);
  });
  admin.clubs.findOne.mockResolvedValue(CLUB_MADRID);
  admin.courts.list.mockResolvedValue(COURTS);
  svc.operatingHours.list.mockResolvedValue(openEveryDay("09:00", "23:00"));
  svc.exceptions.list.mockResolvedValue([]);
  svc.bookings.listAll.mockResolvedValue([]);
  svc.occupations.list.mockResolvedValue([]);
  svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p2", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue(SLOTS);
  accounts.partners.list.mockResolvedValue([]);
  customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 6 });
});

afterEach(() => {
  vi.restoreAllMocks();
  window.matchMedia = realMatchMedia;
});

/** El aviso en una zona `role="status"`: el selector de persona de la hoja tiene la suya, así que son varias. */
async function expectStatus(within_: HTMLElement, text: string) {
  await waitFor(() =>
    expect(within(within_).getAllByRole("status").some((el) => el.textContent?.includes(text))).toBe(true),
  );
}

describe("Calendario A · el día del club", () => {
  it("pide las reservas, las ocupaciones, las pistas y las excepciones del día: de las 00:00 a las 23:59:59.999 de Madrid", async () => {
    renderPage();
    await grid();
    // El 25/10 tiene 25 horas: acaba a las 22:59:59.999 UTC
    const range = { fromDate: "2026-10-24T22:00:00.000Z", toDate: "2026-10-25T22:59:59.999Z" };
    expect(svc.bookings.listAll).toHaveBeenCalledWith({ clubId: "c1", ...range });
    expect(svc.occupations.list).toHaveBeenCalledWith("c1", { from: range.fromDate, to: range.toDate });
    expect(svc.exceptions.list).toHaveBeenCalledWith("c1", { fromDate: "2026-10-25", toDate: "2026-10-25" });
    expect(admin.courts.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-25", to: "2026-10-25" });
  });

  it("lo que ocupa una pista sin ser una reserva sale con su tipo, no se ofrece para reservar y el torneo lleva a su ficha", async () => {
    // 15:00Z-16:30Z son las 16:00-17:30 de Madrid; 09:00Z-10:00Z, las 10:00-11:00
    svc.occupations.list.mockResolvedValue([
      {
        kind: "TOURNAMENT", courtId: "p1", startsAt: "2026-10-25T15:00:00Z", endsAt: "2026-10-25T16:30:00Z",
        label: "Open de Otoño · Cuartos", source: "MATCH", refId: "m1", tournamentId: "t1",
      },
      {
        kind: "MAINTENANCE", courtId: "p2", startsAt: "2026-10-25T09:00:00Z", endsAt: "2026-10-25T10:00:00Z",
        label: "Cambio de césped", source: "BLOCK", refId: "k1",
      },
      {
        kind: "RUEDA", courtId: "p1", startsAt: "2026-10-25T18:00:00Z", endsAt: "2026-10-25T20:00:00Z",
        label: "Pozo QA viernes · Rueda", source: "MATCH", refId: "r1", tournamentId: "r1",
      },
    ]);
    const { user } = renderPage();
    const table = await grid();

    const match = within(table).getByRole("button", { name: "Pista 1, 16:00 a 17:30, Torneo · Open de Otoño · Cuartos" });
    expect(within(table).getByRole("button", { name: "Pista 2, 10:00 a 11:00, Mantenimiento · Cambio de césped" })).toBeInTheDocument();
    // La rueda dice «Rueda · Nombre», sin repetir la fase
    const rueda = within(table).getByRole("button", { name: "Pista 1, 19:00 a 21:00, Rueda · Pozo QA viernes" });
    // Las franjas ocupadas no se ofrecen para reservar
    expect(within(table).queryByRole("button", { name: slot("Pista 1", SUNDAY, "16:00") })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: slot("Pista 2", SUNDAY, "10:00") })).not.toBeInTheDocument();
    expect(within(table).getByRole("button", { name: slot("Pista 1", SUNDAY, "18:00") })).toBeInTheDocument();
    expect(svc.occupations.list).toHaveBeenCalledWith("c1", {
      from: "2026-10-24T22:00:00.000Z",
      to: "2026-10-25T22:59:59.999Z",
    });

    await user.click(match);
    expect(push).toHaveBeenLastCalledWith("/torneos/t1");
    await user.click(rueda);
    expect(push).toHaveBeenLastCalledWith("/ruedas/r1");
  });

  it("un día cerrado por excepción lo dice", async () => {
    svc.exceptions.list.mockResolvedValue([
      { id: "e1", clubId: "c1", date: "2026-10-25T00:00:00.000Z", isClosed: true, customOpen: null, customClose: null, reason: null },
    ]);
    renderPage();
    expect(await screen.findByText("El club está cerrado este día")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });

  it("si fallan las pistas es un fallo de carga, no «Sin pistas activas»", async () => {
    admin.courts.list.mockRejectedValue(new Error("500"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el día")).toBeInTheDocument();
    expect(screen.queryByText(/Sin pistas activas/)).not.toBeInTheDocument();
  });

  it("si a la hora del hueco no cabe la duración, el alta lo dice en vez de dejar la hora en blanco", async () => {
    const { user } = renderPage();
    const table = await grid();
    await user.click(within(table).getByRole("button", { name: slot("Pista 2", SUNDAY, "22:30") }));

    const create = await screen.findByRole("dialog", { name: "Nueva reserva" });
    await expectStatus(create, "A las 22:30 no hay hueco de 90 min en Pista 2.");
    // Sin hora libre elegida no manda nada
    await user.click(within(create).getByRole("button", { name: "Crear reserva" }));
    expect(svc.bookings.create).not.toHaveBeenCalled();
  });

  it("sin pistas activas lo dice, y quien puede crearlas sabe a dónde ir", async () => {
    admin.courts.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Sin pistas activas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Mi club" })).toHaveAttribute("href", "/mi-club");
  });
});

describe("Calendario A · quién crea", () => {
  it("Recepción: «Nueva reserva» y los huecos libres para crear", async () => {
    renderPage({ role: "RECEPTION" });
    const table = await grid();
    expect(screen.getByRole("button", { name: "Nueva reserva" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: slot("Pista 1", SUNDAY, "09:00") })).toBeInTheDocument();
  });

  it("Entrenador: ve la rejilla y las reservas, pero ni «Nueva reserva» ni huecos que pulsar", async () => {
    svc.bookings.listAll.mockResolvedValue([booking({})]);
    renderPage({ role: "COACH" });
    const table = await grid();
    expect(within(table).getByRole("button", { name: /18:00 a 19:30/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nueva reserva" })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /libre$/ })).not.toBeInTheDocument();
  });
});

describe("Calendario A · navegar por fechas", () => {
  it("pide las pistas con los bloqueos del día que enseña, y al cambiar de día, con los de ese día", async () => {
    const { user } = renderPage();
    await grid();
    expect(admin.courts.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-25", to: "2026-10-25" });

    await user.click(screen.getByRole("button", { name: "Día siguiente" }));
    await waitFor(() => expect(admin.courts.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-26", to: "2026-10-26" }));
    // La rejilla no pasa por «cargando» por pedir las pistas del día nuevo
    expect(screen.getByRole("grid")).toBeInTheDocument();
  });

  it("día siguiente y anterior piden ese día del club; «Hoy» vuelve a hoy y lo quita de la URL", async () => {
    const { user } = renderPage();
    await grid();

    await user.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(await screen.findByRole("grid", { name: "Reservas del lunes 26 de octubre" })).toBeInTheDocument();
    // El 26/10 ya es horario de invierno en todo el día: 24 h
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-25T23:00:00.000Z",
      toDate: "2026-10-26T22:59:59.999Z",
    });
    expect(url.get().get("fecha")).toBe("2026-10-26");

    await user.click(screen.getByRole("button", { name: "Hoy" }));
    expect(await screen.findByRole("grid", { name: "Reservas del domingo 25 de octubre" })).toBeInTheDocument();
    expect(url.get().get("fecha")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Día anterior" }));
    expect(await screen.findByRole("grid", { name: "Reservas del sábado 24 de octubre" })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-23T22:00:00.000Z",
      toDate: "2026-10-24T21:59:59.999Z",
    });
  });

  it("el selector de fecha lleva a ese día, con su horario y sus reservas", async () => {
    renderPage();
    await grid();
    const picker = screen.getByLabelText("Elegir fecha");
    expect(picker).toHaveValue("2026-10-25");

    // Un campo de fecha cambia de golpe, sin pasar por el teclado
    fireEvent.change(picker, { target: { value: "2026-11-03" } });

    expect(await screen.findByRole("grid", { name: "Reservas del martes 3 de noviembre" })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-11-02T23:00:00.000Z",
      toDate: "2026-11-03T22:59:59.999Z",
    });
    expect(svc.exceptions.list).toHaveBeenLastCalledWith("c1", { fromDate: "2026-11-03", toDate: "2026-11-03" });
  });

  it("un ?fecha= que no es una fecha se ignora: hoy", async () => {
    renderPage({ search: "?fecha=mañana" });
    expect(await screen.findByRole("grid", { name: "Reservas del domingo 25 de octubre" })).toBeInTheDocument();
    expect(screen.getByLabelText("Elegir fecha")).toHaveValue("2026-10-25");
  });

  it("con ?fecha= abre ese día; cambiar de día lo deja en la URL, junto a la franja, y «Hoy» lo quita", async () => {
    const { user } = renderPage({ search: "?fecha=2026-10-28&franja=tarde" });
    await grid();
    expect(screen.getByLabelText("Elegir fecha")).toHaveValue("2026-10-28");

    await user.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario?fecha=2026-10-29&franja=tarde");

    await user.click(screen.getByRole("button", { name: "Hoy" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario?franja=tarde");
  });
});

describe("Calendario A · la franja", () => {
  it("sin ?franja= se ve el día entero", async () => {
    renderPage();
    const table = await grid();
    expect(screen.getByRole("button", { name: "Todo" })).toHaveAttribute("aria-pressed", "true");
    expect(within(table).getByRole("button", { name: slot("Pista 1", SUNDAY, "22:30") })).toBeInTheDocument();
  });

  it("«Mañana» enseña solo hasta las 14:30 y «Todo» quita el parámetro", async () => {
    const { user } = renderPage();
    const table = await grid();

    await user.click(screen.getByRole("button", { name: "Mañana" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario?franja=manana");
    expect(within(table).getByRole("button", { name: slot("Pista 1", SUNDAY, "14:30") })).toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: slot("Pista 1", SUNDAY, "15:00") })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Todo" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario");
    expect(within(table).getByRole("button", { name: slot("Pista 1", SUNDAY, "15:00") })).toBeInTheDocument();
  });

  it("una reserva que cruza las 15:00 sale por la tarde desde la primera fila", async () => {
    // De 14:00 a 15:30 en Madrid
    svc.bookings.listAll.mockResolvedValue([
      booking({ startsAt: "2026-10-25T13:00:00.000Z", endsAt: "2026-10-25T14:30:00.000Z" }),
    ]);
    renderPage({ search: "?franja=tarde" });
    const table = await grid();

    const block = within(table).getByRole("button", { name: /14:00 a 15:30/ });
    const cell = block.closest("td")!;
    expect(cell).toHaveAttribute("rowspan", "1");
    expect(within(cell.closest("tr")!).getByText("15:00")).toBeInTheDocument();
  });
});

describe("Calendario A · la semana", () => {
  it("pide de lunes a domingo del club y pone cada reserva en su día de Madrid; la cancelada no cuenta", async () => {
    // Domingo a las 23:30 de Madrid, y una cancelada que no se pinta ni cuenta
    svc.bookings.listAll.mockResolvedValue([
      booking({ id: "tarde", startsAt: "2026-10-25T22:30:00.000Z", endsAt: "2026-10-25T23:30:00.000Z", durationMinutes: 60 }),
      booking({ id: "anulada", status: "CANCELLED", startsAt: "2026-10-21T17:00:00.000Z", endsAt: "2026-10-21T18:30:00.000Z" }),
    ]);
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Semana" }));

    const week = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    expect(within(week).getAllByRole("columnheader")).toHaveLength(8);
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-18T22:00:00.000Z",
      toDate: "2026-10-25T22:59:59.999Z",
    });
    expect(screen.getByText("19 oct – 25 oct 2026 · 1 reserva")).toBeInTheDocument();
    const sunday = within(within(week).getByRole("row", { name: /^Pista 1/ })).getAllByRole("cell")[6];
    expect(within(sunday).getByRole("button", { name: /23:30 a 00:30/ })).toBeInTheDocument();
    // La cancelada no se pinta
    expect(within(week).getAllByRole("button")).toHaveLength(1);
  });

  it("pide las pistas con los bloqueos de la semana que enseña (lunes a domingo), no los de toda la temporada", async () => {
    const { user } = renderPage();
    await grid();
    await user.click(screen.getByRole("button", { name: "Semana" }));
    await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    expect(admin.courts.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-19", to: "2026-10-25" });

    await user.click(screen.getByRole("button", { name: "Semana siguiente" }));
    await waitFor(() => expect(admin.courts.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-26", to: "2026-11-01" }));
  });

  it("si fallan las pistas es un fallo de carga, no «Sin pistas activas»", async () => {
    admin.courts.list.mockRejectedValue(new Error("500"));
    renderPage({ search: "?vista=semana" });
    expect(await screen.findByText("No se pudo cargar la semana")).toBeInTheDocument();
    expect(screen.queryByText(/Sin pistas activas/)).not.toBeInTheDocument();
  });
});

describe("Calendario A · se actualiza solo", () => {
  // Aquí también los temporizadores son falsos (y avanzan con el tiempo real, para findBy)
  beforeEach(() => {
    vi.useRealTimers();
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    Reflect.deleteProperty(document, "visibilityState");
  });

  function setVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
  }

  it("cada 60 s vuelve a pedir el día sin quitar la rejilla", async () => {
    renderPage({ staleTime: 30_000 });
    const table = await grid();
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);
    svc.bookings.listAll.mockResolvedValue([booking({})]);

    await act(() => vi.advanceTimersByTimeAsync(55_000));
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByRole("button", { name: /18:00 a 19:30/ })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(2);
    // La misma tabla: no se cambió por «cargando» mientras llegaba lo nuevo
    expect(screen.getByRole("grid")).toBe(table);
  });

  it("al volver a la pestaña lo pide otra vez, aunque lo último tenga menos de 30 s", async () => {
    renderPage({ staleTime: 30_000 });
    await grid();
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    setVisibility("visible");

    await waitFor(() => expect(svc.bookings.listAll).toHaveBeenCalledTimes(2));
  });

  it("si falla un refresco, se sigue viendo la rejilla con un aviso", async () => {
    renderPage({ staleTime: 30_000 });
    const table = await grid();
    svc.bookings.listAll.mockRejectedValue(new Error("500"));

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(await screen.findByText(/No se pudo actualizar el día/)).toBeInTheDocument();
    expect(screen.getByRole("grid")).toBe(table);
    expect(screen.queryByText("No se pudo cargar el día")).not.toBeInTheDocument();
  });

  it.each([
    ["los horarios", () => svc.operatingHours.list],
    ["las excepciones del día", () => svc.exceptions.list],
    ["las pistas", () => admin.courts.list],
  ])("si falla el refresco de %s (la tablet vuelve del reposo), se sigue viendo la rejilla con el aviso", async (_, listOf) => {
    renderPage({ staleTime: 30_000 });
    const table = await grid();
    const list = listOf();
    list.mockRejectedValue(new Error("500"));

    // Ya viejos: al volver a la pestaña se vuelven a pedir
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    setVisibility("hidden");
    setVisibility("visible");

    expect(await screen.findByText(/No se pudo actualizar el día/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("grid")).toBe(table);
    expect(screen.queryByText("No se pudo cargar el día")).not.toBeInTheDocument();
  });

  it("en la semana, si falla un refresco, se sigue viendo la semana con un aviso", async () => {
    renderPage({ staleTime: 30_000, search: "?vista=semana" });
    const table = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });
    svc.bookings.listAll.mockRejectedValue(new Error("500"));

    await act(() => vi.advanceTimersByTimeAsync(31_000));
    setVisibility("hidden");
    setVisibility("visible");

    expect(await screen.findByText(/No se pudo actualizar la semana/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Reservas de la semana por pista y día" })).toBe(table);
    expect(screen.queryByText("No se pudo cargar la semana")).not.toBeInTheDocument();
  });

  it("la línea de la hora avanza sola", async () => {
    renderPage();
    expect(await screen.findByRole("separator", { name: "Hora actual, 11:00" })).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(15 * 60_000 + 10_000));

    expect(screen.getByRole("separator", { name: "Hora actual, 11:15" })).toBeInTheDocument();
  });

  it("«hoy» cambia solo al pasar las 00:00 de Madrid (en Canarias aún son las 23:00): fecha, reservas y línea", async () => {
    // Abierto de 00:00 a 23:59, para que la línea se vea a los dos lados de la medianoche
    svc.operatingHours.list.mockResolvedValue(openEveryDay("00:00", "23:59"));
    vi.setSystemTime(new Date("2026-10-25T22:59:00.000Z")); // domingo, 23:59 en Madrid
    renderPage();
    expect(await screen.findByRole("separator", { name: "Hora actual, 23:59" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Reservas del domingo 25 de octubre" })).toBeInTheDocument();

    // 23:59:30: sigue siendo domingo
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByRole("grid", { name: "Reservas del domingo 25 de octubre" })).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Hora actual, 23:59" })).toBeInTheDocument();

    // 00:00 del lunes en Madrid
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(await screen.findByRole("grid", { name: "Reservas del lunes 26 de octubre" })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-25T23:00:00.000Z",
      toDate: "2026-10-26T22:59:59.999Z",
    });
    expect(await screen.findByRole("separator", { name: "Hora actual, 00:00" })).toBeInTheDocument();
    // Sigue siendo hoy: la URL no se queda con el día de ayer
    expect(url.get().get("fecha")).toBeNull();
  });
});

describe("Calendario A · un club en Canarias (B1)", () => {
  // El navegador, en Madrid: ni la zona fija de antes ni la del navegador dan lo esperado
  beforeEach(() => {
    process.env.TZ = "Europe/Madrid";
    admin.clubs.findOne.mockResolvedValue(CLUB_CANARIAS);
  });

  afterEach(() => {
    process.env.TZ = "Atlantic/Canary";
  });

  it("«hoy» es el día de Canarias: de sus 00:00 a sus 23:59:59.999, y la línea a su hora (10:00)", async () => {
    renderPage({ club: CLUB_CANARIAS });
    expect(await screen.findByRole("separator", { name: "Hora actual, 10:00" })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenCalledWith({
      clubId: "c1",
      fromDate: "2026-10-24T23:00:00.000Z",
      toDate: "2026-10-25T23:59:59.999Z",
    });
    expect(admin.clubs.findOne).toHaveBeenCalledWith("c1");
  });

  it("a las 23:30 de Canarias (en Madrid ya es lunes) sigue siendo domingo", async () => {
    svc.operatingHours.list.mockResolvedValue(openEveryDay("00:00", "23:59"));
    vi.setSystemTime(new Date("2026-10-25T23:30:00.000Z"));
    try {
      renderPage({ club: CLUB_CANARIAS });
      expect(await screen.findByRole("separator", { name: "Hora actual, 23:30" })).toBeInTheDocument();
      expect(screen.getByRole("grid", { name: "Reservas del domingo 25 de octubre" })).toBeInTheDocument();
    } finally {
      vi.setSystemTime(NOW);
    }
  });

  it("la reserva sale a su hora de Canarias y el hueco pulsado se manda en esa hora", async () => {
    svc.bookings.listAll.mockResolvedValue([booking({})]); // 17:00 UTC
    const { user } = renderPage({ club: CLUB_CANARIAS });
    const table = await grid();
    expect(within(table).getByRole("button", { name: /17:00 a 18:30/ })).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: slot("Pista 2", SUNDAY, "22:30") }));
    // 22:30 de Canarias son las 22:30 UTC: en el alta, la misma hora
    const create = await screen.findByRole("dialog", { name: "Nueva reserva" });
    await expectStatus(create, "A las 22:30 no hay hueco de 90 min en Pista 2.");
  });

  it("la semana va de lunes a domingo de Canarias y cada reserva en su día de allí", async () => {
    // Domingo a las 23:30 de Canarias (lunes en Madrid)
    svc.bookings.listAll.mockResolvedValue([
      booking({ id: "tarde", startsAt: "2026-10-25T23:30:00.000Z", endsAt: "2026-10-26T00:30:00.000Z", durationMinutes: 60 }),
    ]);
    renderPage({ club: CLUB_CANARIAS, search: "?vista=semana" });
    const week = await screen.findByRole("table", { name: "Reservas de la semana por pista y día" });

    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-18T23:00:00.000Z",
      toDate: "2026-10-25T23:59:59.999Z",
    });
    const sunday = within(within(week).getByRole("row", { name: /^Pista 1/ })).getAllByRole("cell")[6];
    expect(within(sunday).getByRole("button", { name: /23:30 a 00:30/ })).toBeInTheDocument();
  });

  it("sin saber aún la zona del club no se pinta ninguna hora ni se piden reservas ni pistas (su día depende de la zona)", async () => {
    admin.clubs.findOne.mockReturnValue(new Promise(() => {}));
    renderPage({ club: null });
    await waitFor(() => expect(admin.clubs.findOne).toHaveBeenCalled());
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    expect(svc.bookings.listAll).not.toHaveBeenCalled();
    expect(admin.courts.list).not.toHaveBeenCalled();
  });

  it("si no llegan los datos del club, lo dice y se puede reintentar", async () => {
    admin.clubs.findOne.mockRejectedValueOnce(new Error("500"));
    const { user } = renderPage({ club: null });
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("separator", { name: "Hora actual, 10:00" })).toBeInTheDocument();
  });
});
