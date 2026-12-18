/**
 * Dorados del cuerpo de «Cobrar pareja» y de corregir el cobro (R3, E1): lo que
 * sale hacia `payPair` y `updatePayment`. Cada fila de `PAY_PAIR_ROWS` se prueba
 * contra `buildPayPairRequest` (la lógica común); las mismas filas, hechas en la
 * ventana de cobro, están en `inscripciones-a/pay-registration-dialog.test.tsx`.
 */
import { describe, it, expect } from "vitest";

import { buildPayPairRequest, buildUpdatePaymentRequest } from "@/lib/utils/registration-payment";
import {
  PARTNER_ID, PAY_PAIR_ROWS, TITULAR_ID, UPDATE_PAYMENT_ROWS,
  registrationFor,
} from "./registration-money-rows";

describe("buildPayPairRequest: el cuerpo de «Cobrar pareja»", () => {
  it.each(PAY_PAIR_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const body = buildPayPairRequest({
      registration: registrationFor(row.registration),
      players: row.action.players,
      method: row.action.method,
      amounts: row.action.amounts,
      receivers: row.action.receivers,
      confirmNewPayment: row.action.confirmNewPayment,
      skip: row.action.skip,
    });
    expect(body).toEqual(row.body);
  });

  it("un lado marcado sin importe no cobra el del otro: falla en vez de adivinar", () => {
    expect(() => buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "CASH", amounts: { titular: 1500 },
    })).toThrow("Falta el importe del compañero");
  });

  it("los lados traspasados no necesitan importe: se dejan fuera", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "CASH", amounts: { titular: 1500 }, skip: ["partner"],
    });
    expect(body).toEqual({ players: ["titular"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID });
  });

  it("`titularId` y `partnerId` van siempre (si la pareja cambió entretanto, el back da 409); sin compañero, no hay `partnerId`", () => {
    for (const row of PAY_PAIR_ROWS) {
      const body = buildPayPairRequest({
        registration: registrationFor(row.registration), players: row.action.players, method: row.action.method, amounts: row.action.amounts,
      });
      expect(body.titularId).toBe(TITULAR_ID);
      expect(body.partnerId).toBe(row.registration.solo ? undefined : PARTNER_ID);
    }
  });

  it("un Bizum sin la lista de móviles (sin Cuentas) no manda ninguno", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular", "partner"], method: "BIZUM", amounts: { titular: 1500, partner: 1500 },
    });
    expect(body).not.toHaveProperty("bizumPartnerId");
    expect(body).not.toHaveProperty("partnerBizumPartnerId");
  });

  it("con otro método que Bizum, los móviles que sobren no salen", () => {
    const body = buildPayPairRequest({
      registration: registrationFor({ status: "PENDING", paid: "none" }),
      players: ["titular"], method: "CASH", amounts: { titular: 1500 }, receivers: { titular: "s1" },
    });
    expect(body).not.toHaveProperty("bizumPartnerId");
  });
});

describe("buildUpdatePaymentRequest: el cuerpo de corregir el cobro de un jugador", () => {
  it.each(UPDATE_PAYMENT_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(buildUpdatePaymentRequest(row.input)).toEqual(row.body);
  });
});
