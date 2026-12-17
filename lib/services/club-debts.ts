import type { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cashQK } from "@/lib/services/cash";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";

/**
 * Deudas del club (F8, M2): lo que una persona debe al club, de una parte de
 * reserva dejada a deber, de una venta o apuntada a mano. Todo responde 403
 * ACCOUNTS_DISABLED con el módulo Cuentas apagado. Cobrar, apuntar, editar y
 * deshacer un cobro de hoy son de la caja («cash»); perdonar, reabrir y deshacer
 * un cobro de otro día, de propietario y gestor («accounts»: 403 al resto).
 * Los importes van en céntimos y los días («AAAA-MM-DD») son del calendario del club.
 */

export type DebtStatus = "OPEN" | "PAID" | "FORGIVEN" | "LOST";
export type DebtOrigin = "BOOKING_PART" | "SALE" | "MANUAL";
export type DebtStatusFilter = DebtStatus | "ALL";

export interface ClubDebt {
  id:               string;
  origin:           DebtOrigin;
  concept:          string;
  amountCents:      number;
  /** Día de la pista o de la venta (AAAA-MM-DD): desde él cuenta el plazo. */
  debtDate:         string;
  status:           DebtStatus;
  /** Ni caduca ni avisa. */
  longTerm:         boolean;
  notes:            string | null;
  /** El día de hoy contando el de la deuda como 1. */
  dayNumber:        number;
  /** Último día para cobrarla; null sin plazo o de largo plazo. */
  expiresOn:        string | null;
  warnToday:        boolean;
  lastDay:          boolean;
  paymentMethod:    string | null;
  /** El socio que recibió el Bizum; null si fue al móvil del club o no es Bizum. */
  bizumPartnerId:   string | null;
  bizumPartnerName: string | null;
  paidAt:           string | null;
  paidByName:       string | null;
  closedAt:         string | null;
  bookingId:        string | null;
  saleId:           string | null;
  createdByName:    string;
}

/** Lo que devuelve apuntar una deuda: si nació ya vencida, se apunta de largo plazo. */
export interface CreatedDebt extends ClubDebt {
  /** El back la ha marcado de largo plazo porque ya había pasado su plazo. */
  longTermAuto: boolean;
  /** El plazo del club (días) que se había pasado; null sin plazo. */
  expiryDays:   number | null;
}

/** Las deudas que pasarían a perdidas hoy con un plazo nuevo. */
export interface ExpiryPreview {
  count:      number;
  totalCents: number;
}

export interface DebtPersonGroup {
  key:            string;
  name:           string;
  clubCustomerId: string | null;
  /** Lo que sigue abierto. */
  openCents:      number;
  debts:          ClubDebt[];
}

export interface DebtWarning {
  id:          string;
  name:        string;
  amountCents: number;
  dayNumber:   number;
  lastDay:     boolean;
  concept:     string;
}

export interface CreateDebtPayload {
  /** Un cliente del club o, si no lo es, un nombre: uno de los dos. */
  clubCustomerId?: string;
  personName?:     string;
  amountCents:     number;
  concept:         string;
  /** AAAA-MM-DD, nunca futuro; sin él, hoy. */
  debtDate?:       string;
  notes?:          string;
  longTerm?:       boolean;
}

export interface PayDebtsPayload {
  debtIds:         string[];
  method:          CounterPaymentMethod;
  /** Solo con Bizum: el socio al que llegó; null, la cuenta del club. */
  bizumPartnerId?: string | null;
}

/** Lo que devuelve cobrar deudas: todas o ninguna. */
export interface PaidDebts {
  paid:       number;
  totalCents: number;
  debts:      ClubDebt[];
}

/**
 * El cobro de una deuda tal como lo vio quien lo deshace (guarda de R2b): su
 * método, cuándo (`null` si no consta; el back lo pide siempre) y, si fue Bizum
 * y se sabe, a qué móvil llegó (`null`, el del club). El importe no va: una
 * deuda cobrada vale su importe entero y no cambia después.
 */
export interface ExpectedDebtPayment {
  method:          CounterPaymentMethod;
  paidAt:          string | null;
  bizumPartnerId?: string | null;
}

export interface UndoDebtPayment {
  debtId:   string;
  expected: ExpectedDebtPayment;
}

/** Lo que devuelve deshacer cobros de deudas: todos o ninguno. */
export interface UndoneDebts {
  undone:     number;
  totalCents: number;
  debts:      ClubDebt[];
}

export interface UpdateDebtPayload {
  longTerm?: boolean;
  /** null quita la nota. */
  notes?:    string | null;
  concept?:  string;
}

export const clubDebtsQK = {
  all:      (clubId: string) => ["club-debts", clubId] as const,
  list:     (clubId: string, status: DebtStatusFilter, customerId?: string) =>
              ["club-debts", clubId, "list", status, customerId ?? null] as const,
  warnings: (clubId: string) => ["club-debts", clubId, "warnings"] as const,
};

const base = (clubId: string) => `/admin/clubs/${clubId}/accounts/debts`;

export const clubDebtsService = {
  list: (clubId: string, status: DebtStatusFilter, customerId?: string) =>
    api
      .get<{ people: DebtPersonGroup[] }>(base(clubId), { params: { status, ...(customerId ? { customerId } : {}) } })
      .then((r) => r.data.people),
  warnings: (clubId: string) =>
    api.get<DebtWarning[]>(`${base(clubId)}/warnings`).then((r) => r.data),
  create: (clubId: string, input: CreateDebtPayload) =>
    api.post<CreatedDebt>(base(clubId), input).then((r) => r.data),
  /** Cuántas abiertas sin largo plazo se perderían hoy con ese plazo (área «settings»). */
  expiryPreview: (clubId: string, days: number) =>
    api.get<ExpiryPreview>(`${base(clubId)}/expiry-preview`, { params: { days } }).then((r) => r.data),
  pay: (clubId: string, input: PayDebtsPayload) =>
    api.post<PaidDebts>(`${base(clubId)}/pay`, input).then((r) => r.data),
  /** Una sola, sin guarda: lo que usa Cuentas hasta R4. */
  undoPay: (clubId: string, id: string) =>
    api.post<ClubDebt>(`${base(clubId)}/${id}/undo-pay`).then((r) => r.data),
  /**
   * Deshace el cobro de 1 a 200 deudas a la vez, todas o ninguna, cada una solo
   * si sigue cobrada como se veía (`expected`): si no, 409 PAYMENT_CHANGED y no
   * se deshace ninguna. Cobrar es de la caja y deshacer lo de otro día, del área
   * «accounts» (403 al resto, también todo el lote).
   */
  undoPayMany: (clubId: string, debts: UndoDebtPayment[]) =>
    api.post<UndoneDebts>(`${base(clubId)}/undo-pay`, { debts }).then((r) => r.data),
  update: (clubId: string, id: string, input: UpdateDebtPayload) =>
    api.patch<ClubDebt>(`${base(clubId)}/${id}`, input).then((r) => r.data),
  forgive: (clubId: string, id: string, reason: string) =>
    api.post<ClubDebt>(`${base(clubId)}/${id}/forgive`, { reason }).then((r) => r.data),
  reopen: (clubId: string, id: string) =>
    api.post<ClubDebt>(`${base(clubId)}/${id}/reopen`).then((r) => r.data),
};

/** Tras cualquier cambio en una deuda: sus listas y la caja (cobros y «Sin cobrar»). */
export function invalidateClubDebts(qc: QueryClient, clubId: string) {
  void qc.invalidateQueries({ queryKey: clubDebtsQK.all(clubId) });
  void qc.invalidateQueries({ queryKey: cashQK.all(clubId) });
}
