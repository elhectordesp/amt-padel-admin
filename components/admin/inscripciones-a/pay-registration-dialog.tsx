"use client";

import { useEffect, useMemo, useState } from "react";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { Payer } from "@/components/admin/payment/payer-lines";
import type { PaymentNotice } from "@/components/admin/payment/payment-form";
import type { PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import { CancelledPaymentPrompt } from "@/components/admin/inscripciones-a/cancelled-payment-prompt";
import { PersonName } from "@/components/ui/person-name";
import { categoryLabel } from "@/lib/category-gender";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useRegistrationPayment } from "@/lib/use-registration-payment";
import { PAYMENT_METHOD_OPTIONS } from "@/lib/utils/payment-methods";
import { pairNames } from "@/lib/utils/registration-cancel";
import { registrationPayers } from "@/lib/utils/registration-payment";
import { pairPlayers } from "@/lib/utils/registration-pairs";
import { DEFAULT_TIME_ZONE } from "@/lib/utils/time-zone";
import type { AdminRegistration } from "@/types";

/** Los métodos con los que el club cobra en mano: una inscripción no se apunta a deber ni se paga con bono. */
const METHODS: readonly PaymentMethod[] = PAYMENT_METHOD_OPTIONS.map((o) => o.value);

/**
 * «Cobrar pareja» (o «Cobrar», un suelto de una rueda) en A (R3 E2, contrato
 * §E2): `PaymentDialog` con los dos jugadores como pagadores, el importe de
 * cada uno editable con su casilla para cobrar solo a uno, la mitad del precio
 * por defecto (`registrationPayers`) y, con Cuentas, a qué móvil llegó el Bizum.
 * Pulsar el método cobra si todo está por defecto (camino rápido).
 *
 * Lo que pasa al terminar y con cada error del back lo decide
 * `useRegistrationPayment` (E1): la lista se recarga, el aviso dice si la
 * pareja quedó confirmada, en espera o pendiente, y un 409 «ya pagó en una
 * inscripción cancelada» abre el aviso de traspasar o cobrar igualmente, que
 * este componente mantiene montado hasta que se resuelve. «Ya están pagados» y
 * «la inscripción cambió entretanto» recargan, avisan y cierran la ventana (con
 * los datos de antes, cada reintento fallaría igual). En espera, un aviso
 * arriba: se cobra pero no se confirma.
 *
 * Se monta al abrirse, con la inscripción de ese momento; al terminar llama a
 * `onClose` (una vez cerrada la ventana y resuelto el aviso, si lo hubo).
 */
export function PayRegistrationDialog({
  registration,
  tournamentId,
  clubId = null,
  perPlayer = false,
  timeZone = DEFAULT_TIME_ZONE,
  href,
  onClose,
}: {
  registration: AdminRegistration;
  tournamentId: string;
  /** El club del torneo: con el módulo Cuentas, un Bizum pregunta a qué móvil llegó. */
  clubId?: string | null;
  /** Una rueda se cobra por jugador: un suelto se cobra solo y los textos no hablan de «la pareja». */
  perPlayer?: boolean;
  /** La zona del torneo, para el día de un cobro que ya consta en una inscripción cancelada. */
  timeZone?: string;
  /** La ficha donde se ve el cobro, para el aviso de fin. */
  href: string;
  onClose: () => void;
}) {
  const { onSubmit, onSubmitError, cancelledPrompt } = useRegistrationPayment({ registration, tournamentId, perPlayer, href });
  const receivers = useBizumReceivers(clubId);
  const [closed, setClosed] = useState(false);
  // Cerrada la ventana, el aviso de la cancelada (si lo hubo) sigue hasta resolverse; después, se desmonta
  const finished = closed && !cancelledPrompt.pending;
  useEffect(() => {
    if (finished) onClose();
  }, [finished, onClose]);

  const payers: Payer[] = useMemo(
    () =>
      registrationPayers(registration).map((p) => ({
        id: p.id,
        name: p.name,
        display: <PersonName person={{ name: p.name }} />,
        amountCents: p.amountCents,
      })),
    [registration],
  );
  const single = perPlayer && pairPlayers(registration).length === 1;
  const names = pairNames(registration);
  const notice: PaymentNotice | undefined =
    registration.status === "WAITLIST"
      ? { tone: "warning", text: "Está en la lista de espera: si cobras, se cobra pero no se confirma." }
      : undefined;

  return (
    <>
      <PaymentDialog
        open={!closed}
        onClose={() => setClosed(true)}
        title={single ? "Cobrar" : "Cobrar pareja"}
        concept={`${names} · ${categoryLabel(registration.category)}`}
        notice={notice}
        payers={payers}
        methods={METHODS}
        amountsEditable
        bizumPartners={receivers}
        subject={`Inscripción de ${names}`}
        onSubmit={onSubmit}
        onSubmitError={(err) => {
          // Ya están pagados o la inscripción cambió: la lista está recargada y el aviso puesto; no se reintenta con lo de antes
          if (!onSubmitError(err)) return false;
          setClosed(true);
          return true;
        }}
      />
      <CancelledPaymentPrompt prompt={cancelledPrompt.pending} timeZone={timeZone} onClose={cancelledPrompt.close} />
    </>
  );
}
