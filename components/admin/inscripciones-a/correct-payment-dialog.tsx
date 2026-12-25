"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { MoneyInput, Textarea } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";
import { PaymentMethodPicker, type PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import type { BizumReceiver } from "@/components/admin/bizum-receiver";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { useRegistrationMethods } from "@/components/admin/inscripciones-a/use-registration-methods";
import { categoryLabel } from "@/lib/category-gender";
import { formatAmountCents } from "@/lib/format";
import { adminService, registrationsQK } from "@/lib/services/admin";
import { invalidateRegistrationCash } from "@/lib/services/cash";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { localDayKey } from "@/lib/utils/date-keys";
import { centsToEurosInput, eurosToCents, methodLabel, playerShareCents } from "@/lib/utils/payment-methods";
import { pairPlayers, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { buildUpdatePaymentRequest, registrationPaymentErrorKind, registrationPaymentExpected } from "@/lib/utils/registration-payment";
import type { AdminRegistration } from "@/types";

/** `paidAt` es el instante real del pago: se enseña su día local, como el de hoy que rellena el formulario. */
const toDateInput = (d: string | null | undefined) => (d ? localDayKey(new Date(d)) : "");

const IDS = { method: "corregir-cobro-metodo", receiver: "corregir-cobro-bizum", amount: "corregir-cobro-importe" };

/**
 * «Corregir cobro de {nombre}» en A (R3 E2, contrato §E2): la ventana de estado
 * de pago de hoy (`payment-modal.tsx`: método, importe, fecha, nota y quitar el
 * cobro) rehecha con piezas de A. Cambia el cobro ya apuntado de UN jugador
 * (`PATCH …/payment` con `player` y `playerId`: si la pareja cambió entretanto,
 * el back da 400 en vez de tocar a otro) y «Quitar el cobro» pide antes una
 * confirmación (`alertdialog`) que dice a quién y cuánto.
 *
 * - Con la guarda de cobro (`expected`): el cobro de ese jugador tal como se veía al abrir
 *   la ventana, con los valores crudos del listado. Si otro aparato lo ha cobrado, quitado
 *   o corregido entretanto, el back da 409 PAYMENT_CHANGED, se recarga la lista y se cierra.
 * - Sin tocar la fecha no se manda: el back conserva el instante del pago. Sin el área
 *   «accounts» (recepción y Torneos) no se puede tocar: solo se corrigen cobros de hoy y la
 *   fecha no puede ser otra (el back da 403).
 * - Con Cuentas, un Bizum pregunta a qué móvil llegó; el móvil solo se manda si
 *   cambia (reenviarlo daría 400 si ese socio se dio de baja después).
 * - Si la inscripción cambió entretanto (otra pareja, sin pareja, ya no está) se
 *   recarga la lista y se cierra: con los datos de antes cada reintento fallaría
 *   igual. Cualquier otro error se dice en la misma ventana.
 *
 * Se monta al abrirse, con la inscripción de ese momento.
 */
export function CorrectPaymentDialog({
  registration,
  player,
  tournamentId,
  clubId = null,
  onClose,
}: {
  registration: AdminRegistration;
  /** De quién es el cobro: el titular de la inscripción o su compañero. */
  player: PaymentPlayer;
  tournamentId: string;
  /** El club del torneo: con el módulo Cuentas, un Bizum pregunta a qué móvil llegó. */
  clubId?: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const who = pairPlayers(registration).find((p) => p.player === player);
  const current = who?.payment;
  // El cobro de ese jugador tal como se veía al abrir la ventana: es el que compara la guarda, aunque la lista se recargue después
  const [seen] = useState(() => (who ? { playerId: who.id, expected: registrationPaymentExpected(who.payment) } : null));
  // Sin las cuentas del club solo se corrige un cobro de hoy: no hay otra fecha a la que ponerlo
  const { can, known } = useClubAccess();
  const dateLocked = !(known && can("accounts", "write"));
  // Los de mostrador; con Cuentas, sin Bizum hasta tener los socios: un cobro que ya era Bizum se conserva (el hint lo dice)
  const { methods, receivers } = useRegistrationMethods(clubId);
  const isOffered = (m: string | null): m is PaymentMethod => methods.some((o) => o === m);

  const [method, setMethod] = useState<string | null>(current?.paymentMethod ?? null);
  const [receiver, setReceiver] = useState<BizumReceiver>(current?.paymentMethod === "BIZUM" ? current.bizumPartnerId : undefined);
  // Lo cobrado a este jugador; sin dato, la mitad del precio de la pareja
  const [amount, setAmount] = useState(centsToEurosInput(current?.paidAmountCents ?? playerShareCents(registration.category.price)));
  const initialPaidAt = toDateInput(current?.paidAt);
  const [paidAt, setPaidAt] = useState(initialPaidAt);
  const [note, setNote] = useState(current?.paymentNote ?? "");
  const [errors, setErrors] = useState<{ method?: string; receiver?: string; amount?: string }>({});
  const [removing, setRemoving] = useState(false);
  // Método y móvil con los que se abrió: al editar un Bizum que ya lo era, el móvil solo se manda si cambia
  const [initialMethod] = useState(method);
  const [initialReceiver] = useState(receiver);

  const asksReceiver = method === "BIZUM" && receivers !== undefined;
  const sendReceiver = asksReceiver && (initialMethod !== "BIZUM" || receiver !== initialReceiver);
  const name = who?.name.trim() ?? "";

  const reload = () => qc.invalidateQueries({ queryKey: registrationsQK.list(tournamentId) });

  const save = useMutation({
    mutationFn: (paid: boolean) => {
      // Sin ese jugador en la inscripción no hay cobro que corregir (los botones ya lo impiden)
      if (!seen) throw new Error("La inscripción ha cambiado. Vuelve a abrirla.");
      return adminService.registrations.updatePayment(
        registration.id,
        buildUpdatePaymentRequest({
          player,
          playerId: seen.playerId,
          expected: seen.expected,
          paid,
          method: method ?? undefined,
          ...(sendReceiver ? { bizumPartnerId: receiver as string | null } : {}),
          amountCents: eurosToCents(amount),
          // Solo si el usuario cambia la fecha se manda: sin tocarla, el back conserva el instante del pago
          paidAt: !dateLocked && paidAt !== initialPaidAt ? paidAt : undefined,
          note,
        }),
      );
    },
    onSuccess: (_res, paid) => {
      reload();
      // Corregir o quitar un cobro mueve la caja del día en que se cobró y su cierre
      invalidateRegistrationCash(qc);
      toast.success(paid ? "Cobro actualizado" : "Cobro quitado");
      onClose();
    },
    onError: (err: Error) => {
      setRemoving(false);
      // La inscripción ya no es la que se veía: con la de antes cada reintento fallaría igual
      if (registrationPaymentErrorKind(err) === "changedMeanwhile") {
        reload();
        toast.error(err instanceof Error && err.message ? err.message : "La inscripción ha cambiado. Vuelve a abrirla.");
        onClose();
      }
    },
  });

  const busy = save.isPending;
  const failure =
    save.error && registrationPaymentErrorKind(save.error) !== "changedMeanwhile"
      ? save.error.message || "No se ha podido actualizar el cobro."
      : null;

  const submit = () => {
    if (busy || !who) return;
    const next: typeof errors = {};
    if (!method) next.method = "Elige cómo pagó";
    else if (asksReceiver && receiver === undefined) next.receiver = "Elige a qué móvil llegó";
    if (eurosToCents(amount) === null) next.amount = "Escribe un importe válido (por ejemplo 12,50)";
    setErrors(next);
    if (next.amount) return document.getElementById(IDS.amount)?.focus();
    if (next.method || next.receiver) return;
    save.mutate(true);
  };

  const paidAmount = current?.paidAmountCents != null ? formatAmountCents(current.paidAmountCents) : null;

  return (
    <>
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title="Corregir cobro"
        description={`${name} · ${categoryLabel(registration.category)}`}
        busy={busy}
        footer={
          <ModalFooter
            secondary={
              <>
                <Button variant="secondary" size="md" onClick={() => setRemoving(true)} disabled={busy || !who}>
                  Quitar el cobro
                </Button>
                <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
                  Cancelar
                </Button>
              </>
            }
            primary={
              <Button size="md" loading={busy && !removing} loadingLabel="Guardando…" onClick={submit}>
                Guardar
              </Button>
            }
          />
        }
      >
        <form
          noValidate
          aria-busy={busy || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-4"
        >
          <PaymentMethodPicker
            id={IDS.method}
            methods={methods}
            value={isOffered(method) ? method : null}
            onValueChange={(next) => {
              setMethod(next);
              setErrors((prev) => ({ ...prev, method: undefined, receiver: undefined }));
            }}
            label="¿Cómo pagó?"
            hint={method && !isOffered(method) ?`Método apuntado: ${methodLabel(method)}. Elige otro para cambiarlo.` : undefined}
            error={errors.method}
            disabled={busy}
          />
          {asksReceiver && receivers && (
            <BizumReceiverPicker
              id={IDS.receiver}
              partners={receivers}
              value={receiver}
              onValueChange={(next) => {
                setReceiver(next);
                setErrors((prev) => ({ ...prev, receiver: undefined }));
              }}
              error={errors.receiver}
              disabled={busy}
            />
          )}
          <Field label="Importe cobrado" id={IDS.amount} error={errors.amount}>
            <MoneyInput
              value={amount}
              onValueChange={(text) => {
                setAmount(text);
                setErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              disabled={busy}
            />
          </Field>
          <div className="space-y-1.5">
            <DateField label="Fecha de pago" value={paidAt} onChange={setPaidAt} disabled={busy || dateLocked} />
            {dateLocked && (
              <p className="text-xs text-muted-foreground">La fecha de un cobro solo la cambia el propietario o el gestor.</p>
            )}
          </div>
          <Field label="Nota" optional>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} disabled={busy} />
          </Field>
          {failure && <Banner tone="danger">{failure}</Banner>}
        </form>
      </Modal>
      <ConfirmModal
        open={removing}
        danger
        title={`Quitar el cobro de ${name}`}
        description={paidAmount ? `Se quita el cobro de ${paidAmount} y ${name} vuelve a figurar como «Sin cobrar».` : `${name} vuelve a figurar como «Sin cobrar».`}
        confirmLabel="Quitar el cobro"
        loading={busy}
        onClose={() => setRemoving(false)}
        onConfirm={() => save.mutate(false)}
      />
    </>
  );
}
