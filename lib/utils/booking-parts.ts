/**
 * Lógica pura del cobro por partes de una reserva (módulo Cuentas): los códigos
 * de error del back con su mensaje, los puntos de color del calendario, qué
 * precio tiene elegido una parte y cuándo se avisa de que es un alumno.
 */
import type {
  BookingPart, BookingPartsView, PartPriceOption, UndoPartExpected, UndoPartPayment, UpdatePartPayload,
} from "@/lib/services/booking-parts";
import { formatCents } from "@/lib/utils/booking-price";
import { LEDGER_BACK_MESSAGE_WINS, LEDGER_ERROR_MESSAGES } from "@/lib/utils/ledger";
import { methodLabel } from "@/lib/utils/payment-methods";
import type { BookingPartsSummary } from "@/types/bookings";

/** Lo más que admite el back al repartir una reserva. */
export const PARTS_MIN_COUNT = 1;
export const PARTS_MAX_COUNT = 8;

/** Los códigos de error del módulo Cuentas, dichos en llano para el gestor. */
export const ACCOUNTS_ERROR_MESSAGES: Record<string, string> = {
  ACCOUNTS_DISABLED:         "El módulo Cuentas no está activado en este club. Pídeselo a AMT.",
  ACCOUNTS_IN_USE:           "Ya se ha usado en alguna reserva, así que no se puede borrar. Desactívalo y dejará de ofrecerse.",
  BOOKING_HAS_PARTS:         "Esta reserva se cobra por partes: cobra, deshaz o devuelve cada parte desde «Por jugadores».",
  BOOKING_PARTS_LOCKED:      "Alguna parte ya está cobrada, a deber o invitada. Deshazla primero para cambiar el reparto o el precio.",
  BOOKING_ALREADY_COLLECTED: "La reserva ya está cobrada entera. Deshaz el cobro si quieres cobrarla por jugadores.",
  BOOKING_PART_INVALID:      "Los datos de la parte no valen. Revisa el precio, el motivo y quién es.",
  // Escuela fina (F8-C3)
  SCHOOL_FEE_HAS_PAYMENTS:         "La cuota ya tiene pagos: deshaz el cobro antes de recalcularla o anularla.",
  SCHOOL_FEE_OVERPAID:             "El importe supera lo que falta por cobrar de las cuotas.",
  SCHOOL_FEE_BELOW_PAID:           "El importe de la cuota no puede ser menor que lo ya cobrado.",
  SCHOOL_FEE_ARCHIVED:             "La cuota tiene más de 6 años: está archivada y solo se puede consultar.",
  CLUB_VOUCHER_ARCHIVED:           "El bono tiene más de 6 años: está archivado y su cobro ya no se puede cambiar.",
  SCHOOL_FEE_COLLECTION_NOT_FOUND: "Ese cobro ya no existe. Recarga la pantalla.",
  SCHOOL_MEMBER_INVALID:           "Los datos del alumno no valen. Revisa el descuento, su motivo y las fechas de la baja.",
  // Gastos, ingresos y entrenadores (fase 2)
  ...LEDGER_ERROR_MESSAGES,
  LEDGER_INVALID:            "Los datos del apunte no valen. Revísalos.",
  COACH_PAY_INVALID:         "Los datos no valen. Revísalos.",
  // Tesorería (fase 3)
  TREASURY_DISABLED:            "La tesorería no está activada en este club. Pídeselo a AMT.",
  TREASURY_NEEDS_ACCOUNTS:      "Para encender la tesorería, antes hay que encender el módulo Cuentas.",
  TREASURY_NOT_STARTED:         "La tesorería aún no tiene fecha de inicio. Ponla en Ajustes.",
  TREASURY_DATE_OUT_OF_RANGE:   "La fecha tiene que estar entre el inicio de la tesorería y hoy.",
  TREASURY_RANGE_TOO_LONG:      "Un extracto cubre como mucho 93 días. Acorta las fechas.",
  TREASURY_PARTNER_INACTIVE:    "Ese socio está de baja: solo se puede apuntar lo que sirva para saldarle lo pendiente, sin pasarse.",
  TREASURY_HELD_INSUFFICIENT:   "El socio no puede devolver más efectivo del que guarda ese día. Revisa el importe o la fecha.",
  TREASURY_START_AFTER_RECORDS: "La fecha de inicio no puede ser posterior a los traspasos o cuadres ya apuntados. Borra los anteriores o elige un día más temprano.",
  TREASURY_TRANSFER_NOT_FOUND:  "Ese traspaso ya no existe. Recarga la pantalla.",
  TREASURY_COUNT_NOT_FOUND:     "Ese cuadre ya no existe. Recarga la pantalla.",
  TREASURY_INVALID:             "Los datos no valen. Revisa el origen, el destino y el importe.",
  // Socios y reparto (fase 3)
  PROFIT_SHARES_INVALID:        "Las partes de los socios activos tienen que sumar 100 %, y ese mes tiene que tener unas partes fijadas. Revísalas en Ajustes → Socios del club.",
  PROFIT_SHARES_LOCKED:         "Ya hay repartos apuntados en ese mes o después: las partes solo pueden empezar después del último mes repartido. Elige un mes posterior o borra esos repartos.",
  PROFIT_SHARE_PERIOD_INVALID:  "Solo se reparte un mes ya acabado y que no sea anterior al inicio de la tesorería.",
  PROFIT_SHARE_EXCEEDS_PENDING: "Algún importe pasa de lo que le queda pendiente a ese socio en el mes. Recarga la pantalla y revisa los importes.",
  PROFIT_SHARE_NOT_AVAILABLE:   "No hay dinero disponible para repartir tanto. Recarga la pantalla y revisa los importes.",
  PROFIT_SHARE_NOT_FOUND:       "Ese reparto ya no existe. Recarga la pantalla.",
};

/** Los códigos cuyo mensaje del back lleva el motivo concreto (qué dato falla): ese mensaje se enseña tal cual. */
const BACK_MESSAGE_WINS = new Set([
  "BOOKING_PART_INVALID",
  "SCHOOL_FEE_OVERPAID",
  "SCHOOL_FEE_BELOW_PAID",
  "SCHOOL_MEMBER_INVALID",
  "TREASURY_INVALID",
  "TREASURY_START_AFTER_RECORDS",
  // Con un socio de baja, el back dice qué le queda pendiente
  "TREASURY_PARTNER_INACTIVE",
  ...LEDGER_BACK_MESSAGE_WINS,
]);

/** El mensaje de un error al cobrar o configurar: el del código si lo conocemos; si no, el que manda el back. */
export function accountsErrorText(err: unknown): string {
  const code = (err as { code?: unknown }).code;
  const message = (err as Error).message;
  if (typeof code !== "string" || !(code in ACCOUNTS_ERROR_MESSAGES)) return message;
  if (BACK_MESSAGE_WINS.has(code) && message) return message;
  return ACCOUNTS_ERROR_MESSAGES[code];
}

// ── Puntos de color del calendario ───────────────────────────────────────────

export type PartDotKey = "paid" | "debt" | "invited" | "pending";

/** Cada estado de una parte con su color y su texto de leyenda. */
export const PART_DOT_INFO: Record<PartDotKey, { legend: string; className: string }> = {
  paid:    { legend: "Parte cobrada",    className: "bg-green-500" },
  debt:    { legend: "Parte a deber",    className: "bg-orange-500" },
  invited: { legend: "Parte invitada",   className: "bg-violet-500" },
  pending: { legend: "Parte sin cobrar", className: "bg-red-500" },
};

const DOT_ORDER: PartDotKey[] = ["paid", "debt", "invited", "pending"];

/** Un punto por parte, agrupados por estado (cobradas primero, sin cobrar al final). */
export function partDots(summary: BookingPartsSummary): PartDotKey[] {
  return DOT_ORDER.flatMap((key) => Array<PartDotKey>(summary[key]).fill(key));
}

/** «2 cobradas, 1 debe, 1 sin cobrar» para quien no ve los colores. */
export function partsDescription(summary: BookingPartsSummary): string {
  const words: Record<PartDotKey, (n: number) => string> = {
    paid:    (n) => (n === 1 ? "1 cobrada" : `${n} cobradas`),
    debt:    (n) => `${n} ${n === 1 ? "debe" : "deben"}`,
    invited: (n) => (n === 1 ? "1 invitada" : `${n} invitadas`),
    pending: (n) => `${n} sin cobrar`,
  };
  return DOT_ORDER.filter((key) => summary[key] > 0).map((key) => words[key](summary[key])).join(", ");
}

/**
 * Lo que queda a deber de una reserva con partes cuando ya no hay ninguna sin
 * cobrar: entonces no está «cobrada» del todo y se dice cuánto falta. Con algo
 * sin cobrar, 0 (la reserva sigue «Sin cobrar»).
 */
export function partsOpenDebtCents(summary: BookingPartsSummary | null | undefined): number {
  if (!summary || summary.pending > 0 || summary.debt === 0) return 0;
  return summary.debtCents ?? 0;
}

/** «Cobrada · 5,50 € a deber» (sin ninguna parte cobrada, solo «5,50 € a deber»). */
export function partsDebtLabel(summary: BookingPartsSummary): string {
  const owed = `${formatCents(partsOpenDebtCents(summary))} a deber`;
  return summary.paid > 0 ? `Cobrada · ${owed}` : owed;
}

// ── Precio de una parte ──────────────────────────────────────────────────────

/** Lo que vale elegir en el selector de precio de una parte. */
export const PRICE_NORMAL = "normal";
export const PRICE_MEMBER = "member";
export const PRICE_CUSTOM = "custom";
const PRICE_NAMED = "price:";

/** La opción de precio que tiene elegida la parte. */
export function priceChoiceOf(part: Pick<BookingPart, "kind" | "partPriceId">): string {
  if (part.kind === "MEMBER") return PRICE_MEMBER;
  if (part.kind === "CUSTOM") return PRICE_CUSTOM;
  if (part.kind === "SPECIAL" && part.partPriceId) return `${PRICE_NAMED}${part.partPriceId}`;
  return PRICE_NORMAL;
}

export const namedPriceChoice = (partPriceId: string) => `${PRICE_NAMED}${partPriceId}`;

/**
 * Lo que se manda al back al elegir una opción que no pide datos (todas menos
 * «Otro precio», que lleva importe y motivo): null si no vale.
 */
export function updateForChoice(choice: string): UpdatePartPayload | null {
  if (choice === PRICE_NORMAL) return { kind: "NORMAL" };
  if (choice === PRICE_MEMBER) return { kind: "MEMBER" };
  if (choice.startsWith(PRICE_NAMED)) return { kind: "SPECIAL", partPriceId: choice.slice(PRICE_NAMED.length) };
  return null;
}

/** El precio de alumno de la reserva (el club solo tiene uno activo), si hay franja para su hora. */
export function studentOption(view: Pick<BookingPartsView, "priceOptions">): PartPriceOption | null {
  return view.priceOptions.find((o) => o.kind === "STUDENT") ?? null;
}

/**
 * El precio de alumno que se propone en una parte: solo si la parte es de un
 * alumno, está sin cobrar (el precio ya no se cambia después) y todavía no lo
 * lleva puesto. El club lo aplica a mano con un toque.
 */
export function studentSuggestion(
  part: Pick<BookingPart, "isStudent" | "status" | "kind" | "partPriceId">,
  view: Pick<BookingPartsView, "priceOptions">,
): PartPriceOption | null {
  if (!part.isStudent || part.status !== "PENDING") return null;
  const option = studentOption(view);
  if (!option) return null;
  const alreadyApplied = part.kind === "SPECIAL" && part.partPriceId === option.partPriceId;
  return alreadyApplied ? null : option;
}

// ── Quién y cómo se cobró ────────────────────────────────────────────────────

/** El nombre de quien es la parte (cliente o nombre libre); null si aún no se sabe. */
export function partWho(part: Pick<BookingPart, "customerName" | "label">): string | null {
  return part.customerName ?? part.label;
}

/** Todas las partes están sin cobrar: se puede volver a cobrar la reserva entera. */
export function canCollectWhole(parts: Pick<BookingPart, "status">[]): boolean {
  return parts.every((p) => p.status === "PENDING");
}

// ── Guarda de cobro (R2a) ────────────────────────────────────────────────────

/**
 * Las partes sin cobrar de la hoja que se ve. «Todos efectivo», «Todos
 * tarjeta» y «Cobrar todo» las mandan por su id: si otro aparato ha cobrado
 * alguna entretanto, el back responde 409 y no cobra ninguna, en vez de cobrar
 * las que le queden.
 */
export function pendingPartIds(view: Pick<BookingPartsView, "parts">): string[] {
  return view.parts.filter((p) => p.status === "PENDING").map((p) => p.id);
}

/**
 * El cobro de esas partes tal como ha quedado (la hoja que devuelve el cobro),
 * para el «Deshacer» del aviso: cada una cobrada, con su método, su precio y
 * su fecha (`null` si no consta: el back la pide siempre). Si alguna no está
 * cobrada, null: no hay «Deshacer», porque no es el cobro que se ha hecho.
 */
export function paidPartsExpected(view: Pick<BookingPartsView, "parts">, partIds: readonly string[]): UndoPartPayment[] | null {
  const undo: UndoPartPayment[] = [];
  for (const partId of partIds) {
    const part = view.parts.find((p) => p.id === partId);
    if (!part || part.status !== "PAID" || part.paymentMethod === null) return null;
    undo.push({ partId, expected: { method: part.paymentMethod, amountCents: part.priceCents, paidAt: part.paidAt } });
  }
  return undo.length > 0 ? undo : null;
}

/**
 * Una parte resuelta tal como se ve, para deshacerla solo si sigue así
 * (`POST …/parts/:id/undo`): «A deber» o «Invitada» con su estado y una cobrada
 * con su método y su fecha (`null` si no consta). `null` si no hay nada que
 * comparar: sin cobrar, o cobrada sin método (datos borrados a los 6 años) y,
 * sin guarda, no se deshace.
 */
export function partUndoExpected(
  part: Pick<BookingPart, "status" | "paymentMethod" | "paidAt">,
): UndoPartExpected | null {
  switch (part.status) {
    case "DEBT":
    case "INVITED":
      return { status: part.status };
    case "PAID":
      return part.paymentMethod === null ? null : { status: "PAID", method: part.paymentMethod, paidAt: part.paidAt };
    case "PENDING":
      return null;
  }
}

/**
 * Lo que dice la confirmación de deshacer una parte resuelta, con la parte tal
 * como se veía al abrirla: del cobro, importe y cómo se cobró (si no, no se sabe
 * qué se va a deshacer); de la deuda y la invitación, que se quitan. En todos,
 * la parte vuelve a quedar sin cobrar.
 */
export function undoPartText(
  part: Pick<BookingPart, "status" | "priceCents" | "paymentMethod" | "bizumPartnerName">,
): string {
  switch (part.status) {
    case "PAID": {
      const how = part.paymentMethod === "BIZUM" ? `Bizum · ${part.bizumPartnerName ?? "Club"}` : methodLabel(part.paymentMethod);
      return `Se borra el cobro de ${formatCents(part.priceCents)} (${how}) y la parte vuelve a quedar sin cobrar.`;
    }
    case "DEBT":
      return "Se borra la deuda apuntada y la parte vuelve a quedar sin cobrar.";
    case "INVITED":
      return "La parte deja de ser invitada y vuelve a quedar sin cobrar.";
    case "PENDING":
      return "La parte ya está sin cobrar: no hay nada que deshacer.";
  }
}

/** El motivo de una devolución: de 3 a 200 caracteres (como en el back). */
export const REFUND_REASON_MIN = 3;
export const REFUND_REASON_MAX = 200;

/** Lo que aún se puede devolver de una parte cobrada. */
export function refundableOfPart(part: Pick<BookingPart, "status" | "priceCents" | "refundAmountCents">): number {
  return part.status === "PAID" ? Math.max(0, part.priceCents - (part.refundAmountCents ?? 0)) : 0;
}
