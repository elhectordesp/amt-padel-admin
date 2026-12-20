"use client";

import { useState } from "react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { paymentDoneMessage } from "@/components/admin/payment/use-payment-form";
import { BookingPartItem, type PartActions } from "@/components/admin/reservas-a/booking-part-item";
import {
  PayRestSection, RemoveVoucherConfirm, UndoPaymentConfirm, WholeCollect, bookingSubject, counterMethods, paymentStateText,
} from "@/components/admin/reservas-a/booking-money";
import { bookingHref } from "@/components/admin/reservas-a/calendar-model";
import { PartsTotals } from "@/components/admin/reservas-a/parts-totals";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import type { ClubPartner } from "@/lib/services/accounts";
import { toast } from "@/lib/toast";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useBookingParts } from "@/lib/use-booking-parts";
import { useBookingPayment } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import {
  PARTS_MAX_COUNT, PARTS_MIN_COUNT, accountsErrorText, canCollectWhole, partWho,
} from "@/lib/utils/booking-parts";
import { bookingPaymentActions, isPaymentConflict, partPaymentActions } from "@/lib/utils/booking-payment";
import type { Booking } from "@/types/bookings";

/** De qué es el cobro, para los avisos, y dónde se deshace a mano si el aviso falla. */
interface CobroContext {
  subject: string;
  href:    string;
}

/** El nombre del receptor del Bizum para el aviso: `undefined` si no se preguntó y `null` si llegó al club. */
function receiverName(receiver: string | null | undefined, partners: readonly ClubPartner[] | undefined) {
  if (receiver === undefined || receiver === null) return receiver;
  return partners?.find((p) => p.id === receiver)?.name;
}

/** El `can` de quien aún no se sabe qué puede (el de verdad lo concede todo): no puede nada. */
const cannotYet = () => false;

/** Lo que se está confirmando: deshacer el cobro tal como se veía al abrirla, o quitar el bono. */
type Confirming = { kind: "undo"; seen: Booking } | { kind: "voucher" } | null;

/**
 * La sección «Cobro» de la ficha A (R2a E3-5, spec §4.18). Lo que se puede
 * hacer lo dice `bookingPaymentActions`:
 * - **sin partes y sin cobrar:** la ventana de cobro en línea, con el titular
 *   como pagador y el importe entero (se puede cambiar: «otro importe»), y
 *   «Bono» como método si su cliente tiene uno; con Cuentas, además,
 *   «Repartir por jugadores»;
 * - **con partes:** «Cobrar lo que queda» con un pagador por parte pendiente,
 *   una fila por parte (cobro a un toque y «⋯») y los totales con «Por cobrar»;
 * - **cobrada:** cómo y cuándo, con «Deshacer el cobro» o «Quitar el bono» y su
 *   confirmación, o «Se cobró otro día…» si no le toca;
 * - **sin permiso** (entrenador, Torneos): solo cómo está.
 *
 * Cobrar avisa con «Deshacer» donde el back sabe deshacer (`notifyPaid`).
 */
export function BookingPaymentSection({
  clubId,
  booking: b,
  timeZone,
  accountsOn,
  treasuryOn,
  onChanged,
}: {
  clubId:     string;
  booking:    Booking;
  timeZone:   string;
  accountsOn: boolean;
  treasuryOn: boolean;
  /** Tras cualquier cambio: la reserva, sus listas y la caja (`refreshBookingMoney`). */
  onChanged:  () => void;
}) {
  const { can, known } = useClubAccess();
  // Sin saber aún los roles `can` lo concede todo y se montaría la hoja de cobro, con sus peticiones (partes,
  // socios del Bizum, bonos), que el back niega con 403 al entrenador: hasta saberlos, solo cómo está el cobro
  const actions = bookingPaymentActions(b, known ? can : cannotYet, { accountsOn, timeZone, now: new Date() });
  const payment = useBookingPayment({ clubId, bookingId: b.id, onChanged });
  const [confirm, setConfirm] = useState<Confirming>(null);
  // Si la reserva cambia por fuera con la confirmación abierta, se olvida: no vuelve a abrirse sola
  if ((confirm?.kind === "undo" && !actions.undo) || (confirm?.kind === "voucher" && !actions.removeVoucher)) setConfirm(null);

  const hasParts = b.partsSummary != null;
  const ctx: CobroContext = { subject: bookingSubject(b), href: bookingHref(b.id) };
  // Cobrarla entera: con la hoja de cobro (Cuentas), con «Cobrar» (sin Cuentas) o con un bono
  const collectWhole = !hasParts && (actions.sheet || actions.collect || actions.voucher);
  const showParts = hasParts && actions.sheet;

  return (
    <Card title="Cobro">
      <div className="space-y-4">
        {!collectWhole && !showParts && <p className="text-sm">{paymentStateText(b, timeZone)}</p>}
        {collectWhole && (
          <WholeCollect
            clubId={clubId}
            booking={b}
            accountsOn={accountsOn}
            counter={actions.sheet || actions.collect}
            voucher={actions.voucher}
            timeZone={timeZone}
            subject={ctx.subject}
            payment={payment}
            onPaid={(outcome) => notifyPaid({ ...outcome, href: ctx.href })}
          />
        )}
        {collectWhole && actions.sheet && <SplitWhole clubId={clubId} bookingId={b.id} onChanged={onChanged} />}
        {showParts && (
          <PartsCollect clubId={clubId} booking={b} accountsOn={accountsOn} timeZone={timeZone} ctx={ctx} onChanged={onChanged} />
        )}
        {(actions.undo || actions.removeVoucher) && (
          <div className="flex flex-wrap gap-2">
            {actions.undo && (
              <Button variant="secondary" size="sm" onClick={() => setConfirm({ kind: "undo", seen: b })} disabled={payment.undo.isPending}>
                Deshacer el cobro
              </Button>
            )}
            {actions.removeVoucher && (
              <Button variant="secondary" size="sm" onClick={() => setConfirm({ kind: "voucher" })} disabled={payment.removeVoucher.isPending}>
                Quitar el bono
              </Button>
            )}
          </div>
        )}
        {actions.undoLocked && (
          <p className="text-sm text-muted-foreground">Se cobró otro día: deshacer el cobro es del propietario o el gestor.</p>
        )}
      </div>

      <UndoPaymentConfirm
        seen={confirm?.kind === "undo" ? confirm.seen : null}
        club={{ accountsOn, treasuryOn }}
        payment={payment}
        onClose={() => setConfirm(null)}
      />
      <RemoveVoucherConfirm
        open={confirm?.kind === "voucher"}
        booking={b}
        payment={payment}
        onClose={() => setConfirm(null)}
      />
    </Card>
  );
}

/** El número de jugadores entre los que se reparte (de 1 a 8, como el back), con su botón. */
function SplitForm({
  initial,
  buttonLabel,
  current,
  disabled,
  onSplit,
}: {
  initial:     number;
  buttonLabel: string;
  /** El reparto que ya tiene: repetirlo no cambia nada. */
  current?:    number;
  disabled:    boolean;
  onSplit:     (count: number) => void;
}) {
  const [text, setText] = useState(String(initial));
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const n = Number(text);
    if (!Number.isInteger(n) || n < PARTS_MIN_COUNT || n > PARTS_MAX_COUNT) {
      setError(`Pon entre ${PARTS_MIN_COUNT} y ${PARTS_MAX_COUNT} jugadores.`);
      return;
    }
    if (n === current) {
      setError(`Ya está repartida entre ${n}.`);
      return;
    }
    onSplit(n);
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Jugadores" error={error} className="w-32">
        <Input
          type="number"
          inputMode="numeric"
          min={PARTS_MIN_COUNT}
          max={PARTS_MAX_COUNT}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
      </Field>
      <Button variant="secondary" onClick={submit} disabled={disabled}>
        {buttonLabel}
      </Button>
    </div>
  );
}

/** «Repartir por jugadores» (Cuentas): la reserva pasa a cobrarse por partes. */
function SplitWhole({ clubId, bookingId, onChanged }: { clubId: string; bookingId: string; onChanged: () => void }) {
  const parts = useBookingParts(clubId, bookingId, onChanged);
  if (parts.view.isLoading) return <Skeleton variant="line" />;
  if (parts.view.isError || !parts.view.data) {
    return <ErrorState title="No se pudo cargar el reparto de la reserva" onRetry={() => void parts.view.refetch()} />;
  }
  const view = parts.view.data;
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-sm text-muted-foreground">
        O reparte {formatAmountCents(view.priceCents)} entre los jugadores y cobra a cada uno lo suyo:{" "}
        {view.courtType === "SINGLES" ? "2 en una pista individual" : "4 en una de dobles"}, aunque puedes cambiarlo.
      </p>
      <SplitForm initial={view.defaultCount} buttonLabel="Repartir por jugadores" disabled={parts.isPending} onSplit={parts.split} />
    </div>
  );
}

/**
 * Las partes: «Cobrar lo que queda» arriba, una fila por parte y los totales
 * abajo. Con todas sin cobrar, se puede cambiar el reparto o volver a cobrarla
 * entera. Cobrar va por `payWithUndo` (con los `partIds` que se ven y el
 * «Deshacer» de esos cobros) y deshacer una parte, por `undoPayment` (un
 * cobro) o `undo` (una deuda o una invitación), siempre con lo que se veía al
 * abrir la confirmación: nunca sin la guarda.
 */
function PartsCollect({
  clubId, booking: b, accountsOn, timeZone, ctx, onChanged,
}: {
  clubId:     string;
  booking:    Booking;
  accountsOn: boolean;
  timeZone:   string;
  ctx:        CobroContext;
  onChanged:  () => void;
}) {
  const { can } = useClubAccess();
  const parts = useBookingParts(clubId, b.id, onChanged);
  const receivers = useBizumReceivers(clubId);
  const [formBusy, setFormBusy] = useState(false);
  const [confirmWhole, setConfirmWhole] = useState(false);

  if (parts.view.isLoading) return <Skeleton variant="table" rows={4} />;
  if (parts.view.isError || !parts.view.data) {
    return <ErrorState title="No se pudo cargar el cobro de la reserva" onRetry={() => void parts.view.refetch()} />;
  }
  const view = parts.view.data;
  const pending = view.parts.filter((p) => p.status === "PENDING");
  const busy = parts.isPending || formBusy;
  const partners = accountsOn ? receivers : undefined;
  const methods = counterMethods(accountsOn, receivers);
  const now = new Date();

  const actions: PartActions = {
    pay: async (part, method, receiver) => {
      try {
        const { undo } = await parts.payWithUndo({
          partIds: [part.id],
          method,
          ...(method === "BIZUM" && receiver !== undefined ? { bizumPartnerId: receiver } : {}),
        });
        const who = partWho(part);
        notifyPaid({
          message: paymentDoneMessage({
            method,
            totalCents: part.priceCents,
            receiverName: receiverName(receiver, partners),
            subject: who ? `Parte de ${who}` : `Parte ${part.position} · ${ctx.subject}`,
          }),
          undo,
          href: ctx.href,
        });
      } catch (err) {
        // El 409 de la guarda ya lo ha avisado el hook, que recarga la hoja y la reserva
        if (!isPaymentConflict(err)) toast.error(accountsErrorText(err));
      }
    },
    update: parts.update,
    invite: parts.invite,
    debt: parts.debt,
    // Deshacer un cobro, con la guarda de cobro; quitar una deuda o una invitación, con su estado: ninguno sin lo que se veía
    undo: (seen) => (seen.status === "PAID" ? parts.undoPayment(seen) : parts.undo(seen)),
    refund: parts.refund,
  };

  return (
    <div className="space-y-4">
      <PayRestSection
        parts={parts}
        pending={pending}
        methods={methods}
        partners={partners}
        subject={ctx.subject}
        onPaid={(outcome) => notifyPaid({ ...outcome, href: ctx.href })}
        onBusyChange={setFormBusy}
      />

      <ul aria-label="Partes de la reserva" className="divide-y divide-border border-y border-border">
        {view.parts.map((part) => {
          const allowed = partPaymentActions(part, can, { timeZone, now });
          return (
            <BookingPartItem
              key={part.id}
              clubId={clubId}
              part={part}
              view={view}
              partners={partners}
              methods={methods.filter((m) => m === "CASH" || m === "CARD" || m === "BIZUM")}
              busy={busy}
              canRefund={allowed.refund}
              canUndo={allowed.undo}
              actions={actions}
            />
          );
        })}
      </ul>

      {canCollectWhole(view.parts) && (
        <div className="space-y-3">
          {accountsOn && (
            <SplitForm
              initial={view.parts.length}
              current={view.parts.length}
              buttonLabel="Cambiar el reparto"
              disabled={busy}
              onSplit={parts.split}
            />
          )}
          <Button variant="secondary" size="sm" onClick={() => setConfirmWhole(true)} disabled={busy}>
            Volver a cobrar entera
          </Button>
        </div>
      )}

      <PartsTotals view={view} />

      <ConfirmModal
        open={confirmWhole}
        title="¿Volver a cobrar la reserva entera?"
        description="Se quitan las partes (con sus nombres y precios) y la reserva se cobra de una vez, como antes."
        confirmLabel="Cobrar entera"
        cancelLabel="Volver"
        focusCancel
        loading={parts.isPending}
        onClose={() => setConfirmWhole(false)}
        onConfirm={() => {
          setConfirmWhole(false);
          parts.removeAll();
        }}
      />
    </div>
  );
}
