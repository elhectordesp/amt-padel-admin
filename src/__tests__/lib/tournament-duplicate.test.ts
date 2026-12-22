/**
 * Las fechas al duplicar: el inicio de la copia (el escrito o el del original
 * un año después) y cuándo el fin queda antes, como lo rechazaría el back.
 */
import { describe, it, expect } from "vitest";
import {
  DUPLICATE_DEFAULT_SHIFT_DAYS,
  TOURNAMENT_END_BEFORE_START_MESSAGE,
  duplicateDatesIssue,
  duplicateStartDay,
} from "@/lib/utils/tournament-duplicate";

const original = { startDate: "2026-12-04T09:00:00.000Z" };

describe("duplicateStartDay", () => {
  it("el escrito, si lo hay", () => {
    expect(duplicateStartDay(original, "2027-03-05")).toBe("2027-03-05");
  });

  it("sin él, el del original un año después (365 días, como el back)", () => {
    expect(DUPLICATE_DEFAULT_SHIFT_DAYS).toBe(365);
    expect(duplicateStartDay(original, "")).toBe("2027-12-04");
  });

  it("cuenta los 365 días, no el año de calendario (2028 es bisiesto)", () => {
    expect(duplicateStartDay({ startDate: "2027-03-01T09:00:00.000Z" }, "")).toBe("2028-02-29");
  });

  it("un original sin fecha válida: vacío", () => {
    expect(duplicateStartDay({ startDate: "" }, "")).toBe("");
  });
});

describe("duplicateDatesIssue", () => {
  it("sin fin no hay nada que comprobar", () => {
    expect(duplicateDatesIssue(original, "", "")).toBeNull();
    expect(duplicateDatesIssue(original, "2027-03-05", "")).toBeNull();
  });

  it("fin antes que inicio: el texto del back", () => {
    expect(TOURNAMENT_END_BEFORE_START_MESSAGE).toBe("La fecha de fin no puede ser anterior a la de inicio");
    expect(duplicateDatesIssue(original, "2027-03-10", "2027-03-05")).toBe(TOURNAMENT_END_BEFORE_START_MESSAGE);
  });

  it("fin igual al inicio (un día) o posterior: vale", () => {
    expect(duplicateDatesIssue(original, "2027-03-05", "2027-03-05")).toBeNull();
    expect(duplicateDatesIssue(original, "2027-03-05", "2027-03-06")).toBeNull();
  });

  it("solo el fin: se compara con el inicio que pondría el back", () => {
    expect(duplicateDatesIssue(original, "", "2027-12-03")).toBe(TOURNAMENT_END_BEFORE_START_MESSAGE);
    expect(duplicateDatesIssue(original, "", "2027-12-04")).toBeNull();
  });

  it("un original sin fecha válida y sin inicio escrito: no se puede comparar, lo decide el back", () => {
    expect(duplicateDatesIssue({ startDate: "" }, "", "2027-01-01")).toBeNull();
  });
});
