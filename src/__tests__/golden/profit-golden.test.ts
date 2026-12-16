/**
 * Dorados de socios y reparto (R4, E3b): la columna de lógica pura. Las filas de
 * `profit-rows.ts` contra `lib/utils/profit.ts`, con las cifras en céntimos
 * fijas. El valor del «disponible» lo da el back; aquí se prueba que el front lo
 * enseña tal cual y que `availableRows` resta el fondo (`profit.ts:150`).
 */
import { describe, it, expect } from "vitest";
import {
  availableRows, buildShareLines, canShare, defaultSharesMonth, equalShares, monthPartners, monthPending,
  monthSuggested, partnerLabel, sharesMonthProblem, sharesProblem, suggestedTexts,
} from "@/lib/utils/profit";
import {
  AVAILABLE_NO_FUND, AVAILABLE_ROWS, AVAILABLE_WITH_FUND, EQUAL_SHARES_ROWS, MONTH_PARTNERS, MONTH_ROWS, OCTOBER,
  PARTNER_LABELS, SHARES_MONTH_ROWS, SHARES_PROBLEM_ROWS, SHARE_LINES_ROWS,
} from "./profit-rows";

describe("meses: qué se puede repartir", () => {
  it.each(MONTH_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(monthPending(row.month)).toBe(row.pending);
    expect(monthSuggested(row.month)).toBe(row.suggested);
    expect(canShare(row.month)).toBe(row.canShare);
    expect(suggestedTexts(row.month.parts)).toEqual(row.texts);
  });

  it("un mes sin acabar nunca se reparte, aunque tenga pendiente", () => {
    const december = MONTH_ROWS.find((r) => !r.month.ended);
    expect(december && monthPending(december.month)).toBeGreaterThan(0);
    expect(december && canShare(december.month)).toBe(false);
  });

  it("los socios de la tabla salen una vez y en orden, con el de baja marcado", () => {
    expect(monthPartners(MONTH_ROWS.map((r) => r.month))).toEqual(MONTH_PARTNERS);
  });

  it.each(PARTNER_LABELS.map((row) => [row.label, row] as const))("el nombre de un socio: %s", (_name, row) => {
    expect(partnerLabel(row.person)).toBe(row.label);
  });
});

describe("«Repartir»: lo que se escribe", () => {
  it.each(SHARE_LINES_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    const built = buildShareLines(row.month.parts, row.texts, row.availableCents);
    expect(built.lines).toEqual(row.lines);
    expect(built.totalCents).toBe(row.totalCents);
    expect(built.errors).toEqual(row.errors);
    expect(built.problem).toBe(row.problem);
  });

  it("lo sugerido del mes acabado siempre se puede repartir si hay dinero", () => {
    const built = buildShareLines(OCTOBER.parts, suggestedTexts(OCTOBER.parts), AVAILABLE_WITH_FUND.availableCents);
    expect(built.problem).toBeNull();
    expect(built.totalCents).toBe(monthSuggested(OCTOBER));
  });
});

/**
 * `availableRows` devuelve `-0` en una resta que vale 0 (`-a.fundCents` con el fondo a 0): no se ve
 * (`signedCents(-0)` dice «0,00 €» y `-0 < 0` es falso), así que se compara como 0 (`+ 0` lo normaliza).
 */
const plain = (cents: number) => cents + 0;

describe("el dinero disponible: se enseña lo que da el back, con el fondo restado", () => {
  it.each(AVAILABLE_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(availableRows(row.available).map(({ key, label, cents }) => ({ key, label, cents: plain(cents) }))).toEqual(row.rows);
    // Las filas, con su signo, suman lo que dice el back: el front no tiene otro cálculo
    expect(availableRows(row.available).reduce((t, r) => t + r.cents, 0)).toBe(row.available.availableCents);
  });

  it("con fondo, el disponible es el de sin fondo menos el fondo; sin fondo, la fila vale 0", () => {
    const fund = (a: typeof AVAILABLE_NO_FUND) => plain(availableRows(a).find((r) => r.key === "fund")?.cents ?? NaN);
    expect(fund(AVAILABLE_NO_FUND)).toBe(0);
    expect(fund(AVAILABLE_WITH_FUND)).toBe(-AVAILABLE_WITH_FUND.fundCents);
    expect(AVAILABLE_NO_FUND.availableCents - AVAILABLE_WITH_FUND.availableCents).toBe(AVAILABLE_WITH_FUND.fundCents);
  });

  it("la cuenta de los socios con el club suma si tienen dinero del club y resta si se les debe", () => {
    const accounts = (cents: number) =>
      availableRows({ ...AVAILABLE_NO_FUND, partnerAccountsCents: cents }).find((r) => r.key === "accts")?.cents;
    expect(accounts(-8_000)).toBe(-8_000);
    expect(accounts(8_000)).toBe(8_000);
  });
});

describe("las partes de los socios", () => {
  it.each(SHARES_PROBLEM_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(sharesProblem(row.texts)).toBe(row.problem);
  });

  it.each(EQUAL_SHARES_ROWS.map((row) => [`${row.count} socios`, row] as const))("a partes iguales: %s", (_name, row) => {
    expect(equalShares(row.count)).toEqual(row.bps);
    if (row.count > 0) expect(row.bps.reduce((t, b) => t + b, 0)).toBe(10_000);
  });

  it.each(SHARES_MONTH_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(defaultSharesMonth(row.lockedUntil, row.current)).toBe(row.start);
    expect(sharesMonthProblem(row.asked, row.lockedUntil)).toBe(row.problem);
  });
});
