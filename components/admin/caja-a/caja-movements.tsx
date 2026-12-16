"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import type { CashOfDay } from "@/lib/services/cash";
import { movementMethodLabel } from "@/lib/utils/print-cash";
import { zonedTime } from "@/lib/utils/time-zone";
import { bookingPath, movementBookingId, shortDay } from "./caja-model";

/**
 * Lo cobrado en el día, un movimiento por fila: la hora (en la zona del club),
 * el concepto, quién pagó, cómo y cuánto. El movimiento de una reserva, de una
 * parte o de una venta hecha en una reserva enlaza a ella. Sin movimientos, lo
 * dice con el día.
 */
export function CajaMovements({ cash, today }: { cash: CashOfDay; today: string }) {
  if (cash.movements.length === 0) {
    return <EmptyState kind="first-use" title={`Sin movimientos el ${shortDay(cash.date, today)}`} />;
  }
  return (
    <Table label="Movimientos del día">
      <Table.Head>
        <Table.Col>Hora</Table.Col>
        <Table.Col primary>Concepto</Table.Col>
        <Table.Col>Persona</Table.Col>
        <Table.Col>Método</Table.Col>
        <Table.Col numeric>Importe</Table.Col>
      </Table.Head>
      {cash.movements.map((m, i) => {
        const bookingId = movementBookingId(m);
        return (
          <Table.Row key={`${m.source}-${m.refId}-${i}`}>
            <Table.Cell className="whitespace-nowrap tabular-nums text-muted-foreground">{zonedTime(m.at, cash.timezone)}</Table.Cell>
            <Table.Cell>
              {bookingId ? (
                <Table.Link href={bookingPath(bookingId)}>{m.concept}</Table.Link>
              ) : (
                <span className="text-sm font-semibold">{m.concept}</span>
              )}
            </Table.Cell>
            <Table.Cell>{m.person}</Table.Cell>
            <Table.Cell>{movementMethodLabel(m)}</Table.Cell>
            <Table.Cell>{formatAmountCents(m.amountCents)}</Table.Cell>
          </Table.Row>
        );
      })}
    </Table>
  );
}
