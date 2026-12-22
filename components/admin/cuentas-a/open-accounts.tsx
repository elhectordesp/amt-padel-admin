"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { BookingCustomerPicker } from "@/components/admin/booking-customer-picker";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { PersonName } from "@/components/ui/person-name";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import type { ClubCustomer } from "@/lib/services/club-customers";
import { clubDebtsQK, clubDebtsService, invalidateClubDebts } from "@/lib/services/club-debts";
import { ledgerQK, ledgerService, type OpenAccount } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useClubAccess } from "@/lib/use-club-access";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { formatInTimeZone } from "@/lib/utils/time-zone";
import { DebtPayDialog } from "./debt-pay-dialog";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "numeric", year: "numeric" };

const debtsText = (n: number) => `${n} ${n === 1 ? "deuda" : "deudas"}`;

/**
 * «Cuentas abiertas» (F8-C2), dentro de Deudas: clientes (un entrenador externo,
 * un contrato de pistas) cuyas reservas van a deber y que pagan cada cierto
 * tiempo. Sus deudas no caducan. Se cobran como cualquier deuda: «Cobrar» pide
 * sus deudas abiertas y abre la ventana de cobro con el total. Abrir y cerrar una
 * cuenta es del área «accounts» y cobrar, de la caja: sin ese permiso, la lista
 * se ve pero no se toca.
 */
export function OpenAccounts({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { can } = useClubAccess();
  const canAccounts = can("accounts", "write");
  const canCash = can("cash", "write");
  const { timeZone } = useClubTimeZone(clubId);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OpenAccount | null>(null);
  const [paying, setPaying] = useState<{ account: OpenAccount; debts: { id: string; amountCents: number }[] } | null>(null);

  const list = useQuery({
    queryKey: ledgerQK.openAccounts(clubId),
    queryFn: () => ledgerService.openAccounts.list(clubId),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ledgerQK.openAccounts(clubId) });
    invalidateClubDebts(qc, clubId);
  };
  const switchOff = useMutation({
    mutationFn: (a: OpenAccount) => ledgerService.openAccounts.set(clubId, a.clubCustomerId, false),
    onSuccess: () => {
      setRemoving(null);
      toast.success("Cuenta abierta apagada. Sus deudas actuales se quedan como están");
      refresh();
    },
    onError: (err: unknown) => {
      setRemoving(null);
      toast.error(accountsErrorText(err));
    },
  });
  const collect = useMutation({
    mutationFn: async (a: OpenAccount) => {
      const groups = await qc.fetchQuery({
        queryKey: clubDebtsQK.list(clubId, "OPEN", a.clubCustomerId),
        queryFn: () => clubDebtsService.list(clubId, "OPEN", a.clubCustomerId),
        staleTime: 0,
      });
      const open = (groups[0]?.debts ?? []).filter((d) => d.status === "OPEN");
      return { account: a, debts: open.map((d) => ({ id: d.id, amountCents: d.amountCents })) };
    },
    onSuccess: (r) => {
      if (r.debts.length === 0) toast.info("No debe nada ahora mismo");
      else setPaying(r);
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  const rowItems = (a: OpenAccount): MenuItem[] =>
    canAccounts ? [{ label: "Cerrar la cuenta abierta", onSelect: () => setRemoving(a) }] : [];

  return (
    <section aria-label="Cuentas abiertas" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Cuentas abiertas</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Clientes que pagan cada cierto tiempo (un entrenador externo, un contrato de pistas). Sus reservas van a
            deber y sus deudas no caducan.
          </p>
        </div>
        {canAccounts && (
          <Button variant="secondary" size="md" iconStart={Plus} onClick={() => setAdding(true)}>
            Abrir una cuenta
          </Button>
        )}
      </div>

      {list.isPending ? (
        <Skeleton variant="table" rows={3} />
      ) : list.isError ? (
        <ErrorState title="No se pudieron cargar las cuentas abiertas" onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState kind="first-use" title="Ningún cliente tiene la cuenta abierta" />
      ) : (
        <Table label="Cuentas abiertas">
          <Table.Head>
            <Table.Col primary>Cliente</Table.Col>
            <Table.Col numeric>Debe</Table.Col>
            <Table.Col priority={2}>Deudas</Table.Col>
            <Table.Col>Último pago</Table.Col>
            {(canCash || canAccounts) && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {list.data.map((a) => (
            <Table.Row key={a.clubCustomerId}>
              <Table.Cell>
                <Table.Link href={`/mi-club/clientes/${a.clubCustomerId}`}>
                  <PersonName person={{ name: a.name }} />
                </Table.Link>
              </Table.Cell>
              <Table.Cell>{formatAmountCents(a.openCents)}</Table.Cell>
              <Table.Cell>{debtsText(a.openDebts)}</Table.Cell>
              <Table.Cell>
                {!a.lastPaidAt
                  ? "Todavía no se le ha cobrado"
                  : timeZone
                    ? formatInTimeZone(a.lastPaidAt, timeZone, DAY)
                    : "—"}
              </Table.Cell>
              {(canCash || canAccounts) && (
                <Table.Cell>
                  <RowActions
                    menuLabel={`Más acciones de ${a.name}`}
                    primary={
                      canCash ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Cobrar la cuenta de ${a.name}`}
                          disabled={a.openDebts === 0 || collect.isPending}
                          onClick={() => collect.mutate(a)}
                        >
                          Cobrar
                        </Button>
                      ) : undefined
                    }
                    items={rowItems(a)}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}

      {adding && <AddDialog clubId={clubId} onClose={() => setAdding(false)} onDone={refresh} />}
      {paying && (
        <DebtPayDialog
          clubId={clubId}
          person={paying.account.name}
          detail={debtsText(paying.debts.length)}
          debts={paying.debts}
          onClose={() => setPaying(null)}
        />
      )}
      <ConfirmModal
        open={!!removing}
        title={`¿Cerrar la cuenta abierta de ${removing?.name ?? ""}?`}
        description="Sus deudas actuales se quedan como están (de largo plazo). Las nuevas volverán a caducar con el plazo del club."
        confirmLabel="Cerrar cuenta"
        focusCancel
        loading={switchOff.isPending}
        onClose={() => {
          if (!switchOff.isPending) setRemoving(null);
        }}
        onConfirm={() => {
          if (removing) switchOff.mutate(removing);
        }}
      />
    </section>
  );
}

/** «Abrir una cuenta»: se elige el cliente; sus deudas abiertas pasan a largo plazo y las que nazcan después también. */
function AddDialog({ clubId, onClose, onDone }: { clubId: string; onClose: () => void; onDone: () => void }) {
  const [customer, setCustomer] = useState<ClubCustomer | null>(null);
  const save = useMutation({
    mutationFn: () => ledgerService.openAccounts.set(clubId, (customer as ClubCustomer).id, true),
    onSuccess: (r) => {
      toast.success(
        r.converted > 0
          ? `Cuenta abierta. ${r.converted} ${r.converted === 1 ? "deuda pasa" : "deudas pasan"} a largo plazo`
          : "Cuenta abierta",
      );
      onDone();
      onClose();
    },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Abrir una cuenta"
      description="Elige el cliente. Sus deudas abiertas pasan a largo plazo y las que nazcan después también."
      size="md"
      busy={save.isPending}
      dirty={customer !== null}
      footer={
        <ModalFooter
          secondary={
            <Button variant="secondary" size="md" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
          }
          primary={
            <Button size="md" disabled={!customer} loading={save.isPending} loadingLabel="Abriendo…" onClick={() => save.mutate()}>
              Abrir cuenta
            </Button>
          }
        />
      }
    >
      <BookingCustomerPicker clubId={clubId} value={customer} onChange={setCustomer} />
    </Modal>
  );
}
