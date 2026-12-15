/**
 * Los textos de las dos confirmaciones de la ficha («¿Deshacer el cobro de la
 * reserva?» y «¿Quitar el bono de la reserva?»): qué pasa con el dinero, la
 * caja, el cierre del día y la cuenta del socio. Antes se leían a través de la
 * ficha de hoy; ahora, la función sola (A las pinta tal cual).
 */
import { describe, it, expect } from "vitest";
import { removeVoucherText, undoPaymentText } from "@/lib/utils/booking-payment";
import type { Booking } from "@/types/bookings";

const PAID = {
  id: "b1", priceCents: 2000, paymentMethod: "CASH", paidAt: "2026-10-27T10:00:00.000Z", paidAmountCents: 1800,
} as unknown as Booking;
const BIZUM_PARTNER = { ...PAID, paymentMethod: "BIZUM", bizumPartnerName: "Socio B" } as unknown as Booking;

const NO_ACCOUNTS = { accountsOn: false, treasuryOn: false };
const ACCOUNTS = { accountsOn: true, treasuryOn: false };
const TREASURY = { accountsOn: true, treasuryOn: true };

// Las frases del aviso, para leer cada variante entera sin repetirlas
const HEAD = "Cobro de 18,00 € (Efectivo). La reserva vuelve a quedar sin cobrar.";
const BOX = "Ese cobro deja de salir en la caja del día en que se cobró; no se apunta como una devolución.";
const CLOSURE = "Si ese día ya estaba cerrado, su cierre saldrá como «Ha cambiado después del cierre».";
const BIZUM_HEAD = "Cobro de 18,00 € (Bizum · Socio B). La reserva vuelve a quedar sin cobrar.";
const RECEIVED = "Lo recibió Socio B en su Bizum.";
const TREASURY_LINE = "Si ese día no está cuadrado, también sale de su cuenta con el club.";
const TAIL = "Podrás volver a cobrarla.";

describe("undoPaymentText", () => {
  it("dice el importe cobrado y el método, y qué pasa con la caja (sin Cuentas, sin cierre)", () => {
    const text = undoPaymentText(PAID, NO_ACCOUNTS);
    expect(text).toBe(`${HEAD} ${BOX} ${TAIL}`);
    expect(text).not.toContain("cierre");
  });

  it("con Cuentas, añade lo del cierre del día", () => {
    expect(undoPaymentText(PAID, ACCOUNTS)).toBe(`${HEAD} ${BOX} ${CLOSURE} ${TAIL}`);
  });

  it("sin fecha de cobro (reserva antigua) no habla de la caja ni del cierre, aunque haya Cuentas: nunca salió en ella", () => {
    expect(undoPaymentText({ ...PAID, paidAt: null } as Booking, ACCOUNTS)).toBe(`${HEAD} ${TAIL}`);
  });

  it("un Bizum a un socio dice quién lo recibió; sin tesorería no habla de su cuenta con el club", () => {
    const text = undoPaymentText(BIZUM_PARTNER, ACCOUNTS);
    expect(text).toBe(`${BIZUM_HEAD} ${BOX} ${CLOSURE} ${RECEIVED} ${TAIL}`);
    expect(text).not.toContain("revisa su saldo");
  });

  it("con la tesorería encendida, un Bizum a un socio avisa de que, si el día no está cuadrado, sale de su cuenta con el club", () => {
    expect(undoPaymentText(BIZUM_PARTNER, TREASURY)).toBe(`${BIZUM_HEAD} ${BOX} ${CLOSURE} ${RECEIVED} ${TREASURY_LINE} ${TAIL}`);
  });

  it("la tesorería solo se nombra en un Bizum a un socio: un cobro en efectivo no habla de ninguna cuenta", () => {
    expect(undoPaymentText(PAID, TREASURY)).toBe(`${HEAD} ${BOX} ${CLOSURE} ${TAIL}`);
  });

  it("un Bizum a la cuenta del club dice «Club» y no nombra a ningún socio", () => {
    const text = undoPaymentText({ ...PAID, paymentMethod: "BIZUM", bizumPartnerName: null } as unknown as Booking, TREASURY);
    expect(text).toContain("Cobro de 18,00 € (Bizum · Club).");
    expect(text).not.toContain("Lo recibió");
    expect(text).not.toContain("cuenta con el club");
  });

  it("otro método no habla de socios; sin importe cobrado guardado, usa el precio (como la caja)", () => {
    const text = undoPaymentText({ ...PAID, paymentMethod: "CARD", paidAmountCents: null } as unknown as Booking, NO_ACCOUNTS);
    expect(text).toContain("Cobro de 20,00 € (Tarjeta).");
    expect(text).not.toContain("Lo recibió");
  });
});

describe("removeVoucherText", () => {
  it("explica que la sesión vuelve al bono, que la reserva queda sin cobrar y que la caja no cambia", () => {
    expect(removeVoucherText({ ...PAID, paymentMethod: "VOUCHER", paidAmountCents: 0 } as unknown as Booking)).toBe(
      "Reserva de 20,00 € pagada con una sesión de un bono. La sesión vuelve al bono y la reserva queda sin cobrar. El bono no movió dinero, así que la caja no cambia de importe. Podrás volver a cobrarla.",
    );
  });
});
