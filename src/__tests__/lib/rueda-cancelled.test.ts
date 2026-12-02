/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Lo cobrado en las inscripciones anuladas de una rueda: cuáles son, quién
 * pagó, cuánto y cómo, y cuánto suman. Anular no devuelve nada: ese dinero
 * sigue en la caja.
 */
import { describe, it, expect } from "vitest";
import { cancelledCollected, cancelledPayers, cancelledWithPayment } from "../../../lib/utils/rueda-cancelled";

let seq = 0;
const reg = (over: Record<string, unknown> = {}): any => ({
  id: `r${++seq}`,
  userId: "u1",
  partnerId: null,
  user: { name: "Carlos Gil" },
  partner: null,
  category: { gender: "G", level: "4a", price: 20 },
  status: "CANCELLED",
  paid: false,
  partnerPayment: null,
  ...over,
});

describe("cancelledWithPayment", () => {
  it("solo las anuladas en las que pagó alguien: las vivas, las anuladas sin cobro y la espera no", () => {
    const regs = [
      reg({ id: "anulada-pagada", paid: true }),
      reg({ id: "anulada-sin-cobro" }),
      reg({ id: "viva-pagada", status: "CONFIRMED", paid: true }),
      reg({ id: "espera-pagada", status: "WAITLIST", paid: true }),
    ];
    expect(cancelledWithPayment(regs).map((r) => r.id)).toEqual(["anulada-pagada"]);
  });

  it("también cuenta si solo pagó el compañero", () => {
    const onlyPartner = reg({ id: "p", partnerId: "u2", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: true } });
    expect(cancelledWithPayment([onlyPartner]).map((r) => r.id)).toEqual(["p"]);
  });
});

describe("cancelledPayers", () => {
  it("dice quién pagó, cuánto (lo anotado) y cómo", () => {
    const r = reg({
      paid: true, paymentMethod: "BIZUM", paidAmountCents: 1000,
      partnerId: "u2", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: true, paymentMethod: "CASH", paidAmountCents: 750 },
    });
    expect(cancelledPayers(r)).toEqual([
      { player: "titular", name: "Carlos Gil", cents: 1000, estimated: false, method: "BIZUM" },
      { player: "partner", name: "Bea Ruiz", cents: 750, estimated: false, method: "CASH" },
    ]);
  });

  it("un cobro marcado sin importe ni método sale con lo que debía (la mitad) y avisando de que no consta", () => {
    expect(cancelledPayers(reg({ paid: true }))).toEqual([
      { player: "titular", name: "Carlos Gil", cents: 1000, estimated: true, method: null },
    ]);
  });

  it("solo los que pagaron: el compañero que no pagó no sale", () => {
    const r = reg({ paid: true, partnerId: "u2", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: false } });
    expect(cancelledPayers(r).map((p) => p.name)).toEqual(["Carlos Gil"]);
  });
});

describe("cancelledCollected", () => {
  it("suma en euros lo cobrado a todos los que pagaron", () => {
    const regs = [
      reg({ paid: true, paidAmountCents: 1000, paymentMethod: "BIZUM" }),
      // Dos marcados sin importe: la mitad de 20 € cada uno
      reg({ paid: true, partnerId: "u2", partner: { name: "Bea Ruiz" }, partnerPayment: { paid: true } }),
    ];
    expect(cancelledCollected(regs)).toBe(30);
  });

  it("sin anuladas con cobro, cero", () => {
    expect(cancelledCollected([])).toBe(0);
  });
});
