/**
 * Los formatos del panel (diseño nuevo, spec R1 §5.6): fechas, horas, importes,
 * porcentajes, teléfonos, plurales y ordinales. Las fechas y horas van siempre
 * en la zona horaria del club, indicada de forma explícita: así el servidor y
 * el navegador pintan el mismo texto (una causa del error #418).
 *
 * Las pantallas antiguas siguen con sus helpers (formatCents de
 * booking-price.ts, formatEuros de registration-amounts.ts…): estos los usa
 * cada pantalla al pasar al diseño nuevo. Los importes de aquí se llaman
 * distinto (formatAmountCents, formatAmountEuros) a propósito: dan otro texto
 * («1.101,00 €» frente a «1101,00 €») y un autoimport equivocado cambiaría
 * una pantalla antigua sin que nadie lo notara.
 */
import { addDaysToKey, capitalizeFirst, zonedDayKey, zonedTime } from "./utils/time-zone";

/** La duración: «90» → «1 h 30 min» (el helper que ya existe). */
export { formatMinutes } from "./utils/booking-rules";

type DateInput = string | Date;

const LOCALE = "es-ES";
/** Signo menos de verdad (U+2212), no el guion. */
const MINUS = "−";

/** Las piezas con nombre (día, mes…) de una fecha en la zona, sin los separadores de Intl. */
function dateParts(value: DateInput, timeZone: string, opts: Intl.DateTimeFormatOptions) {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const p of new Intl.DateTimeFormat(LOCALE, { ...opts, timeZone }).formatToParts(new Date(value))) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return parts;
}

const yearIn = (value: DateInput, timeZone: string) => zonedDayKey(value, timeZone).slice(0, 4);

/**
 * Fecha corta: «jue 3 dic»; si no es del año en curso, «3 dic 2027». Intl en
 * es-ES pone una coma tras el día de la semana («jue, 3 dic»): se compone
 * con las piezas para quitarla. El mes abreviado es el de ICU («sept»).
 */
export function formatDateShort(value: DateInput, timeZone: string, now: Date = new Date()): string {
  if (yearIn(value, timeZone) !== yearIn(now, timeZone)) {
    const p = dateParts(value, timeZone, { day: "numeric", month: "short", year: "numeric" });
    return `${p.day} ${p.month} ${p.year}`;
  }
  const p = dateParts(value, timeZone, { weekday: "short", day: "numeric", month: "short" });
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** Hora: «08:00», en 24 h. */
export function formatTime(value: DateInput, timeZone: string): string {
  return zonedTime(value, timeZone);
}

/** Franja: «10:00–11:30», con raya corta y sin espacios. */
export function formatTimeRange(start: DateInput, end: DateInput, timeZone: string): string {
  return `${formatTime(start, timeZone)}–${formatTime(end, timeZone)}`;
}

/** Fecha y hora cortas: «jue 3 dic, 08:00» (con el año si no es el en curso). */
export function formatDateTimeShort(value: DateInput, timeZone: string, now: Date = new Date()): string {
  return `${formatDateShort(value, timeZone, now)}, ${formatTime(value, timeZone)}`;
}

/** Fecha larga, para subtítulos: «Jueves, 3 de diciembre». */
export function formatDateLong(value: DateInput, timeZone: string): string {
  return capitalizeFirst(
    new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long", timeZone }).format(new Date(value)),
  );
}

/**
 * Relativo, para listas y Hoy: «hoy, 10:00», «mañana, 09:00», «ayer, 18:30».
 * Otro día, la fecha y hora cortas.
 */
export function formatRelative(value: DateInput, timeZone: string, now: Date = new Date()): string {
  const day = zonedDayKey(value, timeZone);
  const today = zonedDayKey(now, timeZone);
  const time = formatTime(value, timeZone);
  if (day === today) return `hoy, ${time}`;
  if (day === addDaysToKey(today, 1)) return `mañana, ${time}`;
  if (day === addDaysToKey(today, -1)) return `ayer, ${time}`;
  return formatDateTimeShort(value, timeZone, now);
}

// Siempre dos decimales y separador de miles desde 1.000: es-ES no agrupa las
// cifras de 4 dígitos por defecto («1101,00»)
const EUR = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });

/** Importe en céntimos: «20,00 €», «1.101,00 €», «−2,50 €». */
export function formatAmountCents(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? MINUS : "";
  return `${sign}${EUR.format(Math.abs(rounded) / 100)} €`;
}

/** Importe en euros: «20,00 €», «1.101,00 €», «−2,50 €». */
export function formatAmountEuros(euros: number): string {
  // Por céntimos: así −0,004 € no sale como «−0,00 €»
  return formatAmountCents(euros * 100);
}

const PERCENT = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 0 });

/** Porcentaje (de 0 a 100): «64 %», con el espacio que pone Intl. */
export function formatPercent(percent: number): string {
  return PERCENT.format(percent / 100);
}

/** Teléfono español en grupos de 3: «612 345 678», «+34 612 345 678». Otro, tal cual. */
export function formatPhone(phone: string): string {
  const m = /^(\+34)?(\d{3})(\d{3})(\d{3})$/.exec(phone.replace(/[\s.-]/g, ""));
  if (!m) return phone.trim();
  const groups = `${m[2]} ${m[3]} ${m[4]}`;
  return m[1] ? `${m[1]} ${groups}` : groups;
}

const PLURAL = new Intl.PluralRules(LOCALE);
const INTEGER = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0, useGrouping: "always" });

/** Cantidad con su palabra en singular o plural: «1 ausente», «5 ausentes». */
export function formatCount(count: number, one: string, other: string): string {
  return `${INTEGER.format(count)} ${PLURAL.select(count) === "one" ? one : other}`;
}

/** Ordinal con punto (norma de la RAE): «1.ª» (femenino) o «1.º» (masculino). */
export function formatOrdinal(n: number, gender: "feminine" | "masculine"): string {
  return `${INTEGER.format(n)}.${gender === "feminine" ? "ª" : "º"}`;
}
