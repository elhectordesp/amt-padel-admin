"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Repeat } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import { PaymentMethodPicker, type PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import { paymentDoneMessage, type PaymentOutcome, type PaymentResult, type PaymentValues } from "@/components/admin/payment/use-payment-form";
import { formatAmountCents } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import type { ClubPartner } from "@/lib/services/accounts";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { toast } from "@/lib/toast";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useBookingParts } from "@/lib/use-booking-parts";
import { refreshBookingMoney, useBookingPayment } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import { bookingHolder } from "@/lib/utils/booking-labels";
import { bookingPaymentActions, isPaymentConflict, removeVoucherText, undoPaymentText } from "@/lib/utils/booking-payment";
import { accountsErrorText, pendingPartIds } from "@/lib/utils/booking-parts";
import { isFixedBooking } from "@/lib/utils/booking-series";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type { Booking } from "@/types/bookings";
import { bookingPaymentChip, bookingStatusChip } from "./booking-chips";
import { bookingConcept, bookingHref, bookingTitle, paidLine } from "./calendar-model";

/** Lo que reserva el calendario cada 60 s; con la hoja abierta, la reserva se refresca igual. */
const REFRESH_MS = 60_000;

/**
 * Con qué se cobra desde la hoja, entera o lo que queda de las partes (spec
 * §4.18). «Bono», «Queda a deber» y otro importe piden más datos: en la ficha.
 */
const SHEET_METHODS: readonly CounterPaymentMethod[] = ["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"];

const isCounterMethod = (m: PaymentMethod): m is CounterPaymentMethod => (SHEET_METHODS as readonly string[]).includes(m);

/** «Reserva de Carlos Fernández», para el aviso; sin titular, como se llama la reserva. */
function subjectOf(b: Booking): string {
  const holder = bookingHolder(b);
  return holder ? `Reserva de ${holder}` : bookingTitle(b);
}

/**
 * La hoja de la reserva en el calendario de A (contrato de R2a, E3-3): lo que
 * abre un bloque. Ventana `md` en el PC y hoja inferior en el móvil (`Modal`).
 *
 * - Título, el titular; debajo, «Pista 2 · jue 3 dic, 10:00–11:30 · 90 min» y
 *   los chips del cobro, de «Fija» y del estado si no está confirmada.
 * - **Sin cobrar y con permiso:** la ventana de cobro en línea con el importe
 *   entero. Tocar Efectivo cobra (2 toques desde el calendario), se cierra y
 *   sale el aviso con «Deshacer» (`notifyPaid`).
 * - **Con partes:** cuántas van cobradas y lo que falta, y «Cobrar lo que
 *   queda» de un toque; lo demás de las partes, en la ficha.
 * - **Cobrada:** cómo y cuándo, y «Deshacer el cobro» con su confirmación (o
 *   por qué no); con bono, «Quitar el bono».
 * - **Sin permiso de escritura** (entrenador, Torneos): solo se lee.
 * - Pie: «Ver ficha» (con la vuelta al calendario) y «Cerrar».
 *
 * Todo el dinero va por los hooks comunes (`lib/use-booking-*`). Si la reserva
 * cambia por fuera con la hoja abierta, se pinta lo nuevo.
 */
export function BookingSheet({
  clubId,
  booking: fromList,
  timeZone,
  backHref,
  onClose,
}: {
  clubId: string;
  /** La reserva como la trae el calendario: se pinta ya, mientras llega su ficha. */
  booking: Booking;
  timeZone: string;
  /** El calendario en este día y franja: la vuelta de «Ver ficha» y de los avisos. */
  backHref: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const bookingId = fromList.id;
  const detail = useQuery({
    queryKey: bookingsQK.bookingDetail(bookingId),
    queryFn: () => bookingsService.bookings.detail(bookingId),
    placeholderData: fromList,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: "always",
  });
  const b = detail.data ?? fromList;

  const { can } = useClubAccess();
  const accounts = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"undo" | "voucher" | null>(null);

  const refresh = () => refreshBookingMoney(qc, bookingId);
  const payment = useBookingPayment({ clubId, bookingId, onChanged: refresh });
  const actions = bookingPaymentActions(b, can, { accountsOn: accounts.on, timeZone, now: new Date() });
  // Si la reserva cambia por fuera con la confirmación abierta, se olvida (como la ficha)
  if ((confirming === "undo" && !actions.undo) || (confirming === "voucher" && !actions.removeVoucher)) setConfirming(null);

  const fichaHref = bookingHref(bookingId, backHref);
  const paid = (outcome: PaymentOutcome) => {
    onClose();
    notifyPaid({ ...outcome, href: fichaHref });
  };

  const hasParts = b.partsSummary != null;
  const payChip = bookingPaymentChip(b);
  const state = bookingStatusChip(b);
  const canCollectWhole = !hasParts && (actions.sheet || actions.collect);

  /**
   * Cobrar la reserva entera con el hook común (`collectWithUndo`): la petición
   * de siempre, con sus dos formas (con Cuentas sin importe, sin Cuentas con
   * él), solo si sigue sin cobrar, y el «Deshacer» de ese cobro y no otro. Un
   * 409 (otro aparato la ha cobrado) recarga y avisa; el error, en la hoja.
   */
  const collectWhole = async ({ method, receiverId }: PaymentValues): Promise<PaymentResult> => {
    if (!isCounterMethod(method)) throw new Error("Ese método no cobra una reserva entera");
    try {
      return await payment.collectWithUndo({
        method,
        ...(accounts.on ? {} : { amountCents: b.priceCents }),
        ...(receiverId !== undefined ? { bizumPartnerId: receiverId } : {}),
      });
    } catch (err) {
      throw new Error(accountsErrorText(err));
    }
  };

  // Con Cuentas, el Bizum pregunta a qué móvil llegó: hasta tener los socios, no se ofrece
  const wholeMethods = SHEET_METHODS.filter((m) => m !== "BIZUM" || !accounts.on || receivers !== undefined);

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={bookingTitle(b)}
      description={bookingConcept(b, timeZone)}
      size="md"
      busy={busy}
      footer={
        <ModalFooter
          secondary={
            <Link href={fichaHref} data-slot="button" className={buttonVariants({ variant: "secondary", size: "md" })}>
              Ver ficha
            </Link>
          }
          primary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
              Cerrar
            </Button>
          }
        />
      }
    >
      {(payChip || state || isFixedBooking(b)) && (
        <div className="flex flex-wrap items-center gap-2">
          {payChip && <StatusChip tone={payChip.tone}>{payChip.label}</StatusChip>}
          {isFixedBooking(b) && (
            <StatusChip tone="neutral" icon={Repeat}>
              Fija
            </StatusChip>
          )}
          {state && <StatusChip tone={state.tone}>{state.label}</StatusChip>}
        </div>
      )}

      {canCollectWhole &&
        (accounts.known ? (
          <PaymentForm
            payers={[{ id: bookingId, name: bookingHolder(b) ?? bookingTitle(b), amountCents: b.priceCents }]}
            methods={wholeMethods}
            bizumPartners={accounts.on ? receivers : undefined}
            subject={subjectOf(b)}
            onSubmit={collectWhole}
            onPaid={paid}
            onBusyChange={setBusy}
          />
        ) : (
          <Skeleton variant="block" />
        ))}

      {hasParts && (
        <PartsSection
          clubId={clubId}
          booking={b}
          canPay={actions.sheet && b.status !== "CANCELLED"}
          accountsOn={accounts.on}
          receivers={receivers}
          onBusyChange={setBusy}
          onPaid={paid}
          fichaHref={fichaHref}
        />
      )}

      {!hasParts && b.paymentMethod !== "PENDING" && b.paymentMethod !== "VOUCHER" && b.paymentMethod !== null && b.status !== "CANCELLED" && (
        <p className="text-sm font-medium">{paidLine(b, timeZone)}</p>
      )}
      {b.paymentMethod === "VOUCHER" && <p className="text-sm font-medium">Pagada con una sesión de un bono</p>}

      {actions.undo && (
        <Button variant="secondary" size="md" onClick={() => setConfirming("undo")} loading={payment.undo.isPending}>
          Deshacer el cobro
        </Button>
      )}
      {actions.undoLocked && (
        <p className="text-sm text-muted-foreground">Se cobró otro día: deshacer el cobro es del propietario o el gestor.</p>
      )}
      {actions.removeVoucher && (
        <Button variant="secondary" size="md" onClick={() => setConfirming("voucher")} loading={payment.removeVoucher.isPending}>
          Quitar el bono
        </Button>
      )}

      <ConfirmModal
        open={confirming === "undo"}
        title="¿Deshacer el cobro de la reserva?"
        description={undoPaymentText(b, { accountsOn: accounts.on, treasuryOn: accounts.treasuryOn })}
        confirmLabel="Deshacer el cobro"
        focusCancel
        loading={payment.undo.isPending}
        onClose={() => {
          if (!payment.undo.isPending) setConfirming(null);
        }}
        onConfirm={() => payment.undo.mutate(b, { onSettled: () => setConfirming(null) })}
      />
      <ConfirmModal
        open={confirming === "voucher"}
        title="¿Quitar el bono de la reserva?"
        description={removeVoucherText(b)}
        confirmLabel="Quitar el bono"
        focusCancel
        loading={payment.removeVoucher.isPending}
        onClose={() => {
          if (!payment.removeVoucher.isPending) setConfirming(null);
        }}
        onConfirm={() => payment.removeVoucher.mutate(undefined, { onSettled: () => setConfirming(null) })}
      />
    </Modal>
  );
}

/**
 * Una reserva con partes en la hoja: cuántas van cobradas y lo que falta
 * (de su hoja de partes, que es la que sabe los importes) y, con permiso,
 * «Cobrar lo que queda» de un toque: todas las partes sin cobrar que se ven
 * (`pendingPartIds`), con el método elegido. Con Cuentas, el Bizum pregunta
 * antes a qué móvil llegó. Va por `useBookingParts` (`payWithUndo`): si ha ido
 * bien, se cierra la hoja y sale el aviso con el «Deshacer» de esas partes; un
 * 409 (otro aparato ha tocado alguna) lo recarga y avisa el hook, y otro error
 * se avisa aquí. Lo demás de las partes (una sola, a deber, invitar), en la ficha.
 */
function PartsSection({
  clubId,
  booking: b,
  canPay,
  accountsOn,
  receivers,
  onBusyChange,
  onPaid,
  fichaHref,
}: {
  clubId: string;
  booking: Booking;
  canPay: boolean;
  accountsOn: boolean;
  /** Con Cuentas, los socios activos (`undefined` mientras llegan). */
  receivers: ClubPartner[] | undefined;
  onBusyChange: (busy: boolean) => void;
  onPaid: (outcome: PaymentOutcome) => void;
  fichaHref: string;
}) {
  const qc = useQueryClient();
  const parts = useBookingParts(clubId, b.id, () => refreshBookingMoney(qc, b.id));
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [receiver, setReceiver] = useState<string | null | undefined>(undefined);
  const busy = parts.isPending;
  useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

  const view = parts.view.data;
  if (parts.view.isLoading) return <Skeleton variant="block" />;
  if (!view) {
    return <p className="text-sm text-danger">No se han podido cargar las partes de la reserva. Ábrela en su ficha.</p>;
  }

  const pending = view.parts.filter((p) => p.status === "PENDING");
  const paidCount = view.parts.filter((p) => p.status === "PAID").length;
  const { pendingCents, debtCents } = view.totals;
  const summary = [
    `${paidCount} de ${view.parts.length} cobradas`,
    pendingCents > 0 ? `${formatAmountCents(pendingCents)} por cobrar` : null,
    debtCents > 0 ? `${formatAmountCents(debtCents)} a deber` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // Con Cuentas, el Bizum pregunta a qué móvil llegó: hasta tener los socios, no se ofrece
  const asksReceiver = accountsOn && receivers !== undefined;
  const methods = SHEET_METHODS.filter((m) => m !== "BIZUM" || !accountsOn || receivers !== undefined);

  const pay = async (m: CounterPaymentMethod, bizumPartnerId?: string | null) => {
    if (busy || pending.length === 0) return;
    const receiverName =
      bizumPartnerId === undefined ? undefined : bizumPartnerId === null ? null : receivers?.find((p) => p.id === bizumPartnerId)?.name;
    const message = paymentDoneMessage({ method: m, totalCents: pendingCents, receiverName, subject: subjectOf(b) });
    try {
      const { undo } = await parts.payWithUndo({
        partIds: pendingPartIds(view),
        method: m,
        ...(bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
      });
      onPaid({ message, undo });
    } catch (err) {
      // El 409 de la guarda ya lo ha avisado el hook, que recarga la hoja y la reserva
      if (!isPaymentConflict(err)) toast.error(accountsErrorText(err));
    }
  };

  return (
    <section aria-label="Partes de la reserva" className="space-y-4">
      <p className="text-sm font-medium">{summary}</p>
      {canPay && pending.length > 0 && (
        <>
          <PaymentMethodPicker
            label="Cobrar lo que queda"
            methods={methods}
            value={method}
            onValueChange={setMethod}
            onActivate={(m) => {
              if (!isCounterMethod(m)) return;
              setMethod(m);
              if (m === "BIZUM" && asksReceiver) return;
              void pay(m);
            }}
            hint={`Al tocar el método se cobran las ${pending.length} partes sin cobrar.`}
            disabled={busy}
          />
          {method === "BIZUM" && asksReceiver && receivers && (
            <BizumReceiverPicker
              partners={receivers}
              value={receiver}
              onValueChange={setReceiver}
              onActivate={(r) => {
                setReceiver(r);
                void pay("BIZUM", r);
              }}
              hint="Al elegir el móvil se cobra."
              disabled={busy}
            />
          )}
        </>
      )}
      <Link href={fichaHref} className="inline-block text-sm font-medium underline underline-offset-2">
        Cobrar una parte, a deber o invitar, en la ficha
      </Link>
    </section>
  );
}
