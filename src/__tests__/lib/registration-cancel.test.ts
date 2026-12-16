/**
 * Cancelar con el cobro a la vista (R3 E2, decisión O2 del dueño): el texto de
 * lo que había cobrado y a quién devolverlo, los nombres de la pareja y el aviso
 * del cobro que ya consta en una inscripción cancelada.
 */
import { describe, it, expect } from "vitest";
import { cancelConsequences, cancelledPaymentLine, cancelledStayingLine, pairNames, refundLines } from "@/lib/utils/registration-cancel";
import type { CancelledPayment } from "@/lib/utils/cancelled-payment";
import { registrationFor } from "../golden/registration-money-rows";

describe("refundLines", () => {
  it("nadie había pagado: ninguna línea", () => {
    expect(refundLines(registrationFor({ status: "CONFIRMED", paid: "none" }))).toEqual([]);
  });
  it("solo había pagado Ana: cuánto y a quién devolverlo", () => {
    expect(refundLines(registrationFor({ status: "CONFIRMED", paid: "titular" }))).toEqual([
      "Había cobrado 15,00 € a Ana López: devuélveselo.",
    ]);
  });
  it("las dos habían pagado: una línea por jugadora, con su importe", () => {
    expect(refundLines(registrationFor({ status: "PENDING", paid: "both" }))).toEqual([
      "Había cobrado 15,00 € a Ana López: devuélveselo.",
      "Había cobrado 15,00 € a Bea Ruiz: devuélveselo.",
    ]);
  });
  it("sin importe apuntado (cobros antiguos), no inventa uno: lo dice sin cifra", () => {
    const reg = registrationFor({ status: "CONFIRMED", paid: "titular" });
    expect(refundLines({ ...reg, paidAmountCents: null })).toEqual(["Había cobrado a Ana López: devuélveselo."]);
  });
});

describe("cancelConsequences", () => {
  it("nadie había pagado: nada que decir", () => {
    expect(cancelConsequences([registrationFor({ status: "CONFIRMED", paid: "none" })])).toBeUndefined();
    expect(cancelConsequences([])).toBeUndefined();
  });
  it("una inscripción: sus líneas de devolver y la advertencia de que el cobro no se devuelve solo", () => {
    expect(cancelConsequences([registrationFor({ status: "CONFIRMED", paid: "titular" })])).toEqual([
      "Había cobrado 15,00 € a Ana López: devuélveselo.",
      "El cobro no se devuelve solo: queda anotado en la inscripción cancelada.",
    ]);
  });
  it("varias (cancelar en bloque): una línea por jugador cobrado de todas, y la advertencia una sola vez al final", () => {
    const first = registrationFor({ status: "CONFIRMED", paid: "both" });
    const second = { ...registrationFor({ status: "PENDING", paid: "titular" }), id: "reg-2", user: { name: "Carla Pons", email: "c@x.es" }, partner: { name: "Dani Vera", email: "d@x.es" } };
    const none = { ...registrationFor({ status: "PENDING", paid: "none" }), id: "reg-3" };
    expect(cancelConsequences([first, second, none])).toEqual([
      "Había cobrado 15,00 € a Ana López: devuélveselo.",
      "Había cobrado 15,00 € a Bea Ruiz: devuélveselo.",
      "Había cobrado 15,00 € a Carla Pons: devuélveselo.",
      "El cobro no se devuelve solo: queda anotado en la inscripción cancelada.",
    ]);
  });
});

describe("pairNames", () => {
  it("la pareja, o solo la titular si no tiene", () => {
    expect(pairNames(registrationFor({ status: "CONFIRMED", paid: "none" }))).toBe("Ana López y Bea Ruiz");
    expect(pairNames(registrationFor({ status: "CONFIRMED", paid: "none", solo: true }))).toBe("Ana López");
  });
});

describe("el cobro que ya consta en una inscripción cancelada", () => {
  const payment: CancelledPayment = {
    player: "partner", playerId: "u-bea", playerName: "Bea Ruiz", fromRegistrationId: "r0",
    categoryLabel: "Femenina 3.ª", amountCents: 1500, paidAt: "2026-11-28T10:00:00.000Z", method: "CASH",
  };
  it("dice «cancelada», no «anulada», con el importe y el día", () => {
    expect(cancelledPaymentLine(payment, "Europe/Madrid")).toBe(
      "Bea Ruiz ya pagó 15,00 € el 28/11/2026 en una inscripción cancelada (Femenina 3.ª)",
    );
  });
  it("sin importe ni día apuntados, no los inventa", () => {
    expect(cancelledPaymentLine({ ...payment, amountCents: null, paidAt: null }, "Europe/Madrid")).toBe(
      "Bea Ruiz ya pagó en una inscripción cancelada (Femenina 3.ª)",
    );
  });
  it("el cobro que se queda donde está lo dice", () => {
    expect(cancelledStayingLine(payment)).toBe("Hay otro cobro de Bea Ruiz en otra inscripción cancelada (Femenina 3.ª): se queda allí.");
  });
});
