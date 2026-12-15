"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { adminService, registrationsQK } from "@/lib/services/admin";
import type { CancelledPaymentPromptState } from "@/lib/use-cancelled-payment-prompt";
import type { CancelledPayment } from "@/lib/utils/cancelled-payment";
import { cancelledPaymentLine, cancelledStayingLine } from "@/lib/utils/registration-cancel";

/**
 * El cobro rechazado porque ese jugador ya pagó en una inscripción cancelada del
 * mismo torneo (409 `PAYMENT_IN_CANCELLED_REGISTRATION`), en A (R3 E2): se enseña
 * cada cobro y se puede traspasarlo a la inscripción que se cobra (no se cobra
 * dos veces y la caja no cambia) o cobrar igualmente, como un cobro nuevo. Es el
 * `CancelledPaymentDialog` de hoy con las piezas de A y «cancelada» donde decía
 * «anulada». El traspaso es uno a uno: si alguno falla, el aviso sigue con los
 * que faltan y dice por qué.
 */
export function CancelledPaymentPrompt({
  prompt,
  timeZone,
  onClose,
}: {
  prompt: CancelledPaymentPromptState | null;
  /** La zona del torneo, para el día de cada cobro. */
  timeZone: string;
  onClose: () => void;
}) {
  if (!prompt) return null;
  return <PromptBody prompt={prompt} timeZone={timeZone} onClose={onClose} />;
}

function PromptBody({ prompt, timeZone, onClose }: { prompt: CancelledPaymentPromptState; timeZone: string; onClose: () => void }) {
  const qc = useQueryClient();
  // Un lado solo recibe un cobro: si hay más de uno para el mismo lado (el jugador pagó en dos
  // inscripciones canceladas), se traspasa el primero y los otros se quedan donde están
  const transferable = prompt.payments.filter((p, i, all) => all.findIndex((q) => q.player === p.player) === i);
  const staying = prompt.payments.filter((p) => !transferable.includes(p));
  // Los ya traspasados: si un traspaso falla, los demás siguen pendientes
  const [done, setDone] = useState<CancelledPayment[]>([]);
  const remaining = transferable.filter((p) => !done.includes(p));
  const [error, setError] = useState<string | null>(null);

  const transfer = useMutation({
    mutationFn: async () => {
      const moved = [...done];
      try {
        for (const p of remaining) {
          await adminService.registrations.transferPayment(prompt.registrationId, {
            fromRegistrationId: p.fromRegistrationId,
            player:             p.player,
            playerId:           p.playerId,
          });
          moved.push(p);
        }
      } finally {
        // Aunque falle uno, los anteriores ya cambiaron: se ven al momento
        setDone(moved);
        qc.invalidateQueries({ queryKey: registrationsQK.all });
      }
      return moved;
    },
    onSuccess: (moved) => {
      onClose();
      prompt.onTransferred(moved.map((p) => p.player));
    },
    onError: (err: Error) => setError(err.message || "No se ha podido traspasar el cobro."),
  });

  const many = remaining.length > 1;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={many ? "Cobros en inscripciones canceladas" : "Cobro en una inscripción cancelada"}
      description={many ? "Estos cobros ya constan en este torneo." : "Este cobro ya consta en este torneo."}
      size="md"
      busy={transfer.isPending}
      footer={
        <ModalFooter
          secondary={
            <>
              <Button variant="secondary" size="md" onClick={onClose} disabled={transfer.isPending}>
                Cancelar
              </Button>
              <Button
                variant="secondary"
                size="md"
                disabled={transfer.isPending}
                onClick={() => {
                  onClose();
                  prompt.onChargeAnyway(done.map((p) => p.player));
                }}
              >
                Cobrar igualmente
              </Button>
            </>
          }
          primary={
            <Button size="md" iconStart={ArrowRightLeft} loading={transfer.isPending} loadingLabel="Traspasando…" onClick={() => transfer.mutate()}>
              {many ? "Traspasar esos cobros aquí" : "Traspasar ese cobro aquí"}
            </Button>
          }
        />
      }
    >
      <ul aria-label="Cobros que ya constan" className="divide-y divide-border rounded-lg border border-border text-sm">
        {remaining.map((p) => (
          <li key={`${p.fromRegistrationId}-${p.playerId}`} className="px-3 py-2">
            {cancelledPaymentLine(p, timeZone)}
          </li>
        ))}
      </ul>
      {staying.map((p) => (
        <Banner key={`${p.fromRegistrationId}-${p.playerId}`} tone="warning">
          {cancelledStayingLine(p)}
        </Banner>
      ))}
      <p className="text-sm text-muted-foreground">
        {many ? "Traspasarlos los mueve" : "Traspasarlo lo mueve"} aquí con su método, importe y fecha: no se cobra dos veces y la caja no cambia.
        «Cobrar igualmente» lo registra como un cobro nuevo y {many ? "los anteriores se quedan" : "el anterior se queda"} en la inscripción cancelada.
      </p>
      {error && <Banner tone="danger">{error}</Banner>}
    </Modal>
  );
}
