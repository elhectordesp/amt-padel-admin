/**
 * `isMoneyConflict` (R2b E2): los 409 de las guardas del dinero. Engloba a
 * `isPaymentConflict` de R2a, que no cambia.
 */
import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { isPaymentConflict } from "@/lib/utils/booking-payment";
import { isMoneyConflict } from "@/lib/utils/money-conflict";

const conflict = (code: string) => new ApiError("Esto ha cambiado desde que lo viste", 409, code);

describe("isMoneyConflict", () => {
  it.each([
    "PAYMENT_CHANGED",
    "BOOKING_PARTS_LOCKED",
    "CLUB_DEBT_STATE",
    "ACCOUNTS_SALE_LOCKED",
    "CLUB_VOUCHER_CANCELLED",
    "CLUB_VOUCHER_ARCHIVED",
  ])("%s es un conflicto de dinero", (code) => {
    expect(isMoneyConflict(conflict(code))).toBe(true);
  });

  it("engloba a isPaymentConflict: todo lo que ese reconoce, éste también", () => {
    for (const code of ["PAYMENT_CHANGED", "BOOKING_PARTS_LOCKED"]) {
      expect(isPaymentConflict(conflict(code))).toBe(true);
      expect(isMoneyConflict(conflict(code))).toBe(true);
    }
  });

  it("isPaymentConflict se queda como está para R2a: no reconoce los códigos de R2b", () => {
    for (const code of ["CLUB_DEBT_STATE", "ACCOUNTS_SALE_LOCKED", "CLUB_VOUCHER_CANCELLED", "CLUB_VOUCHER_ARCHIVED"]) {
      expect(isPaymentConflict(conflict(code))).toBe(false);
    }
  });

  it.each([
    ["un 403 de rol", new ApiError("Tu rol no permite esta acción", 403, "CLUB_ROLE_FORBIDDEN")],
    ["una guarda mal armada (400)", new ApiError("Falta la fecha del cobro", 400, "PAYMENT_EXPECTED_INVALID")],
    ["un error sin código (red caída)", new Error("Network Error")],
    ["un ApiError sin código", new ApiError("Error", 500)],
    ["un texto", "PAYMENT_CHANGED"],
    ["null", null],
    ["undefined", undefined],
  ])("%s no lo es", (_name, err) => {
    expect(isMoneyConflict(err)).toBe(false);
  });
});
