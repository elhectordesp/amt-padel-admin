"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { invalidateTreasury, treasuryQK, treasuryService, type Count, type Transfer } from "@/lib/services/treasury";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { formatDayKey } from "@/lib/utils/time-zone";
import { LIST_PREVIEW } from "@/lib/utils/treasury";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** «Ver los 12» / «Ver solo los últimos»: las listas enseñan de entrada las últimas 8. */
function ShowMore({ total, all, onToggle }: { total: number; all: boolean; onToggle: () => void }) {
  if (total <= LIST_PREVIEW) return null;
  return (
    <Button variant="link" onClick={onToggle}>
      {all ? "Ver solo los últimos" : `Ver los ${total}`}
    </Button>
  );
}

/**
 * Los traspasos vivos de la tesorería, del más reciente al más antiguo, con
 * borrar (pide confirmación): los saldos se vuelven a calcular sin ese traspaso
 * y el borrado queda en el historial. Solo quien escribe las cuentas borra.
 */
export function TransfersList({ clubId, canWrite }: { clubId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const [deleting, setDeleting] = useState<Transfer | null>(null);
  const list = useQuery({
    queryKey: treasuryQK.transfers(clubId),
    queryFn: () => treasuryService.transfers.list(clubId),
  });
  const remove = useMutation({
    mutationFn: (t: Transfer) => treasuryService.transfers.remove(clubId, t.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Traspaso borrado");
      invalidateTreasury(qc, clubId);
    },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(accountsErrorText(err));
    },
  });
  const transfers = list.data?.started ? list.data.transfers : [];
  const shown = all ? transfers : transfers.slice(0, LIST_PREVIEW);

  return (
    <section aria-label="Traspasos" className="space-y-3">
      <h3 className="text-base font-semibold">Traspasos</h3>
      {list.isError ? (
        <ErrorState title="No se pudieron cargar los traspasos" onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton variant="table" rows={3} />
      ) : transfers.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay traspasos"
          description="Usa «Mover dinero» cuando saques efectivo de la caja, lo ingreses o un socio ponga o se lleve dinero."
        />
      ) : (
        <Table label="Traspasos">
          <Table.Head>
            <Table.Col>Movimiento</Table.Col>
            <Table.Col numeric>Importe</Table.Col>
            <Table.Col>Día</Table.Col>
            <Table.Col priority={2}>Apuntado por</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {shown.map((t) => (
            <Table.Row key={t.id}>
              <Table.Cell>
                <span className="font-semibold">{t.from.label} → {t.to.label}</span>
                {t.note && <span className="block text-xs font-normal text-muted-foreground">{t.note}</span>}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(t.amountCents)}</Table.Cell>
              <Table.Cell>{formatDayKey(t.date, DAY)}</Table.Cell>
              <Table.Cell>{t.createdByName}</Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Borrar el traspaso de ${formatAmountCents(t.amountCents)} del ${formatDayKey(t.date, DAY)}`}
                    icon={Trash2}
                    size="sm"
                    onClick={() => setDeleting(t)}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}
      <ShowMore total={transfers.length} all={all} onToggle={() => setAll((v) => !v)} />
      <ConfirmModal
        open={deleting !== null}
        danger
        title="Borrar el traspaso"
        description={
          deleting
            ? `Se borra el traspaso de ${formatAmountCents(deleting.amountCents)} de ${deleting.from.label} a ${deleting.to.label} del ${formatDayKey(deleting.date, DAY)}. Los saldos se recalculan sin él.`
            : ""
        }
        confirmLabel="Borrar traspaso"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </section>
  );
}

/** Los cuadres vivos de la tesorería, con borrar (pide confirmación): el saldo se recalcula desde el cuadre anterior. */
export function CountsList({ clubId, canWrite }: { clubId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const [deleting, setDeleting] = useState<Count | null>(null);
  const list = useQuery({
    queryKey: treasuryQK.counts(clubId),
    queryFn: () => treasuryService.counts.list(clubId),
  });
  const remove = useMutation({
    mutationFn: (c: Count) => treasuryService.counts.remove(clubId, c.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Cuadre borrado");
      invalidateTreasury(qc, clubId);
    },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(accountsErrorText(err));
    },
  });
  const counts = list.data?.started ? list.data.counts : [];
  const shown = all ? counts : counts.slice(0, LIST_PREVIEW);

  return (
    <section aria-label="Cuadres" className="space-y-3">
      <h3 className="text-base font-semibold">Cuadres</h3>
      {list.isError ? (
        <ErrorState title="No se pudieron cargar los cuadres" onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton variant="table" rows={3} />
      ) : counts.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay cuadres"
          description="Cuenta la caja, mira el banco y pulsa «Cuadrar»."
        />
      ) : (
        <Table label="Cuadres">
          <Table.Head>
            <Table.Col>Lugar</Table.Col>
            <Table.Col numeric>Contado</Table.Col>
            <Table.Col>Hasta el</Table.Col>
            <Table.Col priority={2}>Apuntado por</Table.Col>
            {canWrite && <Table.Col actions>Acciones</Table.Col>}
          </Table.Head>
          {shown.map((c) => (
            <Table.Row key={c.id}>
              <Table.Cell>
                <span className="font-semibold">{c.label}</span>
                {c.note && <span className="block text-xs font-normal text-muted-foreground">{c.note}</span>}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(c.countedCents)}</Table.Cell>
              <Table.Cell>{formatDayKey(c.upTo, DAY)}</Table.Cell>
              <Table.Cell>{c.createdByName}</Table.Cell>
              {canWrite && (
                <Table.Cell>
                  <IconButton
                    label={`Borrar el cuadre de ${c.label} hasta el ${formatDayKey(c.upTo, DAY)}`}
                    icon={Trash2}
                    size="sm"
                    onClick={() => setDeleting(c)}
                  />
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table>
      )}
      <ShowMore total={counts.length} all={all} onToggle={() => setAll((v) => !v)} />
      <ConfirmModal
        open={deleting !== null}
        danger
        title="Borrar el cuadre"
        description={
          deleting
            ? `Se borra el cuadre de ${deleting.label} (${formatAmountCents(deleting.countedCents)} hasta el ${formatDayKey(deleting.upTo, DAY)}). El saldo se recalcula desde el cuadre anterior, o desde el inicio si no hay otro.`
            : ""
        }
        confirmLabel="Borrar cuadre"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </section>
  );
}

export { ShowMore };
