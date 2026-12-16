import { formatAmountCents, formatDateShort } from "@/lib/format";
import type { StatusTone } from "@/lib/status";
import { methodLabel } from "@/lib/utils/payment-methods";
import { feeStateText, monthLabel } from "@/lib/utils/school-billing";
import { isBeforeToday } from "@/lib/utils/time-zone";
import type { SchoolFee, SchoolFeePayment, SchoolFeeStatus } from "@/types/school-billing";

/*
 * Lo que comparten las pantallas de las cuotas de la escuela en A (R4, E2): los
 * tonos y filtros de la tabla, los textos de los avisos y las consecuencias de
 * quitar un cobro. Todo puro: la lógica de qué ofrece cada cuota está en
 * `lib/utils/school-fee-actions.ts`.
 */

/**
 * Dónde se ven y se quitan a mano las cuotas: el aviso con «Deshacer» enlaza ahí
 * si el deshacer falla o llega tarde. La pestaña «Cuotas» de la Escuela, con su
 * clave en la URL (R4 E1).
 */
export const FEES_HREF = "/mi-club/escuela?tab=cuotas";

/** El tono de cada estado de la cuota (spec §4.9); el texto lo dice `feeStateText`. */
export const FEE_TONE: Record<SchoolFeeStatus, StatusTone> = {
  PAID: "success",
  PARTIAL: "info",
  OVERDUE: "danger",
  PENDING: "warning",
  CANCELLED: "neutral",
  ARCHIVED: "neutral",
};

/**
 * El texto del estado en la tabla: la que aún no se ha tocado dice «Por cobrar»
 * (como el filtro y la columna, no «Sin cobrar»); el resto, como `feeStateText`
 * («Cobrada · Efectivo», «Parcial», «Atrasada», «Anulada»…).
 */
export function feeChipText(fee: Pick<SchoolFee, "status" | "paymentMethod">): string {
  return fee.status === "PENDING" ? "Por cobrar" : feeStateText(fee);
}

// ── Filtro de la tabla ──────────────────────────────────────────────────────

/** Los cortes de la tabla: lo que falta por cobrar (también lo atrasado), lo cobrado y lo que ya no cuenta. */
export type FeeFilter = "all" | "due" | "paid" | "closed";

export const FEE_FILTER_LABEL: Record<FeeFilter, string> = {
  all: "Todas",
  due: "Por cobrar",
  paid: "Cobradas",
  closed: "Anuladas",
};

const DUE: ReadonlySet<SchoolFeeStatus> = new Set(["PENDING", "PARTIAL", "OVERDUE"]);

export function feeMatchesFilter(fee: Pick<SchoolFee, "status">, filter: FeeFilter): boolean {
  switch (filter) {
    case "all": return true;
    case "due": return DUE.has(fee.status);
    case "paid": return fee.status === "PAID";
    case "closed": return fee.status === "CANCELLED" || fee.status === "ARCHIVED";
  }
}

export function feeCounts(fees: readonly Pick<SchoolFee, "status">[]): Record<FeeFilter, number> {
  return {
    all: fees.length,
    due: fees.filter((f) => feeMatchesFilter(f, "due")).length,
    paid: fees.filter((f) => feeMatchesFilter(f, "paid")).length,
    closed: fees.filter((f) => feeMatchesFilter(f, "closed")).length,
  };
}

// ── Lo que hace falta para cobrar una cuota ─────────────────────────────────

/**
 * Lo mínimo de una cuota para cobrarla con `FeePaymentDialog`. Son datos
 * primitivos, no una `SchoolFee`: la ventana la abren la tabla de cuotas, la
 * casilla «Cobrar primera cuota» del alta de alumno (R4 E1) y la Caja (R2b E7),
 * y cada una sabe esto de su cuota sin tener la fila entera.
 */
export interface FeeToCollect {
  feeId: string;
  clubCustomerId: string;
  /** El nombre del alumno; `null` si el cliente no lo tiene. */
  customerName: string | null;
  groupName: string;
  /** «AAAA-MM». */
  month: string;
  /** Lo que falta por cobrar, en céntimos: el importe por defecto y el tope. */
  pendingCents: number;
}

export function feeToCollect(fee: SchoolFee): FeeToCollect {
  return {
    feeId: fee.id,
    clubCustomerId: fee.clubCustomerId,
    customerName: fee.customerName,
    groupName: fee.groupName,
    month: fee.month,
    pendingCents: fee.pendingCents,
  };
}

/** De quién es una cuota, para los nombres accesibles y las confirmaciones: «Ana» o, sin nombre, «este alumno». */
export const feeWho = (fee: Pick<SchoolFee, "customerName">): string => fee.customerName ?? "este alumno";

/** El motivo del cobro en el aviso: «Cuota de Ana (Iniciación, diciembre de 2026)». */
export function feeSubject(fee: Pick<FeeToCollect, "customerName" | "groupName" | "month">): string {
  return `Cuota de ${fee.customerName ?? "un alumno"} (${fee.groupName}, ${monthLabel(fee.month).toLowerCase()})`;
}

// ── Quitar un cobro ─────────────────────────────────────────────────────────

/** «Bizum · Rodri» o «Efectivo»: cómo se pagó. Un Bizum al móvil del club es «Bizum · Club». */
export function paymentMethodText(p: Pick<SchoolFeePayment, "paymentMethod" | "bizumPartnerName">): string {
  const label = methodLabel(p.paymentMethod);
  return p.paymentMethod === "BIZUM" ? `${label} · ${p.bizumPartnerName ?? "Club"}` : label;
}

/** Lo que cuenta de un pago para decir qué pasa al quitarlo. */
export type UndoablePayment = Pick<SchoolFeePayment, "amountCents" | "paymentMethod" | "bizumPartnerName" | "paidAt">;

/** De dónde se resta un pago: del socio a cuyo móvil llegó el Bizum o de la caja de ese día. */
function undoTarget(p: UndoablePayment, timeZone: string, now: Date): string {
  if (p.paymentMethod === "BIZUM" && p.bizumPartnerName) return `a ${p.bizumPartnerName}`;
  // Si el día ya pasó, se dice cuál: puede estar cerrada
  return isBeforeToday(p.paidAt, timeZone, now) ? `de la caja del ${formatDateShort(p.paidAt, timeZone, now)}` : "de la caja de hoy";
}

/**
 * Lo que pasa con el dinero al quitar estos cobros (I1 §G): un Bizum que llegó a
 * un socio se resta de lo que le debe el club; el resto, de la caja de ese día.
 * Una línea por destino, con la suma de lo que se resta ahí.
 */
export function undoConsequences(payments: readonly UndoablePayment[], timeZone: string, now: Date): string[] {
  const totals = new Map<string, number>();
  for (const p of payments) {
    const target = undoTarget(p, timeZone, now);
    totals.set(target, (totals.get(target) ?? 0) + p.amountCents);
  }
  return [...totals].map(([target, cents]) => `Se resta ${formatAmountCents(cents)} ${target}.`);
}

/**
 * Los cobros que se quitan al quitar el de una cuota: sus pagos o, si es una
 * cuota antigua cobrada entera sin pagos apuntados, su cobro. Sin pagos ni
 * cobro, ninguno.
 */
export function feeUndoPayments(
  fee: Pick<SchoolFee, "payments" | "paidAt" | "paidCents" | "paymentMethod">,
): UndoablePayment[] {
  if (fee.payments.length > 0) return fee.payments;
  if (fee.paidAt === null) return [];
  return [{ amountCents: fee.paidCents, paymentMethod: fee.paymentMethod ?? "", bizumPartnerName: null, paidAt: fee.paidAt }];
}
