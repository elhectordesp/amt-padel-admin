/**
 * `isMoneyConflict` (R2b E2): los 409 de las guardas del dinero. Engloba a
 * `isPaymentConflict` de R2a, que no cambia. `withPayFormError`: lo que dice
 * la ventana de cobro de un cobro rechazado (los 409 de las guardas pasan tal cual).
 */
import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { isPaymentConflict } from "@/lib/utils/booking-payment";
import { isMoneyConflict, withPayFormError } from "@/lib/utils/money-conflict";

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

describe("withPayFormError", () => {
  it("lo que va bien, pasa", async () => {
    await expect(withPayFormError(Promise.resolve({ undo: 1 }))).resolves.toEqual({ undo: 1 });
  });

  it.each(["PAYMENT_CHANGED", "BOOKING_PARTS_LOCKED", "CLUB_DEBT_STATE", "ACCOUNTS_SALE_LOCKED", "CLUB_VOUCHER_ARCHIVED"])(
    "el 409 %s de una guarda pasa tal cual, con su código y su mensaje: lo atiende quien abre la ventana",
    async (code) => {
      const err = conflict(code);
      const caught = await withPayFormError(Promise.reject(err)).catch((e: unknown) => e);
      expect(caught).toBe(err);
      expect((caught as ApiError).code).toBe(code);
    },
  );

  it("otro error del back se dice en llano, con el texto de Cuentas si lo hay", async () => {
    const caught = await withPayFormError(Promise.reject(new ApiError("Booking has parts", 409, "BOOKING_HAS_PARTS"))).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(Error);
    expect(caught).not.toBeInstanceOf(ApiError);
    expect((caught as Error).message).toMatch(/Esta reserva se cobra por partes/);
  });

  it("un código que no conocemos dice lo que manda el back", async () => {
    const caught = await withPayFormError(Promise.reject(new ApiError("No tienes permiso", 403, "CLUB_ROLE_FORBIDDEN"))).catch((e: unknown) => e);
    expect((caught as Error).message).toBe("No tienes permiso");
  });
});
