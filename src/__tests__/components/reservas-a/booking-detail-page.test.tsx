/**
 * La ficha de una reserva en el diseño nuevo (R2a E3, puntos 1 y 5):
 * - migas y no pestañas: «Reservas» o, si se llega del calendario con
 *   `?volver=`, «Calendario · jue 3 dic» con la vuelta tal cual (solo rutas
 *   del calendario);
 * - cabecera con el titular, la pista y la hora, y los chips de cobro, fija y
 *   estado; «Cambiar hora o pista» como principal y «Cancelar reserva» en «⋯»;
 * - la sección «Cobro»: cobrar a un toque refresca la reserva, las listas y la
 *   caja, y avisa con «Deshacer»;
 * - el resto, tal cual (lo vendido, participantes, resultado, cancelación);
 * - el entrenador, en solo lectura y sin dinero: ni «Cobro» ni lo vendido, y
 *   ninguna petición que el back le niegue (403), tampoco mientras aún no se
 *   saben sus roles (`can` lo concede todo hasta entonces).
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid.
 */
import { Suspense } from "react";
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), undo: vi.fn() } }));
const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/bookings/b1",
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[], known: true }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
// Como el de verdad: el rol sale del token tras el primer pintado de CADA componente (`useRole`), así que en
// ese primer pintado no se sabe nada y `can` lo concede todo; tampoco mientras /auth/me no ha llegado (`state.known`)
vi.mock("@/lib/use-club-access", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useClubAccess: () => {
      const [read, setRead] = useState(false);
      useEffect(() => {
        setRead(true);
      }, []);
      const known = read && state.known;
      return {
        roles: known ? state.roles : null,
        can: (area: ClubArea, level: "read" | "write" = "read") =>
          known ? canAccess(state.roles as ClubStaffRole[], area, level) : true,
        known,
      };
    },
  };
});
const admin = vi.hoisted(() => ({ clubs: { findOne: vi.fn() } }));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));
const bookings = vi.hoisted(() => ({ bookings: { detail: vi.fn(), markPaid: vi.fn() } }));
vi.mock("@/lib/services/bookings", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/bookings")>()),
  bookingsService: bookings,
}));
const parts = vi.hoisted(() => ({ view: vi.fn() }));
vi.mock("@/lib/services/booking-parts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/booking-parts")>()),
  bookingPartsService: parts,
}));
const accounts = vi.hoisted(() => ({ partners: { list: vi.fn() } }));
vi.mock("@/lib/services/accounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/accounts")>()),
  accountsService: accounts,
}));
const vouchers = vi.hoisted(() => ({ booking: { usable: vi.fn(), use: vi.fn(), remove: vi.fn() } }));
vi.mock("@/lib/services/club-vouchers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-vouchers")>()),
  clubVouchersService: vouchers,
}));
// Las piezas que la ficha reutiliza tal cual tienen sus propios tests: aquí, que se montan
vi.mock("@/components/admin/sale/booking-sales", () => ({
  BookingSales: ({ bookingId }: { bookingId: string }) => <div data-testid="shop-sales">{bookingId}</div>,
}));
vi.mock("@/components/admin/booking-result-panel", () => ({ BookingResultPanel: () => <div data-testid="result-panel" /> }));
vi.mock("@/components/admin/booking-series-notice", () => ({
  BookingSeriesNotice: ({ seriesId }: { seriesId: string }) => <div data-testid="series-notice">{seriesId}</div>,
}));
vi.mock("@/components/admin/reschedule-booking-dialog", () => ({
  RescheduleBookingDialog: () => <div role="dialog" aria-label="Cambiar hora o pista" />,
}));
vi.mock("@/components/admin/cancel-booking-dialog", () => ({
  CancelBookingDialog: () => <div role="dialog" aria-label="Cancelar reserva" />,
}));

import BookingDetailAPage from "@/app/(a)/mi-club/reservas/bookings/[id]/page";
import { toast } from "@/lib/toast";

const BOOKING = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", courtId: "p1", creatorUserId: "staff",
  matchMode: "ADMIN_MANUAL", status: "CONFIRMED", isCompetitive: false,
  startsAt: "2026-11-02T17:00:00.000Z", endsAt: "2026-11-02T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] }, paymentMethod: "PENDING", paidAt: null, paidAmountCents: null,
  partsSummary: null, bizumPartnerName: null, recurringGroupId: null,
  openMatchSlotsRemaining: null, openMatchMinLspa: null, openMatchMaxLspa: null,
  notes: null, rulesAcceptedAt: null, rulesVersion: null, reminder24hSentAt: null, reminder2hSentAt: null,
  cancelledAt: null, cancellationReason: null,
  createdAt: "2026-10-28T08:00:00.000Z", updatedAt: "2026-10-28T08:00:00.000Z",
  court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  clubCustomerId: "cc1", clubCustomer: { id: "cc1", name: "Carlos Fernández", phone: "612345678" },
  participants: [
    { id: "x1", userId: "u1", guestName: null, isCreator: true, status: "ACCEPTED", user: { id: "u1", name: "Óscar Ruiz", email: null } },
    { id: "x2", userId: null, guestName: "Juan", isCreator: false, status: "AUTO_ACCEPTED" },
  ],
};

async function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const user = userEvent.setup();
  // `use(params)` suspende hasta que se resuelve la promesa: dentro de act
  await act(async () => {
    render(
      <QueryClientProvider client={qc}>
        <Suspense fallback={null}>
          <BookingDetailAPage params={Promise.resolve({ id: "b1" })} />
        </Suspense>
      </QueryClientProvider>,
    );
  });
  await screen.findByRole("heading", { level: 1, name: "Carlos Fernández" });
  return { user, invalidate, qc };
}

beforeAll(() => {
  // Solo el reloj: los temporizadores siguen siendo los de verdad (findBy, React Query)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  nav.search = "";
  state.roles = ["OWNER"];
  state.known = true;
  admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: "Europe/Madrid", accountsEnabled: false, treasuryEnabled: false });
  bookings.bookings.detail.mockResolvedValue(BOOKING);
  bookings.bookings.markPaid.mockResolvedValue({ id: "b1" });
  vouchers.booking.usable.mockResolvedValue([]);
  accounts.partners.list.mockResolvedValue([{ id: "s1", name: "Marta", active: true }]);
  parts.view.mockResolvedValue({
    bookingId: "b1", priceCents: 2000, courtType: "DOUBLES", defaultCount: 4, status: "CONFIRMED",
    startsAt: "2026-11-02T17:00:00.000Z", parts: [], totals: { pendingCents: 2000, debtCents: 0 }, priceOptions: [],
    member: { discountPercent: 0, offered: false },
  });
});

describe("Ficha de la reserva (A)", () => {
  it("la cabecera: el titular, la pista, el día y la hora, y el chip de cobro; sin pestañas", async () => {
    await renderPage();
    const header = document.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(within(header).getByText("Pista 1 · lun 2 nov, 18:00–19:30 · 90 min")).toBeInTheDocument();
    expect(within(header).getByText("Sin cobrar · 20,00 €")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Secciones/ })).not.toBeInTheDocument();
  });

  it("sin «?volver», las migas llevan a la lista de reservas", async () => {
    await renderPage();
    const crumbs = screen.getByRole("navigation", { name: "Migas" });
    expect(within(crumbs).getByRole("link", { name: "Reservas" })).toHaveAttribute("href", "/mi-club/reservas/bookings");
  });

  it("del calendario con «?volver», «‹ Calendario · jue 3 dic» vuelve al día y la franja de donde se vino", async () => {
    const volver = "/mi-club/reservas/calendario?fecha=2026-12-03&franja=tarde";
    nav.search = `volver=${encodeURIComponent(volver)}`;
    await renderPage();
    const crumbs = screen.getByRole("navigation", { name: "Migas" });
    expect(within(crumbs).getByRole("link", { name: "Calendario · jue 3 dic" })).toHaveAttribute("href", volver);
    expect(screen.getByRole("link", { name: "Volver a Calendario · jue 3 dic" })).toHaveAttribute("href", volver);
  });

  it("una vuelta que no es del calendario no se sigue: lleva a la lista", async () => {
    nav.search = `volver=${encodeURIComponent("https://otro.example/mi-club/reservas/calendario")}`;
    await renderPage();
    const crumbs = screen.getByRole("navigation", { name: "Migas" });
    expect(within(crumbs).getByRole("link", { name: "Reservas" })).toHaveAttribute("href", "/mi-club/reservas/bookings");
  });

  it("una reserva normal: ni marca «Fija» ni aviso de reserva fija", async () => {
    await renderPage();
    const header = document.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(within(header).queryByText("Fija")).not.toBeInTheDocument();
    expect(screen.queryByTestId("series-notice")).not.toBeInTheDocument();
  });

  it("«Cambiar hora o pista» es la principal y «Cancelar reserva» va en «⋯»", async () => {
    const { user } = await renderPage();
    await user.click(screen.getAllByRole("button", { name: "Cambiar hora o pista" })[0]);
    expect(await screen.findByRole("dialog", { name: "Cambiar hora o pista" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar reserva" }));
    expect(await screen.findByRole("dialog", { name: "Cancelar reserva" })).toBeInTheDocument();
  });

  it("una fija, pasada y sin cobrar: chips «Fija» y del estado, sin mover ni cancelar", async () => {
    bookings.bookings.detail.mockResolvedValue({
      ...BOOKING, status: "COMPLETED", recurringGroupId: "s1",
      startsAt: "2026-10-27T17:00:00.000Z", endsAt: "2026-10-27T18:30:00.000Z",
    });
    await renderPage();
    const header = document.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(within(header).getByText("Fija")).toBeInTheDocument();
    expect(within(header).getByText("Completada")).toBeInTheDocument();
    expect(screen.getByTestId("series-notice")).toHaveTextContent("s1");
    expect(screen.getByTestId("result-panel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar hora o pista" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
  });

  it("cobrar a un toque refresca la reserva, las listas, la caja y el cierre de caja, y avisa con «Deshacer»", async () => {
    const { user, invalidate } = await renderPage();
    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    // Sin Cuentas, con el importe (la forma de hoy de la ficha), y solo si sigue sin cobrar (guarda de E1b)
    await waitFor(() =>
      expect(bookings.bookings.markPaid).toHaveBeenCalledWith("b1", { method: "CASH", amountCents: 2000, expected: { method: "PENDING", amountCents: 2000 } }),
    );
    await waitFor(() => expect(toast.undo).toHaveBeenCalledTimes(1));
    expect(vi.mocked(toast.undo).mock.calls[0][0].message).toBe("Cobrado: 20,00 € en efectivo · Reserva de Carlos Fernández");
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(expect.arrayContaining([["bookings", "detail", "b1"], ["bookings", "list"], ["club-cash"], ["cash-closure"]]));
  });

  it("el resto, tal cual: lo vendido en ella, los participantes (con «Sin app») y los datos", async () => {
    await renderPage();
    expect(screen.getByTestId("shop-sales")).toHaveTextContent("b1");
    const people = screen.getByRole("list", { name: "Participantes" });
    expect(within(people).getAllByRole("listitem")).toHaveLength(2);
    expect(within(people).getByText("Hizo la reserva")).toBeInTheDocument();
    expect(within(people).getByText("Sin app")).toBeInTheDocument();
    expect(screen.getByText("AMT-XP9W")).toBeInTheDocument();
  });

  it("una recarga que falla con la reserva ya pintada no tapa la ficha con «no encontrada»", async () => {
    const { qc } = await renderPage();
    bookings.bookings.detail.mockRejectedValue(new Error("Sin conexión"));
    await qc.refetchQueries({ queryKey: ["bookings", "detail", "b1"] });
    await waitFor(() => expect(bookings.bookings.detail).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { level: 1, name: "Carlos Fernández" })).toBeInTheDocument();
    expect(screen.queryByText("Reserva no encontrada o sin permisos.")).not.toBeInTheDocument();
  });

  it("si la reserva no llega nunca, sí: «Reserva no encontrada o sin permisos»", async () => {
    bookings.bookings.detail.mockRejectedValue(new Error("No encontrada"));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={qc}>
          <Suspense fallback={null}>
            <BookingDetailAPage params={Promise.resolve({ id: "b1" })} />
          </Suspense>
        </QueryClientProvider>,
      );
    });
    expect(await screen.findByText("Reserva no encontrada o sin permisos.")).toBeInTheDocument();
  });

  it("el entrenador la ve en solo lectura: ni mover, ni cancelar, ni cobrar", async () => {
    state.roles = ["COACH"];
    await renderPage();
    expect(screen.queryByRole("button", { name: "Cambiar hora o pista" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText("Sin cobrar · 20,00 €", { selector: "p" })).toBeInTheDocument();
  });
});

describe("Ficha de la reserva (A): lo que se pide según quién mira (con Cuentas)", () => {
  beforeEach(() => {
    admin.clubs.findOne.mockResolvedValue({ id: "c1", timezone: "Europe/Madrid", accountsEnabled: true, treasuryEnabled: false });
  });
  const settle = () => new Promise((r) => setTimeout(r, 50));

  it("el entrenador, con Cuentas: solo cómo está el cobro; no se pide el reparto, los socios del Bizum ni los bonos (el back da 403 a cada uno)", async () => {
    state.roles = ["COACH"];
    await renderPage();
    await settle();
    expect(screen.getByText("Sin cobrar · 20,00 €", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(parts.view).not.toHaveBeenCalled();
    expect(accounts.partners.list).not.toHaveBeenCalled();
    expect(vouchers.booking.usable).not.toHaveBeenCalled();
  });

  it("recepción, con Cuentas, sí los pide (cobra la reserva)", async () => {
    state.roles = ["RECEPTION"];
    await renderPage();
    await waitFor(() => expect(parts.view).toHaveBeenCalledWith("c1", "b1"));
    await waitFor(() => expect(accounts.partners.list).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(vouchers.booking.usable).toHaveBeenCalledWith("c1", "b1"));
    expect(screen.getByRole("heading", { name: "Cobro" })).toBeInTheDocument();
  });

  it("mientras no se saben los roles (`can` lo concede todo): solo cómo está el cobro y nada que pedir; con los roles, ya según el rol", async () => {
    state.known = false;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    // La misma promesa de `params`: otra la volvería a suspender
    const params = Promise.resolve({ id: "b1" });
    // Un elemento nuevo en cada llamada: el mismo no volvería a pintar la ficha
    const tree = () => (
      <QueryClientProvider client={qc}>
        <Suspense fallback={null}>
          <BookingDetailAPage params={params} />
        </Suspense>
      </QueryClientProvider>
    );
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(tree());
    });
    expect(await screen.findByText("Sin cobrar · 20,00 €", { selector: "p" })).toBeInTheDocument();
    await settle();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(parts.view).not.toHaveBeenCalled();
    expect(accounts.partners.list).not.toHaveBeenCalled();
    expect(vouchers.booking.usable).not.toHaveBeenCalled();

    // Llegan los roles de recepción: la hoja de cobro aparece y pide lo suyo
    state.known = true;
    state.roles = ["RECEPTION"];
    await act(async () => {
      view.rerender(tree());
    });
    await waitFor(() => expect(accounts.partners.list).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(parts.view).toHaveBeenCalledWith("c1", "b1"));
    expect(screen.queryByText("Sin cobrar · 20,00 €", { selector: "p" })).not.toBeInTheDocument();
  });
});

describe("Ficha de la reserva (A): precio, roles y zona del club", () => {
  const CANARY = { id: "c1", timezone: "Atlantic/Canary", accountsEnabled: false, treasuryEnabled: false };

  it("el precio con coma, y lo que incluye (la luz), como el resto del panel", async () => {
    bookings.bookings.detail.mockResolvedValue({
      ...BOOKING,
      priceCents: 3000,
      priceBreakdown: { slot: 2600, extras: [{ id: "luz", name: "Luz", cents: 400 }] },
    });
    await renderPage();
    const price = screen.getByText("Precio", { selector: "dt" }).parentElement as HTMLElement;
    expect(within(price).getByText("30,00 €")).toBeInTheDocument();
    expect(screen.getByText("Incluye: Luz (4,00 €)")).toBeInTheDocument();
  });

  it("Recepción (escribe las reservas y la caja): cambiar hora, cancelar y cobrar", async () => {
    state.roles = ["RECEPTION"];
    bookings.bookings.detail.mockResolvedValue({
      ...BOOKING, startsAt: "2099-01-01T17:00:00.000Z", endsAt: "2099-01-01T18:30:00.000Z",
    });
    const { user } = await renderPage();
    expect(screen.getAllByRole("button", { name: "Cambiar hora o pista" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("radio", { name: "Efectivo" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Más acciones" })[0]);
    expect(await screen.findByRole("menuitem", { name: "Cancelar reserva" })).toBeInTheDocument();
  });

  it("el día, las horas y las fechas de la reserva van en la hora del club (Canarias), no en la del navegador (Madrid)", async () => {
    admin.clubs.findOne.mockResolvedValue(CANARY);
    await renderPage();
    const header = document.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(within(header).getByText("Pista 1 · lun 2 nov, 17:00–18:30 · 90 min")).toBeInTheDocument();
    // Creada y actualizada: las 08:00 UTC son las 08:00 en Canarias (las 09:00 en Madrid)
    expect(screen.getAllByText("mié 28 oct, 08:00")).toHaveLength(2);
  });

  it("sin saber aún la zona del club no se pinta ninguna fecha ni hora", async () => {
    admin.clubs.findOne.mockReturnValue(new Promise(() => {}));
    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Suspense fallback={null}>
            <BookingDetailAPage params={Promise.resolve({ id: "b1" })} />
          </Suspense>
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(bookings.bookings.detail).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { level: 1, name: "Carlos Fernández" })).not.toBeInTheDocument();
    expect(screen.queryByText(/18:30|19:30/)).not.toBeInTheDocument();
  });
});
