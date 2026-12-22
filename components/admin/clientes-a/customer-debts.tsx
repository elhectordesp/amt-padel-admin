"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { clubDebtsQK, clubDebtsService, type ClubDebt, type DebtStatus } from "@/lib/services/club-debts";
import type { StatusTone } from "@/lib/status";
import { toast } from "@/lib/toast";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { DEBT_STATUS_LABEL, debtPill } from "@/lib/utils/club-debts";
import { debtActions } from "@/lib/utils/club-money-actions";
import { methodLabel } from "@/lib/utils/payment-methods";
import { formatDayKey, formatInTimeZone } from "@/lib/utils/time-zone";
import { CustomerPayDialog } from "./customer-pay-dialog";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };

const CLOSED_TONE: Record<Exclude<DebtStatus, "OPEN">, StatusTone> = {
  PAID: "success",
  FORGIVEN: "neutral",
  LOST: "danger",
};

/** Lo que se está cobrando: las deudas abiertas (una o todas) de este cliente y, si es una, su concepto. */
interface Paying {
  detail?: string;
  debts:   { id: string; amountCents: number }[];
}

/**
 * Las deudas de un cliente del club, en su ficha (R2b, E6): todas, con lo que
 * sigue abierto. Con la caja en escritura, «Cobrar» una o «Cobrar todo» (con la
 * ventana de cobro, todo o nada, y «Deshacer» en el aviso) y, en las cobradas,
 * «Deshacer el cobro» con confirmación: la salida si el aviso se pierde.
 *
 * Solo con el módulo «Cuentas» y para quien lee la caja: si no, la sección no
 * sale. Quien solo lee ve las deudas sin botones. Lo que se puede hacer con
 * cada deuda lo decide `debtActions`, como el back: recepción solo deshace los
 * cobros de hoy; el de otro día es del área «accounts». Perdonar y reabrir son
 * de Cuentas, no de aquí. Deshacer lleva el cobro tal como se ve: si otro
 * aparato lo ha cambiado (409), recarga y avisa con el mensaje del back.
 */
export function CustomerDebts({
  clubId,
  customerId,
  timeZone,
}: {
  clubId: string;
  customerId: string;
  /** Zona horaria del club: sus fechas y «cobrado hoy» se leen en ella. */
  timeZone: string;
}) {
  const { on: accountsOn } = useClubAccounts(clubId);
  const { can, known } = useClubAccess();
  const canSeeCash = can("cash", "read");
  const payment = useDebtPayment(clubId);
  const query = useQuery({
    queryKey: clubDebtsQK.list(clubId, "ALL", customerId),
    queryFn: () => clubDebtsService.list(clubId, "ALL", customerId),
    // Sin saber aún los roles `can` lo concede todo: Torneos (sin caja) recibiría un 403
    enabled: accountsOn && known && canSeeCash,
  });
  const [paying, setPaying] = useState<Paying | null>(null);
  const [undoing, setUndoing] = useState<ClubDebt | null>(null);

  // Se deshace el cobro que se veía al abrir la confirmación: si otro aparato lo ha cambiado, 409, se recarga y se cierra
  const undo = useMutation({
    mutationFn: (debt: ClubDebt) => payment.undo([debt]),
    onSuccess: () => {
      setUndoing(null);
      toast.success("Cobro deshecho: la deuda vuelve a estar abierta");
    },
    onError: (err: unknown) => {
      setUndoing(null);
      payment.onError(err);
    },
  });

  // Las deudas son del módulo Cuentas y del dinero: sin él o sin la caja en lectura, la sección no sale
  if (!accountsOn || !canSeeCash) return null;

  const person = query.data?.[0];
  const now = new Date();
  const actionsOf = (d: ClubDebt) => debtActions(d, can, { accountsOn, timeZone, now });
  const debts = person?.debts ?? [];
  const payable = debts.filter((d) => actionsOf(d).pay);
  const anyActions = debts.some((d) => {
    const a = actionsOf(d);
    return a.pay || a.undo;
  });

  return (
    <section aria-label="Deudas" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">
          Deudas
          {person && (
            <span className="text-sm font-normal text-muted-foreground">
              {" "}· abierto: <strong className="font-semibold text-foreground">{formatAmountCents(person.openCents)}</strong>
            </span>
          )}
        </h2>
        {person && payable.length > 1 && (
          <Button
            variant="secondary"
            size="md"
            aria-label={`Cobrar todo lo de ${person.name}`}
            onClick={() => setPaying({ debts: payable.map((d) => ({ id: d.id, amountCents: d.amountCents })) })}
          >
            Cobrar todo
          </Button>
        )}
      </div>

      {query.isError ? (
        <ErrorState title="No se pudieron cargar las deudas del cliente" onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <Skeleton variant="table" rows={2} />
      ) : !person || debts.length === 0 ? (
        <EmptyState kind="first-use" title="Sin deudas" description="Lo que deba al club saldrá aquí." />
      ) : (
        <Table label="Deudas del cliente">
          <Table.Head>
            <Table.Col primary>Concepto</Table.Col>
            <Table.Col numeric>Importe</Table.Col>
            <Table.Col status>Estado</Table.Col>
            {anyActions && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {debts.map((d) => {
            const a = actionsOf(d);
            const items: MenuItem[] = a.undo
              ? [{ label: "Deshacer el cobro", danger: true, disabled: undo.isPending, onSelect: () => setUndoing(d) }]
              : [];
            return (
              <Table.Row key={d.id}>
                <Table.Cell>
                  <span className="block truncate text-sm font-semibold">{d.concept}</span>
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{formatDayKey(d.debtDate, DAY)}</span>
                </Table.Cell>
                <Table.Cell>{formatAmountCents(d.amountCents)}</Table.Cell>
                <Table.Cell>
                  <span className="flex flex-col items-start gap-1">
                    {d.status === "OPEN" ? (
                      <StatusChip tone="neutral">
                        {debtPill({ dayNumber: d.dayNumber, expiryDays: null, lastDay: d.lastDay, longTerm: d.longTerm }).label}
                      </StatusChip>
                    ) : (
                      <StatusChip tone={CLOSED_TONE[d.status]}>{DEBT_STATUS_LABEL[d.status]}</StatusChip>
                    )}
                    {d.status === "PAID" && (
                      <span className="text-xs font-normal text-muted-foreground">
                        {d.paidAt ? `El ${formatInTimeZone(d.paidAt, timeZone, DAY)}` : "Sin fecha"}
                        {d.paymentMethod && ` · ${methodLabel(d.paymentMethod)}`}
                        {d.paymentMethod === "BIZUM" && ` · ${d.bizumPartnerName ?? "Móvil del club"}`}
                        {d.paidByName && ` · ${d.paidByName}`}
                      </span>
                    )}
                    {a.undoLocked && (
                      <span className="text-xs font-normal text-muted-foreground">
                        Se cobró otro día: deshacer el cobro es del propietario o el gestor.
                      </span>
                    )}
                  </span>
                </Table.Cell>
                {anyActions && (
                  <Table.Cell>
                    {(a.pay || items.length > 0) && (
                      <RowActions
                        menuLabel={`Más acciones de la deuda ${d.concept}`}
                        primary={
                          a.pay ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Cobrar la deuda ${d.concept}`}
                              onClick={() => setPaying({ detail: d.concept, debts: [{ id: d.id, amountCents: d.amountCents }] })}
                            >
                              Cobrar
                            </Button>
                          ) : undefined
                        }
                        items={items}
                      />
                    )}
                  </Table.Cell>
                )}
              </Table.Row>
            );
          })}
        </Table>
      )}

      {paying && person && (
        <CustomerPayDialog
          clubId={clubId}
          customerId={customerId}
          title="Cobrar deuda"
          concept={`${person.name} · ${paying.detail ?? `${paying.debts.length} ${paying.debts.length === 1 ? "deuda" : "deudas"}`}`}
          payer={{ id: "debts", name: person.name, amountCents: paying.debts.reduce((sum, d) => sum + d.amountCents, 0) }}
          subject={paying.debts.length === 1 ? `Deuda de ${person.name}` : `${paying.debts.length} deudas de ${person.name}`}
          pay={(values) => payment.pay(paying.debts, values)}
          onConflict={payment.onConflict}
          onClose={() => setPaying(null)}
        />
      )}
      <ConfirmModal
        open={undoing !== null}
        title="Deshacer el cobro"
        description={
          undoing
            ? `${undoing.concept} · ${formatAmountCents(undoing.amountCents)}. La deuda vuelve a estar abierta y deja de contar en la caja.`
            : ""
        }
        confirmLabel="Deshacer el cobro"
        focusCancel
        loading={undo.isPending}
        onClose={() => {
          if (!undo.isPending) setUndoing(null);
        }}
        onConfirm={() => undoing && undo.mutate(undoing)}
      />
    </section>
  );
}
