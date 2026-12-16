/**
 * Dorados de socios y reparto (R4, E3b; contrato §7): una tabla de filas con las
 * cifras en céntimos fijas y lo que `lib/utils/profit.ts` tiene que decir en
 * cada una. La columna de lógica pura es `profit-golden.test.ts`; las pantallas
 * de A (`cuentas-a-profit*.test.tsx`) leen de aquí los mismos casos.
 *
 * El dinero «disponible» lo calcula el back (`club-profit.rules.ts`, con su spec
 * `club-profit.rules.spec.ts`): el front no lo recalcula. Aquí se fija que se
 * enseña lo que llega, con el fondo restado como una fila más (`availableRows`),
 * y lo que el front valida antes de mandar un reparto o unas partes.
 */
import type { ProfitAvailable, ProfitMonth, ProfitPart } from "@/lib/services/profit";

export const MARTA = "p-marta";
export const PABLO = "p-pablo";

const part = (partnerId: string, name: string, active: boolean, p: Partial<ProfitPart>): ProfitPart => ({
  partnerId, name, active, partCents: 0, sharedCents: 0, pendingCents: 0, overSharedCents: 0, suggestedCents: 0, ...p,
});

/** Octubre, acabado, con 1.000,00 € de beneficio: Marta ya cobró 200,00 € y Pablo (de baja) nada. */
export const OCTOBER: ProfitMonth = {
  period: "2026-10", ended: true, resultCents: 100_000,
  parts: [
    part(MARTA, "Marta", true, { partCents: 50_000, sharedCents: 20_000, pendingCents: 30_000, suggestedCents: 30_000 }),
    part(PABLO, "Pablo", false, { partCents: 50_000, pendingCents: 50_000, suggestedCents: 50_000 }),
  ],
};

/** Diciembre, sin acabar: ya se ve lo que toca, pero no se reparte ni se sugiere nada. */
export const DECEMBER: ProfitMonth = {
  period: "2026-12", ended: false, resultCents: 20_000,
  parts: [
    part(MARTA, "Marta", true, { partCents: 10_000, pendingCents: 10_000 }),
    part(PABLO, "Pablo", false, { partCents: 10_000, pendingCents: 10_000 }),
  ],
};

/** Noviembre, acabado y con pérdidas: reparte 0 y no se compensa. */
export const NOVEMBER_LOSS: ProfitMonth = {
  period: "2026-11", ended: true, resultCents: -30_000,
  parts: [part(MARTA, "Marta", true, {}), part(PABLO, "Pablo", false, {})],
};

/** Septiembre, acabado y ya cobrado entero. */
export const SEPTEMBER_DONE: ProfitMonth = {
  period: "2026-09", ended: true, resultCents: 40_000,
  parts: [
    part(MARTA, "Marta", true, { partCents: 20_000, sharedCents: 20_000 }),
    part(PABLO, "Pablo", false, { partCents: 20_000, sharedCents: 20_000, overSharedCents: 500 }),
  ],
};

export interface MonthRow {
  name:      string;
  month:     ProfitMonth;
  pending:   number;
  suggested: number;
  canShare:  boolean;
  /** Lo que se escribe en los campos al abrir «Repartir» (`suggestedTexts`). */
  texts:     Record<string, string>;
}

export const MONTH_ROWS: MonthRow[] = [
  {
    name: "mes acabado con algo pendiente: se reparte, con lo sugerido en los campos",
    month: OCTOBER, pending: 80_000, suggested: 80_000, canShare: true,
    texts: { [MARTA]: "300,00", [PABLO]: "500,00" },
  },
  {
    name: "mes sin acabar: no se reparte ni se sugiere nada",
    month: DECEMBER, pending: 20_000, suggested: 0, canShare: false,
    texts: { [MARTA]: "", [PABLO]: "" },
  },
  {
    name: "mes acabado con pérdidas: nada pendiente, no se reparte",
    month: NOVEMBER_LOSS, pending: 0, suggested: 0, canShare: false,
    texts: { [MARTA]: "", [PABLO]: "" },
  },
  {
    name: "mes acabado y cobrado entero: no se reparte",
    month: SEPTEMBER_DONE, pending: 0, suggested: 0, canShare: false,
    texts: { [MARTA]: "", [PABLO]: "" },
  },
];

/** Los socios de la tabla de meses, sin repetir y en el orden en que llegan, con Pablo de baja. */
export const MONTH_PARTNERS = [
  { partnerId: MARTA, name: "Marta", active: true },
  { partnerId: PABLO, name: "Pablo", active: false },
];

export const PARTNER_LABELS: { person: { name: string; active: boolean }; label: string }[] = [
  { person: { name: "Marta", active: true }, label: "Marta" },
  { person: { name: "Pablo", active: false }, label: "Pablo (de baja)" },
];

// ── Lo que se escribe en «Repartir» ─────────────────────────────────────────

export interface ShareLinesRow {
  name:           string;
  month:          ProfitMonth;
  texts:          Record<string, string>;
  availableCents: number;
  lines:          { partnerId: string; amountCents: number }[];
  totalCents:     number;
  errors:         Record<string, string>;
  problem:        string | null;
}

export const SHARE_LINES_ROWS: ShareLinesRow[] = [
  {
    name: "lo sugerido, con dinero de sobra",
    month: OCTOBER, texts: { [MARTA]: "300,00", [PABLO]: "500,00" }, availableCents: 100_000,
    lines: [{ partnerId: MARTA, amountCents: 30_000 }, { partnerId: PABLO, amountCents: 50_000 }],
    totalCents: 80_000, errors: {}, problem: null,
  },
  {
    name: "la suma justo igual al disponible vale",
    month: OCTOBER, texts: { [MARTA]: "300,00", [PABLO]: "500,00" }, availableCents: 80_000,
    lines: [{ partnerId: MARTA, amountCents: 30_000 }, { partnerId: PABLO, amountCents: 50_000 }],
    totalCents: 80_000, errors: {}, problem: null,
  },
  {
    name: "la suma pasa del disponible en un céntimo",
    month: OCTOBER, texts: { [MARTA]: "300,00", [PABLO]: "500,00" }, availableCents: 79_999,
    lines: [{ partnerId: MARTA, amountCents: 30_000 }, { partnerId: PABLO, amountCents: 50_000 }],
    totalCents: 80_000, errors: {}, problem: "Solo hay 799,99 € disponibles para repartir",
  },
  {
    name: "disponible negativo: se dice 0,00 €, nunca un saldo con signo",
    month: OCTOBER, texts: { [MARTA]: "300,00" }, availableCents: -5_000,
    lines: [{ partnerId: MARTA, amountCents: 30_000 }],
    totalCents: 30_000, errors: {}, problem: "Solo hay 0,00 € disponibles para repartir",
  },
  {
    name: "un socio solo, el otro vacío: vale",
    month: OCTOBER, texts: { [MARTA]: "100", [PABLO]: "" }, availableCents: 100_000,
    lines: [{ partnerId: MARTA, amountCents: 10_000 }],
    totalCents: 10_000, errors: {}, problem: null,
  },
  {
    name: "un importe pasa de lo pendiente de su socio: el error es de ese socio y no hay problema general",
    month: OCTOBER, texts: { [MARTA]: "300,01", [PABLO]: "500,00" }, availableCents: 100_000,
    lines: [{ partnerId: PABLO, amountCents: 50_000 }],
    totalCents: 50_000, errors: { [MARTA]: "No puede pasar de lo pendiente (300,00 €)" }, problem: null,
  },
  {
    name: "lo escrito no es un importe",
    month: OCTOBER, texts: { [MARTA]: "abc", [PABLO]: "" }, availableCents: 100_000,
    lines: [], totalCents: 0, errors: { [MARTA]: "Escribe un importe válido (por ejemplo 120,00)" }, problem: null,
  },
  {
    name: "todo vacío: hace falta al menos un socio",
    month: OCTOBER, texts: { [MARTA]: "", [PABLO]: "" }, availableCents: 100_000,
    lines: [], totalCents: 0, errors: {}, problem: "Escribe el importe de al menos un socio",
  },
  {
    name: "un 0 se salta: tampoco cuenta como importe",
    month: OCTOBER, texts: { [MARTA]: "0", [PABLO]: "0,00" }, availableCents: 100_000,
    lines: [], totalCents: 0, errors: {}, problem: "Escribe el importe de al menos un socio",
  },
];

// ── El dinero disponible, con el fondo restado ──────────────────────────────

/** Sin fondo: 1.500,00 + 3.200,00 + 50,00 − 80,00 − 120,00 − 45,00 − 300,00 = 4.205,00 €. */
export const AVAILABLE_NO_FUND: ProfitAvailable = {
  cashCents: 150_000, bankCents: 320_000, heldCents: 5_000, partnerAccountsCents: -8_000,
  coachesOwedCents: 12_000, unpaidExpensesCents: 4_500, fundCents: 0, reserveCents: 30_000,
  availableCents: 420_500,
};

/** Con un fondo de 250,00 €: el mismo club, con ese dinero apartado, no se reparte. */
export const AVAILABLE_WITH_FUND: ProfitAvailable = { ...AVAILABLE_NO_FUND, fundCents: 25_000, availableCents: 395_500 };

export interface AvailableRowsRow {
  name:      string;
  available: ProfitAvailable;
  /** Cada fila con su signo, en el orden en que el back las aplica. */
  rows:      { key: string; label: string; cents: number }[];
}

export const AVAILABLE_ROWS: AvailableRowsRow[] = [
  {
    name: "sin fondo: la fila del fondo sale a 0",
    available: AVAILABLE_NO_FUND,
    rows: [
      { key: "cash", label: "Caja", cents: 150_000 },
      { key: "bank", label: "Banco", cents: 320_000 },
      { key: "held", label: "Lo que guardan los socios", cents: 5_000 },
      { key: "accts", label: "Cuentas de los socios con el club", cents: -8_000 },
      { key: "coach", label: "Debido a entrenadores", cents: -12_000 },
      { key: "unpaid", label: "Gastos sin pagar", cents: -4_500 },
      { key: "fund", label: "Fondo (no se reparte)", cents: 0 },
      { key: "reserve", label: "Colchón", cents: -30_000 },
    ],
  },
  {
    name: "con fondo de 250,00 €: resta del disponible, como el colchón",
    available: AVAILABLE_WITH_FUND,
    rows: [
      { key: "cash", label: "Caja", cents: 150_000 },
      { key: "bank", label: "Banco", cents: 320_000 },
      { key: "held", label: "Lo que guardan los socios", cents: 5_000 },
      { key: "accts", label: "Cuentas de los socios con el club", cents: -8_000 },
      { key: "coach", label: "Debido a entrenadores", cents: -12_000 },
      { key: "unpaid", label: "Gastos sin pagar", cents: -4_500 },
      { key: "fund", label: "Fondo (no se reparte)", cents: -25_000 },
      { key: "reserve", label: "Colchón", cents: -30_000 },
    ],
  },
];

// ── Las partes de los socios ────────────────────────────────────────────────

export interface SharesProblemRow {
  name:    string;
  texts:   string[];
  problem: string | null;
}

export const SHARES_PROBLEM_ROWS: SharesProblemRow[] = [
  { name: "50 y 50 suman 100 %", texts: ["50", "50"], problem: null },
  { name: "con coma decimal: 33,34 + 33,33 + 33,33", texts: ["33,34", "33,33", "33,33"], problem: null },
  { name: "con punto decimal: 12.5 + 87.5", texts: ["12.5", "87.5"], problem: null },
  { name: "con el signo %: 60 % + 40 %", texts: ["60 %", "40%"], problem: null },
  { name: "un solo socio con el 100 %", texts: ["100"], problem: null },
  { name: "50 y 40 no suman 100 %", texts: ["50", "40"], problem: "Los porcentajes suman 90 %: tienen que sumar 100 %" },
  { name: "33,33 tres veces: 99,99 %", texts: ["33,33", "33,33", "33,33"], problem: "Los porcentajes suman 99,99 %: tienen que sumar 100 %" },
  { name: "60 y 50 pasan de 100 %", texts: ["60", "50"], problem: "Los porcentajes suman 110 %: tienen que sumar 100 %" },
  { name: "lo escrito no es un porcentaje", texts: ["abc", "100"], problem: "Escribe un porcentaje válido en cada socio (de 0 a 100, por ejemplo 33,33)" },
  { name: "un porcentaje de más de 100", texts: ["100,5"], problem: "Escribe un porcentaje válido en cada socio (de 0 a 100, por ejemplo 33,33)" },
  { name: "un campo vacío", texts: ["50", ""], problem: "Escribe un porcentaje válido en cada socio (de 0 a 100, por ejemplo 33,33)" },
];

/** «A partes iguales»: el resto va a los primeros y siempre suma 10.000. */
export const EQUAL_SHARES_ROWS: { count: number; bps: number[] }[] = [
  { count: 0, bps: [] },
  { count: 1, bps: [10_000] },
  { count: 2, bps: [5_000, 5_000] },
  { count: 3, bps: [3_334, 3_333, 3_333] },
  { count: 7, bps: [1_429, 1_429, 1_429, 1_429, 1_428, 1_428, 1_428] },
];

/** Desde qué mes valen unas partes nuevas, y si el mes elegido vale. */
export interface SharesMonthRow {
  name:        string;
  lockedUntil: string | null;
  current:     string;
  /** El mes con el que se abre el formulario (`defaultSharesMonth`). */
  start:       string;
  /** El mes que se escribe y lo que se dice de él (`sharesMonthProblem`). */
  asked:       string;
  problem:     string | null;
}

export const SHARES_MONTH_ROWS: SharesMonthRow[] = [
  { name: "sin repartos: se propone el mes actual", lockedUntil: null, current: "2026-12", start: "2026-12", asked: "2026-12", problem: null },
  { name: "con repartos hasta octubre: se propone noviembre", lockedUntil: "2026-10", current: "2026-12", start: "2026-11", asked: "2026-11", problem: null },
  {
    name: "empezar en el último mes con repartos no vale",
    lockedUntil: "2026-10", current: "2026-12", start: "2026-11", asked: "2026-10",
    problem: "Ya hay repartos hasta octubre de 2026: las partes solo pueden empezar después",
  },
  { name: "el año salta: repartos hasta diciembre, se propone enero", lockedUntil: "2026-12", current: "2026-12", start: "2027-01", asked: "2027-01", problem: null },
  { name: "un mes mal escrito", lockedUntil: null, current: "2026-12", start: "2026-12", asked: "2026-13", problem: "Elige el mes desde el que valen las partes" },
];
