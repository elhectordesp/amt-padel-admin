/**
 * Lo que decide la Caja sin pintar nada (R2b E7): la vista y el día de la URL,
 * a qué reserva lleva un movimiento, qué línea de «Sin cobrar» se cobra desde
 * aquí y quién la cobra, y las peticiones y los datos que salen de cada línea.
 * Port de `caja-debts.test.ts` (la petición de cobrar a un jugador de una
 * inscripción).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";
import type { DebtItem, DebtPerson } from "@/lib/services/cash";

vi.mock("@/lib/services/admin", () => ({
  adminService: { registrations: { updatePayment: vi.fn().mockResolvedValue({}) } },
}));

import {
  bookingPath, cajaHref, canPayItem, feeOfItem, itemKey, itemSubject, movementBookingId, payableClubDebts,
  privateClassSubtitle, registrationCollectRequest, shortDay, sumCents, viewFromParam,
} from "@/components/admin/caja-a/caja-model";
import { adminService } from "@/lib/services/admin";

const item = (patch: Partial<DebtItem> = {}): DebtItem => ({
  source: "BOOKING", refId: "x1", concept: "Reserva Pista 1", date: "2026-11-09T09:00:00.000Z", amountCents: 1800, ...patch,
});
const person = (patch: Partial<DebtPerson> = {}): DebtPerson => ({
  key: "user:u1", name: "Luis", userId: "u1", customerId: null, totalCents: 1800, items: [], ...patch,
});
/** Lo que puede quien tiene esos roles: la matriz real del panel. */
const canOf = (...roles: ClubStaffRole[]) => (area: ClubArea, level: "read" | "write" = "read") => canAccess(roles, area, level);

describe("la vista y el día de la URL", () => {
  it("«sin-cobrar» es esa vista; cualquier otra cosa (o nada), el día", () => {
    expect(viewFromParam("sin-cobrar")).toBe("sin-cobrar");
    expect(viewFromParam("dia")).toBe("dia");
    expect(viewFromParam("otra")).toBe("dia");
    expect(viewFromParam(null)).toBe("dia");
  });

  it("la dirección lleva solo lo que hay que decir: sin nada, /caja", () => {
    expect(cajaHref("dia", null)).toBe("/caja");
    expect(cajaHref("sin-cobrar", null)).toBe("/caja?vista=sin-cobrar");
    expect(cajaHref("dia", "2026-12-14")).toBe("/caja?dia=2026-12-14");
    expect(cajaHref("sin-cobrar", "2026-12-14")).toBe("/caja?dia=2026-12-14&vista=sin-cobrar");
  });

  it("el día en una frase: «lun 14 dic», con año si no es de este", () => {
    expect(shortDay("2026-12-14", "2026-12-16")).toBe("lun 14 dic");
    expect(shortDay("2027-01-04", "2026-12-16")).toBe("4 ene 2027");
  });
});

describe("a qué reserva lleva un movimiento", () => {
  it("la reserva entera, por su id; la parte y la venta hechas en una reserva, por la suya", () => {
    expect(movementBookingId({ source: "BOOKING", refId: "b2" })).toBe("b2");
    expect(movementBookingId({ source: "BOOKING_PART", refId: "p1", bookingId: "b7" })).toBe("b7");
    expect(movementBookingId({ source: "SALE", refId: "s1", bookingId: "b7" })).toBe("b7");
  });

  it("una venta o una parte sin reserva, y todo lo demás, no llevan a ninguna", () => {
    expect(movementBookingId({ source: "SALE", refId: "s2" })).toBeNull();
    expect(movementBookingId({ source: "BOOKING_PART", refId: "p9" })).toBeNull();
    expect(movementBookingId({ source: "REGISTRATION", refId: "r1", bookingId: "b7" })).toBeNull();
    expect(movementBookingId({ source: "CLUB_DEBT", refId: "d1" })).toBeNull();
  });

  it("la ficha de la reserva", () => {
    expect(bookingPath("b7")).toBe("/mi-club/reservas/bookings/b7");
  });
});

describe("qué línea de «Sin cobrar» se cobra desde aquí", () => {
  it("cada origen se cobra con su área: recepción cobra reservas, inscripciones, bonos y la escuela", () => {
    const can = canOf("RECEPTION");
    for (const source of ["BOOKING", "REGISTRATION", "VOUCHER", "SALE", "CLUB_DEBT"] as const) {
      expect(canPayItem(item({ source }), person(), can), source).toBe(true);
    }
    expect(canPayItem(item({ source: "SCHOOL_FEE" }), person({ customerId: "cc9" }), can)).toBe(true);
    expect(canPayItem(item({ source: "PRIVATE_CLASS", privateClassId: "pc9" }), person(), can)).toBe(true);
  });

  it("un entrenador lee la escuela y no la escribe; Torneos no cobra ni la escuela ni la caja", () => {
    const coach = canOf("COACH");
    expect(canPayItem(item({ source: "BOOKING" }), person(), coach)).toBe(false);
    expect(canPayItem(item({ source: "SCHOOL_FEE" }), person({ customerId: "cc9" }), coach)).toBe(false);
    expect(canPayItem(item({ source: "PRIVATE_CLASS", privateClassId: "pc9" }), person(), coach)).toBe(false);
    const tournaments = canOf("TOURNAMENTS");
    expect(canPayItem(item({ source: "SCHOOL_FEE" }), person({ customerId: "cc9" }), tournaments)).toBe(false);
    expect(canPayItem(item({ source: "REGISTRATION" }), person(), tournaments)).toBe(false);
  });

  it("la parte de una reserva no se cobra aquí, ni siquiera el propietario: se cobra en su reserva", () => {
    expect(canPayItem(item({ source: "BOOKING_PART" }), person(), canOf("OWNER"))).toBe(false);
  });

  it("una cuota sin cliente y una clase privada sin clase no tienen a quién cobrar: sin botón", () => {
    const owner = canOf("OWNER");
    expect(canPayItem(item({ source: "SCHOOL_FEE" }), person({ customerId: null }), owner)).toBe(false);
    expect(canPayItem(item({ source: "PRIVATE_CLASS" }), person(), owner)).toBe(false);
  });

  it("«Cobrar deudas» junta solo las deudas del club de la persona que quien mira puede cobrar", () => {
    const p = person({
      items: [
        item({ source: "CLUB_DEBT", refId: "d1", amountCents: 450 }),
        item({ source: "VOUCHER", refId: "v1", amountCents: 5000 }),
        item({ source: "CLUB_DEBT", refId: "d2", amountCents: 900 }),
      ],
    });
    expect(payableClubDebts(p, canOf("OWNER")).map((i) => i.refId)).toEqual(["d1", "d2"]);
    // Un rol sin el área de la caja no cobra deudas
    expect(payableClubDebts(p, canOf("COACH"))).toEqual([]);
    expect(sumCents(payableClubDebts(p, canOf("OWNER")))).toBe(1350);
  });

  it("cada línea tiene su clave: el origen, el id y, en una inscripción, el lado", () => {
    expect(itemKey(item({ source: "REGISTRATION", refId: "r9", slot: "partner" }))).toBe("REGISTRATION-r9-partner");
    expect(itemKey(item({ source: "BOOKING", refId: "b9" }))).toBe("BOOKING-b9-");
  });

  it("el aviso dice de quién es el cobro", () => {
    expect(itemSubject(item({ source: "BOOKING" }), "Carlos")).toBe("Reserva de Carlos");
    expect(itemSubject(item({ source: "REGISTRATION" }), "Luis")).toBe("Inscripción de Luis");
    expect(itemSubject(item({ source: "VOUCHER" }), "Marta")).toBe("Bono de Marta");
    expect(itemSubject(item({ source: "SALE" }), "Ana")).toBe("Compra de Ana");
    expect(itemSubject(item({ source: "CLUB_DEBT" }), "Ana")).toBe("Deuda de Ana");
    expect(itemSubject(item({ source: "SCHOOL_FEE" }), "Marta")).toBe("Cuota de Marta");
    expect(itemSubject(item({ source: "PRIVATE_CLASS" }), "Pablo")).toBe("Clase privada de Pablo");
  });
});

describe("cobrar a un jugador de una inscripción (registrationCollectRequest)", () => {
  const registration = item({ source: "REGISTRATION", refId: "reg-1", slot: "partner", playerId: "u-bea", amountCents: 1500 });

  beforeEach(() => vi.clearAllMocks());

  it("una inscripción cobrada por Bizum lleva el móvil (bizumPartnerId)", async () => {
    await registrationCollectRequest(registration, "BIZUM", 1500, "s1");
    expect(adminService.registrations.updatePayment).toHaveBeenCalledWith("reg-1", {
      paid: true, paymentMethod: "BIZUM", paidAmountCents: 1500, bizumPartnerId: "s1", player: "partner", playerId: "u-bea",
      expected: { paid: false },
    });
  });

  it("siempre cobra «solo si sigue sin cobrar» (`expected: { paid: false }`): si otro aparato lo cobró entretanto, el back da 409 en vez de pisarlo", async () => {
    await registrationCollectRequest(registration, "CASH", 1500);
    await registrationCollectRequest(item({ source: "REGISTRATION", refId: "reg-2", playerId: "u-ana" }), "BIZUM", 1000, null, true);
    for (const call of vi.mocked(adminService.registrations.updatePayment).mock.calls) {
      expect(call[1]).toHaveProperty("expected", { paid: false });
    }
  });

  it("con efectivo o sin móvil elegido, no manda bizumPartnerId", async () => {
    await registrationCollectRequest(registration, "CASH", 1500, "s1");
    await registrationCollectRequest(registration, "BIZUM", 1500);
    for (const call of vi.mocked(adminService.registrations.updatePayment).mock.calls) {
      expect(call[1]).not.toHaveProperty("bizumPartnerId");
    }
  });

  it("el Bizum al móvil del club manda bizumPartnerId: null", async () => {
    await registrationCollectRequest(registration, "BIZUM", 1500, null);
    expect(adminService.registrations.updatePayment).toHaveBeenCalledWith(
      "reg-1",
      expect.objectContaining({ paymentMethod: "BIZUM", bizumPartnerId: null }),
    );
  });

  it("«Cobrar igualmente» (confirmNewPayment) lo manda solo cuando se pide", async () => {
    await registrationCollectRequest(registration, "CASH", 1500, undefined, true);
    expect(adminService.registrations.updatePayment).toHaveBeenCalledWith("reg-1", {
      paid: true, paymentMethod: "CASH", paidAmountCents: 1500, player: "partner", playerId: "u-bea", expected: { paid: false },
      confirmNewPayment: true,
    });
    await registrationCollectRequest(registration, "CASH", 1500, undefined, false);
    expect(vi.mocked(adminService.registrations.updatePayment).mock.calls[1][1]).not.toHaveProperty("confirmNewPayment");
  });

  it("sin lado en la línea, cobra al titular", async () => {
    await registrationCollectRequest(item({ source: "REGISTRATION", refId: "reg-2", playerId: "u-ana" }), "CASH", 1000);
    expect(adminService.registrations.updatePayment).toHaveBeenCalledWith(
      "reg-2",
      expect.objectContaining({ player: "titular", playerId: "u-ana" }),
    );
  });
});

describe("los datos de una cuota y de una clase privada", () => {
  it("la cuota sale de su línea: el cliente de la persona, el grupo del concepto, el mes del día 1 y lo que falta", () => {
    const fee = feeOfItem(
      person({ name: "Marta", customerId: "cc9" }),
      item({ source: "SCHOOL_FEE", refId: "f9", concept: "Cuota Iniciación · 2026-11", date: "2026-10-31T23:00:00.000Z", amountCents: 4500 }),
      "Europe/Madrid",
    );
    expect(fee).toEqual({
      feeId: "f9", clubCustomerId: "cc9", customerName: "Marta", groupName: "Iniciación", month: "2026-11", pendingCents: 4500,
    });
  });

  it("un concepto que no tiene esa forma pasa entero como grupo", () => {
    const fee = feeOfItem(
      person({ name: "Marta", customerId: "cc9" }),
      item({ source: "SCHOOL_FEE", concept: "Matrícula", date: "2026-10-31T23:00:00.000Z" }),
      "Europe/Madrid",
    );
    expect(fee?.groupName).toBe("Matrícula");
  });

  it("sin cliente no hay cuota que cobrar", () => {
    expect(feeOfItem(person({ customerId: null }), item({ source: "SCHOOL_FEE" }), "Europe/Madrid")).toBeNull();
  });

  it("la clase privada: cuándo (en la zona del club) y cuál", () => {
    expect(
      privateClassSubtitle({ date: "2026-11-09T16:00:00.000Z", concept: "Clase privada Pista 2" }, "Europe/Madrid"),
    ).toMatch(/17:00 · Clase privada Pista 2$/);
  });
});
