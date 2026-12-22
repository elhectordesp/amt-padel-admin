"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/admin/error-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents, formatCount, formatDateShort } from "@/lib/format";
import { cashQK, cashService, type DebtItem, type DebtPerson } from "@/lib/services/cash";
import { useClubAccess } from "@/lib/use-club-access";
import { debtPill } from "@/lib/utils/club-debts";
import { cn } from "@/lib/utils";
import { CajaPayDialog, type Paying } from "./caja-pay";
import { bookingPath, canPayItem, itemKey, payableClubDebts, sumCents } from "./caja-model";

/** Lo que se debe al club. Lo comparten la vista «Sin cobrar» y el número de su pestaña. */
export function usePendingDebts(clubId: string) {
  return useQuery({
    queryKey: cashQK.debts(clubId),
    queryFn: () => cashService.debts(clubId),
  });
}

/** Cuántas líneas hay por cobrar entre todas las personas (el número de la pestaña «Sin cobrar»). */
export const pendingCount = (people: readonly DebtPerson[]): number =>
  people.reduce((sum, p) => sum + p.items.length, 0);

/** «Día 5 de 10», «Último día» (resaltada) o «Largo plazo»: solo las deudas del club la llevan. */
function DebtChip({ item }: { item: DebtItem }) {
  if (item.source !== "CLUB_DEBT") return null;
  const pill = debtPill({
    dayNumber: item.dayNumber ?? 1,
    expiryDays: item.expiryDays ?? null,
    lastDay: item.lastDay ?? false,
    longTerm: item.longTerm ?? false,
  });
  return (
    <StatusChip tone={pill.urgent ? "danger" : "neutral"} icon={null}>
      {pill.label}
    </StatusChip>
  );
}

/**
 * «Sin cobrar»: quién debe al club, por persona, con el cobro ahí mismo. Cada
 * línea se cobra con su ventana (`CajaPayDialog`) si quien mira puede cobrar ese
 * origen (`canPayItem`); la parte de una reserva se abre en su reserva, donde se
 * reparte y se cobra. «Cobrar deudas» cobra de una vez las deudas del club de la
 * persona, con un solo método.
 */
export function CajaPending({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const { can } = useClubAccess();
  const query = usePendingDebts(clubId);
  const [paying, setPaying] = useState<Paying | null>(null);

  if (query.isError) {
    return <ErrorState title="No se pudo cargar lo que está sin cobrar" onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <Skeleton variant="table" rows={4} />;
  const { people, totalCents } = query.data;
  if (people.length === 0) return <EmptyState kind="first-use" title="Nada pendiente de cobro" />;

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {formatCount(people.length, "persona", "personas")} ·{" "}
        <strong className="font-semibold text-foreground">Total sin cobrar: {formatAmountCents(totalCents)}</strong>
      </p>
      {people.map((person) => (
        <PersonPending key={person.key} person={person} timeZone={timeZone} can={can} onPay={setPaying} />
      ))}
      {paying && <CajaPayDialog clubId={clubId} timeZone={timeZone} paying={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}

/** Lo que debe una persona: su nombre, el total, «Cobrar deudas» y una tabla con una fila por línea. */
function PersonPending({
  person, timeZone, can, onPay,
}: {
  person: DebtPerson;
  timeZone: string;
  can: ReturnType<typeof useClubAccess>["can"];
  onPay: (paying: Paying) => void;
}) {
  const clubDebts = payableClubDebts(person, can);
  const actionOf = (item: DebtItem): "pay" | "open" | null =>
    item.source === "BOOKING_PART" && item.bookingId ? "open" : canPayItem(item, person, can) ? "pay" : null;
  const anyActions = person.items.some((item) => actionOf(item) !== null);

  return (
    <section aria-label={person.name} className="space-y-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold">
          <PersonName person={{ name: person.name }} />
        </h3>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold tabular-nums">{formatAmountCents(person.totalCents)}</span>
          {clubDebts.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => onPay({ kind: "debts", person, items: clubDebts })}>
              Cobrar deudas ({formatAmountCents(sumCents(clubDebts))})
            </Button>
          )}
        </div>
      </header>
      <Table label={`Pendiente de ${person.name}`}>
        <Table.Head>
          <Table.Col primary>Concepto</Table.Col>
          <Table.Col numeric>Importe</Table.Col>
          {anyActions && <Table.Col actions>Acciones</Table.Col>}
        </Table.Head>
        {person.items.map((item) => {
          const action = actionOf(item);
          return (
            <Table.Row key={itemKey(item)}>
              <Table.Cell>
                <span className="block truncate text-sm font-semibold">{item.concept}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal text-muted-foreground">
                  {formatDateShort(item.date, timeZone)}
                  <DebtChip item={item} />
                </span>
              </Table.Cell>
              <Table.Cell>{formatAmountCents(item.amountCents)}</Table.Cell>
              {anyActions && (
                <Table.Cell>
                  {action === "open" && item.bookingId ? (
                    // La parte se cobra en la hoja de su reserva (precio, quién y cómo paga)
                    <Link href={bookingPath(item.bookingId)} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
                      Abrir la reserva
                    </Link>
                  ) : action === "pay" ? (
                    <RowActions
                      menuLabel={`Más acciones de ${item.concept}`}
                      primary={
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Cobrar ${item.concept}`}
                          onClick={() => onPay({ kind: "item", person, item })}
                        >
                          Cobrar
                        </Button>
                      }
                      items={[]}
                    />
                  ) : null}
                </Table.Cell>
              )}
            </Table.Row>
          );
        })}
      </Table>
    </section>
  );
}
