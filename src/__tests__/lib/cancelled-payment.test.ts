import { describe, it, expect } from "vitest";
import { ApiError } from "../../../lib/api";
import { cancelledPaymentText, cancelledPaymentsOf, type CancelledPayment } from "../../../lib/utils/cancelled-payment";
import { isDeleteBlockedByPayments } from "../../../lib/utils/delete-blocked";

const payment: CancelledPayment = {
  player: "titular", playerId: "u-ana", playerName: "Ana López",
  fromRegistrationId: "reg-old", categoryLabel: "Masculina 3.ª",
  amountCents: 1500, paidAt: "2026-11-28T23:30:00.000Z", method: "CASH",
};
const conflict = (details: unknown, code = "PAYMENT_IN_CANCELLED_REGISTRATION") =>
  new ApiError("Ya pagó", 409, code, details);

describe("cancelledPaymentsOf (el 409 PAYMENT_IN_CANCELLED_REGISTRATION)", () => {
  it("lee los cobros de details.cancelledPayments", () => {
    expect(cancelledPaymentsOf(conflict({ cancelledPayments: [payment] }))).toEqual([payment]);
  });

  it("otro código u otro tipo de error: null, sigue su camino", () => {
    expect(cancelledPaymentsOf(conflict({ cancelledPayments: [payment] }, "REGISTRATION_PAYMENT_CONFLICT"))).toBeNull();
    expect(cancelledPaymentsOf(new Error("x"))).toBeNull();
  });

  it("details ausente, vacío o mal formado: null (se trata como un error cualquiera, no como un diálogo sin cobros)", () => {
    expect(cancelledPaymentsOf(conflict(undefined))).toBeNull();
    expect(cancelledPaymentsOf(conflict({ cancelledPayments: [] }))).toBeNull();
    expect(cancelledPaymentsOf(conflict({ cancelledPayments: "no" }))).toBeNull();
    expect(cancelledPaymentsOf(conflict({ cancelledPayments: [payment, { player: "otro" }] }))).toBeNull();
  });
});

describe("cancelledPaymentText", () => {
  it("«X ya pagó 15,00 € el 28/11/2026 …»: el día, en la zona del torneo (a las 00:30 de Madrid ya es el día siguiente en UTC)", () => {
    expect(cancelledPaymentText(payment, "Europe/Madrid")).toBe("Ana López ya pagó 15,00 € el 29/11/2026 en una inscripción anulada (Masculina 3.ª)");
    expect(cancelledPaymentText(payment, "UTC")).toBe("Ana López ya pagó 15,00 € el 28/11/2026 en una inscripción anulada (Masculina 3.ª)");
  });

  it("sin importe o sin fecha (un cobro antiguo), no se inventan", () => {
    expect(cancelledPaymentText({ ...payment, amountCents: null, paidAt: null }, "Europe/Madrid"))
      .toBe("Ana López ya pagó en una inscripción anulada (Masculina 3.ª)");
  });
});

describe("isDeleteBlockedByPayments", () => {
  it("el torneo y la categoría con cobros, sí; cualquier otro error, no", () => {
    expect(isDeleteBlockedByPayments(new ApiError("x", 409, "TOURNAMENT_HAS_PAYMENTS"))).toBe(true);
    expect(isDeleteBlockedByPayments(new ApiError("x", 409, "CATEGORY_HAS_PAYMENTS"))).toBe(true);
    expect(isDeleteBlockedByPayments(new ApiError("Confirma para borrarla", 400))).toBe(false);
    expect(isDeleteBlockedByPayments(new Error("x"))).toBe(false);
  });
});
