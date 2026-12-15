/**
 * Dorados de los importes de las inscripciones (R3, E1): lo que paga cada
 * jugador y lo cobrado, pendiente y total de las parejas con plaza. Las filas
 * están en `registration-money-rows.ts`; esto las comprueba contra la lógica
 * que ya usan la mesa y la ficha, sin tocarla.
 */
import { describe, it, expect } from "vitest";

import { playerShareCents } from "@/lib/utils/payment-methods";
import { paymentTotals } from "@/lib/utils/registration-amounts";
import { pairsSummary } from "@/lib/utils/registration-pairs";
import { SHARE_ROWS, TOTALS_ROWS, registrationFor } from "./registration-money-rows";

describe("lo que paga cada jugador", () => {
  it.each(SHARE_ROWS)("una pareja de %s € paga %s céntimos por jugador", (price, cents) => {
    expect(playerShareCents(price)).toBe(cents);
  });
});

describe("lo cobrado, lo pendiente y el total de las parejas", () => {
  it.each(TOTALS_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    // Cada fila de la tabla es una pareja distinta: no se agrupan por jugadores
    const pairs = row.registrations.map((context) => {
      const primary = registrationFor(context);
      return { status: primary.status, primary };
    });
    expect(paymentTotals(pairs, { perPlayer: row.perPlayer })).toEqual(row.totals);
    expect(pairsSummary(pairs)).toBe(row.summary);
  });
});
