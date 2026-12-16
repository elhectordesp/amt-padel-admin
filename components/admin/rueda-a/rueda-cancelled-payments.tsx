"use client";

import { Table } from "@/components/ui/table";
import { methodLabel } from "@/lib/utils/payment-methods";
import { formatEuros } from "@/lib/utils/registration-amounts";
import { cancelledPayers } from "@/lib/utils/rueda-cancelled";
import type { AdminRegistration } from "@/types";

/**
 * Las inscripciones canceladas en las que alguien pagó, en A (R3 E5): quién,
 * cuánto y cómo. Solo se leen: la rueda no devuelve nada sola, el dinero sigue
 * en la caja y quien lleva el club decide si se devuelve y cómo.
 */
export function RuedaCancelledPayments({ registrations }: { registrations: AdminRegistration[] }) {
  return (
    <Table label="Canceladas con cobro">
      <Table.Head>
        <Table.Col primary>Inscripción cancelada</Table.Col>
        <Table.Col>Cobrado</Table.Col>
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
                </li>
              ))}
            </ul>
          </Table.Cell>
        </Table.Row>
      ))}
    </Table>
  );
}
