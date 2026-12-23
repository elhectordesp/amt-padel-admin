/**
 * Qué se puede hacer con una cuota de la escuela y lo que hace falta saber para
 * pedírselo al back (R4, E0 y E2). Puro: sin red ni navegador. Es lo que hoy
 * decide `school-fees-section.tsx` (`:277-300`), en un solo sitio para que la
 * tabla de cuotas, la ventana «Pagos de la cuota» y la Caja digan lo mismo.
 *
 * Quién puede qué, como el back (`school-fees.service.ts`):
 * - cobrar, quitar un cobro de **hoy**, anular y cambiar la nota son de quien
 *   escribe la escuela (`assertManages`: propietario, gestor y recepción);
 * - quitar un cobro de **otro día** (`assertCollectedToday`), recalcular
 *   (`assertManagesAccounts`) y cambiar el importe son del área «accounts»: un
 *   cobro de otro día ya está en una caja que pudo cerrarse. Una cuota antigua
 *   cobrada sin pagos cuenta con su `paidAt`. Lo mismo vale para quitar el cobro
 *   de un alumno de una clase privada (`privateClassUnpayActions`);
 * - recalcular y anular piden una cuota sin pagos ni cobro (`assertNoPayments`);
 * - una cuota anulada o archivada (más de 6 años) no admite nada (409), tampoco
 *   al propietario;
 * - el entrenador solo lee la escuela: ni siquiera ve las cuotas.
 *
 * El módulo Cuentas encendido o apagado no cambia nada de esto: el back mira los
 * roles (`school-access.ts:39-44`), no el módulo. Solo cambia la ventana de cobro
 * (el receptor del Bizum).
 */
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import { currentMonth, feeCollectedToday } from "@/lib/utils/school-billing";
import { isBeforeToday } from "@/lib/utils/time-zone";
import type { SchoolFee, SchoolPrivateClassStudent } from "@/types/school-billing";

/** Lo que puede quien mira, en el club con el que trabaja (`useClubAccess().can`). */
type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/** Quien mira y cuándo: la zona del club (`null` si aún no se sabe) y el reloj. */
interface Clock {
  timeZone: string | null;
  now:      Date;
}

/** Lo que hace falta de una cuota para decidir qué se le ofrece. */
export type FeeActionsInput = Pick<SchoolFee, "status" | "pendingCents" | "payments" | "paidAt" | "paymentMethod">;

/** Qué ofrece una cuota. `none`: nada de lo demás. */
export interface SchoolFeeActions {
  /** «Cobrar» (y «Cobrar al alumno todo lo que debe»): queda algo por cobrar. */
  collect:     boolean;
  /** «Quitar cobro»: tiene cobros, y son de hoy o quien mira lleva las cuentas. */
  undo:        boolean;
  /** Tiene cobros de otro día y quien mira no lleva las cuentas: lo dice en vez de ofrecerlo. */
  undoLocked:  boolean;
  /** «Recalcular»: sin cobros y quien mira lleva las cuentas. */
  recalculate: boolean;
  /** «Anular»: sin cobros. */
  cancel:      boolean;
  /** «Editar» (la nota; el importe, solo con las cuentas): una cuota abierta. */
  edit:        boolean;
  none:        boolean;
}

const NO_FEE_ACTIONS: SchoolFeeActions = {
  collect: false, undo: false, undoLocked: false, recalculate: false, cancel: false, edit: false, none: true,
};

/**
 * ¿Tiene cobros? Como el back (`unpay` y `assertNoPayments`): pagos apuntados,
 * o el resumen de una cuota antigua cobrada entera antes de los pagos por partes.
 * Ojo: una cuota «Atrasada» con una parte pagada también los tiene.
 */
export function feeHasPayment(fee: Pick<SchoolFee, "payments" | "paidAt" | "paymentMethod">): boolean {
  return fee.payments.length > 0 || fee.paidAt !== null || fee.paymentMethod !== null;
}

/** Cobradas, anuladas y archivadas no son lo mismo: estas dos últimas no admiten nada. */
export function isFeeClosed(fee: Pick<SchoolFee, "status">): boolean {
  return fee.status === "CANCELLED" || fee.status === "ARCHIVED";
}

/**
 * Qué se puede hacer con una cuota, según quién mira. Sin la zona del club no se
 * sabe de qué día es un cobro: cuenta como de otro día (lo estricto: pide permiso
 * de más y no de menos, y el back responde 403 si no).
 */
export function schoolFeeActions(fee: FeeActionsInput, can: Can, { timeZone, now }: Clock): SchoolFeeActions {
  if (!can("school", "write") || isFeeClosed(fee)) return NO_FEE_ACTIONS;
  const canAccounts = can("accounts", "write");
  const hasPayment = feeHasPayment(fee);
  const collectedToday = timeZone !== null && feeCollectedToday(fee, timeZone, now);
  return {
    collect: fee.pendingCents > 0,
    undo: hasPayment && (canAccounts || collectedToday),
    undoLocked: hasPayment && !canAccounts && !collectedToday,
    recalculate: canAccounts && !hasPayment,
    cancel: !hasPayment,
    edit: true,
    none: false,
  };
}

/**
 * ¿Se puede quitar este cobro (el de un día) con lo que puede quien mira? El de
 * hoy, quien escribe la escuela; el de otro día, solo quien lleva las cuentas.
 */
export function canUndoPaymentOf(paidAt: string, can: Can, { timeZone, now }: Clock): boolean {
  if (!can("school", "write")) return false;
  if (can("accounts", "write")) return true;
  return timeZone !== null && feeCollectedToday({ payments: [], paidAt }, timeZone, now);
}

/** Qué se ofrece del cobro de un alumno de una clase privada. */
export interface StudentUnpayActions {
  /** «Quitar cobro»: está cobrado, y es de hoy o quien mira lleva las cuentas. */
  undo:       boolean;
  /** Se cobró otro día (o sin fecha) y quien mira no lleva las cuentas: lo dice en vez de ofrecerlo. */
  undoLocked: boolean;
}

const NO_UNPAY: StudentUnpayActions = { undo: false, undoLocked: false };

/**
 * Quitar el cobro de un alumno de una clase privada, como el back
 * (`school-private-classes.service.ts`, `unpayStudent`): lo cobrado **hoy**, quien
 * escribe la escuela; lo de otro día, solo quien lleva las cuentas. También con
 * bono (su `paidAt` es el día en que se gastó la sesión). Un cobro sin fecha no
 * se sabe de qué día es: cuenta como de otro día, y sin la zona del club, también.
 */
export function privateClassUnpayActions(
  student: Pick<SchoolPrivateClassStudent, "paid" | "paidAt">,
  can: Can,
  { timeZone, now }: Clock,
): StudentUnpayActions {
  if (!can("school", "write") || !student.paid) return NO_UNPAY;
  const allowed = can("accounts", "write") || (!!student.paidAt && !isBeforeToday(student.paidAt, timeZone, now));
  return { undo: allowed, undoLocked: !allowed };
}

/** ¿Es una cuota de un mes anterior al de hoy (en la zona del club)? Sin la zona, no se sabe: no se marca. */
export function isPreviousMonthFee(fee: Pick<SchoolFee, "month">, { timeZone, now }: Clock): boolean {
  return timeZone !== null && fee.month < currentMonth(now, timeZone);
}

/**
 * El cobro que acaba de hacerse, para su «Deshacer»: el `collectionId` que lo
 * agrupa en las cuotas que devuelve el back. El back no lo devuelve aparte, y
 * las cuotas traen también los cobros de antes, así que se busca el cobro que
 * es **exactamente** el que se hizo: mismo método, mismo total y en todas las
 * cuotas tocadas. Si hay uno solo, es ése; si no hay ninguno o hay dos (otro
 * aparato cobró lo mismo a la vez), `null`: sin «Deshacer», antes que deshacer
 * el cobro de otro.
 */
export function collectionOf(
  touched: readonly Pick<SchoolFee, "payments">[],
  { amountCents, method }: { amountCents: number; method: string },
): string | null {
  const groups = new Map<string, { cents: number; fees: number; sameMethod: boolean }>();
  for (const fee of touched) {
    for (const collectionId of new Set(fee.payments.map((p) => p.collectionId))) {
      const own = fee.payments.filter((p) => p.collectionId === collectionId);
      const group = groups.get(collectionId) ?? { cents: 0, fees: 0, sameMethod: true };
      group.cents += own.reduce((sum, p) => sum + p.amountCents, 0);
      group.fees += 1;
      group.sameMethod &&= own.every((p) => p.paymentMethod === method);
      groups.set(collectionId, group);
    }
  }
  const matches = [...groups].filter(([, g]) => g.cents === amountCents && g.fees === touched.length && g.sameMethod);
  return matches.length === 1 ? matches[0][0] : null;
}

// ── Errores del dinero de la escuela ────────────────────────────────────────

/**
 * Los 409 de la escuela que dicen «esto ya no es lo que veías»: la cuota ya
 * está cobrada, anulada o archivada, el alumno de la clase privada ya pagó o
 * la clase se canceló, o lo pendiente del mes ya no son las cuotas que se veían
 * al «Cobrar todo», aunque sume lo mismo (`SCHOOL_FEE_PENDING_CHANGED`, la
 * guarda de ese cobro). Salvo en «Cobrar todo», no hay guarda `expected` como en
 * las reservas: el back bloquea y comprueba el estado al cobrar, y responde esto.
 */
const SCHOOL_MONEY_CONFLICTS: ReadonlySet<unknown> = new Set([
  "SCHOOL_FEE_PAID",
  "SCHOOL_FEE_CANCELLED",
  "SCHOOL_FEE_ARCHIVED",
  "SCHOOL_FEE_HAS_PAYMENTS",
  "SCHOOL_FEE_PENDING_CHANGED",
  "SCHOOL_PRIVATE_CLASS_PAID",
  "SCHOOL_PRIVATE_CLASS_CANCELLED",
]);

/** ¿Es un 409 de las guardas del dinero (R2a y R2b) o de la escuela? */
export function isSchoolMoneyConflict(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  return isMoneyConflict(err) || SCHOOL_MONEY_CONFLICTS.has((err as { code?: unknown }).code);
}

/**
 * El cobro de un importe a un alumno (`fees/collect`) que ya no cuadra con lo que
 * se veía: el back no da 409 sino 400, con `SCHOOL_FEE_INVALID` si ya no hay nada
 * pendiente en esas cuotas (otro aparato las cobró) y `SCHOOL_FEE_OVERPAID` si lo
 * pendiente es menos que el importe (cobró una parte). No son un conflicto de
 * guarda, pero la lista que se veía está vieja y se recarga.
 */
export function isStaleCollect(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { status, code } = err as { status?: unknown; code?: unknown };
  return status === 400 && (code === "SCHOOL_FEE_INVALID" || code === "SCHOOL_FEE_OVERPAID");
}

/**
 * De los dos, el de «ya no queda nada pendiente» (`SCHOOL_FEE_INVALID`): no hay
 * nada que cobrar, así que la ventana, con su importe viejo, no sirve y se
 * cierra como con un 409. Con `SCHOOL_FEE_OVERPAID` queda algo, menos que el
 * importe: la ventana se queda abierta y dice cuánto, para bajarlo. Solo vale
 * para el cobro de un importe: el mismo código en otras acciones (editar, generar)
 * es un dato inválido, no un cobro que ya no cuadra.
 */
export function isNothingPending(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { status, code } = err as { status?: unknown; code?: unknown };
  return status === 400 && code === "SCHOOL_FEE_INVALID";
}

/**
 * Lo que se dice al gestor cuando el cobro choca con lo que ve: en llano y con
 * lo que ha pasado en la pantalla (se ha recargado), no con la consigna del
 * back («quítale el cobro antes»), que aquí despistaría. El resto, como el
 * módulo Cuentas: el texto del código o, sin él, el del back.
 */
const SCHOOL_CHANGED_MESSAGES: Record<string, string> = {
  SCHOOL_FEE_PAID: "Esta cuota ya estaba cobrada: otro aparato la ha cobrado. Hemos recargado la lista.",
  SCHOOL_FEE_CANCELLED: "Esta cuota se ha anulado desde otro aparato. Hemos recargado la lista.",
  SCHOOL_FEE_PENDING_CHANGED: "Las cuotas pendientes han cambiado desde otro aparato; revísalas. Hemos recargado la lista.",
  SCHOOL_PRIVATE_CLASS_PAID: "Este alumno ya había pagado la clase: otro aparato la ha cobrado. Hemos recargado la lista.",
  SCHOOL_PRIVATE_CLASS_CANCELLED: "La clase se ha cancelado desde otro aparato. Hemos recargado la lista.",
};

export function schoolMoneyErrorText(err: unknown): string {
  const code = (err as { code?: unknown }).code;
  if (typeof code === "string" && code in SCHOOL_CHANGED_MESSAGES) return SCHOOL_CHANGED_MESSAGES[code];
  return accountsErrorText(err);
}
