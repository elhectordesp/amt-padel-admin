"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Repeat } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import type { PaymentOutcome } from "@/components/admin/payment/use-payment-form";
import { formatAmountCents } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import { bookingsQK, bookingsService } from "@/lib/services/bookings";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useBookingParts } from "@/lib/use-booking-parts";
import { refreshBookingMoney, useBookingPayment } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import { bookingPaymentActions, cannotYet } from "@/lib/utils/booking-payment";
import { isFixedBooking } from "@/lib/utils/booking-series";
import type { Booking } from "@/types/bookings";
import {
  PayRestSection, RemoveVoucherConfirm, UndoPaymentConfirm, WholeCollect, bookingSubject, counterMethods, paymentStateText,
} from "./booking-money";
import { bookingPaymentChip, bookingStatusChip } from "./booking-chips";
import { bookingConcept, bookingHref, bookingTitle, paidLine } from "./calendar-model";

/** Lo que reserva el calendario cada 60 s; con la hoja abierta, la reserva se refresca igual. */
const REFRESH_MS = 60_000;

/** Lo que se está confirmando: deshacer el cobro o quitar el bono, los dos tal como se veían al abrirla. */
type Confirming = { kind: "undo"; seen: Booking } | { kind: "voucher"; seen: Booking } | null;

/**
 * La hoja de la reserva en el calendario de A (contrato de R2a, E3-3): lo que
 * abre un bloque. Ventana `md` en el PC y hoja inferior en el móvil (`Modal`).
 *
 * - Título, el titular; debajo, «Pista 2 · jue 3 dic, 10:00–11:30 · 90 min» y
 *   los chips del cobro, de «Fija» y del estado si no está confirmada.
 * - **Sin cobrar y con permiso:** la ventana de cobro en línea con el importe
 *   entero (la de la ficha: «Otro importe» y «Bono» también). Tocar Efectivo
 *   cobra (2 toques desde el calendario), se cierra y sale el aviso con
 *   «Deshacer» (`notifyPaid`).
 * - **Con partes y permiso de caja:** cuántas van cobradas y lo que falta, y
 *   «Cobrar lo que queda» con un pagador por parte pendiente; lo demás de las
 *   partes, en la ficha. Sin permiso de caja, solo el resumen.
 * - **Cobrada:** cómo y cuándo, y «Deshacer el cobro» con su confirmación (o
 *   por qué no); con bono, «Quitar el bono».
 * - **Sin permiso de escritura** (entrenador, Torneos): solo se lee.
 * - Pie: «Ver ficha» (con la vuelta al calendario) y «Cerrar».
 *
 * Todo el dinero va por los hooks comunes (`lib/use-booking-*`) y las piezas
 * comunes con la ficha (`booking-money`). Si la reserva cambia por fuera con la
 * hoja abierta, se pinta lo nuevo; una confirmación de deshacer manda el cobro
 * que se veía al abrirla.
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

  const { can, known } = useClubAccess();
  const accounts = useClubAccounts(clubId);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);

  const refresh = () => refreshBookingMoney(qc, bookingId);
  const payment = useBookingPayment({ clubId, bookingId, onChanged: refresh });
  // Hasta saber los roles (el primer pintado) no hay cobro que ofrecer ni partes, bonos o socios que pedir: lo que el back niega al entrenador
  const actions = bookingPaymentActions(b, known ? can : cannotYet, { accountsOn: accounts.on, timeZone, now: new Date() });
  // Si la reserva cambia por fuera con la confirmación abierta, se olvida (como la ficha)
  if ((confirming?.kind === "undo" && !actions.undo) || (confirming?.kind === "voucher" && !actions.removeVoucher)) {
    setConfirming(null);
  }

  const fichaHref = bookingHref(bookingId, backHref);
  const paid = (outcome: PaymentOutcome) => {
    onClose();
    notifyPaid({ ...outcome, href: fichaHref });
  };

  const hasParts = b.partsSummary != null;
  const payChip = bookingPaymentChip(b);
  const state = bookingStatusChip(b);
  // Como la ficha: con un método en mano, o con un bono si su cliente tiene uno
  const collectWhole = !hasParts && (actions.sheet || actions.collect || actions.voucher);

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

      {collectWhole &&
        (accounts.known ? (
          <WholeCollect
            clubId={clubId}
            booking={b}
            accountsOn={accounts.on}
            counter={actions.sheet || actions.collect}
            voucher={actions.voucher}
            timeZone={timeZone}
            subject={bookingSubject(b)}
            payment={payment}
            onPaid={paid}
            onConflict={onClose}
            onBusyChange={setBusy}
          />
        ) : (
          <Skeleton variant="block" />
        ))}

      {hasParts &&
        (actions.sheet ? (
          <PartsSection
            clubId={clubId}
            booking={b}
            accountsOn={accounts.on}
            onBusyChange={setBusy}
            onPaid={paid}
            onConflict={onClose}
            fichaHref={fichaHref}
          />
        ) : (
          // Sin la caja no se piden las partes (el back da 403): solo lo que dice la reserva
          <p className="text-sm font-medium">{paymentStateText(b, timeZone)}</p>
        ))}

      {!hasParts && b.paymentMethod !== "PENDING" && b.paymentMethod !== "VOUCHER" && b.paymentMethod !== null && b.status !== "CANCELLED" && (
        <p className="text-sm font-medium">{paidLine(b, timeZone)}</p>
      )}
      {b.paymentMethod === "VOUCHER" && <p className="text-sm font-medium">Pagada con una sesión de un bono</p>}

      {actions.undo && (
        <Button variant="secondary" size="md" onClick={() => setConfirming({ kind: "undo", seen: b })} loading={payment.undo.isPending}>
          Deshacer el cobro
        </Button>
      )}
      {actions.undoLocked && (
        <p className="text-sm text-muted-foreground">Se cobró otro día: deshacer el cobro es del propietario o el gestor.</p>
      )}
      {actions.removeVoucher && (
        <Button variant="secondary" size="md" onClick={() => setConfirming({ kind: "voucher", seen: b })} loading={payment.removeVoucher.isPending}>
          Quitar el bono
        </Button>
      )}

      <UndoPaymentConfirm
        seen={confirming?.kind === "undo" ? confirming.seen : null}
        club={{ accountsOn: accounts.on, treasuryOn: accounts.treasuryOn }}
        payment={payment}
        onClose={() => setConfirming(null)}
      />
      <RemoveVoucherConfirm
        seen={confirming?.kind === "voucher" ? confirming.seen : null}
        payment={payment}
        onClose={() => setConfirming(null)}
      />
    </Modal>
  );
}

/**
 * Una reserva con partes en la hoja, para quien lleva la caja: cuántas van
 * cobradas y lo que falta (de su hoja de partes, que es la que sabe los
 * importes) y «Cobrar lo que queda»: un pagador por parte sin cobrar, que se
 * puede desmarcar, con el método elegido (`PayRestSection`, la de la ficha). Con
 * Cuentas, el Bizum pregunta antes a qué móvil llegó. Si ha ido bien, se cierra
 * la hoja y sale el aviso con el «Deshacer» de esas partes; un 409 (otro aparato
 * ha tocado alguna) lo recarga y avisa el hook. Lo demás de las partes (una sola,
 * a deber, invitar), en la ficha.
 */
function PartsSection({
  clubId,
  booking: b,
  accountsOn,
  onBusyChange,
  onPaid,
  onConflict,
  fichaHref,
}: {
  clubId: string;
  booking: Booking;
  accountsOn: boolean;
  onBusyChange: (busy: boolean) => void;
  onPaid: (outcome: PaymentOutcome) => void;
  /** Otro aparato ha tocado alguna parte (409): ya está recargado y avisado; se cierra la hoja. */
  onConflict: () => void;
  fichaHref: string;
}) {
  const qc = useQueryClient();
  const parts = useBookingParts(clubId, b.id, () => refreshBookingMoney(qc, b.id));
  const receivers = useBizumReceivers(clubId);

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

  return (
    <section aria-label="Partes de la reserva" className="space-y-4">
      <p className="text-sm font-medium">{summary}</p>
      <PayRestSection
        parts={parts}
        pending={pending}
        methods={counterMethods(accountsOn, receivers)}
        partners={accountsOn ? receivers : undefined}
        subject={bookingSubject(b)}
        onPaid={onPaid}
        onConflict={onConflict}
        onBusyChange={onBusyChange}
      />
      <Link href={fichaHref} className="inline-block text-sm font-medium underline underline-offset-2">
        Cobrar una parte, a deber o invitar, en la ficha
      </Link>
    </section>
  );
}
