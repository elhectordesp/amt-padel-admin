"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Loader2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import type { CancelledPaymentPromptState } from "@/lib/use-cancelled-payment-prompt";
import { cancelledPaymentText, type CancelledPayment } from "@/lib/utils/cancelled-payment";

/**
 * Un cobro rechazado porque ese jugador ya pagó en una inscripción anulada del
 * mismo torneo (409 PAYMENT_IN_CANCELLED_REGISTRATION): se enseña cada cobro y
 * se puede traspasarlo a la inscripción que se cobra (no se cobra dos veces y
 * la caja no cambia) o cobrar igualmente, como un cobro nuevo. El traspaso es
 * uno a uno: si alguno falla, el diálogo sigue con los que faltan.
 */
export function CancelledPaymentDialog({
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
  return <CancelledPaymentDialogBody prompt={prompt} timeZone={timeZone} onClose={onClose} />;
}

function CancelledPaymentDialogBody({ prompt, timeZone, onClose }: { prompt: CancelledPaymentPromptState; timeZone: string; onClose: () => void }) {
  const qc = useQueryClient();
  // Un lado solo recibe un cobro: si hay más de uno para el mismo lado (el
  // jugador pagó en dos inscripciones anuladas), se traspasa el primero y los
  // otros se quedan donde están (el segundo daría 409: el lado ya está pagado)
  const transferable = prompt.payments.filter((p, i, all) => all.findIndex((q) => q.player === p.player) === i);
  const staying = prompt.payments.filter((p) => !transferable.includes(p));
  // Los que ya se han traspasado: si un traspaso falla, los demás siguen pendientes
  const [done, setDone] = useState<CancelledPayment[]>([]);
  const remaining = transferable.filter((p) => !done.includes(p));

  const transferMut = useMutation({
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
        qc.invalidateQueries({ queryKey: ["registrations"] });
      }
      return moved;
    },
    onSuccess: (moved) => {
      onClose();
      prompt.onTransferred(moved.map((p) => p.player));
    },
    onError: (err: Error) => toast.error(err.message || "No se pudo traspasar el cobro"),
  });

  // Mientras traspasa no se cierra: dejaría el cobro a medias sin saber cuál falta
  const busy = transferMut.isPending;
  const close = () => { if (!busy) onClose(); };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || busy) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  // Al abrir, el foco pasa al diálogo (como ConfirmModal): el teclado no se queda en el modal de debajo
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => { panelRef.current?.focus(); }, []);

  const many = remaining.length > 1;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancelled-payment-title"
        tabIndex={-1}
        className="relative w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl p-6 space-y-4 outline-none"
      >
        <div className="flex items-center justify-between">
          <div className="p-2.5 rounded-full border bg-amber-400/10 border-amber-400/30">
            <ArrowRightLeft size={18} className="text-amber-400" />
          </div>
          <button onClick={close} disabled={busy} aria-label="Cerrar" className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground disabled:opacity-40">
            <X size={15} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <h3 id="cancelled-payment-title" className="font-heading text-lg text-foreground">
              {many ? "Cobros en inscripciones anuladas" : "Cobro en una inscripción anulada"}
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              {many ? "Estos cobros ya constan en este torneo:" : "Este cobro ya consta en este torneo:"}
            </p>
          </div>
          <ul className="divide-y divide-border rounded-md border border-border bg-secondary/40 text-sm">
            {remaining.map((p) => (
              <li key={`${p.fromRegistrationId}-${p.playerId}`} className="px-3 py-2 text-foreground">
                {cancelledPaymentText(p, timeZone)}
              </li>
            ))}
          </ul>
          {staying.map((p) => (
            <p key={`${p.fromRegistrationId}-${p.playerId}`} role="note" className="text-xs text-amber-600">
              Hay otro cobro de {p.playerName} en otra inscripción anulada ({p.categoryLabel}): se queda allí.
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            {many ? "Traspasarlos los mueve" : "Traspasarlo lo mueve"} aquí con su método, importe y fecha: no se cobra dos veces y la caja no cambia.
            «Cobrar igualmente» lo registra como un cobro nuevo y {many ? "los anteriores se quedan" : "el anterior se queda"} en la inscripción anulada.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            onClick={close}
            disabled={busy}
            className="py-2 px-4 rounded-md border border-border text-sm text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-40"
          >
            Cancelar
          </button>
          <button
            onClick={() => { onClose(); prompt.onChargeAnyway(done.map((p) => p.player)); }}
            disabled={busy}
            className="py-2 px-4 rounded-md border border-border text-sm font-medium text-foreground hover:bg-secondary transition-colors disabled:opacity-40"
          >
            Cobrar igualmente
          </button>
          <button
            onClick={() => transferMut.mutate()}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-md text-sm font-semibold bg-[#D4AF37] text-[#0C0C0C] hover:bg-[#C49F2A] disabled:opacity-60 transition-colors"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowRightLeft size={14} />}
            {many ? "Traspasar esos cobros aquí" : "Traspasar ese cobro aquí"}
          </button>
        </div>
      </div>
    </div>
  );
}
