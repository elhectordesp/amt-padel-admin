/**
 * «Cancelar reserva» (CancelBookingDialog), el diálogo que comparten la ficha y
 * la lista de A. Antes se probaba a través de la ficha y la lista de hoy
 * (UX-08, devolución al cancelar y cobro de otro día); ahora, el diálogo solo.
 *
 * Hoy es el 28/10/2026 a las 11:00 de Madrid; el navegador, en Canarias.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import type { Booking } from "@/types/bookings";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[], me: { id: "club-admin", name: "Gestor" } as { id: string; name: string } | undefined }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: state.me }) }));
const svc = vi.hoisted(() => ({ bookings: { cancel: vi.fn() } }));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import { CancelBookingDialog } from "@/components/admin/cancel-booking-dialog";

const BOOKING = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", courtId: "p1", creatorUserId: "club-admin",
  matchMode: "PRIVATE_AMT", status: "CONFIRMED", isCompetitive: false,
  startsAt: "2026-11-02T17:00:00.000Z", endsAt: "2026-11-02T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] }, paymentMethod: "PENDING", paidAt: null,
  court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  participants: [
    { id: "x0", userId: "club-admin", guestName: null, isCreator: true, status: "AUTO_ACCEPTED", user: { id: "club-admin", name: "Gestor" } },
    { id: "x1", userId: "u1", guestName: null, isCreator: false, status: "ACCEPTED", user: { id: "u1", name: "Óscar" } },
    { id: "x2", userId: "u2", guestName: null, isCreator: false, status: "INVITED", user: { id: "u2", name: "Pepe" } },
    { id: "x3", userId: "u3", guestName: null, isCreator: false, status: "DECLINED", user: { id: "u3", name: "Rosa" } },
    { id: "x4", userId: null, guestName: "Juan", isCreator: false, status: "AUTO_ACCEPTED" },
  ],
} as unknown as Booking;

// Hoy es el 28/10/2026 a las 11:00 de Madrid
const PAID_EARLIER = {
  ...BOOKING, paymentMethod: "CASH_AT_VENUE", paidAt: "2026-10-27T10:00:00.000Z", paidAmountCents: 1800, priceCents: 2000,
} as Booking;
const PAID_TODAY = { ...PAID_EARLIER, paidAt: "2026-10-28T08:00:00.000Z" } as Booking;
const LOCKED = "Se cobró otro día: devolverlo es del propietario o el gestor. Puedes cancelarla sin devolver.";

const browserTz = process.env.TZ;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T10:00:00.000Z"));
  process.env.TZ = "Atlantic/Canary";
});
afterAll(() => {
  process.env.TZ = browserTz;
  vi.useRealTimers();
});

let client: QueryClient;
const onClose = vi.fn();

function open(booking: Booking = BOOKING) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CancelBookingDialog booking={booking} timeZone="Europe/Madrid" onClose={onClose} />
    </QueryClientProvider>,
  );
  return screen.getByRole("alertdialog", { name: "¿Cancelar esta reserva?" });
}
const confirm = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Sí, cancelar reserva" }));

beforeEach(() => {
  vi.clearAllMocks();
  state.roles = ["OWNER"];
  state.me = { id: "club-admin", name: "Gestor" };
  svc.bookings.cancel.mockResolvedValue({});
});

describe("Cancelar una reserva: diálogo centrado (UX-08)", () => {
  it("abre con el foco en la opción segura, el aviso, qué reserva es (hora del club) y el motivo", () => {
    const dialog = open();
    expect(within(dialog).getByRole("button", { name: "No, volver" })).toHaveFocus();
    expect(within(dialog).getByText("Se avisará por push y email a 2 jugadores.")).toBeInTheDocument();
    expect(within(dialog).getByText("Pista 1 · lun, 2 nov · 18:00 - 19:30")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Motivo (opcional, visible al jugador)")).toBeInTheDocument();
  });

  it("dice a cuántos jugadores avisa: los que siguen con cuenta, sin el club", () => {
    expect(within(open()).getByText("Se avisará por push y email a 2 jugadores.")).toBeInTheDocument();
  });

  it("con uno solo, «1 jugador»; con ninguno, que no hay a quién avisar", () => {
    const one = { ...BOOKING, participants: (BOOKING.participants ?? []).filter((p) => p.id !== "x2") } as Booking;
    expect(within(open(one)).getByText("Se avisará por push y email a 1 jugador.")).toBeInTheDocument();
  });

  it("sin nadie con cuenta a quien avisar, lo dice", () => {
    const none = { ...BOOKING, participants: (BOOKING.participants ?? []).filter((p) => ["x0", "x3", "x4"].includes(p.id)) } as Booking;
    expect(within(open(none)).getByText("No hay jugadores con cuenta a los que avisar.")).toBeInTheDocument();
  });

  it("sin saber aún quién cancela, no da número (contaría al propio club)", () => {
    state.me = undefined;
    const dialog = open();
    expect(within(dialog).getByText("Se avisará por push y email a los jugadores con cuenta.")).toBeInTheDocument();
    expect(screen.queryByText(/a 3 jugadores/)).not.toBeInTheDocument();
  });

  it("Escape lo cierra sin cancelar", () => {
    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(svc.bookings.cancel).not.toHaveBeenCalled();
  });

  it("«No, volver» cierra sin cancelar", () => {
    const dialog = open();
    fireEvent.click(within(dialog).getByRole("button", { name: "No, volver" }));
    expect(onClose).toHaveBeenCalled();
    expect(svc.bookings.cancel).not.toHaveBeenCalled();
  });

  it("«Sí, cancelar reserva» manda el motivo, avisa, refresca la ficha y las listas y cierra", async () => {
    const dialog = open();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    fireEvent.change(within(dialog).getByPlaceholderText(/Motivo/), { target: { value: "Pista en obras" } });
    confirm(dialog);

    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", "Pista en obras"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Reserva cancelada — jugadores notificados");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "detail", "b1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "list"] });
  });

  it("sin motivo, no manda ninguno", async () => {
    confirm(open());
    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", undefined));
  });

  it("si el back la rechaza, enseña su mensaje y el diálogo sigue abierto", async () => {
    svc.bookings.cancel.mockRejectedValue({ response: { data: { message: "La reserva ya estaba cancelada" } } });
    const dialog = open();
    confirm(dialog);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La reserva ya estaba cancelada"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "¿Cancelar esta reserva?" })).toBeInTheDocument();
  });
});

describe("Reserva cobrada: devolución al cancelar", () => {
  it("pide el importe a devolver (opcional) y dice lo cobrado, no el precio", () => {
    const dialog = open(PAID_TODAY);
    expect(within(dialog).getByLabelText("Importe a devolver")).toHaveValue("");
    expect(within(dialog).getByText(/Cobrado: 18,00 €/)).toBeInTheDocument();
  });

  it("«Devolver lo cobrado» rellena el campo con lo cobrado y lo devuelto sale entero", async () => {
    const dialog = open(PAID_TODAY);
    fireEvent.click(within(dialog).getByRole("button", { name: "Devolver lo cobrado (18,00 €)" }));
    expect(within(dialog).getByLabelText("Importe a devolver")).toHaveValue("18,00");
    confirm(dialog);
    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", undefined, 1800));
  });

  it("lo devuelto va en céntimos junto al motivo", async () => {
    const dialog = open(PAID_TODAY);
    fireEvent.change(within(dialog).getByPlaceholderText(/Motivo/), { target: { value: "Lluvia" } });
    fireEvent.change(within(dialog).getByLabelText("Importe a devolver"), { target: { value: "12,50" } });
    confirm(dialog);
    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", "Lluvia", 1250));
  });

  it("sin escribir nada, cancela sin devolución (como siempre)", async () => {
    confirm(open(PAID_TODAY));
    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", undefined));
  });

  it("más de lo cobrado: avisa y no cancela", () => {
    const dialog = open(PAID_TODAY);
    fireEvent.change(within(dialog).getByLabelText("Importe a devolver"), { target: { value: "18,01" } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No puedes devolver más de lo cobrado (18,00 €)");
    confirm(dialog);
    expect(svc.bookings.cancel).not.toHaveBeenCalled();
  });

  it("un importe que no es un importe: avisa y no cancela", () => {
    const dialog = open(PAID_TODAY);
    fireEvent.change(within(dialog).getByLabelText("Importe a devolver"), { target: { value: "doce" } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Escribe un importe válido");
    confirm(dialog);
    expect(svc.bookings.cancel).not.toHaveBeenCalled();
  });

  it.each([
    ["sin cobrar", BOOKING],
    ["pagada con una sesión de bono (no hay dinero que devolver)", { ...PAID_TODAY, paymentMethod: "VOUCHER", paidAmountCents: 0 } as Booking],
  ])("%s: no pide devolución", (_label, booking) => {
    const dialog = open(booking);
    expect(within(dialog).queryByLabelText("Importe a devolver")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Devolver lo cobrado/ })).not.toBeInTheDocument();
  });

  it("cobrada por partes no ofrece devolver la reserva entera: avisa de que se devuelve parte a parte", () => {
    const parted = {
      ...BOOKING, paymentMethod: "MIXED", paidAt: "2026-11-02T18:00:00.000Z", paidAmountCents: 1500,
      partsSummary: { count: 4, paid: 3, pending: 0, debt: 1, invited: 0 },
    } as unknown as Booking;
    const dialog = open(parted);
    expect(within(dialog).queryByLabelText("Importe a devolver")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/se cobró por partes/)).toBeInTheDocument();
  });
});

describe("Cancelar con devolución: un cobro de otro día es del propietario o el gestor", () => {
  it("cobrada de otro día, Recepción: no ofrece devolver y dice de quién es", () => {
    state.roles = ["RECEPTION"];
    const dialog = open(PAID_EARLIER);
    expect(within(dialog).getByText(LOCKED)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Importe a devolver")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Devolver lo cobrado/ })).not.toBeInTheDocument();
  });

  it("cobrada sin fecha de cobro, Recepción: sin fecha no hay cobro que devolver, así que no se ofrece", () => {
    state.roles = ["RECEPTION"];
    const dialog = open({ ...PAID_EARLIER, paidAt: null } as Booking);
    expect(within(dialog).queryByLabelText("Importe a devolver")).not.toBeInTheDocument();
  });

  it("cobrada de otro día, Recepción: cancela sin devolver", async () => {
    state.roles = ["RECEPTION"];
    confirm(open(PAID_EARLIER));
    await waitFor(() => expect(svc.bookings.cancel).toHaveBeenCalledWith("b1", undefined));
  });

  it.each([["MANAGER"], ["OWNER"]])("cobrada de otro día, %s: puede devolver y no hay línea", (role) => {
    state.roles = [role];
    const dialog = open(PAID_EARLIER);
    expect(within(dialog).getByLabelText("Importe a devolver")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Devolver lo cobrado (18,00 €)" })).toBeInTheDocument();
    expect(within(dialog).queryByText(LOCKED)).not.toBeInTheDocument();
  });

  it("cobrada hoy, Recepción: puede devolver y no hay línea", () => {
    state.roles = ["RECEPTION"];
    const dialog = open(PAID_TODAY);
    expect(within(dialog).getByLabelText("Importe a devolver")).toBeInTheDocument();
    expect(within(dialog).queryByText(LOCKED)).not.toBeInTheDocument();
  });

  it("sin cobrar, Recepción: ni devolver ni línea", () => {
    state.roles = ["RECEPTION"];
    const dialog = open(BOOKING);
    expect(within(dialog).queryByLabelText("Importe a devolver")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(LOCKED)).not.toBeInTheDocument();
  });
});
