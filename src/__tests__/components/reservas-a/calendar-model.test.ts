/**
 * Lo puro del calendario de A: la URL (R2a, punto 14: día, franja y vista
 * (Día · Semana) viajan en la URL, y la ficha vuelve a la vista de la que vino)
 * y lo que pinta cada bloque (el cobro, los jugadores y de dónde viene).
 */
import { describe, it, expect } from "vitest";
import {
  blockOrigin, blockPayment, blockPlayers, bookingTitle, calendarBackHref, calendarHref, dayFromParam, daySubtitle, viewFromParam,
} from "@/components/admin/reservas-a/calendar-model";
import type { Booking } from "@/types/bookings";

describe("viewFromParam", () => {
  it("«semana» es la semana; sin parámetro o con otro valor, el día", () => {
    expect(viewFromParam("semana")).toBe("week");
    expect(viewFromParam(null)).toBe("day");
    expect(viewFromParam("dia")).toBe("day");
    expect(viewFromParam("")).toBe("day");
  });
});

describe("calendarHref", () => {
  it("hoy, todo el día y en día: la ruta sola", () => {
    expect(calendarHref("todo", null)).toBe("/mi-club/reservas/calendario");
    expect(calendarHref("todo", null, "day")).toBe("/mi-club/reservas/calendario");
  });

  it("la semana añade `vista=semana`, sola o con el día y la franja", () => {
    expect(calendarHref("todo", null, "week")).toBe("/mi-club/reservas/calendario?vista=semana");
    expect(calendarHref("tarde", "2026-11-02", "week")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde&vista=semana");
  });

  it("el día y la franja, como hasta ahora", () => {
    expect(calendarHref("manana", "2026-11-02")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=manana");
  });
});

describe("calendarBackHref", () => {
  it("la vuelta de la ficha lleva el día, la franja si no es todo el día y la semana si la había", () => {
    expect(calendarBackHref("2026-11-02", "todo")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02");
    expect(calendarBackHref("2026-11-02", "tarde")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde");
    expect(calendarBackHref("2026-11-02", "todo", "week")).toBe("/mi-club/reservas/calendario?fecha=2026-11-02&vista=semana");
    expect(calendarBackHref("2026-11-02", "tarde", "week")).toBe(
      "/mi-club/reservas/calendario?fecha=2026-11-02&franja=tarde&vista=semana",
    );
  });
});

describe("dayFromParam", () => {
  it("una fecha AAAA-MM-DD vale; lo que no es una fecha se ignora", () => {
    expect(dayFromParam("2026-10-28")).toBe("2026-10-28");
    expect(dayFromParam("mañana")).toBeNull();
    expect(dayFromParam("2026-13-45")).toBeNull();
    expect(dayFromParam("28-10-2026")).toBeNull();
    expect(dayFromParam("")).toBeNull();
    expect(dayFromParam(null)).toBeNull();
  });
});

describe("daySubtitle", () => {
  it("la fecha larga y cuántas reservas; sin saberlo, solo la fecha", () => {
    expect(daySubtitle("2026-10-28", 1)).toBe("Miércoles, 28 de octubre · 1 reserva");
    expect(daySubtitle("2026-10-28", 28)).toBe("Miércoles, 28 de octubre · 28 reservas");
    expect(daySubtitle("2026-10-28", null)).toBe("Miércoles, 28 de octubre");
  });
});

const BOOKING = {
  id: "b1", shortCode: "AMT-1", courtId: "p1", matchMode: "PRIVATE_AMT", status: "CONFIRMED", priceCents: 2000,
  paymentMethod: "PENDING", court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  participants: [], partsSummary: null,
} as unknown as Booking;
const of = (patch: object) => ({ ...BOOKING, ...patch }) as unknown as Booking;

describe("blockPayment", () => {
  it("sin cobrar con importe: «unpaid» con lo que se debe; cobrada, «paid»; con bono, «voucher»", () => {
    expect(blockPayment(BOOKING)).toEqual({ state: "unpaid", amountCents: 2000 });
    expect(blockPayment(of({ paymentMethod: "CASH" }))).toEqual({ state: "paid" });
    expect(blockPayment(of({ paymentMethod: "VOUCHER" }))).toEqual({ state: "voucher" });
  });

  it("sin importe no hay nada que cobrar; una cancelada o sin método no dice nada", () => {
    expect(blockPayment(of({ priceCents: 0 }))).toBeUndefined();
    expect(blockPayment(of({ status: "CANCELLED" }))).toBeUndefined();
    expect(blockPayment(of({ paymentMethod: null }))).toBeUndefined();
  });

  it("con partes: una a deber no sale cobrada en verde, sale «por cobrar» con lo que se debe", () => {
    const withParts = (partsSummary: object) => of({ paymentMethod: "MIXED", partsSummary });
    expect(blockPayment(withParts({ count: 4, paid: 3, pending: 0, debt: 1, invited: 0, debtCents: 550 }))).toEqual({
      state: "partial",
      pendingCents: 550,
    });
    // Con alguna sin cobrar, lo que falta solo se sabe en su hoja: sin importe
    expect(blockPayment(withParts({ count: 4, paid: 2, pending: 1, debt: 1, invited: 0, debtCents: 550 }))).toEqual({
      state: "partial",
    });
    // Todas resueltas, sin deuda: cobrada
    expect(blockPayment(withParts({ count: 4, paid: 3, pending: 0, debt: 0, invited: 1 }))).toEqual({ state: "paid" });
  });
});

describe("blockPlayers", () => {
  it("cuenta los jugadores que siguen en la reserva: ni los que la rechazaron ni los quitados", () => {
    const b = of({
      participants: [
        { id: "x1", userId: "u1", status: "ACCEPTED" },
        { id: "x2", userId: "u2", status: "ACCEPTED" },
        { id: "x3", userId: "u3", status: "DECLINED" },
        { id: "x4", userId: "u4", status: "REMOVED" },
      ],
    });
    expect(blockPlayers(b)).toEqual({ count: 2, open: false, capacity: 4 });
  });

  it("una abierta lo dice, y en una pista individual caben 2", () => {
    expect(blockPlayers(of({ matchMode: "OPEN" })).open).toBe(true);
    expect(blockPlayers(of({ court: { id: "p1", name: "Pista 1", type: "SINGLES", isIndoor: false } })).capacity).toBe(2);
  });
});

describe("blockOrigin y bookingTitle", () => {
  it("el contacto solo es el titular en una reserva por teléfono: «Por teléfono» y su nombre", () => {
    const phone = of({
      matchMode: "ADMIN_MANUAL",
      participants: [{ id: "y1", userId: null, guestName: "Marta 600 000 000", status: "AUTO_ACCEPTED" }],
    });
    expect(blockOrigin(phone)).toBe("Por teléfono");
    expect(bookingTitle(phone)).toBe("Marta 600 000 000");
  });

  it("en las demás, un invitado es un jugador más: no da título ni origen", () => {
    const guests = of({
      matchMode: "PRIVATE_WITH_GUESTS",
      participants: [
        { id: "x1", userId: "u1", status: "ACCEPTED" },
        { id: "x3", userId: null, guestName: "Juan", status: "AUTO_ACCEPTED" },
      ],
    });
    expect(blockOrigin(guests)).toBeUndefined();
    expect(bookingTitle(guests)).toBe("Reserva AMT-1");
  });

  it("el cliente del club manda; una abierta sin titular dice cuántos van", () => {
    expect(bookingTitle(of({ clubCustomer: { id: "cc1", name: "Carlos", phone: null } }))).toBe("Carlos");
    expect(
      bookingTitle(of({ matchMode: "OPEN", participants: [{ id: "x1", userId: "u1", status: "ACCEPTED" }] })),
    ).toBe("Reserva abierta · 1/4");
  });
});
