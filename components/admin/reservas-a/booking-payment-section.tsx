"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { PaymentForm } from "@/components/admin/payment/payment-form";
import type { Payer } from "@/components/admin/payment/payer-lines";
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import {
  paymentDoneMessage, type PaymentResult, type PaymentValues, type VoucherOption,
} from "@/components/admin/payment/use-payment-form";
import { BookingPartItem, type PartActions } from "@/components/admin/reservas-a/booking-part-item";
import { PartsTotals } from "@/components/admin/reservas-a/parts-totals";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PersonName } from "@/components/ui/person-name";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmountCents, formatRelative } from "@/lib/format";
import { notifyPaid } from "@/lib/notify-paid";
import type { ClubPartner } from "@/lib/services/accounts";
import { clubVouchersQK, clubVouchersService } from "@/lib/services/club-vouchers";
import { toast } from "@/lib/toast";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useBookingParts } from "@/lib/use-booking-parts";
import { useBookingPayment } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import { bookingHolder } from "@/lib/utils/booking-labels";
import {
  PARTS_MAX_COUNT, PARTS_MIN_COUNT, accountsErrorText, canCollectWhole, partWho, partsDebtLabel, partsDescription,
  partsOpenDebtCents,
} from "@/lib/utils/booking-parts";
import {
  bookingPaymentActions, isPaymentConflict, partPaymentActions, paymentMethodLabel, removeVoucherText, undoPaymentText,
} from "@/lib/utils/booking-payment";
import type { CounterPaymentMethod } from "@/lib/utils/payment-methods";
import { expiryLabel, sessionsLabel } from "@/lib/utils/voucher";
import type { Booking } from "@/types/bookings";

/** Los métodos con los que el club cobra en mano (los de la hoja de cobro de hoy). */
const COUNTER: readonly CounterPaymentMethod[] = ["CASH", "CARD", "BIZUM", "TRANSFER", "OTHER"];

const isCounter = (m: PaymentMethod): m is CounterPaymentMethod => m !== "DEBT" && m !== "VOUCHER";

/** De qué es el cobro, para los avisos, y dónde se deshace a mano si el aviso falla. */
interface CobroContext {
  subject: string;
  href:    string;
}

type Payment = ReturnType<typeof useBookingPayment>;

/**
 * Un cobro desde la ventana de cobro (`PaymentForm`): si el back dice que no,
 * la ventana lo enseña con el texto en llano de Cuentas o, sin él, el del back.
 * El 409 de la guarda, además, lo ha avisado y recargado el hook común.
 */
async function withFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    throw new Error(accountsErrorText(err));
  }
}

/**
 * Con Cuentas, el Bizum pregunta a qué móvil llegó: hasta tener los socios no se
 * ofrece, para no cobrarlo al móvil del club sin preguntar. Sin Cuentas no se
 * pregunta y se ofrece siempre.
 */
function counterMethods(accountsOn: boolean, receivers: readonly ClubPartner[] | undefined): CounterPaymentMethod[] {
  return COUNTER.filter((m) => m !== "BIZUM" || !accountsOn || receivers !== undefined);
}

/** El nombre del receptor del Bizum para el aviso: `undefined` si no se preguntó y `null` si llegó al club. */
function receiverName(receiver: string | null | undefined, partners: readonly ClubPartner[] | undefined) {
  if (receiver === undefined || receiver === null) return receiver;
  return partners?.find((p) => p.id === receiver)?.name;
}

/** Cómo está el cobro, en una línea, cuando no hay nada que cobrar aquí. */
function paymentStateText(b: Booking, timeZone: string): string {
  if (b.partsSummary) {
    const owed = partsOpenDebtCents(b.partsSummary);
    return owed > 0 ? partsDebtLabel(b.partsSummary) : partsDescription(b.partsSummary);
  }
  if (b.paymentMethod === null) return "Sin datos de cobro";
  if (b.paymentMethod === "PENDING") {
    return b.priceCents > 0 ? `Sin cobrar · ${formatAmountCents(b.priceCents)}` : "Sin importe que cobrar";
  }
  const when = b.paidAt ? formatRelative(b.paidAt, timeZone) : null;
  if (b.paymentMethod === "VOUCHER") return ["Con bono", when].filter(Boolean).join(" · ");
  const how = b.paymentMethod === "BIZUM" ? `Bizum · ${b.bizumPartnerName ?? "Club"}` : paymentMethodLabel(b.paymentMethod);
  return ["Cobrada", formatAmountCents(b.paidAmountCents ?? b.priceCents), how, when].filter(Boolean).join(" · ");
}

/**
 * La sección «Cobro» de la ficha A (R2a E3-5, spec §4.18). Lo que se puede
 * hacer lo dice `bookingPaymentActions`, igual que en el tema actual:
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
  const { can } = useClubAccess();
  const actions = bookingPaymentActions(b, can, { accountsOn, timeZone, now: new Date() });
  const payment = useBookingPayment({ clubId, bookingId: b.id, onChanged });
  const [confirm, setConfirm] = useState<"undo" | "voucher" | null>(null);
  // Si la reserva cambia por fuera con la confirmación abierta, se olvida: no vuelve a abrirse sola
  if ((confirm === "undo" && !actions.undo) || (confirm === "voucher" && !actions.removeVoucher)) setConfirm(null);

  const hasParts = b.partsSummary != null;
  const holder = bookingHolder(b);
  const ctx: CobroContext = {
    subject: holder ? `Reserva de ${holder}` : `Reserva ${b.shortCode}`,
    href: `/mi-club/reservas/bookings/${b.id}`,
  };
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
            ctx={ctx}
            payment={payment}
          />
        )}
        {collectWhole && actions.sheet && <SplitWhole clubId={clubId} bookingId={b.id} onChanged={onChanged} />}
        {showParts && (
          <PartsCollect clubId={clubId} booking={b} accountsOn={accountsOn} timeZone={timeZone} ctx={ctx} onChanged={onChanged} />
        )}
        {(actions.undo || actions.removeVoucher) && (
          <div className="flex flex-wrap gap-2">
            {actions.undo && (
              <Button variant="secondary" size="sm" onClick={() => setConfirm("undo")} disabled={payment.undo.isPending}>
                Deshacer el cobro
              </Button>
            )}
            {actions.removeVoucher && (
              <Button variant="secondary" size="sm" onClick={() => setConfirm("voucher")} disabled={payment.removeVoucher.isPending}>
                Quitar el bono
              </Button>
            )}
          </div>
        )}
        {actions.undoLocked && (
          <p className="text-sm text-muted-foreground">Se cobró otro día: deshacer el cobro es del propietario o el gestor.</p>
        )}
      </div>

      <ConfirmModal
        open={confirm === "undo" && actions.undo}
        title="¿Deshacer el cobro de la reserva?"
        description={undoPaymentText(b, { accountsOn, treasuryOn })}
        confirmLabel="Deshacer el cobro"
        cancelLabel="Volver"
        focusCancel
        loading={payment.undo.isPending}
        onClose={() => { if (!payment.undo.isPending) setConfirm(null); }}
        onConfirm={() => payment.undo.mutate(b, { onSettled: () => setConfirm(null) })}
      />
      <ConfirmModal
        open={confirm === "voucher" && actions.removeVoucher}
        title="¿Quitar el bono de la reserva?"
        description={removeVoucherText(b)}
        confirmLabel="Quitar el bono"
        cancelLabel="Volver"
        focusCancel
        loading={payment.removeVoucher.isPending}
        onClose={() => { if (!payment.removeVoucher.isPending) setConfirm(null); }}
        onConfirm={() => payment.removeVoucher.mutate(undefined, { onSettled: () => setConfirm(null) })}
      />
    </Card>
  );
}

/**
 * Cobrar la reserva entera en línea, con el hook común: solo si sigue sin
 * cobrar y con el «Deshacer» de ese cobro (`collectWithUndo`), o con un bono
 * (`payWithVoucherInForm`, sin «Deshacer»). Las dos formas de hoy se quedan
 * (R2a no las unifica): con Cuentas y el precio entero no se manda el importe
 * (lo pone el back), y sin Cuentas o con otro importe, sí.
 */
function WholeCollect({
  clubId, booking: b, accountsOn, counter, voucher, timeZone, ctx, payment,
}: {
  clubId:     string;
  booking:    Booking;
  accountsOn: boolean;
  /** Con un método en mano (y «otro importe»). */
  counter:    boolean;
  /** Con «Bono», si su cliente tiene uno que sirva. */
  voucher:    boolean;
  timeZone:   string;
  ctx:        CobroContext;
  payment:    Payment;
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
      return withFormError(payment.payWithVoucherInForm(v.voucherId));
    }
    if (!isCounter(v.method)) throw new Error("Este cobro no admite ese método");
    const [line] = v.lines;
    return withFormError(
      payment.collectWithUndo({
        method: v.method,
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
      subject={ctx.subject}
      onSubmit={submit}
      onPaid={(outcome) => notifyPaid({ ...outcome, href: ctx.href })}
    />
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
 * «Deshacer» de esos cobros) y deshacer el cobro de una parte, por
 * `undoPayment` (solo si sigue como se ve): nunca sin la guarda.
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
  const headingId = useId();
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
    // Deshacer un cobro, con la guarda; quitar una deuda o una invitación no mueve dinero
    undo: (part) => (part.status === "PAID" ? parts.undoPayment(part) : parts.undo(part.id)),
    refund: parts.refund,
  };

  const payRest = async (v: PaymentValues): Promise<PaymentResult> => {
    if (!isCounter(v.method)) throw new Error("Este cobro no admite ese método");
    return withFormError(
      parts.payWithUndo({
        partIds: v.lines.map((l) => l.payerId),
        method: v.method,
        ...(v.method === "BIZUM" && v.receiverId !== undefined ? { bizumPartnerId: v.receiverId } : {}),
      }),
    );
  };

  return (
    <div className="space-y-4">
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
            subject={ctx.subject}
            onSubmit={payRest}
            onPaid={(outcome) => notifyPaid({ ...outcome, href: ctx.href })}
            onBusyChange={setFormBusy}
          />
        )}
      </section>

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
