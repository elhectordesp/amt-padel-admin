"use client";

/**
 * «Gastos e ingresos fijos» (F8-C1, en A): el alquiler, una cuota de patrocinio...
 * Un cron los apunta solos el día que toca de cada mes (solo el mes en curso: al
 * reactivar uno no se rellenan los meses de pausa). Editar vale para lo que se
 * apunte a partir de entonces. Un fijo que ya apuntó algo no se borra: se pausa.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { LedgerRecurringDialog } from "@/components/admin/cuentas-a/ledger-recurring-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { ledgerQK, ledgerService, type LedgerCategory, type LedgerRecurring } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { PAYMENT_LABEL } from "@/lib/utils/ledger";
import { monthLabel } from "@/lib/utils/school-billing";

export function LedgerRecurring({
  clubId, categories, today,
}: { clubId: string; categories: LedgerCategory[]; today: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<LedgerRecurring | "new" | null>(null);
  const [deleting, setDeleting] = useState<LedgerRecurring | null>(null);
  const list = useQuery({
    queryKey: ledgerQK.recurring(clubId),
    queryFn: () => ledgerService.recurring.list(clubId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ledgerQK.all(clubId) });
  const toggle = useMutation({
    mutationFn: (r: LedgerRecurring) => ledgerService.recurring.update(clubId, r.id, { active: !r.active }),
    onSuccess: (r) => { toast.success(r.active ? "Fijo activado" : "Fijo en pausa"); refresh(); },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const remove = useMutation({
    mutationFn: (r: LedgerRecurring) => ledgerService.recurring.remove(clubId, r.id),
    onSuccess: () => { setDeleting(null); toast.success("Fijo borrado"); refresh(); },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(
        (err as { code?: string }).code === "ACCOUNTS_IN_USE"
          ? "Este fijo ya ha apuntado cosas: no se borra, ponlo en pausa."
          : accountsErrorText(err),
      );
    },
  });

  const items = (r: LedgerRecurring): MenuItem[] => [
    { label: "Editar", icon: Pencil, onSelect: () => setEditing(r) },
    { label: "Borrar", icon: Trash2, danger: true, onSelect: () => setDeleting(r) },
  ];

  return (
    <section aria-label="Gastos e ingresos fijos" className="space-y-3 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Gastos e ingresos fijos</h2>
          <p className="text-sm text-muted-foreground">Se apuntan solos el día que toca de cada mes.</p>
        </div>
        <Button variant="secondary" iconStart={Plus} onClick={() => setEditing("new")} disabled={categories.length === 0}>
          Nuevo fijo
        </Button>
      </div>
      {list.isPending ? (
        <Skeleton variant="table" rows={3} />
      ) : list.isError ? (
        <ErrorState title="No se pudieron cargar los fijos" onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <Card>
          <EmptyState
            kind="first-use"
            icon={Repeat}
            title="Todavía no hay ningún fijo"
            description="El alquiler o una cuota de patrocinio se apuntan solos cada mes."
          />
        </Card>
      ) : (
        <Table label="Gastos e ingresos fijos">
          <Table.Head>
            <Table.Col primary>Fijo</Table.Col>
            <Table.Col numeric>Importe</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {list.data.map((r) => (
            <Table.Row key={r.id}>
              <Table.Cell>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold">{r.concept}</span>
                  {!r.active && <StatusChip tone="neutral" icon={null}>En pausa</StatusChip>}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {r.categoryName} · el día {r.dayOfMonth} · {PAYMENT_LABEL[r.payment]}
                  {r.partnerName ? ` (${r.partnerName})` : ""} · desde {monthLabel(r.startMonth).toLowerCase()}
                  {r.lastMonth ? ` · último apunte: ${monthLabel(r.lastMonth).toLowerCase()}` : " · sin apuntes todavía"}
                </span>
              </Table.Cell>
              <Table.Cell>{formatAmountCents(r.amountCents)}</Table.Cell>
              <Table.Cell>
                <RowActions
                  menuLabel={`Más acciones de ${r.concept}`}
                  primary={
                    <Button
                      variant="secondary"
                      size="sm"
                      iconStart={r.active ? Pause : Play}
                      aria-label={`${r.active ? "Pausar" : "Activar"} ${r.concept}`}
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate(r)}
                    >
                      {r.active ? "Pausar" : "Activar"}
                    </Button>
                  }
                  items={items(r)}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}
      {editing && (
        <LedgerRecurringDialog
          clubId={clubId}
          categories={categories}
          today={today}
          recurring={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={refresh}
        />
      )}
      <ConfirmModal
        open={!!deleting}
        title="¿Borrar este fijo?"
        description="Dejará de apuntarse. Si ya apuntó algo, no se podrá borrar: tendrás que ponerlo en pausa."
        confirmLabel="Borrar"
        danger
        loading={remove.isPending}
        onClose={() => { if (!remove.isPending) setDeleting(null); }}
        onConfirm={() => { if (deleting) remove.mutate(deleting); }}
      />
    </section>
  );
}
