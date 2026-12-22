/**
 * Dorados de la tesorería (R4, E3b; contrato §7): una tabla de filas con las
 * cifras fijas en céntimos y lo que `lib/utils/treasury.ts` tiene que decir en
 * cada una. La columna de lógica pura es `treasury-golden.test.ts`; las ventanas
 * de A (`cuentas-a-treasury*.test.tsx`) leen de aquí los mismos casos.
 *
 * Dos socios: Marta, activa, y Pablo, de baja. La baja no borra su dinero: lo
 * que guarda o tiene en su cuenta sigue en el club hasta saldarlo, y mientras
 * tanto solo admite lo que lo salda (`club-treasury-moves.service.ts:134-195`).
 * El back es el que decide (traspaso a un socio de baja, cuadre anterior al
 * último): aquí se fija lo que el front ofrece y calcula antes de mandarlo.
 */
import type { PartnerTreasury, PlaceBalance, StatementRow } from "@/lib/services/treasury";

export const MARTA = "p-marta";
export const PABLO = "p-pablo";

/** Los socios activos de las filas: solo Marta. */
export const ACTIVE = new Set([MARTA]);

/** La caja y el banco del club, y lo que tiene Marta (activa) en sus dos lugares. */
const CASH: PlaceBalance = { place: "CASH", partnerId: null, label: "Caja", balanceCents: 150_000, lastCount: null };
const BANK: PlaceBalance = { place: "BANK", partnerId: null, label: "Banco", balanceCents: 320_000, lastCount: null };
const MARTA_HELD: PlaceBalance = {
  place: "PARTNER_HELD", partnerId: MARTA, label: "Guarda Marta", balanceCents: 5_000, lastCount: null,
};
const MARTA_ACCOUNT: PlaceBalance = {
  place: "PARTNER_ACCOUNT", partnerId: MARTA, label: "Cuenta de Marta", balanceCents: 0, lastCount: null,
};

/** Los seis lugares del club, con Pablo (de baja) con lo que se le pasa. */
export function placesOf(pabloHeldCents: number, pabloAccountCents: number): PlaceBalance[] {
  return [
    CASH, BANK, MARTA_HELD, MARTA_ACCOUNT,
    { place: "PARTNER_HELD", partnerId: PABLO, label: "Guarda Pablo", balanceCents: pabloHeldCents, lastCount: null },
    { place: "PARTNER_ACCOUNT", partnerId: PABLO, label: "Cuenta de Pablo", balanceCents: pabloAccountCents, lastCount: null },
  ];
}

export const key = (p: { place: string; partnerId: string | null }): string => (p.partnerId ? `${p.place}:${p.partnerId}` : p.place);

// ── Lo que se ofrece para apuntar y para cuadrar ────────────────────────────

export interface PlacesRow {
  name:     string;
  /** Lo que guarda Pablo y lo que tiene (+) o se le debe (−) en su cuenta. */
  pablo:    { heldCents: number; accountCents: number };
  /** Los socios activos de la fila. */
  active:   ReadonlySet<string>;
  /** Los lugares en los que se puede apuntar algo nuevo (`writablePlaces`). */
  writable: string[];
  /** Los lugares que se pueden cuadrar (`countablePlaces`). */
  countable: string[];
}

const BASE = ["CASH", "BANK", `PARTNER_HELD:${MARTA}`, `PARTNER_ACCOUNT:${MARTA}`];

export const PLACES_ROWS: PlacesRow[] = [
  {
    name: "Pablo de baja guarda 200,00 €: se cuadra para saldarlo, pero no se le apunta nada nuevo",
    pablo: { heldCents: 20_000, accountCents: 0 }, active: ACTIVE,
    writable: BASE, countable: [...BASE, `PARTNER_HELD:${PABLO}`],
  },
  {
    name: "Pablo de baja tiene 120,00 € en su cuenta: solo se cuadra su cuenta",
    pablo: { heldCents: 0, accountCents: 12_000 }, active: ACTIVE,
    writable: BASE, countable: [...BASE, `PARTNER_ACCOUNT:${PABLO}`],
  },
  {
    name: "Pablo de baja, el club le debe 80,00 €: su cuenta (en negativo) también se cuadra",
    pablo: { heldCents: 0, accountCents: -8_000 }, active: ACTIVE,
    writable: BASE, countable: [...BASE, `PARTNER_ACCOUNT:${PABLO}`],
  },
  {
    name: "Pablo de baja con las dos cuentas a 0: no sale en ninguna lista",
    pablo: { heldCents: 0, accountCents: 0 }, active: ACTIVE,
    writable: BASE, countable: BASE,
  },
  {
    name: "Pablo activo: sus dos lugares se ofrecen para apuntar y para cuadrar, tenga saldo o no",
    pablo: { heldCents: 0, accountCents: 0 }, active: new Set([MARTA, PABLO]),
    writable: [...BASE, `PARTNER_HELD:${PABLO}`, `PARTNER_ACCOUNT:${PABLO}`],
    countable: [...BASE, `PARTNER_HELD:${PABLO}`, `PARTNER_ACCOUNT:${PABLO}`],
  },
  {
    name: "sin ningún socio activo: solo la caja y el banco (y lo de un socio de baja con saldo, para cuadrar)",
    pablo: { heldCents: 20_000, accountCents: 0 }, active: new Set<string>(),
    writable: ["CASH", "BANK"],
    countable: ["CASH", "BANK", `PARTNER_HELD:${MARTA}`, `PARTNER_HELD:${PABLO}`],
  },
];

// ── Lo pendiente de saldar con un socio ─────────────────────────────────────

export interface SettlementRow {
  name:    string;
  partner: Pick<PartnerTreasury, "heldCents" | "accountCents">;
  /** Una cosa por lugar con saldo, en este orden (`pendingSettlements`). */
  items:   { kind: "held" | "has" | "owed"; place: "PARTNER_HELD" | "PARTNER_ACCOUNT"; cents: number; text: string; hint: string }[];
  /** La frase que confirma la baja (`pendingSentence`, con «Pablo»); vacía si no hay nada. */
  sentence: string;
}

export const SETTLEMENT_ROWS: SettlementRow[] = [
  {
    name: "solo guarda efectivo",
    partner: { heldCents: 20_000, accountCents: 0 },
    items: [{ kind: "held", place: "PARTNER_HELD", cents: 20_000, text: "Guarda 200,00 € del club", hint: "Devuelve el efectivo que guardaba." }],
    sentence: "Pablo guarda 200,00 € del club",
  },
  {
    name: "solo tiene dinero del club en su cuenta",
    partner: { heldCents: 0, accountCents: 12_000 },
    items: [{ kind: "has", place: "PARTNER_ACCOUNT", cents: 12_000, text: "Tiene 120,00 € del club", hint: "Pasa ese dinero al club." }],
    sentence: "Pablo tiene 120,00 € del club",
  },
  {
    name: "solo se le debe: el sujeto es el club",
    partner: { heldCents: 0, accountCents: -8_000 },
    items: [{ kind: "owed", place: "PARTNER_ACCOUNT", cents: 8_000, text: "El club le debe 80,00 €", hint: "El club le paga lo que le debe." }],
    sentence: "El club le debe 80,00 € a Pablo",
  },
  {
    name: "guarda efectivo y tiene dinero del club: dos cosas, el efectivo primero",
    partner: { heldCents: 20_000, accountCents: 12_000 },
    items: [
      { kind: "held", place: "PARTNER_HELD", cents: 20_000, text: "Guarda 200,00 € del club", hint: "Devuelve el efectivo que guardaba." },
      { kind: "has", place: "PARTNER_ACCOUNT", cents: 12_000, text: "Tiene 120,00 € del club", hint: "Pasa ese dinero al club." },
    ],
    sentence: "Pablo guarda 200,00 € del club y tiene 120,00 € del club",
  },
  {
    name: "guarda efectivo y el club le debe: dos cosas",
    partner: { heldCents: 20_000, accountCents: -8_000 },
    items: [
      { kind: "held", place: "PARTNER_HELD", cents: 20_000, text: "Guarda 200,00 € del club", hint: "Devuelve el efectivo que guardaba." },
      { kind: "owed", place: "PARTNER_ACCOUNT", cents: 8_000, text: "El club le debe 80,00 €", hint: "El club le paga lo que le debe." },
    ],
    sentence: "Pablo guarda 200,00 € del club y el club le debe 80,00 €",
  },
  {
    name: "los dos a 0: nada que saldar",
    partner: { heldCents: 0, accountCents: 0 },
    items: [],
    sentence: "",
  },
];

// ── De dónde a dónde va el dinero al saldar ─────────────────────────────────

export interface SettleTransferRow {
  name:  string;
  kind:  "held" | "has" | "owed";
  side:  "CASH" | "BANK";
  from:  { place: string; partnerId?: string };
  to:    { place: string; partnerId?: string };
  /** El lado con el que se abre el diálogo para esa cosa pendiente (`defaultSettleSide`). */
  defaultSide: "CASH" | "BANK";
}

const PH = { place: "PARTNER_HELD", partnerId: PABLO };
const PA = { place: "PARTNER_ACCOUNT", partnerId: PABLO };

export const SETTLE_TRANSFER_ROWS: SettleTransferRow[] = [
  { name: "lo que guarda vuelve a la caja", kind: "held", side: "CASH", from: PH, to: { place: "CASH" }, defaultSide: "CASH" },
  { name: "lo que guarda, si se prefiere, se ingresa en el banco", kind: "held", side: "BANK", from: PH, to: { place: "BANK" }, defaultSide: "CASH" },
  { name: "lo que tiene en su cuenta pasa al banco", kind: "has", side: "BANK", from: PA, to: { place: "BANK" }, defaultSide: "BANK" },
  { name: "lo que tiene en su cuenta, si se prefiere, a la caja", kind: "has", side: "CASH", from: PA, to: { place: "CASH" }, defaultSide: "BANK" },
  { name: "si el club le debe, sale del banco y va a su cuenta", kind: "owed", side: "BANK", from: { place: "BANK" }, to: PA, defaultSide: "BANK" },
  { name: "si el club le debe, también puede salir de la caja", kind: "owed", side: "CASH", from: { place: "CASH" }, to: PA, defaultSide: "BANK" },
];

// ── El importe de un saldo ──────────────────────────────────────────────────

export interface SettleAmountRow {
  name:         string;
  cents:        number | null;
  pendingCents: number;
  problem:      string | null;
}

export const SETTLE_AMOUNT_ROWS: SettleAmountRow[] = [
  { name: "no es un importe", cents: null, pendingCents: 20_000, problem: "Escribe un importe válido (por ejemplo 120,00)" },
  { name: "0 € no vale", cents: 0, pendingCents: 20_000, problem: "El importe tiene que ser de 0,01 € como mínimo" },
  { name: "0,01 € es el mínimo", cents: 1, pendingCents: 20_000, problem: null },
  { name: "todo lo pendiente vale", cents: 20_000, pendingCents: 20_000, problem: null },
  { name: "un céntimo de más ya pasa de lo pendiente", cents: 20_001, pendingCents: 20_000, problem: "No puede pasar de lo pendiente: 200,00 €" },
  { name: "el tope de un traspaso (100.000 €) vale", cents: 10_000_000, pendingCents: 12_000_000, problem: null },
  { name: "pasar del tope, aunque quede pendiente, no vale", cents: 10_000_001, pendingCents: 12_000_000, problem: "Un traspaso llega como mucho a 100.000 €" },
];

// ── Cuadre ──────────────────────────────────────────────────────────────────

export interface BeforeStartRow {
  name:      string;
  lastCount: { upTo: string; countedCents: number } | null;
  day:       string;
  /** Cuánto vale el lugar ese día anterior al inicio (`beforeStartBalance`). */
  cents:     number;
}

export const BEFORE_START_ROWS: BeforeStartRow[] = [
  { name: "sin ningún cuadre: vale 0", lastCount: null, day: "2026-10-31", cents: 0 },
  { name: "el último cuadre es de ese mismo día: vale lo contado", lastCount: { upTo: "2026-10-31", countedCents: 41_250 }, day: "2026-10-31", cents: 41_250 },
  { name: "el último cuadre es de otro día: vale 0", lastCount: { upTo: "2026-11-02", countedCents: 41_250 }, day: "2026-10-31", cents: 0 },
];

export interface CountDiffRow {
  name:          string;
  computedCents: number;
  countedCents:  number;
  diffCents:     number;
  text:          string;
}

export const COUNT_DIFF_ROWS: CountDiffRow[] = [
  { name: "coincide", computedCents: 150_000, countedCents: 150_000, diffCents: 0, text: "Coincide: no hay diferencia." },
  { name: "sobra", computedCents: 150_000, countedCents: 151_250, diffCents: 1_250, text: "Hay 12,50 € más de lo calculado." },
  { name: "falta", computedCents: 150_000, countedCents: 149_700, diffCents: -300, text: "Faltan 3,00 € respecto a lo calculado." },
  { name: "banco en descubierto: contar en negativo vale", computedCents: -5_000, countedCents: -7_500, diffCents: -2_500, text: "Faltan 25,00 € respecto a lo calculado." },
];

export interface SettleCountNoteRow {
  name:         string;
  balanceCents: number;
  text:         string;
}

/** Cuadrar el lugar de un socio de baja solo acerca el saldo a 0, sin cruzarlo. */
export const SETTLE_COUNT_NOTE_ROWS: SettleCountNoteRow[] = [
  {
    name: "con saldo a favor del club: entre 0 y el saldo",
    balanceCents: 20_000,
    text: "Pablo está de baja: este cuadre solo puede dejar el saldo entre 0,00 € y 200,00 €, para saldarlo.",
  },
  {
    name: "si el club le debe: entre el saldo (en negativo) y 0",
    balanceCents: -8_000,
    text: "Pablo está de baja: este cuadre solo puede dejar el saldo entre −80,00 € y 0,00 € (en negativo, lo que el club le debe), para saldarlo.",
  },
];

// ── Traspasos ───────────────────────────────────────────────────────────────

export interface TransferProblemRow {
  name:    string;
  from:    { place: "CASH" | "BANK" | "PARTNER_HELD" | "PARTNER_ACCOUNT"; partnerId?: string };
  to:      { place: "CASH" | "BANK" | "PARTNER_HELD" | "PARTNER_ACCOUNT"; partnerId?: string };
  problem: string | null;
}

export const TRANSFER_PROBLEM_ROWS: TransferProblemRow[] = [
  { name: "de la caja al banco", from: { place: "CASH" }, to: { place: "BANK" }, problem: null },
  { name: "de la caja a lo que guarda Marta", from: { place: "CASH" }, to: { place: "PARTNER_HELD", partnerId: MARTA }, problem: null },
  { name: "a un lugar de socio sin socio", from: { place: "CASH" }, to: { place: "PARTNER_HELD" }, problem: "Elige el socio" },
  { name: "de un lugar sin socio con socio puesto", from: { place: "CASH", partnerId: MARTA }, to: { place: "BANK" }, problem: "Elige el socio" },
  { name: "del sitio a sí mismo", from: { place: "BANK" }, to: { place: "BANK" }, problem: "El origen y el destino no pueden ser el mismo" },
  { name: "de la cuenta de Marta a la de Marta", from: { place: "PARTNER_ACCOUNT", partnerId: MARTA }, to: { place: "PARTNER_ACCOUNT", partnerId: MARTA }, problem: "El origen y el destino no pueden ser el mismo" },
];

// ── Extracto ────────────────────────────────────────────────────────────────

export interface RangeRow {
  name:      string;
  from:      string;
  to:        string;
  startDate: string;
  today:     string;
  problem:   string | null;
}

/** Hoy es el 15/12/2026 y la tesorería empieza el 01/09/2026 (106 días). */
export const RANGE_ROWS: RangeRow[] = [
  { name: "30 días", from: "2026-11-16", to: "2026-12-15", startDate: "2026-09-01", today: "2026-12-15", problem: null },
  { name: "93 días justos valen", from: "2026-09-14", to: "2026-12-15", startDate: "2026-09-01", today: "2026-12-15", problem: null },
  { name: "94 días no valen", from: "2026-09-13", to: "2026-12-15", startDate: "2026-09-01", today: "2026-12-15", problem: "Un extracto cubre como mucho 93 días" },
  { name: "acaba antes de empezar", from: "2026-12-10", to: "2026-12-01", startDate: "2026-09-01", today: "2026-12-15", problem: "El extracto acaba antes de empezar" },
  { name: "empieza antes de la tesorería", from: "2026-08-31", to: "2026-09-10", startDate: "2026-09-01", today: "2026-12-15", problem: "La tesorería empieza el 01/09/2026" },
  { name: "días futuros", from: "2026-12-10", to: "2026-12-16", startDate: "2026-09-01", today: "2026-12-15", problem: "No hay extracto de días futuros" },
  { name: "falta un día", from: "", to: "2026-12-15", startDate: "2026-09-01", today: "2026-12-15", problem: "Elige los dos días" },
];

/** El extracto de Pablo: abre con 200,00 €, devuelve 150,00 € y un cuadre quita 10,00 € de lo calculado. */
export const OPENING_CENTS = 20_000;
export const STATEMENT_ROWS: StatementRow[] = [
  { day: "2026-12-02", source: "TRANSFER", refId: "t1", concept: "Devuelve el efectivo", amountCents: -15_000 },
  { day: "2026-12-03", source: "COUNT", refId: "c1", concept: "Cuadre", amountCents: -1_000 },
  { day: "2026-12-04", source: "TRANSFER", refId: "t2", concept: "Guarda efectivo", amountCents: 3_050 },
];
/** El saldo tras cada fila. */
export const STATEMENT_BALANCES = [5_000, 4_000, 7_050];
