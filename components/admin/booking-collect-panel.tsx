"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { BizumReceiverDialog } from "@/components/admin/bizum-receiver";
import { BookingPartRow } from "@/components/admin/booking-part-row";
import { BookingPartsTotals } from "@/components/admin/booking-parts-totals";
import CollectModal from "@/components/admin/collect-modal";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { accountsQK, accountsService } from "@/lib/services/accounts";
import { useBookingParts } from "@/lib/use-booking-parts";
import { bookingCollectRequest, useBookingPayment } from "@/lib/use-booking-payment";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import {
  PARTS_MAX_COUNT, PARTS_MIN_COUNT, canCollectWhole,
} from "@/lib/utils/booking-parts";
import { partPaymentActions } from "@/lib/utils/booking-payment";
import { formatCents } from "@/lib/utils/booking-price";
import { PAYMENT_METHOD_OPTIONS, type CounterPaymentMethod } from "@/lib/utils/payment-methods";
import type { Booking } from "@/types/bookings";

type Tab = "all" | "players";

interface Props {
  clubId:    string;
  booking:   Booking;
  /**
   * Módulo Cuentas encendido en el club. Apagado, las partes que ya tiene la
   * reserva se siguen cobrando y deshaciendo, pero no se reparte de nuevo ni
   * hay socios a quien dirigir un Bizum.
   */
  accountsOn: boolean;
  /** Tras cualquier cambio: recargar la reserva, sus listas y la caja. */
  onChanged: () => void;
}

const TAB_BASE = "min-h-11 flex-1 rounded-md px-4 text-sm font-semibold transition-colors";
const BIG = "min-h-14 rounded-lg border border-border bg-secondary text-base font-semibold text-foreground transition-colors hover:border-[rgba(212,175,55,0.5)] disabled:opacity-50";

/**
 * La «hoja de papel» del club para cobrar una reserva (módulo Cuentas): cobrar
 * todo con un botón o repartirla por jugadores, cada uno con su precio y su
 * forma de pago. Se monta con el módulo encendido y una reserva que se puede
 * cobrar por partes (sin cobro entero y sin cancelar), o con cualquier reserva
 * que ya tenga partes aunque el módulo se haya apagado.
 */
export function BookingCollectPanel({ clubId, booking, accountsOn, onChanged }: Props) {
  const bookingId = booking.id;
  // Devolver o deshacer un cobro de otro día es del área «accounts»; el de hoy, de la caja
  const { can } = useClubAccess();
  const { timeZone } = useClubTimeZone(clubId);
  const [tab, setTab] = useState<Tab>(booking.partsSummary != null ? "players" : "all");
  const [count, setCount] = useState<number | null>(null);
  const [bizumAll, setBizumAll] = useState(false);
  const [otherAmount, setOtherAmount] = useState(false);
  const [confirmWhole, setConfirmWhole] = useState(false);

  // La hoja y sus escrituras (cada una devuelve la hoja entera), y el cobro de la reserva entera
  const parts = useBookingParts(clubId, bookingId, onChanged);
  const viewQuery = parts.view;
  const payment = useBookingPayment({ clubId, bookingId, onChanged });
  const partnersQuery = useQuery({
    queryKey: accountsQK.partners(clubId),
    queryFn: () => accountsService.partners.list(clubId),
    enabled: accountsOn,
  });
  const partners = (partnersQuery.data ?? []).filter((p) => p.active);

  const busy = parts.isPending || payment.collect.isPending;

  if (viewQuery.isLoading) return <Loader2 className="my-4 h-5 w-5 animate-spin text-muted-foreground" />;
  if (viewQuery.isError || !viewQuery.data) {
    return <ErrorState title="No se pudo cargar el cobro de la reserva" onRetry={() => viewQuery.refetch()} />;
  }
  const view = viewQuery.data;
  const hasParts = view.parts.length > 0;
  const wholeOnly = canCollectWhole(view.parts);
  const hasPending = view.parts.some((p) => p.status === "PENDING");
  const chosenCount = count ?? (hasParts ? view.parts.length : view.defaultCount);
  const countValid = Number.isInteger(chosenCount) && chosenCount >= PARTS_MIN_COUNT && chosenCount <= PARTS_MAX_COUNT;
  const toCollect = hasParts ? view.totals.pendingCents : view.priceCents;
  // Para saber si el cobro de una parte es de hoy
  const now = new Date();

  /** «Cobrar todo» con un método: las partes sin cobrar, o la reserva entera si no tiene partes. */
  const collectAll = (method: CounterPaymentMethod, receiver?: string | null) => {
    const bizum = method === "BIZUM" ? { bizumPartnerId: receiver } : {};
    if (hasParts) parts.pay({ method, ...bizum });
    // Con el precio que se ve: si otro aparato lo ha cambiado, 409 en vez de cobrar otra cifra
    else payment.collect.mutate({ method, priceCents: view.priceCents, ...bizum });
  };

  const onMethod = (method: CounterPaymentMethod) => {
    if (method === "BIZUM") setBizumAll(true);
    else collectAll(method);
  };

  const rowActions = {
    onUpdate: parts.update,
    onPay: (partId: string, method: CounterPaymentMethod, bizumPartnerId?: string | null) =>
      parts.pay({ partIds: [partId], method, ...(method === "BIZUM" ? { bizumPartnerId } : {}) }),
    onInvite: parts.invite,
    onDebt: parts.debt,
    onUndo: parts.undo,
    onRefund: parts.refund,
  };

  const subtitle = `${booking.shortCode} · ${formatCents(toCollect)}`;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Cómo cobrar" className="flex gap-2 rounded-lg bg-secondary p-1">
        {([["all", "Cobrar todo"], ["players", "Por jugadores"]] as const)
          // Sin el módulo no se reparte: «Por jugadores» solo sirve si ya hay partes
          .filter(([id]) => id === "all" || accountsOn || hasParts)
          .map(([id, text]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`${TAB_BASE} ${tab === id ? "bg-card text-[#D4AF37] shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === "all" ? (
        <div className="space-y-3">
          {toCollect === 0 && hasParts ? (
            <p className="text-sm text-muted-foreground">No queda nada por cobrar: todas las partes están resueltas.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {hasParts ? "Cobra lo que queda sin cobrar de las partes" : "Cobra la reserva entera"}:{" "}
                <strong className="text-foreground">{formatCents(toCollect)}</strong>. ¿Cómo ha pagado?
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {PAYMENT_METHOD_OPTIONS.map((o) => (
                  <button key={o.value} type="button" disabled={busy} onClick={() => onMethod(o.value)} className={BIG}>
                    {o.label}
                  </button>
                ))}
              </div>
              {!hasParts && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setOtherAmount(true)}
                  className="text-sm text-muted-foreground underline hover:text-foreground"
                >
                  Cobrar otro importe…
                </button>
              )}
            </>
          )}
          {hasParts && <BookingPartsTotals view={view} />}
        </div>
      ) : !hasParts ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Reparte la reserva ({formatCents(view.priceCents)}) entre los jugadores y cobra a cada uno lo suyo: {" "}
            {view.courtType === "SINGLES" ? "2 en una pista individual" : "4 en una de dobles"}, aunque puedes cambiarlo.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Jugadores</span>
              <input
                type="number"
                aria-label="Número de partes"
                min={PARTS_MIN_COUNT}
                max={PARTS_MAX_COUNT}
                value={chosenCount}
                onChange={(e) => setCount(Number(e.target.value))}
                className="min-h-11 w-24 rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
            <button
              type="button"
              disabled={busy || !countValid}
              onClick={() => parts.split(chosenCount)}
              className="min-h-11 rounded-md bg-[#D4AF37] px-5 text-sm font-semibold text-[#0C0C0C] disabled:opacity-50"
            >
              Repartir por jugadores
            </button>
          </div>
          {!countValid && (
            <p className="text-xs text-red-400">Pon entre {PARTS_MIN_COUNT} y {PARTS_MAX_COUNT} jugadores.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !hasPending}
              onClick={() => parts.pay({ method: "CASH" })}
              className="min-h-11 rounded-md border border-border bg-secondary px-4 text-sm font-semibold hover:border-[rgba(212,175,55,0.5)] disabled:opacity-50"
            >
              Todos efectivo
            </button>
            <button
              type="button"
              disabled={busy || !hasPending}
              onClick={() => parts.pay({ method: "CARD" })}
              className="min-h-11 rounded-md border border-border bg-secondary px-4 text-sm font-semibold hover:border-[rgba(212,175,55,0.5)] disabled:opacity-50"
            >
              Todos tarjeta
            </button>
            {wholeOnly && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {accountsOn && (
                  <>
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      Repartir en
                      <input
                        type="number"
                        aria-label="Número de partes"
                        min={PARTS_MIN_COUNT}
                        max={PARTS_MAX_COUNT}
                        value={chosenCount}
                        onChange={(e) => setCount(Number(e.target.value))}
                        className="min-h-11 w-20 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || !countValid || chosenCount === view.parts.length}
                      onClick={() =>
                        parts.split(chosenCount)
                      }
                      className="min-h-11 rounded-md border border-border px-4 text-sm hover:bg-secondary disabled:opacity-50"
                    >
                      Cambiar el reparto
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmWhole(true)}
                  className="min-h-11 rounded-md border border-border px-4 text-sm hover:bg-secondary disabled:opacity-50"
                >
                  Volver a cobrar entera
                </button>
              </div>
            )}
          </div>

          <ul className="space-y-3">
            {view.parts.map((part) => (
              <BookingPartRow
                key={part.id}
                clubId={clubId}
                part={part}
                view={view}
                partners={partners}
                busy={busy}
                canRefund={partPaymentActions(part, can, { timeZone, now }).refund}
                canUndoPayment={partPaymentActions(part, can, { timeZone, now }).undo}
                {...rowActions}
              />
            ))}
          </ul>

          <BookingPartsTotals view={view} />
        </div>
      )}

      {bizumAll && (
        <BizumReceiverDialog
          partners={partners}
          subtitle={subtitle}
          onClose={() => setBizumAll(false)}
          onPick={(receiver) => {
            setBizumAll(false);
            collectAll("BIZUM", receiver);
          }}
        />
      )}
      {otherAmount && (
        <CollectModal
          title="Cobrar reserva"
          subtitle={`${booking.shortCode} · ${booking.court?.name ?? "—"}`}
          defaultCents={booking.priceCents}
          bizumReceivers={partners}
          onSubmit={(method, amountCents, bizumPartnerId) =>
            bookingCollectRequest(bookingId, { method, amountCents, bizumPartnerId, priceCents: booking.priceCents })
          }
          // Ya cobrada desde otro aparato: la hoja se recarga y la ventana se cierra
          onSubmitError={(err) => {
            if (!payment.onConflict(err)) return false;
            setOtherAmount(false);
            return true;
          }}
          onDone={payment.collected}
          onClose={() => setOtherAmount(false)}
        />
      )}
      <ConfirmModal
        open={confirmWhole}
        title="¿Volver a cobrar la reserva entera?"
        description="Se quitan las partes (con sus nombres y precios) y la reserva se cobra de una vez, como antes."
        confirmLabel="Sí, cobrar entera"
        cancelLabel="No, volver"
        focusCancel
        loading={parts.isPending}
        onClose={() => setConfirmWhole(false)}
        onConfirm={() => {
          setConfirmWhole(false);
          parts.removeAll();
          setTab("all");
        }}
      />
    </div>
  );
}
