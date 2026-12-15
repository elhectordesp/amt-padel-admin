/**
 * Lo que manda «Crear reserva» al cobrarla ahora por Bizum: el receptor solo
 * va si se preguntó (A, con Cuentas), y solo con Bizum. El tema actual no lo
 * pregunta y su petición no cambia (dorados de E1, «no pregunta a qué móvil»).
 * Y las reglas del formulario: el rango de nivel de una abierta y la hora que ya
 * ha empezado.
 */
import { describe, it, expect } from "vitest";
import { buildBookingCreatePayload, hasStarted, lspaRangeError, type BookingCreateForm } from "@/lib/utils/booking-create-payload";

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

describe("lspaRangeError", () => {
  it("vacío vale; enteros de 40 o más; el mínimo no supera al máximo", () => {
    expect(lspaRangeError("", "")).toBeNull();
    expect(lspaRangeError("40", "")).toBeNull();
    expect(lspaRangeError("45", "60")).toBeNull();
    expect(lspaRangeError("45.5", "")).toMatch(/entero/);
    expect(lspaRangeError("", "39")).toMatch(/40 o más/);
    expect(lspaRangeError("60", "45")).toMatch(/mayor que el máximo/);
  });
});

describe("hasStarted", () => {
  const NOW = Date.parse("2026-10-28T10:00:00.000Z");
  it("ya empezada si la hora es la de ahora o anterior; sin hora, no", () => {
    expect(hasStarted("2026-10-27T17:00:00.000Z", NOW)).toBe(true);
    expect(hasStarted("2026-10-28T10:00:00.000Z", NOW)).toBe(true);
    expect(hasStarted("2026-10-28T10:30:00.000Z", NOW)).toBe(false);
    expect(hasStarted("", NOW)).toBe(false);
  });
});
