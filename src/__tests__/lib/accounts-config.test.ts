/**
 * Lo que se escribe en los ajustes de cuentas (días de aviso de las deudas y comisión del
 * datáfono): los valores válidos y los que no. Salía del test de `AccountsConfigSection`
 * (tema anterior); el formulario de A (`cuentas-a/accounts-settings.tsx`) usa los mismos.
 */
import { describe, it, expect } from "vitest";
import { bpsToFeeText, feePercentToBps, parseWarnDays, warnDaysText } from "@/lib/utils/accounts-config";

describe("ajustes de cuentas: lo que se escribe", () => {
  it("días de aviso: de 1 a 365, sin repetidos y ordenados", () => {
    expect(parseWarnDays("")).toEqual([]);
    expect(parseWarnDays("10, 5; 7 5")).toEqual([5, 7, 10]);
    expect(parseWarnDays("0")).toBeNull();
    expect(parseWarnDays("366")).toBeNull();
    expect(parseWarnDays("2,5")).toEqual([2, 5]);
    expect(parseWarnDays("2.5")).toBeNull();
    expect(parseWarnDays("a")).toBeNull();
    expect(warnDaysText([5, 7])).toBe("5, 7");
  });

  it("comisión: de 0 a 10 % con hasta dos decimales, en puntos básicos", () => {
    expect(feePercentToBps("1,5")).toBe(150);
    expect(feePercentToBps("0")).toBe(0);
    expect(feePercentToBps("10")).toBe(1000);
    expect(feePercentToBps("10,01")).toBeNull();
    expect(feePercentToBps("1,555")).toBeNull();
    expect(feePercentToBps("-1")).toBeNull();
    expect(feePercentToBps("")).toBeNull();
    expect(bpsToFeeText(150)).toBe("1,5");
    expect(bpsToFeeText(0)).toBe("0");
  });
});
