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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";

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

function renderSheet({ initial = FROM_SLOT, withAccounts = true }: { initial?: BookingCreateInitial; withAccounts?: boolean } = {}) {
  const club = { id: "c1", name: "Club Centro", timezone: "Europe/Madrid", accountsEnabled: withAccounts, treasuryEnabled: false };
  admin.clubs.findOne.mockResolvedValue(club);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["my-club", "c1"], club);
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <BookingCreateSheet clubId="c1" timeZone="Europe/Madrid" initial={initial} onClose={onClose} />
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

async function pickCustomer(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(within(sheet()).getByLabelText("Buscar cliente"), name);
  await user.click(await within(sheet()).findByRole("button", { name: new RegExp(name) }));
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
  it("un toque en Efectivo: nace cobrada con el precio, y la caja se recarga", async () => {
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
