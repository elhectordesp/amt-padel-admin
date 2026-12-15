/**
 * Lo que manda «Crear reserva» al cobrarla ahora por Bizum: el receptor solo
 * va si se preguntó (A, con Cuentas), y solo con Bizum. El tema actual no lo
 * pregunta y su petición no cambia (dorados de E1, «no pregunta a qué móvil»).
 */
import { describe, it, expect } from "vitest";
import { buildBookingCreatePayload, type BookingCreateForm } from "@/lib/utils/booking-create-payload";

const FORM: BookingCreateForm = {
  courtId: "p1", startsAt: "2026-11-02T17:00:00.000Z", durationMinutes: 90, mode: "PHONE",
  isCompetitive: false, started: false, notes: "", clubCustomerId: null, skipPlayerNotices: false,
  repeat: false, payNow: null, slotPriceCents: 2000, minLspa: "", maxLspa: "", players: [], guests: [],
};

describe("buildBookingCreatePayload · receptor del Bizum al crear", () => {
  it("con el socio elegido, lo manda", () => {
    const payload = buildBookingCreatePayload({ ...FORM, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: "s1" } });
    expect(payload.payNow).toEqual({ method: "BIZUM", amountCents: 2000, bizumPartnerId: "s1" });
  });

  it("con «Móvil del club», manda null", () => {
    const payload = buildBookingCreatePayload({ ...FORM, payNow: { method: "BIZUM", amountCents: 2000, bizumPartnerId: null } });
    expect(payload.payNow).toEqual({ method: "BIZUM", amountCents: 2000, bizumPartnerId: null });
  });

  it("sin preguntarlo (tema actual o sin Cuentas), no lo manda", () => {
    const payload = buildBookingCreatePayload({ ...FORM, payNow: { method: "BIZUM", amountCents: 2000 } });
    expect(payload.payNow).toEqual({ method: "BIZUM", amountCents: 2000 });
  });

  it("con otro método, aunque llegue, no lo manda", () => {
    const payload = buildBookingCreatePayload({ ...FORM, payNow: { method: "CASH", amountCents: 2000, bizumPartnerId: "s1" } });
    expect(payload.payNow).toEqual({ method: "CASH", amountCents: 2000 });
  });
});
