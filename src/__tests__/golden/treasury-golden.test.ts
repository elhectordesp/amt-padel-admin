/**
 * Dorados de la tesorería (R4, E3b): la columna de lógica pura. Las filas de
 * `treasury-rows.ts` contra `lib/utils/treasury.ts`, con las cifras en céntimos
 * fijas. Una fila que cambia es una regla de dinero que cambia: no se edita
 * para que el test pase.
 */
import { describe, it, expect } from "vitest";
import {
  beforeStartBalance, countablePlaces, countDay, countDiffText, defaultSettleSide, defaultStatementRange,
  pendingSentence, pendingSettlements, placeKey, settleCountNote, settleAmountProblem, settleStartCents,
  settleTransfer, statementRangeProblem, transferProblem, withRunningBalance, writablePlaces,
} from "@/lib/utils/treasury";
import {
  BEFORE_START_ROWS, COUNT_DIFF_ROWS, OPENING_CENTS, PABLO, PLACES_ROWS, RANGE_ROWS, SETTLEMENT_ROWS,
  SETTLE_AMOUNT_ROWS, SETTLE_COUNT_NOTE_ROWS, SETTLE_TRANSFER_ROWS, STATEMENT_BALANCES, STATEMENT_ROWS,
  TRANSFER_PROBLEM_ROWS, placesOf,
} from "./treasury-rows";

describe("lugares: qué se ofrece para apuntar y para cuadrar", () => {
  it.each(PLACES_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const places = placesOf(row.pablo.heldCents, row.pablo.accountCents);
    expect(writablePlaces(places, row.active).map(placeKey)).toEqual(row.writable);
    expect(countablePlaces(places, row.active).map(placeKey)).toEqual(row.countable);
  });

  it("a un socio de baja no se le apunta nada nuevo, tenga saldo o no (el traspaso a él ni se ofrece)", () => {
    for (const row of PLACES_ROWS.filter((r) => !r.active.has(PABLO))) {
      const keys = writablePlaces(placesOf(row.pablo.heldCents, row.pablo.accountCents), row.active).map(placeKey);
      expect(keys.some((k) => k.endsWith(`:${PABLO}`))).toBe(false);
    }
  });
});

describe("saldar a un socio de baja: lo pendiente", () => {
  it.each(SETTLEMENT_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const items = pendingSettlements(row.partner);
    expect(items).toEqual(row.items);
    // Todo es positivo: lo que el club debe se dice con palabras, no con signo
    expect(items.every((i) => i.cents > 0)).toBe(true);
    expect(items.length === 0 ? "" : pendingSentence("Pablo", items)).toBe(row.sentence);
  });
});

describe("saldar a un socio de baja: de dónde a dónde va el dinero", () => {
  it.each(SETTLE_TRANSFER_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const place = row.kind === "owed" || row.kind === "has" ? "PARTNER_ACCOUNT" : "PARTNER_HELD";
    const item = { kind: row.kind, place, cents: 1, text: "", hint: "" } as const;
    expect(settleTransfer(item, PABLO, row.side)).toEqual({ from: row.from, to: row.to });
    expect(defaultSettleSide(row.kind)).toBe(row.defaultSide);
  });

  it("se abre con todo lo pendiente, hasta el tope de un traspaso", () => {
    expect(settleStartCents(20_000)).toBe(20_000);
    expect(settleStartCents(12_000_000)).toBe(10_000_000);
  });
});

describe("saldar a un socio de baja: el importe", () => {
  it.each(SETTLE_AMOUNT_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(settleAmountProblem(row.cents, row.pendingCents)).toBe(row.problem);
  });
});

describe("cuadre", () => {
  it.each(BEFORE_START_ROWS.map((row) => [row.name, row] as const))("antes del inicio: %s", (_name, row) => {
    expect(beforeStartBalance(row.lastCount, row.day)).toBe(row.cents);
  });

  it.each(COUNT_DIFF_ROWS.map((row) => [row.name, row] as const))("la diferencia: %s", (_name, row) => {
    expect(countDiffText(row.computedCents, row.countedCents)).toEqual({ diffCents: row.diffCents, text: row.text });
  });

  it.each(SETTLE_COUNT_NOTE_ROWS.map((row) => [row.name, row] as const))("el lugar de un socio de baja: %s", (_name, row) => {
    expect(settleCountNote("Pablo", row.balanceCents)).toBe(row.text);
  });

  it("«hasta hoy» y «hasta ayer» salen del día del club", () => {
    expect(countDay("today", "2026-12-15")).toBe("2026-12-15");
    expect(countDay("yesterday", "2026-12-15")).toBe("2026-12-14");
    expect(countDay("yesterday", "2027-01-01")).toBe("2026-12-31");
  });
});

describe("traspasos: lo que se puede guardar", () => {
  it.each(TRANSFER_PROBLEM_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(transferProblem(row.from, row.to)).toBe(row.problem);
  });
});

describe("extracto", () => {
  it.each(RANGE_ROWS.map((row) => [row.name, row] as const))("el rango: %s", (_name, row) => {
    expect(statementRangeProblem(row.from, row.to, row.startDate, row.today)).toBe(row.problem);
  });

  it("abre con los últimos 30 días, sin pasar del inicio de la tesorería", () => {
    expect(defaultStatementRange("2026-12-15", "2026-09-01")).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    expect(defaultStatementRange("2026-12-15", "2026-12-10")).toEqual({ from: "2026-12-10", to: "2026-12-15" });
  });

  it("el saldo corre sumando cada fila desde lo que había al abrir (la fila «Cuadre» ya trae lo que corrige)", () => {
    const rows = withRunningBalance(OPENING_CENTS, STATEMENT_ROWS);
    expect(rows.map((r) => r.balanceCents)).toEqual(STATEMENT_BALANCES);
    // El saldo al acabar es el de la última fila: abrir + todo lo movido
    expect(rows[rows.length - 1].balanceCents).toBe(OPENING_CENTS + STATEMENT_ROWS.reduce((t, r) => t + r.amountCents, 0));
  });
});
