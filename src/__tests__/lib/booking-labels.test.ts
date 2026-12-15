/**
 * Los rótulos de una reserva que comparten el calendario, la lista y la ficha:
 * quién es el titular y cuándo se debe (la regla del filtro «Sin cobrar»).
 */
import { describe, it, expect } from "vitest";
import { bookingHolder, isUnpaid } from "@/lib/utils/booking-labels";
import type { Booking } from "@/types/bookings";

const BOOKING = {
  id: "b1", shortCode: "AMT-XP9W", clubId: "c1", courtId: "p1", creatorUserId: "staff",
  matchMode: "ADMIN_MANUAL", status: "CONFIRMED", isCompetitive: false,
  startsAt: "2026-11-02T17:00:00.000Z", endsAt: "2026-11-02T18:30:00.000Z", durationMinutes: 90,
  priceCents: 2000, priceBreakdown: { slot: 2000, extras: [] }, paymentMethod: "PENDING", paidAt: null,
  court: { id: "p1", name: "Pista 1", type: "DOUBLES", isIndoor: false },
  clubCustomer: { id: "cc1", name: "Marta Ruiz", phone: "600111222" },
  creator: { id: "staff", name: "Recepción" },
  participants: [],
} as unknown as Booking;

describe("bookingHolder", () => {
  it("el cliente del club; si no, el contacto de mostrador; si no, quien la apuntó", () => {
    expect(bookingHolder(BOOKING)).toBe("Marta Ruiz");
    const contact = {
      ...BOOKING,
      clubCustomer: null,
      participants: [{ id: "x", userId: null, guestName: "Juan", status: "AUTO_ACCEPTED" }],
    } as unknown as Booking;
    expect(bookingHolder(contact)).toBe("Juan");
    expect(bookingHolder({ ...BOOKING, clubCustomer: null, participants: [] })).toBe("Recepción");
    expect(bookingHolder({ ...BOOKING, clubCustomer: undefined, creator: undefined })).toBeNull();
  });

  it("un invitado sin cuenta solo es el titular en una reserva de mostrador", () => {
    const guests = {
      ...BOOKING,
      matchMode: "PRIVATE_WITH_GUESTS",
      clubCustomer: null,
      participants: [{ id: "x", userId: null, guestName: "Juan", status: "AUTO_ACCEPTED" }],
    } as unknown as Booking;
    expect(bookingHolder(guests)).toBe("Recepción");
  });
});

describe("isUnpaid", () => {
  it("se debe: pendiente, con importe y no cancelada", () => {
    expect(isUnpaid(BOOKING)).toBe(true);
    expect(isUnpaid({ ...BOOKING, paymentMethod: "CASH_AT_VENUE" })).toBe(false);
    expect(isUnpaid({ ...BOOKING, priceCents: 0 })).toBe(false);
    expect(isUnpaid({ ...BOOKING, status: "CANCELLED" })).toBe(false);
    expect(isUnpaid({ ...BOOKING, paymentMethod: null })).toBe(false);
  });
});
