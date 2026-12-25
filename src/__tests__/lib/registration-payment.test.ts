/**
 * La lógica pura del dinero de una inscripción (R3 E1): quiénes pagan y cuánto,
 * los avisos de fin y la clase de cada error. El cuerpo de cada cobro y lo que
 * ofrece cada fila están en los dorados (`src/__tests__/golden/`).
 */
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import {
  registrationPayers, registrationPaymentErrorKind, registrationPaymentExpected, UNPAID_PLAYER_EXPECTED,
} from "@/lib/utils/registration-payment";
import { pairPlayers } from "@/lib/utils/registration-pairs";
import type { PlayerPayment } from "@/types";
import { CANCELLED_PAYMENTS, registrationFor } from "../golden/registration-money-rows";

describe("registrationPayers", () => {
  it("los dos sin pagar: cada uno con la mitad del precio", () => {
    expect(registrationPayers(registrationFor({ status: "PENDING", paid: "none" }))).toEqual([
      { id: "titular", name: "Ana López", amountCents: 1500 },
      { id: "partner", name: "Bea Ruiz", amountCents: 1500 },
    ]);
  });

  it("quien ya pagó no vuelve a salir", () => {
    expect(registrationPayers(registrationFor({ status: "CONFIRMED", paid: "titular" }))).toEqual([
      { id: "partner", name: "Bea Ruiz", amountCents: 1500 },
    ]);
    expect(registrationPayers(registrationFor({ status: "CONFIRMED", paid: "both" }))).toEqual([]);
  });

  it("un suelto: solo él, con su mitad", () => {
    expect(registrationPayers(registrationFor({ status: "CONFIRMED", paid: "none", solo: true }))).toEqual([
      { id: "titular", name: "Ana López", amountCents: 1500 },
    ]);
  });

  it("con precio impar, la mitad con sus 50 céntimos; a 0 €, nada que cobrar por defecto", () => {
    expect(registrationPayers(registrationFor({ status: "PENDING", paid: "none", price: 25 })).map((p) => p.amountCents)).toEqual([1250, 1250]);
    expect(registrationPayers(registrationFor({ status: "PENDING", paid: "none", price: 0 })).map((p) => p.amountCents)).toEqual([0, 0]);
  });
});

describe("registrationPaymentErrorKind", () => {
  it("el mismo código de cancelada con sus cobros mal formados no abre un aviso vacío", () => {
    const malformed = new ApiError("x", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: [{ player: "otro" }] });
    expect(registrationPaymentErrorKind(malformed)).toBe("other");
  });

  it("con sus cobros bien formados, es el aviso de la cancelada", () => {
    const ok = new ApiError("x", 409, "PAYMENT_IN_CANCELLED_REGISTRATION", { cancelledPayments: CANCELLED_PAYMENTS });
    expect(registrationPaymentErrorKind(ok)).toBe("cancelledPayment");
  });

  it("un error con código que el panel no conoce, o sin código, se dice tal cual", () => {
    expect(registrationPaymentErrorKind(new ApiError("x", 500, "OTHER_CODE"))).toBe("other");
    expect(registrationPaymentErrorKind(new ApiError("x", 500))).toBe("other");
    expect(registrationPaymentErrorKind("boom")).toBe("other");
  });

  it("409 PAYMENT_CHANGED (la guarda del cobro): cambió entretanto, se recarga y se dice", () => {
    expect(registrationPaymentErrorKind(new ApiError("x", 409, "PAYMENT_CHANGED"))).toBe("changedMeanwhile");
  });
});

describe("registrationPaymentExpected: el cobro visto, tal como lo da el listado (es lo que el back compara)", () => {
  const SEEN = (side: "titular" | "partner", over: Partial<Parameters<typeof registrationFor>[0]> = {}) =>
    pairPlayers(registrationFor({ status: "CONFIRMED", paid: "both", ...over })).find((p) => p.player === side)!.payment;

  it("sin cobrar: solo `paid: false`", () => {
    const unpaid = pairPlayers(registrationFor({ status: "CONFIRMED", paid: "none" }))[0].payment;
    expect(registrationPaymentExpected(unpaid)).toEqual({ paid: false });
    expect(registrationPaymentExpected(unpaid)).toBe(UNPAID_PLAYER_EXPECTED);
  });

  it("cobrado: método, fecha ISO exacta e importe apuntado, crudos; el móvil del Bizum si el listado lo trae", () => {
    expect(registrationPaymentExpected(SEEN("titular"))).toEqual({
      paid: true, method: "CASH", paidAt: "2026-12-16T10:00:00.000Z", amountCents: 1500,
    });
    expect(registrationPaymentExpected(SEEN("partner"))).toEqual({
      paid: true, method: "BIZUM", paidAt: "2026-12-16T10:00:00.000Z", amountCents: 1500, bizumPartnerId: "s1",
    });
  });

  it("sin fecha, sin método o sin importe: `null`, no se inventa (ni la mitad del precio, que es lo que pinta la pantalla)", () => {
    const bare: PlayerPayment = { paid: true };
    expect(registrationPaymentExpected(bare)).toEqual({ paid: true, method: null, paidAt: null, amountCents: null });
    expect(registrationPaymentExpected({ ...bare, paidAmountCents: null, bizumPartnerId: null })).toEqual({
      paid: true, method: null, paidAt: null, amountCents: null, bizumPartnerId: null,
    });
  });

  it("el Bizum sin móvil conocido no manda `bizumPartnerId`: el back no compara lo que no se manda", () => {
    expect(registrationPaymentExpected({ paid: true, paymentMethod: "BIZUM", paidAt: "2026-12-16T10:00:00.000Z" }))
      .not.toHaveProperty("bizumPartnerId");
  });
});
