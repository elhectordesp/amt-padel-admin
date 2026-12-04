"use client";

import { Check, CreditCard, Unlink, UserPlus, X } from "lucide-react";
import { PairPayment } from "@/components/admin/pair-payment";
import { REGISTRATION_STATUS_CONFIG } from "@/lib/constants";
import { isFreeRegistration } from "@/lib/utils/registration-amounts";
import { pairPlayers, pendingInviteLabel, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AdminRegistration } from "@/types";

/** Lo que se puede hacer con una inscripción desde su fila. */
export interface RuedaRowActions {
  onPay:       (reg: AdminRegistration, player: PaymentPlayer) => void;
  onPayPair:   (reg: AdminRegistration) => void;
  onConfirm:   (reg: AdminRegistration) => void;
  onCancel:    (reg: AdminRegistration) => void;
  /** Poner compañero a un suelto. */
  onPartner:   (reg: AdminRegistration) => void;
  onSplit:     (reg: AdminRegistration) => void;
}

interface Props extends RuedaRowActions {
  reg:       AdminRegistration;
  /** Su sitio en la cola, en la lista de espera. */
  waitPosition?: number;
  /** Con casilla (los sueltos, que se eligen para juntarlos). */
  selection?: { selected: boolean; onToggle: () => void };
  /** Señalada: es una de las que impiden empezar la rueda. */
  highlighted?: boolean;
  /** Puede cambiar las inscripciones (confirmar, anular, poner o quitar pareja). */
  canEdit:   boolean;
  /** Puede cobrar. */
  canCash:   boolean;
  /** Las inscripciones ya no cambian, solo se cobran: la rueda ha empezado o está cancelada o terminada. */
  locked:    boolean;
  /** Hay una acción en curso con esta inscripción. */
  busy:      boolean;
}

/** El `id` de la fila de una inscripción: a donde lleva la vista el enlace desde lo que impide empezar. */
export const registrationRowId = (registrationId: string) => `rueda-reg-${registrationId}`;

function StatusBadge({ status }: { status: AdminRegistration["status"] }) {
  const cfg = REGISTRATION_STATUS_CONFIG[status];
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cfg.cls}`}>{cfg.label}</span>
  );
}

/**
 * Una fila de las inscripciones de la rueda: los jugadores, su estado, su pago
 * (por jugador) y lo que se puede hacer. Las mismas acciones que la mesa de
 * torneos, salvo la categoría (una rueda tiene una) y la disponibilidad (no
 * tiene jornadas), más «Separar». Empezada la rueda solo queda cobrar.
 */
export function RuedaRegistrationRow({
  reg, waitPosition, selection, highlighted, canEdit, canCash, locked, busy,
  onPay, onPayPair, onConfirm, onCancel, onPartner, onSplit,
}: Props) {
  const paired = !!reg.partnerId;
  const invite = pendingInviteLabel(reg);
  const waiting = reg.status === "WAITLIST";
  const edit = canEdit && !locked;
  // Con todo pagado, o sin nada que pagar (0 € y ningún cobro), cobrar ya no es lo que toca: el botón deja de llamar la atención
  const nothingDue = pairPlayers(reg).every((p) => p.payment.paid) || isFreeRegistration(reg);
  return (
    <tr
      id={registrationRowId(reg.id)}
      data-highlighted={highlighted || undefined}
      className={`border-b border-border last:border-0 transition-colors ${
        highlighted
          ? "bg-[rgba(212,175,55,0.1)] outline outline-1 -outline-offset-1 outline-[#D4AF37]/60"
          : selection?.selected ? "bg-[rgba(212,175,55,0.04)]" : "hover:bg-secondary/30"
      }`}
    >
      {selection !== undefined && (
        <td className="px-4 py-3.5 w-10">
          <input
            type="checkbox"
            checked={selection.selected}
            onChange={selection.onToggle}
            aria-label={`Elegir a ${reg.user.name}`}
            className="h-4 w-4 accent-[#D4AF37]"
          />
        </td>
      )}
      {waitPosition !== undefined && (
        <td className="px-4 py-3.5 w-10 text-xs font-semibold text-muted-foreground">{waitPosition}</td>
      )}
      <td className="px-5 py-3.5 min-w-0">
        <p className="text-sm font-medium text-foreground">{reg.user.name}</p>
        {paired
          ? <p className="text-sm text-foreground">{reg.partner?.name ?? "Compañero"}</p>
          : <p className="text-xs text-muted-foreground italic">Suelto</p>}
        {invite && <p className="text-[10px] text-yellow-400">{invite}</p>}
      </td>
      <td className="px-5 py-3.5"><StatusBadge status={reg.status} /></td>
      <td className="px-5 py-3.5">
        <PairPayment registration={reg} onEdit={(player) => onPay(reg, player)} withNames readOnly={!canCash} perPlayer />
      </td>
      <td className="px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-1">
          {canCash && (
            <button
              onClick={() => onPayPair(reg)}
              disabled={busy}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md text-xs transition-colors disabled:opacity-50 ${
                nothingDue
                  ? "border border-border font-medium text-muted-foreground hover:text-foreground hover:bg-secondary"
                  : "bg-[#D4AF37] font-semibold text-[#0C0C0C] hover:bg-[#C49F2A]"
              }`}
            >
              <CreditCard size={13} /> {paired ? "Cobrar pareja" : "Cobrar"}
            </button>
          )}
          {edit && reg.status === "PENDING" && (
            <button
              onClick={() => onConfirm(reg)}
              disabled={busy}
              title={`Confirmar la inscripción de ${reg.user.name}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md border border-green-400/40 text-green-400 text-xs font-semibold hover:bg-green-400/10 transition-colors disabled:opacity-50"
            >
              <Check size={13} /> Confirmar
            </button>
          )}
          {edit && paired && !waiting && (
            <button
              onClick={() => onSplit(reg)}
              disabled={busy}
              title="Separar la pareja en dos sueltos"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-md border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
            >
              <Unlink size={13} /> Separar
            </button>
          )}
          {/* Solo a un suelto: cambiar el compañero de una pareja borraría el pago del que sale
              (va en la inscripción de su compañero). Una pareja se separa y se junta con quien toque */}
          {edit && !paired && (
            <button
              onClick={() => onPartner(reg)}
              disabled={busy}
              title="Poner compañero"
              aria-label={`Poner compañero a ${reg.user.name}`}
              className="p-2 sm:p-1.5 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 transition-colors disabled:opacity-50"
            >
              <UserPlus size={14} />
            </button>
          )}
          {edit && (
            <button
              onClick={() => onCancel(reg)}
              disabled={busy}
              title="Anular la inscripción"
              aria-label={`Anular la inscripción de ${reg.user.name}`}
              className="p-2 sm:p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
