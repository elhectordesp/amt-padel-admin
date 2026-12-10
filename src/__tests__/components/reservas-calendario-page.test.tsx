/**
 * Calendario de reservas del club (P12): vista «Día» por horas y pistas en
 * hora del club. Pulsar un hueco libre abre el alta con la pista y la hora
 * ya elegidas; la reserva sale en su franja con los jugadores que siguen en
 * ella (R3-3); la vista «Semana» sigue disponible.
 *
 * Hoy es el domingo 25/10/2026 (cambio de hora) a las 11:00 de Madrid, el
 * club está en Madrid y el navegador en Canarias: lo esperado va en
 * literales, así que volver a la hora del navegador haría fallar los tests.
 *
 * Recepción (B2): se actualiza sola, marca la hora actual solo hoy, filtra
 * mañana/tarde con `?franja=`, navega por fechas y tiene modo mostrador.
 *
 * Zona del club (B1): con un club en Canarias (y el navegador en Madrid),
 * «hoy», la semana, las horas, la línea de la hora y el alta van en la hora
 * de Canarias; sin saber aún la zona, no se pinta ninguna hora.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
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
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return { useSearchParams: () => useSyncExternalStore(url.subscribe, url.get) };
});

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/admin/header", () => ({
  Header: ({ title }: { title: string }) => <div data-testid="header">{title}</div>,
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (r: string) => r === "club",
}));

const courtsMock = vi.hoisted(() => ({ list: vi.fn() }));
const clubsMock = vi.hoisted(() => ({ findOne: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({
  adminService: { courts: courtsMock, clubs: clubsMock, players: { search: vi.fn() } },
}));

const svc = vi.hoisted(() => ({
  operatingHours: { list: vi.fn() },
  exceptions: { list: vi.fn() },
  bookings: { listAll: vi.fn(), create: vi.fn() },
  occupations: { list: vi.fn() },
  courtDurations: { list: vi.fn() },
  availability: vi.fn(),
}));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import CalendarioPage from "../../../app/(admin)/mi-club/reservas/calendario/page";
import { ME_QUERY_KEY } from "@/lib/use-me";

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
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] },
}));

const booking = (over: object) => ({
  id: "b1", shortCode: "AMT-1", clubId: "c1", courtId: "p1", matchMode: "PRIVATE_AMT", status: "CONFIRMED",
  startsAt: "2026-10-25T17:00:00.000Z", endsAt: "2026-10-25T18:30:00.000Z", durationMinutes: 90,
  participants: [],
  ...over,
});

const CLUB_MADRID = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid" };
const CLUB_CANARIAS = { id: "c1", name: "Club Atlántico", timezone: "Atlantic/Canary" };

// staleTime: el del panel (components/providers.tsx) cuando lo que se prueba es cuándo se vuelve a pedir.
// club: ya en la caché (como al llegar desde Mi club), para que la rejilla se pinte en un solo paso;
// null para probar lo que se ve mientras no llega o si falla
// me: la cuenta del equipo con sus roles en el club (en la caché, como la deja el panel al entrar)
function renderPage({
  staleTime = 0,
  club = CLUB_MADRID,
  me,
}: { staleTime?: number; club?: typeof CLUB_MADRID | null; me?: object } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } });
  if (club) qc.setQueryData(["my-club", "c1"], club);
  if (me) qc.setQueryData(ME_QUERY_KEY, me);
  return render(
    <QueryClientProvider client={qc}>
      <CalendarioPage />
    </QueryClientProvider>,
  );
}

const NOW = new Date("2026-10-25T10:00:00.000Z"); // 11:00 en Madrid
const browserTz = process.env.TZ;
const realReplaceState = window.history.replaceState.bind(window.history);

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
  url.set("");
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, href) => {
    realReplaceState(data, unused, href);
    url.set(window.location.search);
  });
  courtsMock.list.mockResolvedValue(COURTS);
  clubsMock.findOne.mockResolvedValue(CLUB_MADRID);
  // Abierto todos los días de 09:00 a 23:00
  svc.operatingHours.list.mockResolvedValue(
    [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `h${d}`, clubId: "c1", dayOfWeek: d, openTime: "09:00", closeTime: "23:00", active: true })),
  );
  svc.exceptions.list.mockResolvedValue([]);
  svc.bookings.listAll.mockResolvedValue([]);
  svc.occupations.list.mockResolvedValue([]);
  svc.courtDurations.list.mockResolvedValue([{ id: "d1", courtId: "p2", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue(SLOTS);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Calendario de reservas — vista Día", () => {
  it("pide las reservas del día del club: de las 00:00 a las 23:59:59.999 de Madrid", async () => {
    renderPage();
    await screen.findByLabelText("Crear reserva en Pista 1 a las 09:00");
    expect(svc.bookings.listAll).toHaveBeenCalledWith({
      clubId: "c1",
      fromDate: "2026-10-24T22:00:00.000Z",
      toDate: "2026-10-25T22:59:59.999Z",
    });
    expect(svc.exceptions.list).toHaveBeenCalledWith("c1", { fromDate: "2026-10-25", toDate: "2026-10-25" });
  });

  it("pinta lo que ocupa cada pista con su tipo, deja el partido de torneo como enlace al torneo y pone la leyenda", async () => {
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
    ]);
    renderPage();

    const match = await screen.findByRole("link", { name: /Torneo · Open de Otoño · Cuartos/ });
    expect(match).toHaveAttribute("href", "/torneos/t1");
    expect(screen.getByText("Mantenimiento · Cambio de césped")).toBeInTheDocument();
    // Las franjas ocupadas no se ofrecen para reservar
    expect(screen.queryByRole("button", { name: "Crear reserva en Pista 1 a las 16:00" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear reserva en Pista 2 a las 10:00" })).not.toBeInTheDocument();
    const legend = screen.getByRole("list", { name: "Leyenda" });
    for (const name of ["Mantenimiento", "Clase", "Torneo", "Liga", "Evento", "Otro"]) {
      expect(within(legend).getByText(name)).toBeInTheDocument();
    }
    expect(svc.occupations.list).toHaveBeenCalledWith("c1", {
      from: "2026-10-24T22:00:00.000Z",
      to: "2026-10-25T22:59:59.999Z",
    });
  });

  it("una rueda dice «Rueda · Nombre» (sin repetir la fase), lleva a su ficha y no se confunde con «Abierta»", async () => {
    svc.occupations.list.mockResolvedValue([
      {
        kind: "RUEDA", courtId: "p1", startsAt: "2026-10-25T15:00:00Z", endsAt: "2026-10-25T17:00:00Z",
        label: "Pozo QA viernes · Rueda", source: "MATCH", refId: "r1", tournamentId: "r1",
      },
    ]);
    renderPage();

    const rueda = await screen.findByRole("link", { name: "Rueda · Pozo QA viernes" });
    expect(rueda).toHaveAttribute("href", "/ruedas/r1");
    expect(rueda.closest("td")).toHaveAttribute("title", "Rueda · Pozo QA viernes · 16:00–18:00");
    // Ni el color ni la leyenda son los de una reserva abierta (ámbar)
    expect(rueda.closest("td")!.className).not.toMatch(/amber/);
    const legend = screen.getByRole("list", { name: "Leyenda" });
    const swatch = (name: string) => within(legend).getByText(name).querySelector("span")!.className;
    expect(swatch("Rueda")).not.toBe(swatch("Abierta"));
    expect(swatch("Rueda")).not.toMatch(/amber/);
  });

  it("pulsar un hueco libre abre el alta con esa pista y esa hora", async () => {
    renderPage();
    fireEvent.click(await screen.findByLabelText("Crear reserva en Pista 2 a las 18:00"));

    expect(await screen.findByText("Crear reserva", { selector: "h2" })).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Pista 2")).toHaveValue("p2");
    // «Fecha» es la del alta; la de la barra del día es «Elegir fecha»
    expect(screen.getByLabelText("Fecha")).toHaveValue("2026-10-25");
    expect(screen.getByLabelText("Fecha")).toHaveAttribute("type", "date");
    // La hora llega elegida cuando se cargan los huecos libres
    expect(await screen.findByDisplayValue("18:00")).toHaveValue("2026-10-25T17:00:00.000Z");
    await waitFor(() => expect(screen.getByRole("button", { name: "Crear reserva" })).toBeEnabled());
  });

  it("si a esa hora no cabe la duración, el alta lo dice en vez de dejar la hora en blanco", async () => {
    renderPage();
    fireEvent.click(await screen.findByLabelText("Crear reserva en Pista 2 a las 22:30"));

    expect(await screen.findByRole("status")).toHaveTextContent("A las 22:30 no hay hueco de 90 min en Pista 2.");
    expect(screen.getByDisplayValue("— elige una hora —")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear reserva" })).toBeDisabled();
  });

  it("la reserva sale en su franja, con los jugadores que siguen en ella", async () => {
    svc.bookings.listAll.mockResolvedValue([
      booking({
        participants: [
          { id: "x1", userId: "u1", status: "ACCEPTED" },
          { id: "x2", userId: "u2", status: "ACCEPTED" },
          { id: "x3", userId: "u3", status: "DECLINED" },
          { id: "x4", userId: "u4", status: "REMOVED" },
        ],
      }),
    ]);
    renderPage();

    const block = await screen.findByRole("link", { name: /18:00–19:30/ });
    // La ficha vuelve al calendario, a este día
    expect(block).toHaveAttribute(
      "href",
      `/mi-club/reservas/bookings/b1?volver=${encodeURIComponent("/mi-club/reservas/calendario?fecha=2026-10-25")}`,
    );
    expect(within(block).getByText("2 jug.")).toBeInTheDocument();
    // Las franjas que ocupa ya no se ofrecen
    expect(screen.queryByRole("button", { name: "Crear reserva en Pista 1 a las 18:30" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear reserva en Pista 2 a las 18:30" })).toBeInTheDocument();
  });

  it("el bloque se estira a todas sus franjas (con h-full medían igual 60 y 90 min)", async () => {
    svc.bookings.listAll.mockResolvedValue([booking({})]);
    renderPage();

    const block = await screen.findByRole("link", { name: /18:00–19:30/ });
    const cell = block.closest("td")!;
    expect(cell).toHaveAttribute("rowspan", "3");
    // jsdom no calcula alturas: se comprueba la maqueta que las da (medida en Chromium)
    expect(cell).toHaveClass("relative");
    expect(block).toHaveClass("absolute", "inset-0.5");
    expect(block).not.toHaveClass("h-full");
  });

  it("el «+» de los huecos libres se ve siempre, no solo con el ratón encima", async () => {
    renderPage();
    const slot = await screen.findByLabelText("Crear reserva en Pista 1 a las 09:00");
    expect(within(slot).getByText("+")).not.toHaveClass("opacity-0");
  });

  it("el día va con solo la primera letra en mayúscula", async () => {
    renderPage();
    expect(await screen.findByText("Domingo, 25 oct")).toBeInTheDocument();
  });

  it("el contacto solo es la etiqueta en una reserva por teléfono; si no, un invitado es un jugador más", async () => {
    const guests = [
      { id: "x1", userId: "u1", status: "ACCEPTED" },
      { id: "x2", userId: "u2", status: "ACCEPTED" },
      { id: "x3", userId: null, guestName: "Juan", status: "AUTO_ACCEPTED" },
    ];
    svc.bookings.listAll.mockResolvedValue([
      booking({ id: "conInvitado", matchMode: "PRIVATE_WITH_GUESTS", participants: guests }),
      booking({
        id: "telefono", courtId: "p2", matchMode: "ADMIN_MANUAL",
        participants: [{ id: "y1", userId: null, guestName: "Marta 600 000 000", status: "AUTO_ACCEPTED" }],
      }),
    ]);
    renderPage();

    const [p1Block, p2Block] = await screen.findAllByRole("link", { name: /18:00–19:30/ });
    expect(within(p1Block).getByText("3 jug.")).toBeInTheDocument();
    expect(within(p1Block).queryByText("Juan")).not.toBeInTheDocument();
    expect(within(p2Block).getByText("Marta 600 000 000")).toBeInTheDocument();
  });

  it("una reserva con partes a deber no sale cobrada en verde: avisa de lo que se debe", async () => {
    svc.bookings.listAll.mockResolvedValue([
      booking({
        id: "conDeuda", paymentMethod: "MIXED", paidAt: "2026-10-25T17:00:00.000Z", priceCents: 2000,
        partsSummary: { count: 4, paid: 3, pending: 0, debt: 1, invited: 0, debtCents: 550 },
      }),
    ]);
    renderPage();
    const block = await screen.findByRole("link", { name: /18:00–19:30/ });
    expect(within(block).getByText("Cobrada · 5,50 € a deber")).toBeInTheDocument();
    expect(within(block).queryByText("Cobrada")).not.toBeInTheDocument();
  });

  it("un día cerrado por excepción lo dice", async () => {
    svc.exceptions.list.mockResolvedValue([
      { id: "e1", clubId: "c1", date: "2026-10-25T00:00:00.000Z", isClosed: true, customOpen: null, customClose: null, reason: null },
    ]);
    renderPage();
    expect(await screen.findByText("El club está cerrado este día.")).toBeInTheDocument();
  });

  it("si fallan las pistas es un fallo de carga, no «Sin pistas activas»", async () => {
    courtsMock.list.mockRejectedValue(new Error("500"));
    renderPage();
    expect(await screen.findByText("No se pudo cargar el día. Vuelve a intentarlo.")).toBeInTheDocument();
    expect(screen.queryByText(/Sin pistas activas/)).not.toBeInTheDocument();
  });
});

describe("Calendario de reservas — vista Semana", () => {
  it("pide de lunes a domingo del club y pone cada reserva en su día de Madrid", async () => {
    // Domingo a las 23:30 de Madrid, y una cancelada que se ve pero no cuenta
    svc.bookings.listAll.mockResolvedValue([
      booking({ id: "tarde", startsAt: "2026-10-25T22:30:00.000Z", endsAt: "2026-10-25T23:30:00.000Z", durationMinutes: 60 }),
      booking({ id: "anulada", status: "CANCELLED", startsAt: "2026-10-21T17:00:00.000Z", endsAt: "2026-10-21T18:30:00.000Z" }),
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Semana" }));

    expect(await screen.findByRole("columnheader", { name: "Pista" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(8);
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-18T22:00:00.000Z",
      toDate: "2026-10-25T22:59:59.999Z",
    });
    expect(screen.getByText("1 reserva esta semana")).toBeInTheDocument();
    const sunday = within(screen.getByRole("row", { name: /^Pista 1/ })).getAllByRole("cell")[7];
    expect(within(sunday).getByText("23:30")).toBeInTheDocument();
  });

  it("pide las pistas con los bloqueos de la semana que enseña (lunes a domingo), no los de toda la temporada", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Semana" }));
    await screen.findByRole("columnheader", { name: "Pista" });

    expect(courtsMock.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-19", to: "2026-10-25" });

    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    await waitFor(() =>
      expect(courtsMock.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-26", to: "2026-11-01" }),
    );
  });

  it("si fallan las pistas es un fallo de carga, no «Sin pistas activas»", async () => {
    courtsMock.list.mockRejectedValue(new Error("500"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Semana" }));
    expect(await screen.findByText("No se pudo cargar la semana. Vuelve a intentarlo.")).toBeInTheDocument();
    expect(screen.queryByText(/Sin pistas activas/)).not.toBeInTheDocument();
  });
});

// Consulta barata: entre los ~56 huecos, findByRole tarda más que la espera por defecto con la máquina cargada
const firstSlot = () => screen.findByLabelText("Crear reserva en Pista 1 a las 09:00");

describe("Recepción — navegar por fechas", () => {
  it("pide las pistas con los bloqueos del día que enseña, y al cambiar de día, con los de ese día", async () => {
    renderPage();
    await firstSlot();
    expect(courtsMock.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-25", to: "2026-10-25" });

    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    await waitFor(() =>
      expect(courtsMock.list).toHaveBeenLastCalledWith("c1", { from: "2026-10-26", to: "2026-10-26" }),
    );
    // La rejilla no pasa por «cargando» por pedir las pistas del día nuevo
    expect(await firstSlot()).toBeInTheDocument();
  });

  it("día siguiente y anterior piden ese día del club; «Hoy» solo sale fuera de hoy y vuelve", async () => {
    renderPage();
    await firstSlot();
    expect(screen.queryByRole("button", { name: "Hoy" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(await screen.findByText("Lunes, 26 oct")).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-25T23:00:00.000Z",
      toDate: "2026-10-26T22:59:59.999Z",
    });

    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    expect(await screen.findByText("Domingo, 25 oct")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hoy" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Día anterior" }));
    expect(await screen.findByText("Sábado, 24 oct")).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-23T22:00:00.000Z",
      toDate: "2026-10-24T21:59:59.999Z",
    });
  });

  it("el selector de fecha lleva a ese día, con su horario y sus reservas", async () => {
    renderPage();
    await firstSlot();
    const picker = screen.getByLabelText("Elegir fecha");
    expect(picker).toHaveValue("2026-10-25");

    fireEvent.change(picker, { target: { value: "2026-11-03" } });

    expect(await screen.findByText("Martes, 3 nov")).toBeInTheDocument();
    expect(picker).toHaveValue("2026-11-03");
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-11-02T23:00:00.000Z",
      toDate: "2026-11-03T22:59:59.999Z",
    });
    expect(svc.exceptions.list).toHaveBeenLastCalledWith("c1", { fromDate: "2026-11-03", toDate: "2026-11-03" });
    expect(screen.getByRole("button", { name: "Hoy" })).toBeInTheDocument();
  });
});

describe("Recepción — hora actual", () => {
  it("hoy, una línea en la franja de la hora del club (11:00 en Madrid, aunque el navegador esté en Canarias)", async () => {
    renderPage();
    const line = await screen.findByRole("separator", { name: "Hora actual, 11:00" });
    expect(line.closest("td")).toHaveTextContent("11:00");
    expect(line).toHaveStyle({ top: "0%" });
  });

  it("otro día no hay línea", async () => {
    renderPage();
    await screen.findByRole("separator", { name: "Hora actual, 11:00" });

    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    await screen.findByText("Lunes, 26 oct");
    await firstSlot();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });
});

describe("Recepción — franja mañana / tarde", () => {
  it("sin ?franja= se ve el día entero", async () => {
    renderPage();
    await firstSlot();
    expect(screen.getByRole("button", { name: "Todo", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear reserva en Pista 1 a las 22:30" })).toBeInTheDocument();
  });

  it("con ?franja=tarde abre la tarde: desde las 15:00", async () => {
    url.set("franja=tarde");
    renderPage();
    expect(await screen.findByLabelText("Crear reserva en Pista 1 a las 15:00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tarde", pressed: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear reserva en Pista 1 a las 14:30" })).not.toBeInTheDocument();
  });

  it("elegir «Mañana» la deja en la URL y enseña solo hasta las 14:30; «Todo» quita el parámetro", async () => {
    renderPage();
    await firstSlot();

    fireEvent.click(screen.getByRole("button", { name: "Mañana" }));

    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario?franja=manana");
    expect(await screen.findByRole("button", { name: "Mañana", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear reserva en Pista 1 a las 14:30" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear reserva en Pista 1 a las 15:00" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Todo" }));

    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario");
    expect(await screen.findByRole("button", { name: "Crear reserva en Pista 1 a las 15:00" })).toBeInTheDocument();
  });

  it("con ?fecha= abre ese día; cambiar de día lo deja en la URL, junto a la franja, y «Hoy» lo quita", async () => {
    url.set("fecha=2026-10-28&franja=tarde");
    renderPage();
    await screen.findByLabelText("Crear reserva en Pista 1 a las 15:00");
    expect(screen.getByLabelText("Elegir fecha")).toHaveValue("2026-10-28");

    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null, "", "/mi-club/reservas/calendario?fecha=2026-10-29&franja=tarde",
    );

    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/mi-club/reservas/calendario?franja=tarde");
  });

  it("un ?fecha= que no es una fecha se ignora: hoy", async () => {
    url.set("fecha=mañana");
    renderPage();
    await firstSlot();
    expect(screen.getByLabelText("Elegir fecha")).toHaveValue("2026-10-25");
  });

  it("una reserva que cruza las 15:00 sale por la tarde desde la primera fila", async () => {
    // De 14:00 a 15:30 en Madrid
    svc.bookings.listAll.mockResolvedValue([
      booking({ startsAt: "2026-10-25T13:00:00.000Z", endsAt: "2026-10-25T14:30:00.000Z" }),
    ]);
    url.set("franja=tarde");
    renderPage();

    const block = await screen.findByRole("link", { name: /14:00–15:30/ });
    expect(block.closest("td")).toHaveAttribute("rowspan", "1");
    expect(within(block.closest("tr")!).getByText("15:00")).toBeInTheDocument();
  });
});

describe("Recepción — modo mostrador", () => {
  let fullscreenElement: Element | null;

  const dayView = () => screen.getByRole("table").closest("div.fixed");

  function installFullscreenApi() {
    fullscreenElement = null;
    const change = () => document.dispatchEvent(new Event("fullscreenchange"));
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
    const exitFullscreen = vi.fn(async () => {
      fullscreenElement = null;
      change();
    });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exitFullscreen });
    // Se instala en documentElement: pasa a pantalla completa él (con qué `this` se llama, lo mira el test)
    const requestFullscreen = vi.fn(async () => {
      fullscreenElement = document.documentElement;
      change();
    });
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: requestFullscreen });
    return { requestFullscreen, exitFullscreen };
  }

  afterEach(() => {
    for (const key of ["fullscreenEnabled", "fullscreenElement", "exitFullscreen"]) Reflect.deleteProperty(document, key);
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("con la Fullscreen API: pide la pantalla completa del documento y la vista del día lo tapa todo", async () => {
    const api = installFullscreenApi();
    renderPage();
    await firstSlot();
    expect(dayView()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));

    expect(api.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(api.requestFullscreen.mock.contexts[0]).toBe(document.documentElement);
    expect(dayView()).toHaveClass("fixed", "inset-0", "z-50");
    expect(await screen.findByRole("button", { name: "Salir del modo mostrador" })).toBeInTheDocument();
  });

  it("con la Fullscreen API: Esc (el navegador cierra la pantalla completa) saca del modo", async () => {
    installFullscreenApi();
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    await waitFor(() => expect(document.fullscreenElement).toBe(document.documentElement));

    act(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(await screen.findByRole("button", { name: "Modo mostrador" })).toBeInTheDocument();
    expect(dayView()).toBeNull();
  });

  it("con la Fullscreen API: el botón sale del modo y de la pantalla completa", async () => {
    const api = installFullscreenApi();
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    await waitFor(() => expect(document.fullscreenElement).toBe(document.documentElement));

    fireEvent.click(screen.getByRole("button", { name: "Salir del modo mostrador" }));

    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(dayView()).toBeNull();
    expect(document.fullscreenElement).toBeNull();
  });

  it("con la Fullscreen API: al irse de la página en modo mostrador sale de la pantalla completa", async () => {
    const api = installFullscreenApi();
    const { unmount } = renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    await waitFor(() => expect(document.fullscreenElement).toBe(document.documentElement));

    unmount();

    expect(api.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(document.fullscreenElement).toBeNull();
  });

  it("sin la Fullscreen API: el modo funciona igual (tapa la barra lateral) y se sale con Esc o con el botón", async () => {
    expect(document.fullscreenEnabled).toBeFalsy();
    renderPage();
    await firstSlot();

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    expect(dayView()).toHaveClass("fixed", "inset-0", "z-50");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(dayView()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    fireEvent.click(screen.getByRole("button", { name: "Salir del modo mostrador" }));
    expect(dayView()).toBeNull();
  });

  it("sin la Fullscreen API: Esc con el alta abierta es del alta, no cierra el modo", async () => {
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear reserva en Pista 2 a las 18:00" }));
    await screen.findByText("Crear reserva", { selector: "h2" });

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(dayView()).toHaveClass("fixed", "inset-0", "z-50");

    // Cerrada el alta, Esc vuelve a sacar del modo
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(dayView()).toBeNull();
  });

  it("sin la Fullscreen API: Esc en un campo (el selector de fecha) o ya atendido por otro no cierra el modo", async () => {
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));

    fireEvent.keyDown(screen.getByLabelText("Elegir fecha"), { key: "Escape" });
    expect(dayView()).toHaveClass("fixed", "inset-0", "z-50");

    const handled = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener("keydown", handled);
    fireEvent.keyDown(document.body, { key: "Escape" });
    document.removeEventListener("keydown", handled);
    expect(dayView()).toHaveClass("fixed", "inset-0", "z-50");
  });

  it("es un diálogo modal con nombre: el foco entra en la vista y, al salir (Esc o botón), vuelve al botón", async () => {
    renderPage();
    await firstSlot();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    const view = screen.getByRole("dialog", { name: "Modo mostrador" });
    expect(view).toBe(dayView());
    expect(view).toHaveAttribute("aria-modal", "true");
    expect(view).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modo mostrador" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    expect(screen.getByRole("dialog", { name: "Modo mostrador" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Salir del modo mostrador" }));
    expect(screen.getByRole("button", { name: "Modo mostrador" })).toHaveFocus();
  });

  it("el alta se abre dentro del diálogo: fuera, un lector de pantalla no la alcanzaría", async () => {
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear reserva en Pista 2 a las 18:00" }));

    const view = screen.getByRole("dialog", { name: "Modo mostrador" });
    expect(await within(view).findByText("Crear reserva", { selector: "h2" })).toBeInTheDocument();
  });

  it("con la Fullscreen API: si se sale escribiendo en el alta (Esc cierra la pantalla completa), el foco se queda en el alta", async () => {
    installFullscreenApi();
    renderPage();
    await firstSlot();
    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));
    await waitFor(() => expect(document.fullscreenElement).toBe(document.documentElement));
    fireEvent.click(screen.getByRole("button", { name: "Crear reserva en Pista 2 a las 18:00" }));
    const field = await screen.findByLabelText("Fecha");
    act(() => field.focus());

    act(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  it("para el dedo: huecos y botones de 44 px, la columna de horas fija y la de pistas arriba", async () => {
    renderPage();
    const slot = await firstSlot();
    expect(slot).toHaveClass("h-7");
    // Fuera del modo, la cabecera de pistas no se pega arriba (taparía la del panel)
    expect(screen.getByRole("columnheader", { name: "Pista 1" })).not.toHaveClass("sticky");

    fireEvent.click(screen.getByRole("button", { name: "Modo mostrador" }));

    expect(slot).toHaveClass("h-11");
    expect(screen.getByRole("button", { name: "Día anterior" })).toHaveClass("size-11");
    expect(screen.getByRole("button", { name: "Tarde" })).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: "Salir del modo mostrador" })).toHaveClass("h-11");
    expect(screen.getByRole("columnheader", { name: "Hora" })).toHaveClass("sticky", "left-0", "top-0");
    expect(screen.getByText("09:00").closest("td")).toHaveClass("sticky", "left-0");
    expect(screen.getByRole("columnheader", { name: "Pista 1" })).toHaveClass("sticky", "top-0");
  });
});

describe("Recepción — se actualiza sola", () => {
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

  it("cada 60 s vuelve a pedir el día sin quitar la rejilla (ni su scroll)", async () => {
    renderPage({ staleTime: 30_000 });
    await firstSlot();
    const table = screen.getByRole("table");
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);
    svc.bookings.listAll.mockResolvedValue([booking({})]);

    await act(() => vi.advanceTimersByTimeAsync(55_000));
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await screen.findByRole("link", { name: /18:00–19:30/ })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(2);
    // La misma tabla: no se cambió por «cargando» mientras llegaba lo nuevo
    expect(screen.getByRole("table")).toBe(table);
  });

  it("al volver a la pestaña lo pide otra vez, aunque lo último tenga menos de 30 s", async () => {
    renderPage({ staleTime: 30_000 });
    await firstSlot();
    expect(svc.bookings.listAll).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    setVisibility("visible");

    await waitFor(() => expect(svc.bookings.listAll).toHaveBeenCalledTimes(2));
  });

  it("si falla un refresco, se sigue viendo la rejilla con un aviso", async () => {
    renderPage({ staleTime: 30_000 });
    await firstSlot();
    const table = screen.getByRole("table");
    svc.bookings.listAll.mockRejectedValue(new Error("500"));

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(await screen.findByText(/No se pudo actualizar el día/)).toBeInTheDocument();
    expect(screen.getByRole("table")).toBe(table);
    expect(screen.queryByText("No se pudo cargar el día. Vuelve a intentarlo.")).not.toBeInTheDocument();
  });

  it.each([
    ["los horarios", svc.operatingHours.list],
    ["las excepciones del día", svc.exceptions.list],
    ["las pistas", courtsMock.list],
  ])("si falla el refresco de %s (la tablet vuelve del reposo), se sigue viendo la rejilla con el aviso", async (_, list) => {
    renderPage({ staleTime: 30_000 });
    await firstSlot();
    const table = screen.getByRole("table");
    list.mockRejectedValue(new Error("500"));

    // Ya viejos: al volver a la pestaña se vuelven a pedir
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    setVisibility("hidden");
    setVisibility("visible");

    expect(await screen.findByText(/No se pudo actualizar el día/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("table")).toBe(table);
    expect(screen.queryByText("No se pudo cargar el día. Vuelve a intentarlo.")).not.toBeInTheDocument();
  });

  it("en la semana, si falla un refresco, se sigue viendo la semana con un aviso", async () => {
    renderPage({ staleTime: 30_000 });
    fireEvent.click(await screen.findByRole("button", { name: "Semana" }));
    await screen.findByRole("columnheader", { name: "Pista" });
    const table = screen.getByRole("table");
    svc.bookings.listAll.mockRejectedValue(new Error("500"));

    await act(() => vi.advanceTimersByTimeAsync(31_000));
    setVisibility("hidden");
    setVisibility("visible");

    expect(await screen.findByText(/No se pudo actualizar la semana/)).toBeInTheDocument();
    expect(screen.getByRole("table")).toBe(table);
    expect(screen.queryByText("No se pudo cargar la semana. Vuelve a intentarlo.")).not.toBeInTheDocument();
  });

  it("la línea de la hora avanza sola", async () => {
    renderPage();
    expect(await screen.findByRole("separator", { name: "Hora actual, 11:00" })).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(15 * 60_000 + 10_000));

    const line = screen.getByRole("separator", { name: "Hora actual, 11:15" });
    expect(line).toHaveStyle({ top: "50%" });
  });

  it("«hoy» cambia solo al pasar las 00:00 de Madrid (en Canarias aún son las 23:00): fecha, reservas y línea", async () => {
    // Abierto de 00:00 a 23:59, para que la línea se vea a los dos lados de la medianoche
    svc.operatingHours.list.mockResolvedValue(
      [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `h${d}`, clubId: "c1", dayOfWeek: d, openTime: "00:00", closeTime: "23:59", active: true })),
    );
    vi.setSystemTime(new Date("2026-10-25T22:59:00.000Z")); // domingo, 23:59 en Madrid
    renderPage();
    expect(await screen.findByRole("separator", { name: "Hora actual, 23:59" })).toBeInTheDocument();
    expect(screen.getByText("Domingo, 25 oct")).toBeInTheDocument();

    // 23:59:30: sigue siendo domingo
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByText("Domingo, 25 oct")).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Hora actual, 23:59" })).toBeInTheDocument();

    // 00:00 del lunes en Madrid
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(await screen.findByText("Lunes, 26 oct")).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-25T23:00:00.000Z",
      toDate: "2026-10-26T22:59:59.999Z",
    });
    expect(await screen.findByRole("separator", { name: "Hora actual, 00:00" })).toHaveStyle({ top: "0%" });
    // Sigue siendo hoy: no hay «Hoy» para volver
    expect(screen.queryByRole("button", { name: "Hoy" })).not.toBeInTheDocument();
  });
});

describe("Zona del club (B1): un club en Canarias", () => {
  // El navegador, en Madrid: ni la zona fija de antes ni la del navegador dan lo esperado
  beforeEach(() => {
    process.env.TZ = "Europe/Madrid";
    clubsMock.findOne.mockResolvedValue(CLUB_CANARIAS);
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
    expect(clubsMock.findOne).toHaveBeenCalledWith("c1");
  });

  it("a las 23:30 de Canarias (en Madrid ya es lunes) sigue siendo domingo", async () => {
    svc.operatingHours.list.mockResolvedValue(
      [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `h${d}`, clubId: "c1", dayOfWeek: d, openTime: "00:00", closeTime: "23:59", active: true })),
    );
    vi.setSystemTime(new Date("2026-10-25T23:30:00.000Z"));
    try {
      renderPage({ club: CLUB_CANARIAS });
      expect(await screen.findByRole("separator", { name: "Hora actual, 23:30" })).toBeInTheDocument();
      expect(screen.getByText("Domingo, 25 oct")).toBeInTheDocument();
    } finally {
      vi.setSystemTime(NOW);
    }
  });

  it("la reserva sale a su hora de Canarias y el hueco pulsado se manda en esa hora", async () => {
    svc.bookings.listAll.mockResolvedValue([booking({})]); // 17:00 UTC
    renderPage({ club: CLUB_CANARIAS });
    expect(await screen.findByRole("link", { name: /17:00–18:30/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Crear reserva en Pista 2 a las 22:30" }));
    // 22:30 de Canarias son las 22:30 UTC: en el alta, la misma hora
    expect(await screen.findByRole("status")).toHaveTextContent("A las 22:30 no hay hueco de 90 min en Pista 2.");
  });

  it("la semana va de lunes a domingo de Canarias y cada reserva en su día de allí", async () => {
    // Domingo a las 23:30 de Canarias (lunes en Madrid)
    svc.bookings.listAll.mockResolvedValue([
      booking({ id: "tarde", startsAt: "2026-10-25T23:30:00.000Z", endsAt: "2026-10-26T00:30:00.000Z", durationMinutes: 60 }),
    ]);
    renderPage({ club: CLUB_CANARIAS });
    fireEvent.click(await screen.findByRole("button", { name: "Semana" }));

    expect(await screen.findByRole("columnheader", { name: "Pista" })).toBeInTheDocument();
    expect(svc.bookings.listAll).toHaveBeenLastCalledWith({
      clubId: "c1",
      fromDate: "2026-10-18T23:00:00.000Z",
      toDate: "2026-10-25T23:59:59.999Z",
    });
    const sunday = within(screen.getByRole("row", { name: /^Pista 1/ })).getAllByRole("cell")[7];
    expect(within(sunday).getByText("23:30")).toBeInTheDocument();
  });

  it("sin saber aún la zona del club no se pinta ninguna hora ni se piden reservas ni pistas (su día depende de la zona)", async () => {
    clubsMock.findOne.mockReturnValue(new Promise(() => {}));
    renderPage({ club: null });
    await waitFor(() => expect(clubsMock.findOne).toHaveBeenCalled());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    expect(svc.bookings.listAll).not.toHaveBeenCalled();
    expect(courtsMock.list).not.toHaveBeenCalled();
  });

  it("si no llegan los datos del club, lo dice y se puede reintentar", async () => {
    clubsMock.findOne.mockRejectedValueOnce(new Error("500"));
    renderPage({ club: null });
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("separator", { name: "Hora actual, 10:00" })).toBeInTheDocument();
  });
});

describe("Calendario con un rol de solo lectura", () => {
  const asRole = (role: string) => ({
    id: "staff", name: "Equipo", activeClubId: "c1",
    clubs: [{ clubId: "c1", clubName: "Club Centro", roles: [role] }],
  });

  it("Entrenador: ve la rejilla y las reservas, pero ni «Nueva reserva» ni huecos que pulsar", async () => {
    svc.bookings.listAll.mockResolvedValue([booking({ participants: [] })]);
    renderPage({ me: asRole("COACH") });

    await screen.findByRole("link", { name: /AMT-1|18:00/ });
    expect(screen.queryByRole("button", { name: /Nueva reserva/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Crear reserva en/)).not.toBeInTheDocument();
    // La rejilla sigue ahí, con sus horas y pistas
    expect(screen.getByText("Pista 1")).toBeInTheDocument();
    expect(screen.getByText("Pista 2")).toBeInTheDocument();
  });

  it("Entrenador: «?nueva=1» (el atajo de la portada) no le abre el alta", async () => {
    url.set("?nueva=1");
    renderPage({ me: asRole("COACH") });
    await screen.findByText("Pista 1");
    expect(screen.queryByText("Crear reserva", { selector: "h2" })).not.toBeInTheDocument();
  });

  it("Recepción: «Nueva reserva» y los huecos libres para crear", async () => {
    renderPage({ me: asRole("RECEPTION") });
    expect(await screen.findByLabelText("Crear reserva en Pista 1 a las 09:00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nueva reserva/ })).toBeInTheDocument();
  });
});
