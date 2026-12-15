/**
 * Guarda de cobro (R2a, E1b), la parte pura: el cobro que se ve de una
 * reserva o de sus partes, para que el back solo cobre o deshaga si sigue
 * siendo ése, y qué errores son un 409 de la guarda.
 */
import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import type { BookingPart } from "@/lib/services/booking-parts";
import { paidPartsExpected, pendingPartIds } from "@/lib/utils/booking-parts";
import { isPaymentConflict, bookingPaymentExpected, unpaidExpected, type BookingPaymentSeen } from "@/lib/utils/booking-payment";

const PAID_AT = "2026-10-28T09:30:00.000Z";
const PAID: BookingPaymentSeen = { paymentMethod: "CASH", paidAt: PAID_AT, paidAmountCents: 1800, priceCents: 2000 };

const part = (n: number, patch: Partial<BookingPart> = {}): BookingPart => ({
  id: `p${n}`, position: n, kind: "NORMAL", partPriceId: null, partPriceName: null, priceCents: 500, reason: null,
  status: "PENDING", clubCustomerId: null, customerName: null, label: null, isStudent: false, isMember: false,
  paymentMethod: null, bizumPartnerId: null, bizumPartnerName: null, paidAt: null, paidByName: null,
  refundedAt: null, refundAmountCents: null, debtId: null, debtStatus: null, ...patch,
});

describe("bookingPaymentExpected", () => {
  it("el método, lo cobrado y cuándo", () => {
    expect(bookingPaymentExpected(PAID)).toEqual({ method: "CASH", amountCents: 1800, paidAt: PAID_AT });
  });

  it("sin importe apuntado, el precio (como el back)", () => {
    expect(bookingPaymentExpected({ ...PAID, paidAmountCents: null })).toEqual({ method: "CASH", amountCents: 2000, paidAt: PAID_AT });
  });

  it("un Bizum, también a qué móvil llegó: un socio o el del club (null)", () => {
    expect(bookingPaymentExpected({ ...PAID, paymentMethod: "BIZUM", bizumPartnerId: "s1" })).toEqual({
      method: "BIZUM", amountCents: 1800, paidAt: PAID_AT, bizumPartnerId: "s1",
    });
    expect(bookingPaymentExpected({ ...PAID, paymentMethod: "BIZUM", bizumPartnerId: null })).toEqual({
      method: "BIZUM", amountCents: 1800, paidAt: PAID_AT, bizumPartnerId: null,
    });
  });

  it("un Bizum sin el dato del receptor no lo compara; otro método, nunca", () => {
    expect(bookingPaymentExpected({ ...PAID, paymentMethod: "BIZUM" })).not.toHaveProperty("bizumPartnerId");
    expect(bookingPaymentExpected({ ...PAID, bizumPartnerId: null })).not.toHaveProperty("bizumPartnerId");
  });

  it("sin fecha de cobro (reserva antigua), con `paidAt: null`: el back la pide siempre", () => {
    expect(bookingPaymentExpected({ ...PAID, paidAt: null })).toEqual({ method: "CASH", amountCents: 1800, paidAt: null });
  });

  it("sin cobrar, «sin cobrar» con su precio y nada más; sin datos de cobro (borrados), nada", () => {
    expect(bookingPaymentExpected({ ...PAID, paymentMethod: "PENDING", paidAt: null })).toEqual({ method: "PENDING", amountCents: 2000 });
    expect(bookingPaymentExpected({ ...PAID, paymentMethod: null })).toBeUndefined();
  });
});

describe("unpaidExpected", () => {
  it("cobrar solo si sigue sin cobrar y con el precio que se ve", () => {
    expect(unpaidExpected(2000)).toEqual({ method: "PENDING", amountCents: 2000 });
    expect(unpaidExpected(0)).toEqual({ method: "PENDING", amountCents: 0 });
  });
});

describe("isPaymentConflict", () => {
  it("los dos 409 de la guarda", () => {
    expect(isPaymentConflict(new ApiError("Este cobro ha cambiado", 409, "PAYMENT_CHANGED"))).toBe(true);
    expect(isPaymentConflict(new ApiError("Alguna parte ya no está pendiente", 409, "BOOKING_PARTS_LOCKED"))).toBe(true);
  });

  it("cualquier otro error, no", () => {
    expect(isPaymentConflict(new ApiError("La reserva se cobra por partes", 409, "BOOKING_HAS_PARTS"))).toBe(false);
    expect(isPaymentConflict(new ApiError("Error de conexión"))).toBe(false);
    expect(isPaymentConflict(new Error("x"))).toBe(false);
  });
});

describe("pendingPartIds", () => {
  it("las sin cobrar de la hoja, en su orden; ni las cobradas, ni las de a deber, ni las invitadas", () => {
    const parts = [part(1, { status: "PAID" }), part(2), part(3, { status: "DEBT" }), part(4, { status: "INVITED" }), part(5)];
    expect(pendingPartIds({ parts })).toEqual(["p2", "p5"]);
  });
});

describe("paidPartsExpected", () => {
  const paid = (n: number, patch: Partial<BookingPart> = {}) =>
    part(n, { status: "PAID", paymentMethod: "CASH", paidAt: PAID_AT, ...patch });

  it("cada parte cobrada con su método, su precio y su fecha", () => {
    const view = { parts: [paid(1), paid(2, { paymentMethod: "BIZUM", priceCents: 450 }), part(3)] };
    expect(paidPartsExpected(view, ["p1", "p2"])).toEqual([
      { partId: "p1", expected: { method: "CASH", amountCents: 500, paidAt: PAID_AT } },
      { partId: "p2", expected: { method: "BIZUM", amountCents: 450, paidAt: PAID_AT } },
    ]);
  });

  it("una cobrada sin fecha va con `paidAt: null`: el back la pide siempre", () => {
    expect(paidPartsExpected({ parts: [paid(1, { paidAt: null })] }, ["p1"])).toEqual([
      { partId: "p1", expected: { method: "CASH", amountCents: 500, paidAt: null } },
    ]);
  });

  it("si alguna no está cobrada o no está en la hoja, nada: no es el cobro que se ha hecho", () => {
    expect(paidPartsExpected({ parts: [paid(1), part(2)] }, ["p1", "p2"])).toBeNull();
    expect(paidPartsExpected({ parts: [paid(1)] }, ["p1", "p9"])).toBeNull();
    expect(paidPartsExpected({ parts: [paid(1)] }, [])).toBeNull();
  });
});
