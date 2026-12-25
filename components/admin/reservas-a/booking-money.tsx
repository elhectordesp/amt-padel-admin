"use client";

import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import type {
  PaymentOutcome, PaymentResult, PaymentValues, VoucherOption,
} from "@/components/admin/payment/use-payment-form";
import { PersonName } from "@/components/ui/person-name";
import type { AccessLevel, ClubArea } from "@/lib/club-permissions";
import { formatAmountCents, formatRelative } from "@/lib/format";
import type { ClubPartner } from "@/lib/services/accounts";
import type { BookingPart } from "@/lib/services/booking-parts";
import { clubVouchersQK, clubVouchersService } from "@/lib/services/club-vouchers";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import type { useBookingParts } from "@/lib/use-booking-parts";
import type { useBookingPayment } from "@/lib/use-booking-payment";
import { bookingHolder } from "@/lib/utils/booking-labels";
import { partWho, partsDebtLabel, partsDescription, partsOpenDebtCents } from "@/lib/utils/booking-parts";
import { isPaymentConflict, removeVoucherText, undoPaymentText } from "@/lib/utils/booking-payment";
import { withPayFormError } from "@/lib/utils/money-conflict";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { expiryLabel, sessionsLabel } from "@/lib/utils/voucher";
import type { Booking } from "@/types/bookings";
import { paidLine } from "./calendar-model";

/*
 * Lo que comparten la hoja de la reserva del calendario y la ficha (sección
 * «Cobro»): los métodos, quién puede cobrar, el texto del aviso, las dos
 * confirmaciones de deshacer, la ventana de cobro de la reserva entera y la de
 * «Cobrar lo que queda». Un solo sitio: lo que se arregle aquí llega a las dos.
 */

/** Los métodos con los que el club cobra en mano (los de la hoja de cobro de hoy). */
const COUNTER_METHODS: readonly CounterPaymentMethod[] = ["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"];

export const isCounterMethod = (m: PaymentMethod): m is CounterPaymentMethod => m !== "DEBT" && m !== "VOUCHER";

/**
 * Con Cuentas, el Bizum pregunta a qué móvil llegó: hasta tener los socios no se
 * ofrece, para no cobrarlo al móvil del club sin preguntar. Sin Cuentas no se
 * pregunta y se ofrece siempre.
 */
export function counterMethods(accountsOn: boolean, receivers: readonly ClubPartner[] | undefined): CounterPaymentMethod[] {
  return COUNTER_METHODS.filter((m) => m !== "BIZUM" || !accountsOn || receivers !== undefined);
}

type Can = (area: ClubArea, level?: AccessLevel) => boolean;

/**
 * Quien puede cobrar una reserva desde A: la caja (hoja de cobro, bono) o las
 * reservas («Cobrar», sin Cuentas). Solo a ellos se les piden los socios del
 * Bizum: sin esos permisos, el back responde 403.
 */
export function canCharge(can: Can): boolean {
  return can("cash", "write") || can("bookings", "write");
}

/** De quién es el cobro, para los avisos: «Reserva de Carlos Fernández»; sin titular, «Reserva AMT-XXXX». */
export function bookingSubject(b: Booking): string {
  const holder = bookingHolder(b);
  return holder ? `Reserva de ${holder}` : `Reserva ${b.shortCode}`;
}

/**
 * El `onSubmitError` de los cobros en línea de la reserva: el 409 de la guarda de
 * cobro ya lo ha recargado y avisado el hook común (`useBookingPayment`,
 * `useBookingParts`), así que la ventana no lo pinta (se diría dos veces) y quien
 * la abre decide qué hacer con ella (`onConflict`: la hoja se cierra, la ficha
 * sigue con lo recargado). Cualquier otro error, lo enseña la ventana.
 */
function conflictAttended(onConflict: (() => void) | undefined) {
  return (err: Error): boolean => {
    if (!isPaymentConflict(err)) return false;
    onConflict?.();
    return true;
  };
}

/** Cómo está el cobro, en una línea, cuando no hay nada que cobrar aquí. */
export function paymentStateText(b: Booking, timeZone: string): string {
  if (b.partsSummary) {
    const owed = partsOpenDebtCents(b.partsSummary);
    return owed > 0 ? partsDebtLabel(b.partsSummary) : partsDescription(b.partsSummary);
  }
  if (b.paymentMethod === null) return "Sin datos de cobro";
  if (b.paymentMethod === "PENDING") {
    return b.priceCents > 0 ? `Sin cobrar · ${formatAmountCents(b.priceCents)}` : "Sin importe que cobrar";
  }
  if (b.paymentMethod === "VOUCHER") return ["Con bono", b.paidAt ? formatRelative(b.paidAt, timeZone) : null].filter(Boolean).join(" · ");
  return paidLine(b, timeZone);
}

type Payment = ReturnType<typeof useBookingPayment>;

/**
 * «¿Deshacer el cobro de la reserva?». Se deshace el cobro que se veía al
 * abrirla (`seen`), no el que haya al confirmar: si otro aparato lo ha cambiado
 * entretanto, el back da 409, se recarga, se avisa y se cierra. Cerrada, `seen`
 * es null.
 */
export function UndoPaymentConfirm({
  seen, club, payment, onClose,
}: {
  seen:    Booking | null;
  club:    { accountsOn: boolean; treasuryOn: boolean };
  payment: Payment;
  onClose: () => void;
}) {
  return (
    <ConfirmModal
      open={seen !== null}
      title="¿Deshacer el cobro de la reserva?"
      description={seen ? undoPaymentText(seen, club) : ""}
      confirmLabel="Deshacer el cobro"
      focusCancel
      loading={payment.undo.isPending}
      onClose={() => {
        if (!payment.undo.isPending) onClose();
      }}
      onConfirm={() => {
        if (seen) payment.undo.mutate(seen, { onSettled: onClose });
      }}
    />
  );
}

/**
 * «¿Quitar el bono de la reserva?»: la sesión vuelve al bono y la reserva queda sin cobrar. Como
 * deshacer el cobro, se quita el bono que se veía al abrirla (`seen`), no el que haya al
 * confirmar: si otro aparato lo ha cambiado entretanto, el back da 409, se recarga, se avisa y se
 * cierra. Cerrada, `seen` es null.
 */
export function RemoveVoucherConfirm({
  seen, payment, onClose,
}: {
  seen:    Booking | null;
  payment: Payment;
  onClose: () => void;
}) {
  return (
    <ConfirmModal
      open={seen !== null}
      title="¿Quitar el bono de la reserva?"
      description={seen ? removeVoucherText(seen) : ""}
      confirmLabel="Quitar el bono"
      focusCancel
      loading={payment.removeVoucher.isPending}
      onClose={() => {
        if (!payment.removeVoucher.isPending) onClose();
      }}
      onConfirm={() => {
        if (seen) payment.removeVoucher.mutate(seen, { onSettled: onClose });
      }}
    />
  );
}

/**
 * Cobrar la reserva entera en línea, con el hook común: solo si sigue sin
 * cobrar y con el precio que se ve, y con el «Deshacer» de ese cobro
 * (`collectWithUndo`), o con un bono (`payWithVoucherInForm`, sin «Deshacer»).
 * Las dos formas de hoy se quedan (R2a no las unifica): con Cuentas y el precio
 * entero no se manda el importe (lo pone el back), y sin Cuentas o con otro
 * importe, sí. «Otro importe» y «Bono» (si su cliente tiene uno que sirva) están
 * en la hoja y en la ficha: en el club se cobra desde el móvil y cada jugador
 * suele pagar lo suyo o usar bono.
 */
export function WholeCollect({
  clubId, booking: b, accountsOn, counter, voucher, timeZone, subject, payment, onPaid, onConflict, onBusyChange,
}: {
  clubId:      string;
  booking:     Booking;
  accountsOn:  boolean;
  /** Con un método en mano (y «otro importe»). */
  counter:     boolean;
  /** Con «Bono», si su cliente tiene uno que sirva. */
  voucher:     boolean;
  timeZone:    string;
  subject:     string;
  payment:     Payment;
  onPaid:      (outcome: PaymentOutcome) => void;
  /** Otro aparato ha cambiado el cobro (409): el hook ya ha recargado y avisado; la hoja se cierra. */
  onConflict?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const receivers = useBizumReceivers(clubId);
  const usable = useQuery({
    queryKey: clubVouchersQK.usable(clubId, b.id),
    queryFn: () => clubVouchersService.booking.usable(clubId, b.id),
    enabled: voucher,
  });
  const vouchers: VoucherOption[] | undefined = voucher
    ? usable.data?.map((v) => ({
        id: v.id,
        label: v.name,
        hint: `${sessionsLabel(v)} · ${expiryLabel(v.expiresAt, timeZone)}${v.paid ? "" : " · sin cobrar"}`,
      }))
    : undefined;
  const methods: PaymentMethod[] = [...(counter ? counterMethods(accountsOn, receivers) : []), ...(voucher ? ["VOUCHER" as const] : [])];
  const holder = bookingHolder(b);
  const payers: Payer[] = [{
    id: b.id,
    name: holder ?? `Reserva ${b.shortCode}`,
    display: holder ? <PersonName person={{ name: holder, phone: b.clubCustomer?.phone }} secondary="phone" /> : undefined,
    amountCents: b.priceCents,
    selectable: false,
  }];

  const submit = async (v: PaymentValues): Promise<PaymentResult> => {
    if (v.method === "VOUCHER") {
      if (!v.voucherId) throw new Error("Elige el bono");
      return withPayFormError(payment.payWithVoucherInForm(v.voucherId));
    }
    if (!isCounterMethod(v.method)) throw new Error("Este cobro no admite ese método");
    const [line] = v.lines;
    return withPayFormError(
      payment.collectWithUndo({
        method: v.method,
        priceCents: b.priceCents,
        ...(!accountsOn || line.edited ? { amountCents: line.amountCents } : {}),
        ...(v.method === "BIZUM" && v.receiverId !== undefined ? { bizumPartnerId: v.receiverId } : {}),
      }),
    );
  };

  return (
    <PaymentForm
      payers={payers}
      methods={methods}
      amountsEditable={counter}
      bizumPartners={accountsOn ? receivers : undefined}
      vouchers={vouchers}
      subject={subject}
      onSubmit={submit}
      onSubmitError={conflictAttended(onConflict)}
      onPaid={onPaid}
      onBusyChange={onBusyChange}
    />
  );
}

/**
 * «Cobrar lo que queda»: un pagador por parte sin cobrar, todos marcados (se
 * puede desmarcar al que no paga ahora). Cobra por `payWithUndo` con las partes
 * marcadas (`partIds`, nunca «las que queden en el back») y da el «Deshacer» de
 * esos cobros. Un 409 (otro aparato ha tocado alguna parte) lo recarga y avisa
 * el hook, y la ventana no lo pinta; otro error lo enseña la ventana de cobro.
 */
export function PayRestSection({
  parts, pending, methods, partners, subject, onPaid, onConflict, onBusyChange,
}: {
  parts:      Pick<ReturnType<typeof useBookingParts>, "payWithUndo">;
  pending:    readonly BookingPart[];
  methods:    readonly CounterPaymentMethod[];
  /** Con Cuentas, los socios activos (a quién llega un Bizum); sin Cuentas, `undefined`. */
  partners:   readonly ClubPartner[] | undefined;
  subject:    string;
  onPaid:     (outcome: PaymentOutcome) => void;
  /** Otro aparato ha tocado alguna parte (409): el hook ya ha recargado y avisado; la hoja se cierra. */
  onConflict?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const headingId = useId();

  const payRest = async (v: PaymentValues): Promise<PaymentResult> => {
    if (!isCounterMethod(v.method)) throw new Error("Este cobro no admite ese método");
    return withPayFormError(
      parts.payWithUndo({
        partIds: v.lines.map((l) => l.payerId),
        method: v.method,
        ...(v.method === "BIZUM" && v.receiverId !== undefined ? { bizumPartnerId: v.receiverId } : {}),
      }),
    );
  };

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h4 id={headingId} className="text-sm font-semibold">Cobrar lo que queda</h4>
      {pending.length === 0 ? (
        <p className="text-sm text-muted-foreground">No queda nada por cobrar: todas las partes están resueltas.</p>
      ) : (
        <PaymentForm
          payers={pending.map((p) => {
            const who = partWho(p);
            return {
              id: p.id,
              name: who ?? `Parte ${p.position}`,
              display: who ? <PersonName person={{ name: who }} /> : `Parte ${p.position}`,
              amountCents: p.priceCents,
            };
          })}
          methods={methods}
          bizumPartners={partners}
          subject={subject}
          onSubmit={payRest}
          onSubmitError={conflictAttended(onConflict)}
          onPaid={onPaid}
          onBusyChange={onBusyChange}
        />
      )}
    </section>
  );
}
