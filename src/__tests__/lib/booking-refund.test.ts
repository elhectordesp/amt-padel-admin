import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { collectedCents, paidOnEarlierDay, refundableOf, refundLockedCount } from "@/lib/utils/booking-refund";
import type { Booking } from "@/types/bookings";

type Paid = Pick<Booking, "paymentMethod" | "paidAt" | "paidAmountCents" | "priceCents">;
const paid = (over: Partial<Paid> = {}): Paid => ({
  paymentMethod: "CASH_AT_VENUE",
  paidAt: "2026-11-10T09:30:00.000Z",
  paidAmountCents: 1800,
  priceCents: 2000,
  ...over,
});

describe("collectedCents", () => {
  it("cobrada: lo que se cobró, no el precio", () => {
    expect(collectedCents(paid())).toBe(1800);
  });

  it("cobrada sin importe apuntado (antigua): su precio", () => {
    expect(collectedCents(paid({ paidAmountCents: null }))).toBe(2000);
  });

  it.each([
    ["pendiente de pago", { paymentMethod: "PENDING" as const }],
    ["sin método (datos de cobro borrados)", { paymentMethod: null }],
    ["sin fecha de cobro", { paidAt: null }],
  ])("%s: no hay cobro", (_label, over) => {
    expect(collectedCents(paid(over))).toBeNull();
  });

  it("pagada con una sesión de bono: no movió dinero, 0", () => {
    expect(collectedCents(paid({ paymentMethod: "VOUCHER", paidAmountCents: null }))).toBe(0);
  });
});

describe("refundableOf", () => {
  it("cuenta y suma solo las cobradas en dinero", () => {
    const r = refundableOf([
      paid(),
      paid({ paidAmountCents: 1500 }),
      paid({ paymentMethod: "PENDING", paidAt: null }),
      paid({ paymentMethod: "VOUCHER", paidAmountCents: 0 }),
    ]);
    expect(r).toEqual({ count: 2, cents: 3300 });
  });

  it("sin ninguna cobrada, 0 y 0", () => {
    expect(refundableOf([paid({ paymentMethod: "PENDING", paidAt: null })])).toEqual({ count: 0, cents: 0 });
    expect(refundableOf([])).toEqual({ count: 0, cents: 0 });
  });
});

describe("paidOnEarlierDay", () => {
  // 23:30 UTC del 10/11 son las 00:30 del 11/11 en Madrid
  const NOW = new Date("2026-11-10T23:30:00.000Z");
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("cobrada hoy en la zona del club: no", () => {
    expect(paidOnEarlierDay("2026-11-10T23:10:00.000Z", "Europe/Madrid")).toBe(false);
  });

  it("cobrada otro día: sí, aunque en UTC sea el mismo día", () => {
    expect(paidOnEarlierDay("2026-11-10T09:30:00.000Z", "Europe/Madrid")).toBe(true);
    expect(paidOnEarlierDay("2026-11-10T09:30:00.000Z", "UTC")).toBe(false);
  });

  it("sin fecha de cobro: no hay cobro que devolver, así que no bloquea", () => {
    expect(paidOnEarlierDay(null, "Europe/Madrid")).toBe(false);
  });
});

describe("refundLockedCount", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T12:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("cuenta las cobradas en dinero de otro día: las de hoy, las sin cobrar y las de bono (0 €) no", () => {
    const otherDay = "2026-11-09T09:30:00.000Z";
    expect(
      refundLockedCount(
        [
          paid({ paidAt: otherDay }),
          paid({ paidAt: "2026-11-10T09:30:00.000Z" }),
          paid({ paymentMethod: "PENDING", paidAt: null }),
          paid({ paymentMethod: "VOUCHER", paidAt: otherDay, paidAmountCents: 0 }),
          paid({ paidAt: otherDay, paidAmountCents: 0 }),
        ],
        "Europe/Madrid",
      ),
    ).toBe(1);
  });

  it("sin ninguna: 0", () => {
    expect(refundLockedCount([], "Europe/Madrid")).toBe(0);
  });
});
