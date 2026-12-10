"use client";

/**
 * Confirmación de «Cancelar seleccionadas (N)» del listado, con el motivo que
 * verán los jugadores. Se monta solo mientras está abierta (el motivo empieza
 * vacío cada vez). El resultado de cada reserva lo enseña el listado.
 *
 * Si alguna de las marcadas está cobrada en dinero, deja devolver a cada una
 * todo lo cobrado (una lluvia: nadie juega); la caja lo resta hoy. Si alguna se
 * cobró otro día y quien cancela no lleva las cuentas del club (`refundLocked`),
 * no se ofrece devolver: el back rechazaría esas reservas, que se quedarían sin
 * cancelar. Se cancelan sin devolver.
 */

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { bookingsService } from "@/lib/services/bookings";
import { formatCents } from "@/lib/utils/booking-price";
import type { CancelManyResult } from "@/types/bookings";

interface Props {
  ids: string[];
  /** Las marcadas que están cobradas en dinero y lo que suman: lo que se devolvería. */
  refundable?: { count: number; cents: number };
  /** De las marcadas, cuántas cobradas en dinero se cobraron otro día y quien cancela no puede devolver. */
  refundLocked?: number;
  onDone: (result: CancelManyResult) => void;
  onClose: () => void;
}

export function CancelManyBookingsDialog({ ids, refundable, refundLocked = 0, onDone, onClose }: Props) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [refundPaid, setRefundPaid] = useState(false);

  const cancel = useMutation({
    mutationFn: () => bookingsService.bookings.cancelMany(ids, reason.trim() || undefined, refundPaid),
    onSuccess: (result) => onDone(result),
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "No se han podido cancelar las reservas";
      toast.error(msg);
    },
    // Aunque falle a medias, el listado se pone al día
    onSettled: () => qc.invalidateQueries({ queryKey: ["bookings", "list"] }),
  });

  const count = ids.length === 1 ? "1 reserva" : `${ids.length} reservas`;

  return (
    <ConfirmModal
      open
      danger
      title={`¿Cancelar ${count}?`}
      description="Se avisará por push y email a los jugadores con cuenta, con el motivo. No se puede deshacer."
      confirmLabel={`Sí, cancelar ${count}`}
      cancelLabel="No, volver"
      loading={cancel.isPending}
      onClose={onClose}
      onConfirm={() => cancel.mutate()}
    >
      <input
        type="text"
        aria-label="Motivo de la cancelación"
        placeholder="Motivo (p. ej. «Lluvia»; lo ven los jugadores)"
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="w-full rounded border border-border bg-background px-2 py-1.5 text-sm"
      />
      {refundLocked > 0 && (
        <p className="text-xs text-muted-foreground">
          {refundLocked === 1 ? "Una de ellas se cobró otro día" : `${refundLocked} de ellas se cobraron otro día`}:
          devolverlo es del propietario o el gestor. Puedes cancelarlas sin devolver.
        </p>
      )}
      {refundLocked === 0 && refundable && refundable.count > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={refundPaid}
            onChange={(e) => setRefundPaid(e.target.checked)}
            className="mt-0.5 accent-[#D4AF37]"
          />
          <span>
            Devolver lo cobrado ({refundable.count === 1 ? "1 reserva cobrada" : `${refundable.count} reservas cobradas`},{" "}
            {formatCents(refundable.cents)} en total)
          </span>
        </label>
      )}
    </ConfirmModal>
  );
}
