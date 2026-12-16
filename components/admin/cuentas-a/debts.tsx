"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { accountsConfigQK, accountsConfigService } from "@/lib/services/accounts-config";
import {
  clubDebtsQK, clubDebtsService, invalidateClubDebts,
  type ClubDebt, type DebtPersonGroup, type DebtStatus, type DebtStatusFilter,
} from "@/lib/services/club-debts";
import { toast } from "@/lib/toast";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { debtActions, type DebtActions } from "@/lib/utils/club-money-actions";
import { DEBT_FILTERS, DEBT_ORIGIN_LABEL, DEBT_STATUS_LABEL, debtPill } from "@/lib/utils/club-debts";
import { methodLabel } from "@/lib/utils/payment-methods";
import { formatDayKey, formatInTimeZone } from "@/lib/utils/time-zone";
import { EditDebtDialog, ForgiveFlow, NewDebtDialog } from "./debt-dialogs";
import { DebtPayDialog } from "./debt-pay-dialog";
import { OpenAccounts } from "./open-accounts";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };

const CLOSED_TONE: Record<Exclude<DebtStatus, "OPEN">, "success" | "neutral" | "danger"> = {
  PAID: "success",
  FORGIVEN: "neutral",
  LOST: "danger",
};

/** Lo que se está cobrando: la deuda o las deudas de una persona, y de qué se trata. */
interface Paying {
  person: string;
  detail?: string;
  debts: { id: string; amountCents: number }[];
}

/**
 * «Deudas» (F8, M2): lo que cada persona debe al club, con filtro por estado y
 * las cuentas abiertas encima (solo con acceso a Cuentas). Cobrar, deshacer el
 * cobro de hoy, largo plazo, el concepto y la nota y «Nueva deuda» son de la
 * caja; «Perdonar» (con motivo y doble confirmación), «Reabrir» y deshacer un
 * cobro de otro día, de propietario y gestor (`debtActions`, como el back).
 * Cobrar y deshacer van por `useDebtPayment`: el cobro con la ventana de A y su
 * «Deshacer» de 10 s, y deshacer con la guarda de que el cobro siga siendo el
 * que se veía (otro aparato que lo cambie da 409 y se recarga).
 */
export function Debts({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const canCash = can("cash", "write");
  const { on: accountsOn } = useClubAccounts(clubId);
  const zone = useClubTimeZone(clubId);
  const { timeZone } = zone;
  const payment = useDebtPayment(clubId);
  const [status, setStatus] = useState<DebtStatusFilter>("OPEN");
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Paying | null>(null);
  const [editing, setEditing] = useState<ClubDebt | null>(null);
  const [forgiving, setForgiving] = useState<{ person: string; debt: ClubDebt } | null>(null);
  const [undoing, setUndoing] = useState<{ person: string; debt: ClubDebt } | null>(null);

  const list = useQuery({
    queryKey: clubDebtsQK.list(clubId, status),
    queryFn: () => clubDebtsService.list(clubId, status),
  });
  // El plazo del club, para la píldora «Día n de N»
  const config = useQuery({
    queryKey: accountsConfigQK.config(clubId),
    queryFn: () => accountsConfigService.get(clubId),
  });
  const expiryDays = config.data?.debtExpiryDays ?? null;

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
  const reopen = useMutation({
    mutationFn: (id: string) => clubDebtsService.reopen(clubId, id),
    onSuccess: () => {
      toast.success("Deuda reabierta");
      invalidateClubDebts(qc, clubId);
    },
    onError: (err: unknown) => payment.onError(err),
  });
  const longTerm = useMutation({
    mutationFn: (d: ClubDebt) => clubDebtsService.update(clubId, d.id, { longTerm: !d.longTerm }),
    onSuccess: () => invalidateClubDebts(qc, clubId),
    onError: (err: unknown) => payment.onError(err),
  });
  const busy = undo.isPending || reopen.isPending || longTerm.isPending;

  const people = list.data ?? [];
  const openTotal = people.reduce((sum, p) => sum + p.openCents, 0);
  const now = new Date();

  return (
    <div className="space-y-6">
      {can("accounts", "read") && <OpenAccounts clubId={clubId} />}

      <section aria-label="Deudas" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Deudas</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Lo que cada persona debe al club: partes de reserva dejadas a deber, ventas fiadas y deudas apuntadas a mano.
            </p>
          </div>
          {canCash && (
            <Button variant="primary" size="md" iconStart={Plus} onClick={() => setCreating(true)}>
              Nueva deuda
            </Button>
          )}
        </div>

        <Segmented<DebtStatusFilter>
          label="Estado de las deudas"
          value={status}
          onValueChange={setStatus}
          items={DEBT_FILTERS.map((f) => ({ value: f.id, label: f.label }))}
        />

        {list.isError ? (
          <ErrorState title="No se pudieron cargar las deudas" onRetry={() => void list.refetch()} />
        ) : zone.isError ? (
          <ErrorState title="No se pudo cargar la hora del club" onRetry={() => void zone.refetch()} />
        ) : !list.data || !timeZone ? (
          <Skeleton variant="table" rows={4} />
        ) : people.length === 0 ? (
          <EmptyState
            kind={status === "OPEN" ? "first-use" : "no-results"}
            title={status === "OPEN" ? "Nadie debe nada al club" : "No hay deudas en este estado"}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {people.length} {people.length === 1 ? "persona" : "personas"}
              {status === "OPEN" && (
                <> · <strong className="font-semibold text-foreground">Total abierto: {formatAmountCents(openTotal)}</strong></>
              )}
            </p>
            <div className="space-y-5">
              {people.map((p) => (
                <PersonDebts
                  key={p.key}
                  person={p}
                  expiryDays={expiryDays}
                  timeZone={timeZone}
                  actionsOf={(d) => debtActions(d, can, { accountsOn, timeZone, now })}
                  busy={busy}
                  onPay={(paid) => setPaying(paid)}
                  onUndo={(debt) => setUndoing({ person: p.name, debt })}
                  onReopen={(d) => reopen.mutate(d.id)}
                  onToggleLongTerm={(d) => longTerm.mutate(d)}
                  onEdit={setEditing}
                  onForgive={(debt) => setForgiving({ person: p.name, debt })}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {creating && timeZone && <NewDebtDialog clubId={clubId} timeZone={timeZone} onClose={() => setCreating(false)} />}
      {paying && (
        <DebtPayDialog
          clubId={clubId}
          person={paying.person}
          detail={paying.detail}
          debts={paying.debts}
          onClose={() => setPaying(null)}
        />
      )}
      <ConfirmModal
        open={undoing !== null}
        title="Deshacer el cobro"
        description={
          undoing
            ? `${undoing.person} · ${undoing.debt.concept} · ${formatAmountCents(undoing.debt.amountCents)}. La deuda vuelve a estar abierta y deja de contar en la caja.`
            : ""
        }
        confirmLabel="Deshacer el cobro"
        danger
        loading={undo.isPending}
        onClose={() => {
          if (!undo.isPending) setUndoing(null);
        }}
        onConfirm={() => undoing && undo.mutate(undoing.debt)}
      />
      {editing && <EditDebtDialog clubId={clubId} debt={editing} onClose={() => setEditing(null)} />}
      {forgiving && (
        <ForgiveFlow clubId={clubId} person={forgiving.person} debt={forgiving.debt} onClose={() => setForgiving(null)} />
      )}
    </div>
  );
}

/** Las deudas de una persona: su nombre, lo que debe, «Cobrar todo» y una tabla con una fila por deuda. */
function PersonDebts({
  person, expiryDays, timeZone, actionsOf, busy,
  onPay, onUndo, onReopen, onToggleLongTerm, onEdit, onForgive,
}: {
  person:     DebtPersonGroup;
  expiryDays: number | null;
  timeZone:   string;
  actionsOf:  (d: ClubDebt) => DebtActions;
  busy:       boolean;
  onPay:            (paying: Paying) => void;
  onUndo:           (d: ClubDebt) => void;
  onReopen:         (d: ClubDebt) => void;
  onToggleLongTerm: (d: ClubDebt) => void;
  onEdit:           (d: ClubDebt) => void;
  onForgive:        (d: ClubDebt) => void;
}) {
  const payable = person.debts.filter((d) => actionsOf(d).pay);
  const anyActions = person.debts.some((d) => {
    const a = actionsOf(d);
    return a.pay || a.undo || a.forgive || a.reopen;
  });

  const rowItems = (d: ClubDebt, a: DebtActions): MenuItem[] => [
    ...(a.pay
      ? [
          { label: d.longTerm ? "Quitar largo plazo" : "Largo plazo", disabled: busy, onSelect: () => onToggleLongTerm(d) },
          { label: "Concepto y nota", onSelect: () => onEdit(d) },
        ]
      : []),
    ...(a.forgive ? [{ label: "Perdonar", danger: true, onSelect: () => onForgive(d) }] : []),
    ...(a.undo ? [{ label: "Deshacer el cobro", danger: true, disabled: busy, onSelect: () => onUndo(d) }] : []),
  ];

  return (
    <section aria-label={person.name} className="space-y-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold">
          <PersonName person={{ name: person.name }} />
        </h3>
        <div className="flex items-center gap-3">
          {person.openCents > 0 && (
            <span className="text-sm font-semibold tabular-nums">{formatAmountCents(person.openCents)}</span>
          )}
          {payable.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Cobrar todo lo de ${person.name}`}
              onClick={() => onPay({ person: person.name, debts: payable.map((d) => ({ id: d.id, amountCents: d.amountCents })) })}
            >
              Cobrar todo
            </Button>
          )}
        </div>
      </header>
      <Table label={`Deudas de ${person.name}`}>
        <Table.Head>
          <Table.Col primary>Concepto</Table.Col>
          <Table.Col numeric>Importe</Table.Col>
          <Table.Col status>Estado</Table.Col>
          {anyActions && <Table.Col actions>Acciones</Table.Col>}
        </Table.Head>
        {person.debts.map((d) => {
          const a = actionsOf(d);
          const items = rowItems(d, a);
          return (
            <Table.Row key={d.id}>
              <Table.Cell>
                <span className="block truncate text-sm font-semibold">{d.concept}</span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  {formatDayKey(d.debtDate, DAY)} · {DEBT_ORIGIN_LABEL[d.origin]}
                  {d.bookingId && (
                    <>
                      {" · "}
                      <Link href={`/mi-club/reservas/bookings/${d.bookingId}`} className="relative z-[1] underline underline-offset-2">
                        Abrir la reserva
                      </Link>
                    </>
                  )}
                </span>
                {d.notes && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Nota: {d.notes}</span>}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(d.amountCents)}</Table.Cell>
              <Table.Cell>
                <span className="flex flex-col items-start gap-1">
                  {d.status === "OPEN" ? (
                    <DebtChip debt={d} expiryDays={expiryDays} />
                  ) : (
                    <StatusChip tone={CLOSED_TONE[d.status]}>{DEBT_STATUS_LABEL[d.status]}</StatusChip>
                  )}
                  {d.status === "PAID" && (
                    <span className="text-xs text-muted-foreground">
                      {d.paidAt ? `El ${formatInTimeZone(d.paidAt, timeZone, DAY)}` : "Sin fecha"}
                      {d.paymentMethod && ` · ${methodLabel(d.paymentMethod)}`}
                      {d.paymentMethod === "BIZUM" && ` · ${d.bizumPartnerName ?? "Club"}`}
                      {d.paidByName && ` · ${d.paidByName}`}
                    </span>
                  )}
                  {(d.status === "FORGIVEN" || d.status === "LOST") && d.closedAt && (
                    <span className="text-xs text-muted-foreground">El {formatInTimeZone(d.closedAt, timeZone, DAY)}</span>
                  )}
                  {a.undoLocked && (
                    <span className="text-xs text-muted-foreground">
                      Se cobró otro día: deshacer el cobro es del propietario o el gestor.
                    </span>
                  )}
                </span>
              </Table.Cell>
              {anyActions && (
                <Table.Cell>
                  {(a.pay || a.reopen || items.length > 0) && (
                    <RowActions
                      menuLabel={`Más acciones de la deuda ${d.concept}`}
                      primary={
                        a.pay ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Cobrar la deuda ${d.concept}`}
                            onClick={() => onPay({ person: person.name, detail: d.concept, debts: [{ id: d.id, amountCents: d.amountCents }] })}
                          >
                            Cobrar
                          </Button>
                        ) : a.reopen ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Reabrir la deuda ${d.concept}`}
                            disabled={busy}
                            onClick={() => onReopen(d)}
                          >
                            Reabrir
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
    </section>
  );
}

/** «Día 5 de 10», «Último día» (resaltada) o «Largo plazo». */
function DebtChip({ debt, expiryDays }: { debt: ClubDebt; expiryDays: number | null }) {
  const pill = debtPill({ dayNumber: debt.dayNumber, expiryDays, lastDay: debt.lastDay, longTerm: debt.longTerm });
  return (
    <StatusChip tone={pill.urgent ? "danger" : "neutral"} icon={null}>
      {pill.label}
    </StatusChip>
  );
}
