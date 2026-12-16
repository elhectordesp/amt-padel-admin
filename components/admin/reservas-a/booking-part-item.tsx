"use client";

import { useRef, useState } from "react";
import type { BizumReceiver } from "@/components/admin/bizum-receiver";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";
import { PaymentMethodPicker, type PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import { PersonPicker, type PersonPickerValue } from "@/components/admin/person-picker";
import { SaleFieldError } from "@/components/admin/sale/sale-person";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, MoneyInput } from "@/components/ui/input";
import type { MenuItem } from "@/components/ui/menu";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { customerQuickCreate, searchClubCustomers, type CustomerOption } from "@/lib/customer-search";
import { formatAmountCents } from "@/lib/format";
import type { ClubPartner } from "@/lib/services/accounts";
import type { BookingPart, BookingPartsView, UpdatePartPayload } from "@/lib/services/booking-parts";
import type { StatusTone } from "@/lib/status";
import {
  PRICE_CUSTOM, PRICE_MEMBER, PRICE_NORMAL, REFUND_REASON_MAX, REFUND_REASON_MIN, namedPriceChoice, partWho,
  priceChoiceOf, refundableOfPart, studentSuggestion, undoPartText, updateForChoice,
} from "@/lib/utils/booking-parts";
import { centsToEurosInput, eurosToCents, methodLabel, type CounterPaymentMethod } from "@/lib/utils/payment-methods";

const STATUS: Record<BookingPart["status"], { tone: StatusTone; label: string }> = {
  PENDING: { tone: "warning", label: "Sin cobrar" },
  PAID:    { tone: "success", label: "Cobrada" },
  DEBT:    { tone: "warning", label: "A deber" },
  INVITED: { tone: "neutral", label: "Invitada" },
};

/** Deshacer una parte resuelta: qué se pregunta según cómo quedó (spec §5.4); el texto, `undoPartText`. */
const UNDO: Record<Exclude<BookingPart["status"], "PENDING">, { title: string; confirm: string }> = {
  PAID: { title: "¿Deshacer el cobro de la parte?", confirm: "Deshacer el cobro" },
  DEBT: { title: "¿Quitar la deuda de la parte?", confirm: "Quitar la deuda" },
  INVITED: { title: "¿Quitar la invitación de la parte?", confirm: "Quitar la invitación" },
};

/** Cómo quedó una parte resuelta, en una línea: «Bizum a Miguel · cobró Marta · devuelto 2,00 €». */
function resolvedLine(part: BookingPart): string | null {
  const notes: string[] = [];
  if (part.kind === "CUSTOM" && part.reason && part.status !== "INVITED") notes.push(`Otro precio: ${part.reason}`);
  if (part.kind === "SPECIAL" && part.partPriceName) notes.push(part.partPriceName);
  if (part.status === "PAID") {
    notes.push(part.paymentMethod === "BIZUM" ? `Bizum a ${part.bizumPartnerName ?? "Club"}` : methodLabel(part.paymentMethod));
    if (part.paidByName) notes.push(`cobró ${part.paidByName}`);
    if (part.refundAmountCents) notes.push(`devuelto ${formatAmountCents(part.refundAmountCents)}`);
  }
  if (part.status === "INVITED" && part.reason) notes.push(part.reason);
  return notes.length > 0 ? notes.join(" · ") : null;
}

/** Lo que la fila puede pedir a la hoja de partes (`useBookingParts`) y el cobro a un toque. */
export interface PartActions {
  /** Cobra la parte; termina cuando el back responde (el aviso lo da quien la pinta). */
  pay:    (part: BookingPart, method: CounterPaymentMethod, receiver?: string | null) => Promise<void>;
  update: (partId: string, data: UpdatePartPayload) => void;
  invite: (partId: string, reason: string) => void;
  debt:   (partId: string, who: { clubCustomerId?: string; personName?: string }) => void;
  /** Deshace la parte tal como se veía al abrir la confirmación: si ya no es así, 409 y no se toca (guarda de cobro). */
  undo:   (part: BookingPart) => void;
  refund: (partId: string, amountCents: number, reason: string) => void;
}

type Dialog = null | "who" | "price" | "invite" | "debt" | "refund";

/**
 * Una parte en la sección «Cobro» de la ficha A (R2a E3-5): quién es
 * (`PersonName`), su precio y su chip. Pendiente, Efectivo · Tarjeta · Bizum a
 * un toque y «⋯» con «Queda a deber», «Invitar», «Otro precio» y el nombre;
 * resuelta, «⋯» con «Deshacer» y «Devolver», cada uno con su confirmación.
 * Con Cuentas, el Bizum pregunta en la misma fila a qué móvil llegó.
 */
export function BookingPartItem({
  clubId,
  part,
  view,
  partners,
  methods,
  busy,
  canRefund,
  canUndo,
  actions,
}: {
  clubId:    string;
  part:      BookingPart;
  view:      BookingPartsView;
  /** Con Cuentas, los socios activos (a quién llega un Bizum); sin Cuentas, `undefined`. */
  partners:  readonly ClubPartner[] | undefined;
  /** Lo que se cobra a un toque (variante compacta): Efectivo, Tarjeta y, si se puede preguntar a quién llegó, Bizum. */
  methods:   readonly CounterPaymentMethod[];
  /** Hay una operación en marcha: nada se pulsa hasta que acabe. */
  busy:      boolean;
  canRefund: boolean;
  canUndo:   boolean;
  actions:   PartActions;
}) {
  const label = `Parte ${part.position}`;
  const who = partWho(part);
  const pending = part.status === "PENDING";
  const student = pending ? studentSuggestion(part, view) : null;
  const refundable = refundableOfPart(part);

  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [receiver, setReceiver] = useState<BizumReceiver>(undefined);
  const [dialog, setDialog] = useState<Dialog>(null);
  // La parte tal como se veía al abrir «Deshacer»: es la que se deshace, y la que dice el texto
  const [undoing, setUndoing] = useState<BookingPart | null>(null);
  // Un segundo toque antes de que React vuelva a pintar no cobra otra vez (`busy` llega tarde)
  const payingRef = useRef(false);
  const close = () => setDialog(null);

  const pay = async (m: CounterPaymentMethod, to?: string | null) => {
    if (payingRef.current) return;
    payingRef.current = true;
    try {
      await actions.pay(part, m, to);
    } finally {
      payingRef.current = false;
    }
  };

  const asksReceiver = partners !== undefined;
  const activate = (m: PaymentMethod) => {
    setMethod(m);
    setReceiver(undefined);
    if (m === "BIZUM" && asksReceiver) return;
    if (m !== "DEBT" && m !== "VOUCHER") void pay(m);
  };

  const items: MenuItem[] = pending
    ? [
        { label: "Queda a deber", onSelect: () => (who !== null ? actions.debt(part.id, {}) : setDialog("debt")), disabled: busy },
        { label: "Invitar", onSelect: () => setDialog("invite"), disabled: busy },
        { label: "Otro precio", onSelect: () => setDialog("price"), disabled: busy },
        ...(student
          ? [{
              label: `Precio de alumno · ${formatAmountCents(student.priceCents)}`,
              onSelect: () => actions.update(part.id, { kind: "SPECIAL", partPriceId: student.partPriceId }),
              disabled: busy,
            }]
          : []),
        { label: who !== null ? "Cambiar el nombre" : "Poner nombre", onSelect: () => setDialog("who"), disabled: busy },
      ]
    : [
        ...(part.status !== "PAID" || canUndo ? [{ label: "Deshacer", onSelect: () => setUndoing(part), disabled: busy }] : []),
        // Devolver mueve dinero hacia fuera y no se deshace: al final, en rojo
        ...(refundable > 0 && canRefund ? [{ label: "Devolver", onSelect: () => setDialog("refund"), danger: true, disabled: busy }] : []),
      ];

  return (
    <li aria-label={label} className="space-y-3 py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">{label}</span>
          {who !== null ? (
            <PersonName person={{ name: who }} />
          ) : (
            <span className="text-sm text-muted-foreground">Sin nombre</span>
          )}
          {part.isStudent && (
            <StatusChip tone="info" className="ml-2">
              Alumno
            </StatusChip>
          )}
        </div>
        <StatusChip tone={STATUS[part.status].tone}>{STATUS[part.status].label}</StatusChip>
        <span className="text-base font-semibold tabular-nums">{formatAmountCents(part.priceCents)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {pending ? (
          <div className="min-w-0 flex-1">
            <PaymentMethodPicker
              methods={methods}
              value={method}
              onValueChange={setMethod}
              onActivate={activate}
              size="sm"
              label={`Cómo paga la ${label.toLowerCase()}`}
              labelHidden
              disabled={busy}
            />
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">{resolvedLine(part)}</p>
        )}
        <RowActions menuLabel={`Más acciones de la ${label.toLowerCase()}${who ? ` (${who})` : ""}`} items={items} />
      </div>

      {pending && method === "BIZUM" && partners !== undefined && (
        <BizumReceiverPicker
          partners={partners}
          value={receiver}
          onValueChange={setReceiver}
          onActivate={(r) => {
            setReceiver(r);
            void pay("BIZUM", r);
          }}
          who={who ?? label.toLowerCase()}
          hint="Al elegir el móvil se cobra."
          disabled={busy}
        />
      )}

      {dialog === "who" && <WhoDialog clubId={clubId} label={label} hasName={who !== null} onClose={close} onPick={(data) => { close(); actions.update(part.id, data); }} />}
      {dialog === "price" && <PriceDialog part={part} view={view} label={label} onClose={close} onApply={(data) => { close(); actions.update(part.id, data); }} />}
      {dialog === "invite" && <InviteDialog label={label} onClose={close} onInvite={(reason) => { close(); actions.invite(part.id, reason); }} />}
      {dialog === "debt" && <DebtDialog clubId={clubId} label={label} onClose={close} onDebt={(debtor) => { close(); actions.debt(part.id, debtor); }} />}
      {/* Si la parte cambia por fuera y ya está sin cobrar, no hay nada que deshacer: se olvida */}
      {undoing && undoing.status !== "PENDING" && part.status !== "PENDING" && (
        <ConfirmModal
          open
          title={UNDO[undoing.status].title}
          description={undoPartText(undoing)}
          confirmLabel={UNDO[undoing.status].confirm}
          cancelLabel="Volver"
          focusCancel
          onClose={() => setUndoing(null)}
          onConfirm={() => {
            setUndoing(null);
            actions.undo(undoing);
          }}
        />
      )}
      {dialog === "refund" && (
        <RefundDialog part={part} refundable={refundable} onClose={close} onRefund={(cents, reason) => { close(); actions.refund(part.id, cents, reason); }} />
      )}
    </li>
  );
}

/** Lo más largo que admite el back: el nombre de una parte (`PART_LABEL_MAX`) y el de quien debe (`personName`). */
const PART_NAME_MAX = 60;
const DEBT_NAME_MAX = 80;

/** El aviso de un nombre sin ficha que el back no aceptaría; `null` si cabe o si es un cliente. */
function freeNameError(person: PersonPickerValue<CustomerOption>, max: number): string | null {
  return person?.kind === "free" && person.name.length > max ? `El nombre admite hasta ${max} letras` : null;
}

/** Quién es la parte: un cliente del club o un nombre sin ficha. */
function WhoDialog({
  clubId, label, hasName, onClose, onPick,
}: {
  clubId: string;
  label: string;
  hasName: boolean;
  onClose: () => void;
  onPick: (data: UpdatePartPayload) => void;
}) {
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!person) {
      setError("Escribe el nombre o elige un cliente");
      return;
    }
    const tooLong = freeNameError(person, PART_NAME_MAX);
    if (tooLong) {
      setError(tooLong);
      return;
    }
    onPick(person.kind === "customer" ? { clubCustomerId: person.customer.id, label: null } : { label: person.name, clubCustomerId: null });
  };
  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={`Quién es la ${label.toLowerCase()}`}
      size="md"
      footer={
        <ModalFooter
          secondary={<Button variant="secondary" size="md" onClick={onClose}>Volver</Button>}
          primary={<Button size="md" onClick={submit}>Guardar</Button>}
        />
      }
    >
      <PersonPicker<CustomerOption>
        label="Cliente o nombre"
        value={person}
        onChange={(next) => { setPerson(next); setError(null); }}
        allowFreeText
        search={(q) => searchClubCustomers(clubId, q)}
        quickCreate={customerQuickCreate(clubId)}
      />
      <SaleFieldError>{error}</SaleFieldError>
      {hasName && (
        <Button variant="link" size="sm" onClick={() => onPick({ clubCustomerId: null, label: null })}>
          Quitar el nombre
        </Button>
      )}
    </Modal>
  );
}

/** El precio de la parte: normal, de socio, uno con nombre del club u otro precio con su motivo. */
function PriceDialog({
  part, view, label, onClose, onApply,
}: {
  part: BookingPart;
  view: BookingPartsView;
  label: string;
  onClose: () => void;
  onApply: (data: UpdatePartPayload) => void;
}) {
  const [choice, setChoice] = useState(priceChoiceOf(part));
  const [amount, setAmount] = useState(centsToEurosInput(part.priceCents));
  const [reason, setReason] = useState(part.reason ?? "");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>({});
  const namedKnown = part.partPriceId !== null && view.priceOptions.some((o) => o.partPriceId === part.partPriceId);
  const custom = choice === PRICE_CUSTOM;

  const apply = () => {
    if (!custom) {
      const update = updateForChoice(choice);
      if (update) onApply(update);
      else onClose();
      return;
    }
    const cents = eurosToCents(amount);
    const next = {
      amount: cents === null ? "Escribe un importe válido (por ejemplo 12,50)" : undefined,
      reason: reason.trim() === "" ? "Escribe el motivo del otro precio" : undefined,
    };
    setErrors(next);
    if (cents === null || next.reason) return;
    onApply({ kind: "CUSTOM", priceCents: cents, reason: reason.trim() });
  };

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={`Precio de la ${label.toLowerCase()}`}
      size="md"
      footer={
        <ModalFooter
          secondary={<Button variant="secondary" size="md" onClick={onClose}>Volver</Button>}
          primary={<Button size="md" onClick={apply}>Aplicar precio</Button>}
        />
      }
    >
      <Field label="Precio">
        <Select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value={PRICE_NORMAL}>Normal</option>
          {(view.member.offered || part.kind === "MEMBER") && (
            <option value={PRICE_MEMBER}>Socio (−{view.member.discountPercent} %)</option>
          )}
          {view.priceOptions.map((o) => (
            <option key={o.partPriceId} value={namedPriceChoice(o.partPriceId)}>
              {o.name} · {formatAmountCents(o.priceCents)}{o.perCourt ? " (pista entera)" : ""}
            </option>
          ))}
          {part.kind === "SPECIAL" && part.partPriceId !== null && !namedKnown && (
            <option value={namedPriceChoice(part.partPriceId)}>{part.partPriceName ?? "Precio especial"} (ya no se ofrece)</option>
          )}
          <option value={PRICE_CUSTOM}>Otro precio…</option>
        </Select>
      </Field>
      {custom && (
        <>
          <Field label="Importe" error={errors.amount}>
            <MoneyInput value={amount} onValueChange={(text) => { setAmount(text); setErrors((e) => ({ ...e, amount: undefined })); }} />
          </Field>
          <Field label="Motivo" hint="Queda apuntado en la reserva: cuadre, amigo…" error={errors.reason}>
            <Input value={reason} maxLength={200} onChange={(e) => { setReason(e.target.value); setErrors((er) => ({ ...er, reason: undefined })); }} />
          </Field>
        </>
      )}
    </Modal>
  );
}

/** Invitar: la parte no paga, con su motivo (de 3 a 200 caracteres, como el back). */
function InviteDialog({ label, onClose, onInvite }: { label: string; onClose: () => void; onInvite: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= 3 && reason.trim().length <= 200;
  return (
    <ConfirmModal
      open
      title={`¿Invitar a la ${label.toLowerCase()}?`}
      description={`${label} no paga. Cuéntanos por qué: queda apuntado en la reserva.`}
      confirmLabel="Marcar como invitada"
      cancelLabel="Volver"
      confirmDisabled={!valid}
      onClose={onClose}
      onConfirm={() => onInvite(reason.trim())}
    >
      <Field label="Motivo" hint="De 3 a 200 caracteres">
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmModal>
  );
}

/** «Queda a deber» sin nadie en la parte: a quién se apunta la deuda. */
function DebtDialog({
  clubId, label, onClose, onDebt,
}: {
  clubId: string;
  label: string;
  onClose: () => void;
  onDebt: (who: { clubCustomerId?: string; personName?: string }) => void;
}) {
  const [person, setPerson] = useState<PersonPickerValue<CustomerOption>>(null);
  const nameError = freeNameError(person, DEBT_NAME_MAX);
  return (
    <ConfirmModal
      open
      title="¿Quién debe esta parte?"
      description={`${label} no tiene a nadie. Elige al cliente o escribe un nombre para apuntar la deuda.`}
      confirmLabel="Apuntar la deuda"
      cancelLabel="Volver"
      focusCancel
      confirmDisabled={person === null || nameError !== null}
      onClose={onClose}
      onConfirm={() => {
        if (person) onDebt(person.kind === "customer" ? { clubCustomerId: person.customer.id } : { personName: person.name });
      }}
    >
      <PersonPicker<CustomerOption>
        label="Quién debe"
        value={person}
        onChange={setPerson}
        required
        allowFreeText
        search={(q) => searchClubCustomers(clubId, q)}
        quickCreate={customerQuickCreate(clubId)}
      />
      <SaleFieldError>{nameError}</SaleFieldError>
    </ConfirmModal>
  );
}

/** Devolver dinero de una parte cobrada: importe (hasta lo que queda) y motivo, que va al historial. */
function RefundDialog({
  part, refundable, onClose, onRefund,
}: {
  part: BookingPart;
  refundable: number;
  onClose: () => void;
  onRefund: (amountCents: number, reason: string) => void;
}) {
  const [amount, setAmount] = useState(centsToEurosInput(refundable));
  const [reason, setReason] = useState("");
  const cents = eurosToCents(amount);
  const valid = cents !== null && cents > 0 && cents <= refundable && reason.trim().length >= REFUND_REASON_MIN;
  return (
    <ConfirmModal
      open
      danger
      title="¿Devolver dinero de esta parte?"
      description={`Se cobraron ${formatAmountCents(part.priceCents)}. Puedes devolver hasta ${formatAmountCents(refundable)}.`}
      confirmLabel="Devolver"
      cancelLabel="Volver"
      confirmDisabled={!valid}
      onClose={onClose}
      onConfirm={() => onRefund(cents as number, reason.trim())}
    >
      <Field label="Importe a devolver">
        <MoneyInput value={amount} onValueChange={(text) => setAmount(text)} />
      </Field>
      <Field label="Motivo de la devolución" hint="Queda en el historial" className="mt-3">
        <Input value={reason} maxLength={REFUND_REASON_MAX} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmModal>
  );
}
