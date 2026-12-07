/**
 * Lo que el panel dice de un bono de reservas: etiquetas, validez y los
 * formularios del catálogo y de la devolución, comprobados antes de mandarlos
 * al back (que los vuelve a comprobar). Los importes van en céntimos.
 */

import { centsToEurosText, eurosToCents, formatCents } from "@/lib/utils/booking-price";
import { eurosToCents as refundEurosToCents, methodLabel } from "@/lib/utils/payment-methods";
import { formatInTimeZone, isBeforeToday } from "@/lib/utils/time-zone";
import type {
  ClubVoucher,
  ClubVoucherType,
  ClubVoucherTypePayload,
  VoucherKind,
  VoucherStatus,
} from "@/lib/services/club-vouchers";

/** Lo mismo que el back acepta de un tipo. */
export const VOUCHER_MAX_SESSIONS = 100;
export const VOUCHER_MAX_VALID_DAYS = 3650;

export const VOUCHER_STATUS_LABEL: Record<VoucherStatus, string> = {
  ACTIVE:    "Activo",
  EXHAUSTED: "Agotado",
  EXPIRED:   "Caducado",
  CANCELLED: "Cancelado",
};

/** Para qué se gasta cada tipo de bono. */
export const VOUCHER_KIND_LABEL: Record<VoucherKind, string> = {
  COURT:         "Reservas de pista",
  PRIVATE_CLASS: "Clases privadas",
  SCHOOL_CLASS:  "Clases de escuela",
};

/** Lo que gasta una sesión de cada tipo: «reserva», «clase privada» o «clase de escuela». */
export const VOUCHER_KIND_SESSION: Record<VoucherKind, string> = {
  COURT:         "reserva de pista",
  PRIVATE_CLASS: "clase privada",
  SCHOOL_CLASS:  "clase de escuela",
};

/** «7 de 10 sesiones» (las que quedan, de las que tiene). */
export function sessionsLabel(v: Pick<ClubVoucher, "remainingSessions" | "sessions">): string {
  return `${v.remainingSessions} de ${v.sessions} ${v.sessions === 1 ? "sesión" : "sesiones"}`;
}

/** «30 días» o «Sin caducidad». */
export function validityLabel(validDays: number | null): string {
  if (validDays === null) return "Sin caducidad";
  return `${validDays} ${validDays === 1 ? "día" : "días"}`;
}

/** Un bono de antes del plazo de conservación (6 años): sale «Archivado», sin acciones de cobro. */
export const VOUCHER_ARCHIVED_LABEL = "Archivado";

/** Por qué un bono archivado no se cobra ni se le quita el cobro. */
export const VOUCHER_ARCHIVED_HINT = "Más de 6 años: ya no se guardan sus datos de cobro";

/**
 * «Pendiente de cobro» o «Cobrado · Efectivo». Un bono archivado sin cobro
 * apuntado no está «pendiente»: sus datos de cobro ya se borraron.
 */
export function voucherPaymentLabel(
  v: Pick<ClubVoucher, "paid" | "paymentMethod"> & { archived?: boolean },
): string {
  if (v.paid) return `Cobrado · ${methodLabel(v.paymentMethod)}`;
  return v.archived ? "Sin datos de cobro" : "Pendiente de cobro";
}

/** El día en que caduca, en la zona del club; «Sin caducidad» si no caduca. */
export function expiryLabel(expiresAt: string | null, timeZone: string): string {
  if (expiresAt === null) return "Sin caducidad";
  return `Caduca el ${formatInTimeZone(expiresAt, timeZone, { day: "numeric", month: "numeric", year: "numeric" })}`;
}

/**
 * Un tipo para elegirlo al vender: «Bono 10 · 10 sesiones · 120,00 €». Los de
 * clases (privadas o de la escuela) lo dicen al final (los de pista, el caso de
 * siempre, no).
 */
export function typeOptionLabel(t: Pick<ClubVoucherType, "name" | "sessions" | "priceCents"> & { kind?: VoucherKind }): string {
  const base = `${t.name} · ${t.sessions} ${t.sessions === 1 ? "sesión" : "sesiones"} · ${formatCents(t.priceCents)}`;
  return t.kind && t.kind !== "COURT" ? `${base} · ${VOUCHER_KIND_LABEL[t.kind].toLowerCase()}` : base;
}

/** El formulario de un tipo tal como se escribe (todo texto). */
export interface TypeFormValues {
  name:       string;
  kind:       VoucherKind;
  sessions:   string;
  /** En euros, como se escribe («120», «12,50»). */
  price:      string;
  /** Vacío: sin caducidad. */
  validDays:  string;
}

export const EMPTY_TYPE_FORM: TypeFormValues = { name: "", kind: "COURT", sessions: "", price: "", validDays: "" };

export function typeFormOf(t: ClubVoucherType): TypeFormValues {
  return {
    name:      t.name,
    kind:      t.kind,
    sessions:  String(t.sessions),
    price:     centsToEurosText(t.priceCents),
    validDays: t.validDays === null ? "" : String(t.validDays),
  };
}

export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

/** El tipo listo para mandar, o qué falta. El precio se escribe en euros; los días vacíos, sin caducidad. */
export function checkTypeForm(f: TypeFormValues): Checked<ClubVoucherTypePayload> {
  const name = f.name.trim();
  if (!name) return { ok: false, message: "Pon un nombre al bono" };
  const sessions = Number(f.sessions);
  if (f.sessions.trim() === "" || !Number.isInteger(sessions) || sessions < 1 || sessions > VOUCHER_MAX_SESSIONS)
    return { ok: false, message: `Las sesiones son un número entero entre 1 y ${VOUCHER_MAX_SESSIONS}` };
  const priceCents = eurosToCents(f.price);
  if (priceCents === null) return { ok: false, message: "Escribe un precio válido (por ejemplo 120 o 120,50)" };
  let validDays: number | null = null;
  if (f.validDays.trim() !== "") {
    validDays = Number(f.validDays);
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > VOUCHER_MAX_VALID_DAYS)
      return { ok: false, message: `Los días de validez son un número entero entre 1 y ${VOUCHER_MAX_VALID_DAYS}, o vacío si no caduca` };
  }
  return { ok: true, value: { name, kind: f.kind, sessions, priceCents, validDays } };
}

/**
 * Lo que se devuelve al cancelar un bono, de lo escrito en euros. Vacío: nada.
 * No puede pasar de lo que costó el bono.
 */
export function checkRefund(text: string, priceCents: number): Checked<number> {
  if (text.trim() === "") return { ok: true, value: 0 };
  const cents = refundEurosToCents(text);
  if (cents === null) return { ok: false, message: "Escribe un importe válido (por ejemplo 12,50)" };
  if (cents > priceCents)
    return { ok: false, message: `No se puede devolver más de lo que costó el bono (${formatCents(priceCents)})` };
  return { ok: true, value: cents };
}

/**
 * Sesiones de un bono que aún no han empezado y se devuelven al bono al
 * cancelarlo (el back las libera): reservas y clases con inicio posterior a
 * `now`. Las que ya empezaron se quedan pagadas.
 */
export function futureSessionCount(
  v: Pick<ClubVoucher, "uses">,
  now: Date = new Date(),
): number {
  // Las clases de grupo y las apuntadas a mano ya se dieron: se quedan al cancelar
  return v.uses.filter(
    (u) => u.type !== "GROUP_CLASS" && u.type !== "MANUAL" && u.startsAt !== null && new Date(u.startsAt) > now,
  ).length;
}

/**
 * La devolución que se propone al cancelar un bono cobrado: proporcional a las
 * sesiones que quedan sin gastar, contando las que se devuelven al bono por no
 * haber empezado. Redondeada al céntimo. El club puede cambiarla.
 */
export function proportionalRefundCents(
  v: Pick<ClubVoucher, "priceCents" | "sessions" | "remainingSessions" | "uses">,
  now: Date = new Date(),
): number {
  if (v.sessions <= 0) return 0;
  const left = Math.min(v.sessions, v.remainingSessions + futureSessionCount(v, now));
  return Math.round((v.priceCents * left) / v.sessions);
}

/** Por qué al cancelar un bono no se ofrece devolver dinero (el back lo rechaza igual). */
export type VoucherRefundBlock = "ARCHIVED" | "OTHER_DAY";

/** Lo que se dice al cancelar cuando no se ofrece la devolución; cancelar sin devolver sigue valiendo. */
export const VOUCHER_REFUND_BLOCK_TEXT: Record<VoucherRefundBlock, string> = {
  ARCHIVED: "Archivado: sin datos de cobro, no se puede devolver dinero. Puedes cancelarlo sin devolver.",
  OTHER_DAY: "Se cobró otro día: devolverlo es del propietario o el gestor. Puedes cancelarlo sin devolver.",
};

/**
 * Por qué no se ofrece devolver dinero al cancelar un bono, o null si se ofrece.
 * Un bono archivado (más de 6 años) no tiene datos de cobro: el back da 409 a
 * todos los roles. Uno cobrado en un día anterior al de hoy (en la zona del
 * club) ya está en una caja que pudo cerrarse: devolverlo es del área
 * «accounts» (403 sin ella). Un bono sin cobrar (sin fecha) no tiene dinero que
 * devolver, así que no se pregunta.
 */
export function voucherRefundBlock(
  v: Pick<ClubVoucher, "archived" | "paidAt">,
  canAccounts: boolean,
  timeZone: string,
  now: Date = new Date(),
): VoucherRefundBlock | null {
  if (v.archived) return "ARCHIVED";
  if (v.paidAt !== null && !canAccounts && isBeforeToday(v.paidAt, timeZone, now)) return "OTHER_DAY";
  return null;
}

/** Si el bono admite todavía cobrarlo, gastarlo o cancelarlo (no está cancelado). */
export function isVoucherOpen(v: Pick<ClubVoucher, "status">): boolean {
  return v.status !== "CANCELLED";
}
