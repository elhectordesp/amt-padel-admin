/**
 * «Nueva reserva» en A (contrato de R2a, E3-4), punto a punto: panel lateral
 * con la pista y la hora del hueco ya elegidas; lo mismo que el alta de hoy
 * (por teléfono con cliente, abierta con nivel, fija con su vista previa) con
 * la misma petición que los dorados; «Cobrada ahora» en tarjetas, «Sin cobrar»
 * por defecto y un toque con cualquier método; Bizum con Cuentas pregunta a qué
 * móvil llegó y lo manda; «Crear reserva» siempre activo, que dice lo que falta.
 *
 * Datos de los dorados: hoy es el miércoles 28/10/2026 a las 11:00 de Madrid y
 * el hueco es el del lunes 2/11 a las 18:00 en la Pista 1, de 20,00 €.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import type { SeriesOccurrence, SeriesPreview } from "@/lib/services/booking-series";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));

const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() }, courts: { list: vi.fn() }, players: { search: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const svc = vi.hoisted(() => ({ bookings: { create: vi.fn() }, courtDurations: { list: vi.fn() }, availability: vi.fn() }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: svc,
}));
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
const series = vi.hoisted(() => ({ preview: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/booking-series", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-series")>()),
  bookingSeriesService: series,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));

import { BookingCreateSheet, type BookingCreateInitial } from "@/components/admin/reservas-a/booking-create-sheet";
import { CUSTOMERS, NOW, PARTNERS, SERIES_PREVIEW, SLOT } from "../../golden/booking-money-rows";

/** Lo que manda el alta en el hueco del lunes a las 18:00, sin más (como en los dorados). */
const CREATE_BASE = { courtId: "p1", startsAt: SLOT, durationMinutes: 90, isCompetitive: false };
const FROM_SLOT: BookingCreateInitial = { courtId: "p1", date: "2026-11-02", startsAt: SLOT };

function renderSheet({
  initial = FROM_SLOT,
  withAccounts = true,
  timeZone = "Europe/Madrid",
}: { initial?: BookingCreateInitial; withAccounts?: boolean; timeZone?: string } = {}) {
  const club = { id: "c1", name: "Club Centro", timezone: timeZone, accountsEnabled: withAccounts, treasuryEnabled: false };
  admin.clubs.findOne.mockResolvedValue(club);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", "c1"], club);
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <BookingCreateSheet clubId="c1" timeZone={timeZone} initial={initial} onClose={onClose} />
      </div>
    </QueryClientProvider>,
  );
  return { user, onClose, invalidate };
}

const sheet = () => screen.getByRole("dialog", { name: "Nueva reserva" });
const create = () => within(sheet()).getByRole("button", { name: "Crear reserva" });

/** Espera a que el hueco del calendario esté elegido (llegan las pistas, las duraciones y los huecos). */
async function slotReady() {
  await waitFor(() => expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toHaveValue(SLOT));
}

/** El selector de persona de A (§4.17): se escribe, sale la lista y se elige la fila. */
const customerBox = () => within(sheet()).getByRole("combobox", { name: /^Cliente/ });

async function pickCustomer(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(customerBox(), name);
  // «Dar de alta a "Hugo"» sale desde el primer momento: la persona es la fila que empieza por su nombre
  await user.click(await screen.findByRole("option", { name: new RegExp(`^${name}`) }));
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true, type: "DOUBLES" }]);
  svc.courtDurations.list.mockResolvedValue([{ id: "d", courtId: "p1", minutes: 90, isDefault: true }]);
  svc.availability.mockResolvedValue([
    {
      courtId: "p1", courtName: "Pista 1", courtType: "DOUBLES", isIndoor: false, startsAt: SLOT, endsAt: SLOT,
      startsAtLocal: "18:00", durationMinutes: 90, priceCents: 2000, basePriceCents: 2000,
      priceBreakdown: { slot: 2000, extras: [] },
    },
  ]);
  svc.bookings.create.mockResolvedValue({ id: "b9" });
  customers.list.mockResolvedValue({ items: CUSTOMERS, total: CUSTOMERS.length, page: 1, pageSize: 6 });
  series.preview.mockResolvedValue(SERIES_PREVIEW);
  series.create.mockResolvedValue({ series: { id: "s1" }, occurrences: SERIES_PREVIEW.occurrences });
  accounts.partners.list.mockResolvedValue(PARTNERS);
});

describe("BookingCreateSheet · lo que trae el hueco", () => {
  it("panel con la pista, el día y la hora del hueco, el precio y «Por teléfono» y «Sin cobrar» por defecto", async () => {
    renderSheet();
    const dialog = await screen.findByRole("dialog", { name: "Nueva reserva" });
    expect(dialog).toHaveAttribute("data-variant", "panel");
    await slotReady();
    expect(within(dialog).getByRole("combobox", { name: "Pista" })).toHaveValue("p1");
    expect(within(dialog).getByLabelText("Fecha")).toHaveValue("2026-11-02");
    expect(within(dialog).getByText("20,00 €")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: "Por teléfono" })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: "Sin cobrar" })).toBeChecked();
    // Sin método no hay importe que escribir
    expect(within(dialog).queryByLabelText("Importe cobrado")).not.toBeInTheDocument();
  });

  it("por teléfono con un cliente: la misma petición que hoy, y se cierra con «Reserva creada»", async () => {
    const { user, onClose } = renderSheet();
    await slotReady();
    await pickCustomer(user, "Hugo");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledTimes(1);
    expect(svc.bookings.create).toHaveBeenCalledWith({ ...CREATE_BASE, clubCustomerId: "cc1", matchMode: "ADMIN_MANUAL" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Reserva creada");
    // Al crear no hay «Deshacer»: se cancela desde la ficha
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it("«Notas» tiene el tope de 500 del back y su contador, también en una reserva suelta", async () => {
    const { user } = renderSheet();
    await slotReady();
    const notes = sheet().querySelector("textarea") as HTMLTextAreaElement;
    expect(notes).toHaveAttribute("maxlength", "500");
    expect(within(sheet()).getByText("0/500")).toBeInTheDocument();
    await user.type(notes, "Trae sus palas");
    expect(within(sheet()).getByText("14/500")).toBeInTheDocument();
    expect(notes).toHaveAccessibleDescription("14/500");
  });

  it("sin hora libre elegida, «Crear reserva» no manda nada y dice qué falta junto al campo", async () => {
    const { user } = renderSheet({ initial: { courtId: "p1", date: "2026-11-02" } });
    await waitFor(() => expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toBeInTheDocument());
    expect(create()).toBeEnabled();
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    const hour = within(sheet()).getByRole("combobox", { name: "Hora de inicio" });
    expect(hour).toHaveAccessibleDescription(expect.stringContaining("Elige una hora libre"));
    expect(hour).toHaveFocus();
  });

  it("abierta con nivel mínimo: como hoy", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Abierta" }));
    await user.type(within(sheet()).getByRole("spinbutton", { name: /Nivel mínimo/ }), "45");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({ ...CREATE_BASE, matchMode: "OPEN", openMatchMinLspa: 45 });
  });
});

describe("BookingCreateSheet · «Cobrada ahora»", () => {
  it("un toque en Efectivo: nace cobrada con el precio, y la caja y su cierre se recargan", async () => {
    const { user, invalidate } = renderSheet();
    await slotReady();
    await pickCustomer(user, "Hugo");
    await user.click(within(sheet()).getByRole("radio", { name: "Efectivo" }));
    expect(within(sheet()).getByLabelText("Importe cobrado")).toHaveValue("20,00");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({
      ...CREATE_BASE, clubCustomerId: "cc1", payNow: { method: "CASH", amountCents: 2000 }, matchMode: "ADMIN_MANUAL",
    });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["club-cash"] }));
    // Lo esperado del cierre de caja incluye este cobro
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
  });

  it("con tarjeta y otro importe: un toque más el importe", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Tarjeta" }));
    const amount = within(sheet()).getByLabelText("Importe cobrado");
    await user.clear(amount);
    await user.type(amount, "15");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({ ...CREATE_BASE, payNow: { method: "CARD", amountCents: 1500 }, matchMode: "ADMIN_MANUAL" });
  });

  it("Bizum con Cuentas: pregunta a qué móvil llegó (sin socios de baja) y lo manda", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(await within(sheet()).findByRole("radio", { name: "Bizum" }));
    const receiver = within(sheet()).getByRole("radiogroup", { name: "¿A qué móvil llegó?" });
    expect(within(receiver).queryByRole("radio", { name: "Antiguo" })).not.toBeInTheDocument();
    await user.click(within(receiver).getByRole("radio", { name: "Marta" }));
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({
      ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: "s1" }, matchMode: "ADMIN_MANUAL",
    });
  });

  it("Bizum con Cuentas al móvil del club: manda null", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(await within(sheet()).findByRole("radio", { name: "Bizum" }));
    await user.click(within(sheet()).getByRole("radio", { name: "Móvil del club" }));
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({
      ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: null }, matchMode: "ADMIN_MANUAL",
    });
  });

  it("Bizum con Cuentas sin elegir el móvil: no crea y lo pide", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(await within(sheet()).findByRole("radio", { name: "Bizum" }));
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    expect(within(sheet()).getByText("Elige a qué móvil llegó")).toBeInTheDocument();
  });

  it("Bizum sin Cuentas: no pregunta a qué móvil, como hoy", async () => {
    const { user } = renderSheet({ withAccounts: false });
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Bizum" }));
    expect(within(sheet()).queryByRole("radiogroup", { name: "¿A qué móvil llegó?" })).not.toBeInTheDocument();
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith({ ...CREATE_BASE, payNow: { method: "BIZUM", amountCents: 2000 }, matchMode: "ADMIN_MANUAL" });
  });

  it("un importe que no lo es: no crea y lo dice", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Efectivo" }));
    const amount = within(sheet()).getByLabelText("Importe cobrado");
    await user.clear(amount);
    await user.type(amount, "abc");
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    expect(amount).toHaveFocus();
    expect(amount).toHaveAccessibleDescription(expect.stringContaining("Escribe un importe válido"));
  });
});

describe("BookingCreateSheet · fija", () => {
  it("«Repetir cada semana» ve las fechas y las crea; sin «Cobrada ahora»", async () => {
    const { user, onClose } = renderSheet();
    await slotReady();
    await pickCustomer(user, "Hugo");
    await user.click(within(sheet()).getByRole("checkbox", { name: "Repetir cada semana" }));
    expect(within(sheet()).queryByRole("radiogroup", { name: "Cobrada ahora" })).not.toBeInTheDocument();
    await user.click(within(sheet()).getByRole("button", { name: "Ver fechas" }));
    const plan = {
      courtId: "p1", clubCustomerId: "cc1", startDate: "2026-11-02", endDate: "2027-06-30", startTime: "18:00", durationMinutes: 90,
    };
    expect(series.preview).toHaveBeenCalledWith("c1", plan);

    const review = await screen.findByRole("dialog", { name: "Reserva fija" });
    await user.click(within(review).getByRole("button", { name: "Crear 1 reserva" }));
    expect(series.create).toHaveBeenCalledWith("c1", plan);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(svc.bookings.create).not.toHaveBeenCalled();
  });
});

// ── Lo que probaba el alta anterior (borrada en R2b E0) ───────────────

/** Ayer a las 18:00 en Madrid: una hora ya jugada. */
const PAST = "2026-10-27T17:00:00.000Z";
const slotAt = (startsAt: string, startsAtLocal: string, durationMinutes = 90, priceCents = 2000) => ({
  courtId: "p1", courtName: "Pista 1", courtType: "DOUBLES", isIndoor: false, startsAt, endsAt: startsAt,
  startsAtLocal, durationMinutes, priceCents, basePriceCents: priceCents, priceBreakdown: { slot: priceCents, extras: [] },
});

describe("BookingCreateSheet · lo que manda y lo que no", () => {
  it("sin «Cobrada ahora» ni cliente, no manda ni payNow ni clubCustomerId", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledTimes(1);
    const payload = svc.bookings.create.mock.calls[0][0];
    expect(payload).not.toHaveProperty("payNow");
    expect(payload).not.toHaveProperty("clubCustomerId");
  });

  it("sin cobro no entra dinero: ni la caja ni su cierre se recargan", async () => {
    const { user, invalidate } = renderSheet();
    await slotReady();
    await user.click(create());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "list"] }));
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["club-cash"] });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["cash-closure"] });
  });

  it("«No avisar al jugador» viene desmarcada y, sin tocarla, no va en la petición; marcada, se manda", async () => {
    const { user } = renderSheet();
    await slotReady();
    const notices = within(sheet()).getByRole("checkbox", { name: "No avisar al jugador" });
    expect(notices).not.toBeChecked();
    await user.click(create());
    expect(svc.bookings.create.mock.calls[0][0]).not.toHaveProperty("skipPlayerNotices");

    // Otra alta, ahora marcada
    document.body.innerHTML = "";
    vi.clearAllMocks();
    svc.bookings.create.mockResolvedValue({ id: "b9" });
    const second = renderSheet();
    await slotReady();
    await second.user.click(within(sheet()).getByRole("checkbox", { name: "No avisar al jugador" }));
    await second.user.click(create());
    expect(svc.bookings.create.mock.calls[0][0]).toMatchObject({ skipPlayerNotices: true });
  });

  it("al elegir un cliente, los huecos se piden con su clubCustomerId (el precio de socio es el que guarda el back)", async () => {
    const { user } = renderSheet();
    await slotReady();
    // Sin cliente elegido, la consulta de siempre
    expect(svc.availability).toHaveBeenLastCalledWith({ clubId: "c1", date: "2026-11-02", duration: 90 });

    await pickCustomer(user, "Hugo");
    await waitFor(() =>
      expect(svc.availability).toHaveBeenLastCalledWith({ clubId: "c1", date: "2026-11-02", duration: 90, clubCustomerId: "cc1" }),
    );
  });

  it("la reserva es de un cliente del club: el selector no ofrece un nombre sin ficha, y «Cambiar» vuelve a buscar", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.type(customerBox(), "Hugo");
    await screen.findByRole("option", { name: /^Hugo/ });
    expect(screen.queryByRole("option", { name: /sin ficha/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /^Hugo/ }));

    await user.click(within(sheet()).getByRole("button", { name: "Cambiar Cliente" }));
    expect(customerBox()).toHaveValue("");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith(expect.not.objectContaining({ clubCustomerId: expect.anything() }));
  });

  it("cliente nuevo sin teléfono: avisa de que no podrá escribirle, pero lo da de alta con solo el nombre", async () => {
    customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 6 });
    customers.create.mockResolvedValue({ id: "cc8", name: "Pablo", phone: null });
    const { user } = renderSheet();
    await slotReady();
    await user.type(customerBox(), "Pablo");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Pablo"' }));
    expect(within(sheet()).getByText("Sin teléfono ni email no podrás escribirle desde el club.")).toBeInTheDocument();
    await user.click(within(sheet()).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(customers.create).toHaveBeenCalledWith("c1", { name: "Pablo" }));
    await user.click(await within(sheet()).findByRole("button", { name: "Crear reserva" }));
    expect(svc.bookings.create).toHaveBeenCalledWith(expect.objectContaining({ clubCustomerId: "cc8" }));
  });

  it("cliente nuevo: alta rápida con nombre y teléfono, y se asigna a la reserva", async () => {
    customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 6 });
    customers.create.mockResolvedValue({ id: "cc9", name: "Luis", phone: "611222333" });
    const { user } = renderSheet();
    await slotReady();
    await user.type(customerBox(), "Luis");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Luis"' }));
    await user.type(within(sheet()).getByLabelText(/Teléfono/), "611222333");
    await user.click(within(sheet()).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(customers.create).toHaveBeenCalledWith("c1", { name: "Luis", phone: "611222333" }));
    await user.click(await within(sheet()).findByRole("button", { name: "Crear reserva" }));
    expect(svc.bookings.create).toHaveBeenCalledWith(expect.objectContaining({ clubCustomerId: "cc9" }));
  });

  it("si el back lo rechaza, se ve su mensaje (p. ej. BOOKING_CONCURRENCY_CONFLICT) y la hoja sigue abierta", async () => {
    svc.bookings.create.mockRejectedValue(
      new ApiError("Había mucha actividad, inténtalo de nuevo", 409, "BOOKING_CONCURRENCY_CONFLICT"),
    );
    const { user, onClose } = renderSheet();
    await slotReady();
    await user.click(create());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Había mucha actividad, inténtalo de nuevo"));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BookingCreateSheet · el partido", () => {
  it("abierta: un nivel con decimales no se manda y se dice junto al campo; un entero sí", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Abierta" }));
    const min = within(sheet()).getByRole("spinbutton", { name: /Nivel mínimo/ });
    await user.type(min, "45.5");
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    expect(min).toHaveFocus();
    expect(min).toHaveAccessibleDescription(expect.stringContaining("número entero"));

    await user.clear(min);
    await user.type(min, "45");
    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith(expect.objectContaining({ matchMode: "OPEN", startsAt: SLOT, openMatchMinLspa: 45 }));
  });

  it("abierta: el mínimo no puede ser mayor que el máximo", async () => {
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Abierta" }));
    await user.type(within(sheet()).getByRole("spinbutton", { name: /Nivel mínimo/ }), "60");
    await user.type(within(sheet()).getByRole("spinbutton", { name: /Nivel máximo/ }), "45");
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    expect(within(sheet()).getByRole("spinbutton", { name: /Nivel mínimo/ })).toHaveAccessibleDescription(
      expect.stringContaining("mayor que el máximo"),
    );
  });

  async function addGuests(user: ReturnType<typeof userEvent.setup>, names: string[]) {
    // «Por teléfono» es el modo por defecto: los invitados son de «Con jugadores»
    await user.click(within(sheet()).getByRole("radio", { name: "Con jugadores" }));
    for (const name of names) {
      const input = within(sheet()).getByRole("textbox", { name: "Invitado por nombre" });
      await user.type(input, `${name}{Enter}`);
    }
  }

  it("el club no ocupa plaza (D14): en dobles caben 4 jugadores, y ni normas ni el club como jugador", async () => {
    const { user } = renderSheet();
    await slotReady();
    await addGuests(user, ["Ana", "Bea", "Carla", "Dani"]);

    expect(within(sheet()).getByText("Jugadores: 4/4")).toBeInTheDocument();
    expect(within(sheet()).queryByRole("textbox", { name: "Invitado por nombre" })).not.toBeInTheDocument();
    await user.click(create());

    expect(svc.bookings.create).toHaveBeenCalledWith(
      expect.objectContaining({
        matchMode: "PRIVATE_WITH_GUESTS",
        participants: ["Ana", "Bea", "Carla", "Dani"].map((guestName) => ({ guestName })),
      }),
    );
    expect(svc.bookings.create.mock.calls[0][0]).not.toHaveProperty("rulesVersion");
  });

  it("en una pista individual caben 2", async () => {
    admin.courts.list.mockResolvedValue([{ id: "p1", name: "Pista 1", active: true, type: "SINGLES" }]);
    const { user } = renderSheet();
    await slotReady();
    await addGuests(user, ["Ana", "Bea"]);

    expect(within(sheet()).getByText("Jugadores: 2/2")).toBeInTheDocument();
    expect(within(sheet()).queryByRole("textbox", { name: "Invitado por nombre" })).not.toBeInTheDocument();
  });

  it("una hora que ya ha empezado (fila 39): ni competitiva ni abierta, y se manda isCompetitive false", async () => {
    svc.availability.mockResolvedValue([slotAt(PAST, "18:00")]);
    const { user } = renderSheet({ initial: { courtId: "p1", date: "2026-10-27", startsAt: PAST } });
    await waitFor(() => expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toHaveValue(PAST));

    const competitive = within(sheet()).getByRole("checkbox", { name: /Partido competitivo/ });
    expect(competitive).toHaveAttribute("aria-disabled", "true");
    expect(competitive).not.toBeChecked();
    expect(within(sheet()).getByText(/su resultado no puntúa/)).toBeInTheDocument();
    expect(within(sheet()).getByRole("radio", { name: /Abierta/ })).toHaveAttribute("aria-disabled", "true");
    expect(within(sheet()).getByText("No se puede: el partido ya ha empezado")).toBeInTheDocument();

    await user.click(create());
    expect(svc.bookings.create).toHaveBeenCalledWith(
      expect.objectContaining({ startsAt: PAST, isCompetitive: false, matchMode: "ADMIN_MANUAL" }),
    );
  });

  it("competitiva para una hora futura sí se manda; si luego se elige una ya empezada, deja de serlo", async () => {
    svc.availability.mockResolvedValue([slotAt(PAST, "09:00"), slotAt(SLOT, "18:00")]);
    const { user } = renderSheet();
    await slotReady();
    const competitive = within(sheet()).getByRole("checkbox", { name: /Partido competitivo/ });
    await user.click(competitive);
    expect(competitive).toBeChecked();

    await user.selectOptions(within(sheet()).getByRole("combobox", { name: "Hora de inicio" }), PAST);
    expect(competitive).not.toBeChecked();
    expect(competitive).toHaveAttribute("aria-disabled", "true");
  });

  it("abierta y luego una hora ya empezada: lo dice y no deja crear", async () => {
    svc.availability.mockResolvedValue([slotAt(PAST, "09:00"), slotAt(SLOT, "18:00")]);
    const { user } = renderSheet();
    await slotReady();
    await user.click(within(sheet()).getByRole("radio", { name: "Abierta" }));

    await user.selectOptions(within(sheet()).getByRole("combobox", { name: "Hora de inicio" }), PAST);
    // Abierta se apaga al ser una hora jugada: el modo ya no se puede elegir y la petición no la lleva
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
    expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toHaveAccessibleDescription(
      expect.stringContaining("no se puede abrir a otros jugadores"),
    );
  });
});

describe("BookingCreateSheet · la hora y el día", () => {
  it("una hora que no es un hueco libre no se puede reservar", async () => {
    const { user } = renderSheet({ initial: { courtId: "p1", date: "2026-11-02", startsAt: "2026-11-02T08:00:00.000Z" } });
    await waitFor(() => expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toHaveValue(""));
    await user.click(create());
    expect(svc.bookings.create).not.toHaveBeenCalled();
  });

  it("si la hora del calendario no cabe con esa duración, lo dice; con una en que cabe, vuelve", async () => {
    svc.courtDurations.list.mockResolvedValue([
      { id: "d60", courtId: "p1", minutes: 60, isDefault: false },
      { id: "d90", courtId: "p1", minutes: 90, isDefault: true },
    ]);
    // A las 18:00 solo cabe un partido de 60 min
    svc.availability.mockImplementation(({ duration }: { duration: number }) =>
      Promise.resolve(duration === 60 ? [slotAt(SLOT, "18:00", 60, 1500)] : []),
    );
    const { user } = renderSheet();

    expect(await within(sheet()).findByText("A las 18:00 no hay hueco de 90 min en Pista 1.")).toBeInTheDocument();
    await user.selectOptions(within(sheet()).getByRole("combobox", { name: "Duración" }), "60");
    await slotReady();
    expect(within(sheet()).queryByText(/no hay hueco de/)).not.toBeInTheDocument();
  });

  it("si /availability falla, enseña el motivo y no «Sin huecos libres»", async () => {
    svc.availability.mockRejectedValue(new Error("Este club no tiene reservas habilitadas"));
    renderSheet({ initial: { courtId: "p1", date: "2026-11-02" } });
    expect(await within(sheet()).findByText("Este club no tiene reservas habilitadas")).toBeInTheDocument();
    expect(within(sheet()).queryByText(/Sin huecos libres/)).not.toBeInTheDocument();
  });

  it("un club en Canarias: sin día elegido abre en el día de hoy del club, no en el de Madrid", async () => {
    svc.availability.mockResolvedValue([]);
    // 23:30 en Canarias del 28; en Madrid ya es el 29
    vi.setSystemTime(new Date("2026-10-28T23:30:00.000Z"));
    try {
      renderSheet({ initial: {}, timeZone: "Atlantic/Canary" });
      await waitFor(() => expect(within(sheet()).getByLabelText("Fecha")).toHaveValue("2026-10-28"));
      await waitFor(() => expect(svc.availability).toHaveBeenCalledWith({ clubId: "c1", date: "2026-10-28", duration: 90 }));
    } finally {
      vi.setSystemTime(new Date(NOW));
    }
  });

  it("un club en Canarias: la hora que no cabe se dice en la hora del club", async () => {
    // 17:00 UTC son las 17:00 en Canarias (las 18:00 en Madrid)
    svc.availability.mockResolvedValue([]);
    renderSheet({ timeZone: "Atlantic/Canary" });
    expect(await within(sheet()).findByText("A las 17:00 no hay hueco de 90 min en Pista 1.")).toBeInTheDocument();
  });
});

describe("BookingCreateSheet · reserva fija (lo que probaba el alta de hoy)", () => {
  const occ = (date: string, status: SeriesOccurrence["status"], extra: Partial<SeriesOccurrence> = {}): SeriesOccurrence => ({
    date, startsAt: `${date}T17:00:00.000Z`, endsAt: `${date}T18:30:00.000Z`, status,
    courtId: "p1", courtName: "Pista 1", priceCents: 2000, reason: null, ...extra,
  });
  const NONE = { courtId: null, courtName: null, priceCents: null };
  const PREVIEW: SeriesPreview = {
    weekday: 1,
    occurrences: [
      occ("2026-11-02", "FREE"),
      occ("2026-11-09", "OTHER_COURT", { courtId: "p4", courtName: "Pista 4" }),
      occ("2026-11-16", "UNAVAILABLE", { ...NONE, reason: "CLUB_CLOSED" }),
    ],
    totals: { free: 1, otherCourt: 1, unavailable: 1, priceCents: 4000 },
  };
  const repeat = () => within(sheet()).getByRole("checkbox", { name: "Repetir cada semana" });
  const until = () => within(sheet()).getByLabelText("Hasta");
  const seeDates = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(within(sheet()).getByRole("button", { name: "Ver fechas" }));
  const review = () => screen.findByRole("dialog", { name: "Reserva fija" });

  /** El hueco elegido y Hugo como cliente: lo mínimo para poder repetir. */
  async function ready() {
    const view = renderSheet();
    await slotReady();
    await pickCustomer(view.user, "Hugo");
    return view;
  }

  beforeEach(() => {
    series.preview.mockResolvedValue(PREVIEW);
    series.create.mockResolvedValue({ series: { id: "s1" }, occurrences: PREVIEW.occurrences });
  });

  it("«Repetir cada semana» sale solo con cliente elegido y en «Por teléfono»", async () => {
    const { user } = renderSheet();
    await slotReady();
    expect(within(sheet()).queryByRole("checkbox", { name: "Repetir cada semana" })).not.toBeInTheDocument();
    await pickCustomer(user, "Hugo");
    expect(repeat()).toBeInTheDocument();
    await user.click(within(sheet()).getByRole("radio", { name: /Con jugadores/ }));
    expect(within(sheet()).queryByRole("checkbox", { name: "Repetir cada semana" })).not.toBeInTheDocument();
    await user.click(within(sheet()).getByRole("radio", { name: /Por teléfono/ }));
    expect(repeat()).toBeInTheDocument();
  });

  it("con él puesto: «Hasta» propone el 30 de junio, no hay «Cobrada ahora» ni avisos y el botón es «Ver fechas»", async () => {
    const { user } = await ready();
    expect(within(sheet()).getByRole("radiogroup", { name: "Cobrada ahora" })).toBeInTheDocument();
    await user.click(repeat());

    expect(until()).toHaveValue("2027-06-30");
    expect(until()).toHaveAttribute("max", "2027-11-01");
    expect(within(sheet()).getByText(/Se reserva los lunes a las 18:00/)).toBeInTheDocument();
    expect(within(sheet()).queryByRole("radiogroup", { name: "Cobrada ahora" })).not.toBeInTheDocument();
    expect(within(sheet()).queryByRole("checkbox", { name: /No avisar al jugador/ })).not.toBeInTheDocument();
    expect(within(sheet()).queryByRole("checkbox", { name: /Partido competitivo/ })).not.toBeInTheDocument();
    expect(within(sheet()).queryByRole("button", { name: "Crear reserva" })).not.toBeInTheDocument();
    expect(within(sheet()).getByRole("button", { name: "Ver fechas" })).toBeEnabled();

    // Al apagarlo, todo vuelve
    await user.click(repeat());
    expect(within(sheet()).getByRole("radiogroup", { name: "Cobrada ahora" })).toBeInTheDocument();
    expect(create()).toBeInTheDocument();
  });

  it("«Ver fechas» pide la vista previa con el plan y enseña cada fecha con su estado, el total y «Crear N reservas»", async () => {
    const { user } = await ready();
    await user.click(repeat());
    await seeDates(user);

    const dialog = await review();
    expect(series.preview).toHaveBeenCalledWith("c1", {
      courtId: "p1", clubCustomerId: "cc1", startDate: "2026-11-02", endDate: "2027-06-30", startTime: "18:00", durationMinutes: 90,
    });
    const dates = within(within(dialog).getByRole("list", { name: "Fechas" })).getAllByRole("listitem");
    expect(dates).toHaveLength(3);
    expect(dates[0]).toHaveTextContent("lun 2 nov");
    expect(dates[0]).toHaveTextContent("Libre · 20,00 €");
    expect(dates[1]).toHaveTextContent("lun 9 nov");
    expect(dates[1]).toHaveTextContent("En Pista 4 · 20,00 €");
    expect(dates[2]).toHaveTextContent("lun 16 nov");
    expect(dates[2]).toHaveTextContent("No se puede: el club cierra");
    expect(within(dialog).getByText("2 reservas · 40,00 €, 1 en otra pista, 1 fecha sin hueco")).toBeInTheDocument();
    expect(within(dialog).getByText("Hugo")).toBeInTheDocument();
    expect(within(dialog).getByText(/Lunes 18:00 · 90 min · Pista 1/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Crear 2 reservas" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Atrás" })).toBeInTheDocument();
    expect(series.create).not.toHaveBeenCalled();
    expect(svc.bookings.create).not.toHaveBeenCalled();
  });

  it("«Crear 2 reservas» las crea con las notas, avisa de cómo ha ido, refresca reservas y cierra", async () => {
    const { user, onClose, invalidate } = await ready();
    // El campo «Notas» no está asociado a su rótulo: se busca por su sitio
    await user.type(sheet().querySelector("textarea") as HTMLTextAreaElement, "  Cuenta abierta  ");
    await user.click(repeat());
    await seeDates(user);
    await user.click(within(await review()).getByRole("button", { name: "Crear 2 reservas" }));

    await waitFor(() =>
      expect(series.create).toHaveBeenCalledWith("c1", {
        courtId: "p1", clubCustomerId: "cc1", startDate: "2026-11-02", endDate: "2027-06-30", startTime: "18:00",
        durationMinutes: 90, notes: "Cuenta abierta",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Reserva fija creada: 2 reservas, 1 en otra pista, 1 fecha sin hueco"),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "list"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["booking-series", "c1"] });
    expect(onClose).toHaveBeenCalled();
    expect(svc.bookings.create).not.toHaveBeenCalled();
  });

  it("«Atrás» vuelve al formulario con lo que había puesto", async () => {
    const { user } = await ready();
    await user.click(repeat());
    fireEvent.change(until(), { target: { value: "2027-01-31" } });
    await seeDates(user);
    await user.click(within(await review()).getByRole("button", { name: "Atrás" }));

    expect(within(sheet()).getByRole("button", { name: "Ver fechas" })).toBeInTheDocument();
    expect(until()).toHaveValue("2027-01-31");
    expect(screen.queryByRole("list", { name: "Fechas" })).not.toBeInTheDocument();
  });

  it("una fecha «Hasta» a más de un año no deja ver las fechas y dice por qué", async () => {
    const { user } = await ready();
    await user.click(repeat());
    fireEvent.change(until(), { target: { value: "2027-12-01" } });
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("Una reserva fija dura como mucho un año: hasta el 1/11 como máximo.");
    await seeDates(user);

    fireEvent.change(until(), { target: { value: "2026-10-01" } });
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("La fecha de fin no puede ser anterior a la de inicio.");
    await seeDates(user);
    expect(series.preview).not.toHaveBeenCalled();
  });

  it("si el back rechaza el plan, enseña su motivo bajo el campo y no pasa al segundo paso", async () => {
    series.preview.mockRejectedValue(new ApiError("Esa pista no admite esa duración", 400, "BOOKING_SERIES_INVALID"));
    const { user } = await ready();
    await user.click(repeat());
    await seeDates(user);
    expect(await within(sheet()).findByRole("alert")).toHaveTextContent("Esa pista no admite esa duración");
    expect(screen.queryByRole("dialog", { name: "Reserva fija" })).not.toBeInTheDocument();
  });

  it("si ninguna fecha está libre, no se puede crear y lo explica", async () => {
    series.preview.mockResolvedValue({
      weekday: 1,
      occurrences: [occ("2026-11-02", "UNAVAILABLE", { ...NONE, reason: "TAKEN" })],
      totals: { free: 0, otherCourt: 0, unavailable: 1, priceCents: 0 },
    });
    const { user } = await ready();
    await user.click(repeat());
    await seeDates(user);
    const dialog = await review();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Ninguna de las fechas está libre");
    expect(within(dialog).getByText(/No se puede: todas las pistas ocupadas/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Crear 0 reservas" })).toBeDisabled();
  });

  it("si al crear ya se ocuparon todas, dice qué hacer y el panel sigue abierto", async () => {
    series.create.mockRejectedValue(new ApiError("Ninguna de las fechas está libre", 409, "BOOKING_SERIES_EMPTY"));
    const { user, onClose } = await ready();
    await user.click(repeat());
    await seeDates(user);
    const dialog = await review();
    await user.click(within(dialog).getByRole("button", { name: "Crear 2 reservas" }));
    expect(await within(dialog).findByText(/Prueba con otra hora, otra pista o más semanas\./)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Atrás" })).toBeEnabled();
  });

  it("una hora que ya ha empezado no se puede repetir", async () => {
    svc.availability.mockResolvedValue([slotAt(PAST, "18:00")]);
    const { user } = renderSheet({ initial: { courtId: "p1", date: "2026-10-27", startsAt: PAST } });
    await waitFor(() => expect(within(sheet()).getByRole("combobox", { name: "Hora de inicio" })).toHaveValue(PAST));
    await pickCustomer(user, "Hugo");
    await waitFor(() => expect(repeat()).toBeDisabled());
    expect(within(sheet()).getByText("Esa hora ya ha empezado: no se puede repetir.")).toBeInTheDocument();
  });
});
