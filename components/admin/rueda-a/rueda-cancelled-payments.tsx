"use client";

import { useState } from "react";
import { CorrectPaymentDialog } from "@/components/admin/inscripciones-a/correct-payment-dialog";
import { RowActions } from "@/components/ui/row-actions";
import { Table } from "@/components/ui/table";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { cannotYet } from "@/lib/utils/booking-payment";
import { methodLabel } from "@/lib/utils/payment-methods";
import { formatEuros } from "@/lib/utils/registration-amounts";
import { pairNames } from "@/lib/utils/registration-cancel";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import { correctLockedText, registrationPaymentActions } from "@/lib/utils/registration-payment";
import { cancelledPayers } from "@/lib/utils/rueda-cancelled";
import type { AdminRegistration } from "@/types";

/**
 * Las inscripciones canceladas en las que alguien pagó, en A (R3 E5): quién,
 * cuánto y cómo. La rueda no devuelve nada sola: el dinero sigue en la caja y
 * quien lleva el club decide si se devuelve y cómo. Una vez devuelto, el cobro
 * se quita con «Corregir cobro de {nombre}» (el mismo diálogo que en la tabla
 * de inscripciones), que es lo que deja borrar la rueda con cobros en canceladas;
 * solo lo ofrece quien puede cobrar (`registrationPaymentActions`) y, de un cobro de
 * otro día, quien lleva las cuentas: a los demás les dice por qué no. La usa también
 * la pestaña de inscripciones de un torneo o una liga: nada de ella es de la rueda.
 */
export function RuedaCancelledPayments({
  registrations,
  tournamentId,
  clubId = null,
}: {
  registrations: AdminRegistration[];
  tournamentId: string;
  /** El club de la rueda: con el módulo Cuentas, un Bizum pregunta a qué móvil llegó. */
  clubId?: string | null;
}) {
  const { can: canNow, known } = useClubAccess();
  // Hasta saber los roles no se ofrece corregir: un cobro de otro día es de quien lleva las cuentas
  const can = known ? canNow : cannotYet;
  // «Hoy» para corregir un cobro es el del CLUB, como lo cuenta su caja
  const { timeZone } = useClubTimeZone(clubId);
  const clock = { timeZone, now: new Date() };
  const [correcting, setCorrecting] = useState<{ reg: AdminRegistration; player: PaymentPlayer } | null>(null);
  const actionsOf = (reg: AdminRegistration) => registrationPaymentActions(reg, can, clock);
  const withActions = registrations.some((reg) => actionsOf(reg).correct);

  return (
    <>
      <Table label="Canceladas con cobro">
        <Table.Head>
          <Table.Col primary>Inscripción cancelada</Table.Col>
          <Table.Col>Cobrado</Table.Col>
          {withActions && <Table.Col actions>Acciones</Table.Col>}
        </Table.Head>
        {registrations.map((reg) => (
          <Table.Row key={reg.id}>
            <Table.Cell>
              <p className="font-medium text-foreground">{reg.user.name}</p>
              {reg.partnerId ? (
                <p className="text-foreground">{reg.partner?.name ?? "Compañero"}</p>
              ) : (
                <p className="text-muted-foreground italic">Suelto</p>
              )}
            </Table.Cell>
            <Table.Cell>
              <ul className="space-y-1">
                {cancelledPayers(reg).map((payer) => (
                  <li key={payer.player} className="text-sm text-foreground">
                    <span className="font-medium">{payer.name}</span>
                    {" · "}
                    <span className="font-semibold text-success">{formatEuros(payer.cents / 100)}</span>
                    {payer.estimated && <span className="text-muted-foreground"> (importe sin anotar)</span>}
                    {" · "}
                    <span className={payer.method ? "text-muted-foreground" : "text-warning"}>{methodLabel(payer.method)}</span>
                    {actionsOf(reg).lockedPlayers.includes(payer.player) && (
                      <span className="block text-xs text-muted-foreground">{correctLockedText([payer.name.trim()])}</span>
                    )}
                  </li>
                ))}
              </ul>
            </Table.Cell>
            {withActions && (
              <Table.Cell>
                {actionsOf(reg).correct && (
                  <RowActions
                    menuLabel={`Más acciones de ${pairNames(reg)}`}
                    items={cancelledPayers(reg)
                      .filter((payer) => actionsOf(reg).correctPlayers.includes(payer.player))
                      .map((payer) => ({
                        label: `Corregir cobro de ${payer.name.trim()}`,
                        onSelect: () => setCorrecting({ reg, player: payer.player }),
                      }))}
                  />
                )}
              </Table.Cell>
            )}
          </Table.Row>
        ))}
      </Table>
      {correcting && (
        <CorrectPaymentDialog
          key={`${correcting.reg.id}-${correcting.player}`}
          registration={correcting.reg}
          player={correcting.player}
          tournamentId={tournamentId}
          clubId={clubId}
          onClose={() => setCorrecting(null)}
        />
      )}
    </>
  );
}
