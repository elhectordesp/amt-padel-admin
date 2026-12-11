/**
 * Los formatos del panel (spec R1 §5.6 y §7-11), siempre con la zona horaria
 * del club explícita. Los tests corren en la hora de Madrid (vitest.config.ts):
 * las zonas de otro sitio prueban que no se usa la del aparato.
 */
import { describe, it, expect } from "vitest";
import {
  formatAmountCents,
  formatCount,
  formatDateLong,
  formatDateShort,
  formatDateTimeShort,
  formatAmountEuros,
  formatMinutes,
  formatOrdinal,
  formatPercent,
  formatPhone,
  formatRelative,
  formatTime,
  formatTimeRange,
} from "../../../lib/format";

const MADRID = "Europe/Madrid";
const NOW = new Date("2026-12-09T11:00:00Z"); // miércoles 9 de diciembre de 2026, 12:00 en Madrid
const THU_8 = "2026-12-03T07:00:00Z";         // jueves 3 de diciembre, 08:00 en Madrid

describe("fechas y horas", () => {
  it("fecha y hora cortas: «jue 3 dic, 08:00», sin la coma de Intl tras el día", () => {
    expect(formatDateTimeShort(THU_8, MADRID, NOW)).toBe("jue 3 dic, 08:00");
  });

  it("con la zona del club explícita, no la del aparato", () => {
    expect(formatDateTimeShort(THU_8, "America/New_York", NOW)).toBe("jue 3 dic, 02:00");
    expect(formatDateTimeShort("2026-12-03T23:30:00Z", MADRID, NOW)).toBe("vie 4 dic, 00:30");
  });

  it("fecha corta: «jue 3 dic»; de otro año, «3 sept 2027» (el mes abreviado de ICU)", () => {
    expect(formatDateShort(THU_8, MADRID, NOW)).toBe("jue 3 dic");
    expect(formatDateShort("2027-09-03T10:00:00Z", MADRID, NOW)).toBe("3 sept 2027");
    expect(formatDateTimeShort("2027-09-03T10:00:00Z", MADRID, NOW)).toBe("3 sept 2027, 12:00");
  });

  it("el año en curso es el de la zona del club (Nochevieja en UTC ya es año nuevo en Madrid)", () => {
    const newYear = "2026-12-31T23:30:00Z"; // 1 ene 2027, 00:30 en Madrid
    expect(formatDateShort(newYear, MADRID, new Date("2027-01-01T08:00:00Z"))).toBe("vie 1 ene");
  });

  it("fecha larga: «Jueves, 3 de diciembre», con la primera en mayúscula", () => {
    expect(formatDateLong(THU_8, MADRID)).toBe("Jueves, 3 de diciembre");
  });

  it("hora y franja: «08:00» y «10:00–11:30», con raya corta y sin espacios", () => {
    expect(formatTime(THU_8, MADRID)).toBe("08:00");
    expect(formatTimeRange("2026-12-03T09:00:00Z", "2026-12-03T10:30:00Z", MADRID)).toBe("10:00–11:30");
  });

  it("relativo: «hoy, 10:00», «mañana, 09:00», «ayer, 18:30»; otro día, fecha y hora cortas", () => {
    expect(formatRelative("2026-12-09T09:00:00Z", MADRID, NOW)).toBe("hoy, 10:00");
    expect(formatRelative("2026-12-10T08:00:00Z", MADRID, NOW)).toBe("mañana, 09:00");
    expect(formatRelative("2026-12-08T17:30:00Z", MADRID, NOW)).toBe("ayer, 18:30");
    expect(formatRelative(THU_8, MADRID, NOW)).toBe("jue 3 dic, 08:00");
  });

  it("relativo con la zona del club: a las 00:30 de Madrid ya es «hoy», aunque en UTC sea ayer", () => {
    const now = new Date("2026-12-09T23:30:00Z"); // 10 dic, 00:30 en Madrid
    expect(formatRelative("2026-12-09T23:15:00Z", MADRID, now)).toBe("hoy, 00:15");
  });

  it("duración: el helper de siempre", () => {
    expect(formatMinutes(90)).toBe("1 h 30 min");
    expect(formatMinutes(45)).toBe("45 min");
  });
});

describe("importes", () => {
  it("dos decimales, espacio antes del € y miles desde 1.000: «1.101,00 €»", () => {
    expect(formatAmountEuros(20)).toBe("20,00 €");
    expect(formatAmountEuros(1101)).toBe("1.101,00 €");
    expect(formatAmountEuros(1234567.5)).toBe("1.234.567,50 €");
    expect(formatAmountCents(110100)).toBe("1.101,00 €");
    expect(formatAmountCents(2000)).toBe("20,00 €");
  });

  it("negativo con el signo menos U+2212: «−2,50 €»", () => {
    expect(formatAmountEuros(-2.5)).toBe("−2,50 €");
    expect(formatAmountCents(-250)).toBe("−2,50 €");
  });

  it("lo que redondea a cero no lleva signo", () => {
    expect(formatAmountEuros(-0.004)).toBe("0,00 €");
    expect(formatAmountCents(0)).toBe("0,00 €");
  });
});

describe("porcentaje, teléfono, plurales y ordinales", () => {
  it("porcentaje con espacio, como Intl: «64 %»", () => {
    expect(formatPercent(64)).toBe("64 %");
    expect(formatPercent(57)).toBe("57 %");
  });

  it("teléfono en grupos de 3; lo que no es un móvil o fijo español, tal cual", () => {
    expect(formatPhone("612345678")).toBe("612 345 678");
    expect(formatPhone(" 612-34-56-78 ")).toBe("612 345 678");
    expect(formatPhone("+34612345678")).toBe("+34 612 345 678");
    expect(formatPhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });

  it("plurales: «1 ausente» y «5 ausentes» (hoy sale «1 ausentes»)", () => {
    expect(formatCount(1, "ausente", "ausentes")).toBe("1 ausente");
    expect(formatCount(5, "ausente", "ausentes")).toBe("5 ausentes");
    expect(formatCount(0, "ausente", "ausentes")).toBe("0 ausentes");
    expect(formatCount(1000, "reserva", "reservas")).toBe("1.000 reservas");
  });

  it("ordinal con punto: «1.ª» y «1.º»", () => {
    expect(`En espera · ${formatOrdinal(1, "feminine")}`).toBe("En espera · 1.ª");
    expect(formatOrdinal(3, "masculine")).toBe("3.º");
  });
});
