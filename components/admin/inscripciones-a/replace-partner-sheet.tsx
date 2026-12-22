"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { EnrollPersonField } from "@/components/admin/inscripciones-a/enroll-person-field";
import { MissingGenderField } from "@/components/admin/inscripciones-a/missing-gender-field";
import { genderRejection, genderRejectionNotice } from "@/lib/category-gender";
import { formatAmountCents } from "@/lib/format";
import { alreadyEnrolledText, enrolledPlayerIds, type EnrollOption } from "@/lib/person-search";
import { adminService, invalidateRegistrations, registrationsQK } from "@/lib/services/admin";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { paymentDayText } from "@/lib/utils/cancelled-payment";
import { methodLabel } from "@/lib/utils/payment-methods";
import { pendingInviteeName } from "@/lib/utils/registration-pairs";
import { registrationPaymentErrorKind } from "@/lib/utils/registration-payment";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { AdminRegistration, Gender, Tournament } from "@/types";

/** La inscripción o el cobro del que se va ya no son lo que se veía al abrir la hoja. */
const isStale = (err: unknown) => {
  const kind = registrationPaymentErrorKind(err);
  return kind === "changedMeanwhile" || kind === "paymentConflict";
};

/**
 * «Cambiar pareja» (o «Poner pareja», si la inscripción no tiene) en A (R3 E2,
 * contrato §E2): el selector de persona con el mismo adaptador que «Inscribir»,
 * así que **«Ya inscrito» sale desactivado antes de elegir** (cierra el heredado
 * del modal de hoy, que lo descubría con un 409 al final) y las personas salen
 * con la regla de género del titular (en la mixta, el género contrario).
 *
 * - Si el titular no puede jugar la categoría por su género (otro o sin él en su
 *   ficha), el back rechazaría cualquier pareja: se dice y, si es que falta el
 *   género, se pone allí mismo; no se ofrece buscar.
 * - **Traspasar el cobro del que se va**: si el compañero actual ya pagó, el back
 *   no cambia la pareja sin traspasar ese cobro (`transferPaymentFrom`) o quitarlo
 *   antes; se marca a propósito, con lo que pagó a la vista, y no se devuelve.
 * - Si la inscripción cambió entretanto, o el cobro del que se va ya no es el
 *   que se veía (409 `REGISTRATION_PAYMENT_CONFLICT`: otro aparato lo ha
 *   cobrado o quitado), se recarga la lista, se dice el mensaje del back y se
 *   cierra: con la foto de antes cada reintento fallaría igual. Los demás
 *   errores se dicen en la misma hoja.
 *
 * Se monta al abrirse, con la inscripción de ese momento.
 */
export function ReplacePartnerSheet({
  registration,
  tournament,
  onClose,
}: {
  registration: AdminRegistration;
  tournament: Pick<Tournament, "id" | "kind" | "timezone" | "club">;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const isRueda = tournament.kind === "RUEDA";
  const timeZone = tournamentTimeZone(tournament);
  const categoryGender = registration.category.gender;
  // Sin pareja, la pone; con ella, la sustituye (el mismo endpoint)
  const isNew = !registration.partnerId;

  const [selected, setSelected] = useState<EnrollOption | null>(null);
  const [selectedError, setSelectedError] = useState<string | null>(null);
  // El cobro del compañero que se va pasa al nuevo (no se le devuelve): sin marcarlo, no se cambia
  const [transferPayment, setTransferPayment] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  // El género que se le puso al titular aquí mismo (el listado aún trae el de antes)
  const [titularGenderSet, setTitularGenderSet] = useState<Gender | null>(null);
  const titularGender = registration.user.gender ?? titularGenderSet;
  const titularRejection = genderRejection(categoryGender, titularGender);
  const titularNotice = titularRejection
    ? genderRejectionNotice(titularRejection, categoryGender, registration.user.name, { goal: "partner" })
    : null;

  const registrationsQuery = useQuery({
    queryKey: registrationsQK.list(tournament.id),
    queryFn: () => adminService.registrations.list(tournament.id),
  });
  const enrolledScope = useMemo(
    () => ({ ids: enrolledPlayerIds(registrationsQuery.data, registration.categoryId), isRueda }),
    [registrationsQuery.data, registration.categoryId, isRueda],
  );
  // El titular y su pareja de hoy no salen: no se cambia por quien ya es
  const excludeIds = useMemo(
    () => new Set([registration.userId, ...(registration.partnerId ? [registration.partnerId] : [])]),
    [registration.userId, registration.partnerId],
  );

  const currentPartnerName = registration.partner?.name ?? "Sin pareja";
  // La invitación pendiente se vacía al poner la pareja (salvo que sea la invitada)
  const inviteeName = pendingInviteeName(registration);
  const voidsInvitation = !!inviteeName && selected?.id !== registration.invitedPartnerId;
  // El compañero que se va ya pagó su parte: el back no deja cambiarlo sin traspasar ese cobro o quitarlo antes
  const leavingPayment = registration.partnerId ? registration.partnerPayment : null;
  const leavingPaid = !!leavingPayment?.paid;
  // «Bea Ruiz pagó 15,00 € (Efectivo, 28/11/2026).»: lo que consta de ese cobro
  const leavingDetail = [
    leavingPayment?.paymentMethod ? methodLabel(leavingPayment.paymentMethod) : "",
    paymentDayText(leavingPayment?.paidAt, timeZone),
  ]
    .filter(Boolean)
    .join(", ");
  const leavingText =
    `${currentPartnerName} pagó` +
    (leavingPayment?.paidAmountCents != null ? ` ${formatAmountCents(leavingPayment.paidAmountCents)}` : "") +
    (leavingDetail ? ` (${leavingDetail})` : "") +
    ".";

  const replace = useMutation({
    mutationFn: (partner: EnrollOption) =>
      adminService.registrations.replacePartner(
        registration.id,
        partner.id,
        leavingPaid && transferPayment ? (registration.partnerId ?? undefined) : undefined,
      ),
    onSuccess: (_res, partner) => {
      invalidateRegistrations(qc, tournament.id);
      toast.success(isNew ? `${partner.name} es ahora la pareja de ${registration.user.name}` : `Pareja actualizada a ${partner.name}`);
      onClose();
    },
    onError: (err: Error) => {
      // La inscripción ya no es la que se veía: con la de antes cada reintento fallaría igual
      if (isStale(err)) {
        invalidateRegistrations(qc, tournament.id);
        toast.error(err instanceof Error && err.message ? err.message : "La inscripción ha cambiado. Vuelve a abrirla.");
        onClose();
      }
    },
  });
  const busy = replace.isPending;
  const failure =
    replace.error && !isStale(replace.error)
      ? replace.error.message || (isNew ? "No se ha podido poner la pareja." : "No se ha podido cambiar la pareja.")
      : null;

  const submit = () => {
    if (busy) return;
    if (!selected) {
      setSelectedError(`Elige a ${isNew ? "tu compañero" : "la nueva pareja"}`);
      return document.getElementById("cambiar-pareja-jugador")?.focus();
    }
    if (selected.kind === "customer") {
      setSelectedError(`Da de alta a ${selected.name} como jugador para ponerlo de pareja`);
      return;
    }
    if (enrolledScope.ids.has(selected.id)) {
      setSelectedError(alreadyEnrolledText(isRueda));
      return;
    }
    if (leavingPaid && !transferPayment) {
      setTransferError(`Marca «Traspasar el cobro»: ${currentPartnerName} ya pagó y el cobro no se pierde.`);
      return;
    }
    replace.mutate(selected);
  };

  // Dar de alta a un cliente sin app como jugador lo exige el back a quien escribe en los clientes
  const canCustomers = can("customers", "write");

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isNew ? "Poner pareja" : "Cambiar pareja"}
      description={`${registration.user.name} · Pareja actual: ${currentPartnerName}`}
      variant="panel"
      busy={busy}
      dirty={!!selected || transferPayment}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" loading={busy} loadingLabel="Guardando…" onClick={submit} disabled={!!titularNotice}>
              {isNew ? "Poner pareja" : "Confirmar cambio"}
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
        {registration.partner && (
          <Banner tone="warning">
            La inscripción de <strong>{currentPartnerName}</strong> quedará cancelada.
          </Banner>
        )}
        {voidsInvitation && (
          <Banner tone="warning">
            La invitación a <strong>{inviteeName}</strong> quedará sin efecto.
          </Banner>
        )}
        {leavingPaid && (
          <div className="space-y-1 rounded-lg border border-border p-3">
            <p className="text-sm">{leavingText}</p>
            <Checkbox
              label={`Traspasar su cobro a ${selected?.name ?? "la nueva pareja"} (no se le devuelve)`}
              checked={transferPayment}
              onCheckedChange={(on) => {
                setTransferPayment(on);
                setTransferError(null);
              }}
              disabled={busy}
            />
            {transferError && (
              <p role="alert" className="text-sm text-danger">
                {transferError}
              </p>
            )}
            <p className="text-xs text-muted-foreground">Si se lo devolviste, quita antes su cobro con «Corregir cobro».</p>
          </div>
        )}

        {titularNotice ? (
          <div className="space-y-3">
            <Banner tone="warning">{titularNotice}</Banner>
            {titularRejection === "unknown" && (
              <MissingGenderField
                playerId={registration.userId}
                playerName={registration.user.name}
                onSet={setTitularGenderSet}
              />
            )}
          </div>
        ) : (
          <EnrollPersonField
            id="cambiar-pareja-jugador"
            label={isNew ? "Compañero" : "Nueva pareja"}
            required
            value={selected}
            onChange={(next) => {
              setSelected(next);
              setSelectedError(null);
            }}
            error={selectedError ?? undefined}
            clubId={tournament.club?.id ?? null}
            canCustomers={canCustomers}
            categoryGender={categoryGender}
            otherGender={titularGender}
            enrolled={enrolledScope}
            excludeIds={excludeIds}
            goal="partner"
          />
        )}
        {failure && <Banner tone="danger">{failure}</Banner>}
      </form>
    </Modal>
  );
}
