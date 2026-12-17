"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { categoryLabel } from "@/lib/category-gender";
import { formatAmountCents, formatDateTimeShort } from "@/lib/format";
import type { ClubCustomerBooking, ClubCustomerDetail } from "@/lib/services/club-customers";
import type { StatusTone } from "@/lib/status";

type HistoryTab = "bookings" | "tournaments";

/** El estado de una reserva, en palabras. Verde solo es «Cobrada», que va aparte. */
const BOOKING_STATUS: Record<string, { tone: StatusTone; label: string }> = {
  PENDING_INVITES: { tone: "warning", label: "Esperando invitaciones" },
  CONFIRMED: { tone: "neutral", label: "Confirmada" },
  IN_PROGRESS: { tone: "info", label: "En curso" },
  COMPLETED: { tone: "neutral", label: "Completada" },
  CANCELLED: { tone: "neutral", label: "Cancelada" },
  WITHOUT_RESULT: { tone: "neutral", label: "Sin resultado" },
};

const REGISTRATION_STATUS: Record<string, { tone: StatusTone; label: string }> = {
  PENDING: { tone: "warning", label: "Pendiente" },
  CONFIRMED: { tone: "neutral", label: "Confirmada" },
  WAITLIST: { tone: "neutral", label: "En lista de espera" },
  CANCELLED: { tone: "neutral", label: "Cancelada" },
};

/** Cuántas reservas trae el back como mucho: las últimas. */
const LAST_BOOKINGS = 20;

function BookingsTable({ bookings, timeZone }: { bookings: ClubCustomerBooking[]; timeZone: string }) {
  return (
    <div className="space-y-2">
      <Table label="Reservas del cliente">
        <Table.Head>
          <Table.Col primary>Reserva</Table.Col>
          <Table.Col numeric>Importe</Table.Col>
          <Table.Col status>Estado</Table.Col>
        </Table.Head>
        {bookings.map((b) => {
          const status = BOOKING_STATUS[b.status] ?? { tone: "neutral" as const, label: b.status };
          return (
            <Table.Row key={b.id}>
              <Table.Cell>
                <Table.Link href={`/mi-club/reservas/bookings/${b.id}`}>
                  {b.court?.name ?? "Pista"} · {formatDateTimeShort(b.startsAt, timeZone)}
                </Table.Link>
              </Table.Cell>
              <Table.Cell>{formatAmountCents(b.priceCents)}</Table.Cell>
              <Table.Cell>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusChip tone={status.tone}>{status.label}</StatusChip>
                  {b.paidAt && <StatusChip tone="success">Cobrada</StatusChip>}
                </span>
              </Table.Cell>
            </Table.Row>
          );
        })}
      </Table>
      {bookings.length === LAST_BOOKINGS && (
        <p className="text-xs text-muted-foreground">Se enseñan las {LAST_BOOKINGS} últimas reservas.</p>
      )}
    </div>
  );
}

function RegistrationsTable({ registrations }: { registrations: ClubCustomerDetail["registrations"] }) {
  return (
    <Table label="Torneos del cliente">
      <Table.Head>
        <Table.Col primary>Torneo</Table.Col>
        <Table.Col>Categoría</Table.Col>
        <Table.Col status>Estado</Table.Col>
      </Table.Head>
      {registrations.map((r) => {
        const status = REGISTRATION_STATUS[r.status] ?? { tone: "neutral" as const, label: r.status };
        return (
          <Table.Row key={r.id}>
            <Table.Cell>
              <Table.Link href={`/torneos/${r.tournament.id}`}>{r.tournament.name}</Table.Link>
            </Table.Cell>
            <Table.Cell>{categoryLabel(r.category)}</Table.Cell>
            <Table.Cell>
              <StatusChip tone={status.tone}>{status.label}</StatusChip>
            </Table.Cell>
          </Table.Row>
        );
      })}
    </Table>
  );
}

/**
 * Lo que ha hecho el cliente en el club (R2b E8): sus reservas (las últimas 20
 * que trae el back) y sus torneos, en dos pestañas. Cada fila lleva a la reserva
 * o al torneo. Sin cuenta de la app no puede inscribirse en torneos desde ella.
 */
export function CustomerHistory({
  customer: c,
  timeZone,
}: {
  customer: Pick<ClubCustomerDetail, "bookings" | "registrations" | "hasAccount">;
  timeZone: string;
}) {
  const [tab, setTab] = useState<HistoryTab>("bookings");
  return (
    <section aria-label="Historial">
      <Tabs
        label="Historial del cliente"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "bookings", label: "Reservas", count: c.bookings.length },
          { value: "tournaments", label: "Torneos", count: c.registrations.length },
        ]}
      >
        <Tabs.Panel value="bookings">
          {c.bookings.length === 0 ? (
            <Card>
              <EmptyState kind="first-use" title="Todavía no tiene reservas en tu club" />
            </Card>
          ) : (
            <BookingsTable bookings={c.bookings} timeZone={timeZone} />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="tournaments">
          {c.registrations.length === 0 ? (
            <Card>
              <EmptyState
                kind="first-use"
                title={
                  c.hasAccount
                    ? "Todavía no se ha inscrito en torneos de tu club"
                    : "Sin cuenta no puede inscribirse en torneos desde la app"
                }
              />
            </Card>
          ) : (
            <RegistrationsTable registrations={c.registrations} />
          )}
        </Tabs.Panel>
      </Tabs>
    </section>
  );
}
