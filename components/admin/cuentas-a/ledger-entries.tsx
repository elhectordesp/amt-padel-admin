"use client";

/**
 * «Cuentas» → «Gastos e ingresos» (F8-C1, en A): lo que no nace en el panel, por
 * mes, con los totales del filtro, sus justificantes (se ven con una URL firmada
 * que caduca a los 5 minutos) y los gastos pendientes de pagar. Los fijos van
 * debajo. Solo propietario y gestor. En el PC es una tabla; en el móvil, una
 * lista de tarjetas (la misma `Table`).
 */

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Paperclip, Pencil, Plus, Trash2, X } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { LedgerEntryDialog } from "@/components/admin/cuentas-a/ledger-entry-dialog";
import { LedgerPayDialog } from "@/components/admin/cuentas-a/ledger-pay-dialog";
import { LedgerRecurring } from "@/components/admin/cuentas-a/ledger-recurring";
import { MonthNav } from "@/components/admin/cuentas-a/month-nav";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { formatAmountCents } from "@/lib/format";
import { cashQK } from "@/lib/services/cash";
import { closureQK } from "@/lib/services/cash-closure";
import {
  ledgerQK, ledgerService,
  type LedgerEntriesFilter, type LedgerEntry, type LedgerKind,
} from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { PAYMENT_LABEL, RECEIPT_MAX_BYTES, isReceiptFile, monthRange, prepareReceipt } from "@/lib/utils/ledger";
import { currentMonth, monthLabel } from "@/lib/utils/school-billing";
import { formatDayKey, zonedDayKey } from "@/lib/utils/time-zone";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

type KindFilter = LedgerKind | "all";

const KINDS = [
  { value: "all", label: "Gastos e ingresos" },
  { value: "EXPENSE", label: "Gastos" },
  { value: "INCOME", label: "Ingresos" },
] as const;

export function LedgerEntries({ clubId }: { clubId: string }) {
  const { timeZone, isError, refetch } = useClubTimeZone(clubId);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!timeZone) return <Skeleton variant="table" rows={5} />;
  return <Entries clubId={clubId} timeZone={timeZone} />;
}

function Entries({ clubId, timeZone }: { clubId: string; timeZone: string }) {
  const qc = useQueryClient();
  const today = zonedDayKey(new Date(), timeZone);
  const [month, setMonth] = useState(() => currentMonth(new Date(), timeZone));
  const [kind, setKind] = useState<KindFilter>("all");
  const [categoryId, setCategoryId] = useState("");
  const [missingReceipt, setMissingReceipt] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{ kind: LedgerKind; entry: LedgerEntry | null } | null>(null);
  const [paying, setPaying] = useState<LedgerEntry | null>(null);
  const [deleting, setDeleting] = useState<LedgerEntry | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<{ id: string; fileName: string } | null>(null);
  const [addingTo, setAddingTo] = useState<LedgerEntry | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const categories = useQuery({
    queryKey: ledgerQK.categories(clubId),
    queryFn: () => ledgerService.categories.list(clubId),
  });
  const filter: LedgerEntriesFilter = {
    ...monthRange(month),
    kind: kind === "all" ? undefined : kind,
    categoryId: categoryId || undefined,
    missingReceipt: missingReceipt || undefined,
    page,
  };
  const entries = useQuery({
    queryKey: ledgerQK.entries(clubId, filter),
    queryFn: () => ledgerService.entries.list(clubId, filter),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ledgerQK.all(clubId) });
    // Un apunte en efectivo (pagarlo, borrarlo) mueve la caja y lo esperado de su cierre
    qc.invalidateQueries({ queryKey: cashQK.all(clubId) });
    qc.invalidateQueries({ queryKey: closureQK.all(clubId) });
  };
  const remove = useMutation({
    mutationFn: (e: LedgerEntry) => ledgerService.entries.remove(clubId, e.id),
    onSuccess: () => { setDeleting(null); toast.success("Apunte borrado"); refresh(); },
    onError: (err: unknown) => { setDeleting(null); toast.error(accountsErrorText(err)); },
  });
  const upload = useMutation({
    mutationFn: async ({ entry, file }: { entry: LedgerEntry; file: File }) => {
      const prepared = await prepareReceipt(file);
      return ledgerService.attachments.upload(clubId, entry.id, prepared.blob, prepared.name);
    },
    onSuccess: () => { toast.success("Justificante subido"); refresh(); },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  // La URL firmada solo vale 5 minutos: se pide al pulsar y se abre en otra pestaña
  const view = useMutation({
    mutationFn: (attId: string) => ledgerService.attachments.url(clubId, attId),
    onSuccess: ({ url }) => { window.open(url, "_blank", "noopener,noreferrer"); },
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const removeReceipt = useMutation({
    mutationFn: (attId: string) => ledgerService.attachments.remove(clubId, attId),
    onSuccess: () => { setDeletingReceipt(null); toast.success("Justificante borrado"); refresh(); },
    onError: (err: unknown) => { setDeletingReceipt(null); toast.error(accountsErrorText(err)); },
  });

  const pickFile = (list: FileList | null) => {
    const file = list?.[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!file || !addingTo) return;
    if (!isReceiptFile(file)) return toast.error("Solo se admiten fotos (JPEG, PNG o WEBP) o PDF.");
    if (file.type === "application/pdf" && file.size > RECEIPT_MAX_BYTES) return toast.error("El PDF pesa más de 10 MB.");
    upload.mutate({ entry: addingTo, file });
    setAddingTo(null);
  };
  const askReceipt = (e: LedgerEntry) => {
    setAddingTo(e);
    fileInput.current?.click();
  };

  const list = entries.data?.items ?? [];
  const totals = entries.data?.totals;
  const pages = entries.data ? Math.max(1, Math.ceil(entries.data.total / entries.data.pageSize)) : 1;
  const filtered = kind !== "all" || categoryId !== "" || missingReceipt;
  const catOptions = [
    { value: "", label: "Todas las categorías" },
    ...(categories.data ?? []).filter((c) => kind === "all" || c.kind === kind).map((c) => ({ value: c.id, label: c.name })),
  ];
  const clearFilters = () => {
    setKind("all");
    setCategoryId("");
    setMissingReceipt(false);
    setPage(1);
  };

  const rowItems = (e: LedgerEntry, primary: "pay" | "receipt" | null): MenuItem[] => [
    ...(primary === "receipt" ? [] : [{ label: "Añadir justificante", icon: Paperclip, onSelect: () => askReceipt(e) }]),
    { label: "Editar", icon: Pencil, onSelect: () => setDialog({ kind: e.kind, entry: e }) },
    { label: "Borrar", icon: Trash2, danger: true, onSelect: () => setDeleting(e) },
  ];

  return (
    <section aria-label="Gastos e ingresos" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} onChange={(next) => { setMonth(next); setPage(1); }} />
        <div className="flex flex-wrap gap-2">
          <Button iconStart={Plus} onClick={() => setDialog({ kind: "EXPENSE", entry: null })} disabled={!categories.data}>
            Nuevo gasto
          </Button>
          <Button variant="secondary" iconStart={Plus} onClick={() => setDialog({ kind: "INCOME", entry: null })} disabled={!categories.data}>
            Nuevo ingreso
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Segmented
          label="Tipo"
          value={kind}
          onValueChange={(next) => { setKind(next); setCategoryId(""); setPage(1); }}
          items={KINDS}
        />
        <Field label="Categoría" className="w-56">
          <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} options={catOptions} />
        </Field>
        <Checkbox label="Sin justificante" checked={missingReceipt} onCheckedChange={(v) => { setMissingReceipt(v); setPage(1); }} />
      </div>

      {totals && (
        <div role="group" aria-label="Totales" className="grid gap-3 sm:grid-cols-3">
          <Stat label="Ingresos" value={formatAmountCents(totals.incomeCents)} />
          <Stat
            label="Gastos"
            value={formatAmountCents(totals.expenseCents)}
            hint={totals.pendingCents > 0 ? `${formatAmountCents(totals.pendingCents)} sin pagar` : undefined}
          />
          <Stat label="Diferencia" value={formatAmountCents(totals.incomeCents - totals.expenseCents)} />
        </div>
      )}

      {entries.isError ? (
        <ErrorState title="No se pudieron cargar los apuntes" onRetry={() => void entries.refetch()} />
      ) : entries.isPending ? (
        <Skeleton variant="table" rows={5} />
      ) : list.length === 0 ? (
        <EmptyState
          kind={filtered ? "no-results" : "first-use"}
          title={`No hay apuntes en ${monthLabel(month).toLowerCase()}${filtered ? " con estos filtros" : ""}`}
          description={filtered ? undefined : "Apunta aquí los gastos e ingresos que no pasan por el panel."}
          action={filtered ? <Button variant="secondary" onClick={clearFilters}>Quitar filtros</Button> : undefined}
        />
      ) : (
        <Table label={`Gastos e ingresos de ${monthLabel(month).toLowerCase()}`}>
          <Table.Head>
            <Table.Col primary>Apunte</Table.Col>
            <Table.Col numeric>Importe</Table.Col>
            <Table.Col status>Estado</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {list.map((e) => {
            const primary = e.payment === "PENDING" ? "pay" : e.needsReceipt ? "receipt" : null;
            return (
              <Table.Row key={e.id}>
                <Table.Cell>
                  <span className="block text-sm font-semibold">{e.concept}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDayKey(e.date, DAY)} · {e.categoryName} · {PAYMENT_LABEL[e.payment]}
                    {e.partnerName ? ` (${e.partnerName})` : ""}
                    {e.imputedMonth ? ` · cuenta en ${monthLabel(e.imputedMonth).toLowerCase()}` : ""}
                    {e.recurringId ? " · fijo" : ""}
                    {e.coachName ? ` · pago a ${e.coachName}` : ""}
                  </span>
                  {e.note && <span className="block text-xs text-muted-foreground">{e.note}</span>}
                  {e.attachments.length > 0 && (
                    <span className="mt-1.5 flex flex-wrap gap-2">
                      {e.attachments.map((a) => (
                        <span key={a.id} className="inline-flex items-center gap-0.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            iconStart={FileText}
                            aria-label={`Ver justificante ${a.fileName}`}
                            onClick={() => view.mutate(a.id)}
                          >
                            <span className="max-w-40 truncate">{a.fileName}</span>
                          </Button>
                          <IconButton
                            label={`Borrar justificante ${a.fileName}`}
                            icon={X}
                            size="sm"
                            onClick={() => setDeletingReceipt({ id: a.id, fileName: a.fileName })}
                          />
                        </span>
                      ))}
                    </span>
                  )}
                </Table.Cell>
                <Table.Cell>
                  {e.kind === "INCOME" ? "+" : "−"}{formatAmountCents(e.amountCents)}
                </Table.Cell>
                <Table.Cell>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {e.payment === "PENDING" && <StatusChip tone="warning">Sin pagar</StatusChip>}
                    {e.needsReceipt && <StatusChip tone="danger">Falta el justificante</StatusChip>}
                    {e.noReceipt && <StatusChip tone="neutral" icon={null}>No hay ticket</StatusChip>}
                    {e.receiptsRetired && (
                      <StatusChip tone="neutral" icon={null}>Justificante retirado por antigüedad</StatusChip>
                    )}
                  </span>
                </Table.Cell>
                <Table.Cell>
                  <RowActions
                    menuLabel={`Más acciones de ${e.concept}`}
                    primary={
                      primary === "pay" ? (
                        <Button variant="secondary" size="sm" aria-label={`Pagar ${e.concept}`} onClick={() => setPaying(e)}>
                          Pagar
                        </Button>
                      ) : primary === "receipt" ? (
                        <Button variant="secondary" size="sm" aria-label={`Añadir justificante a ${e.concept}`} onClick={() => askReceipt(e)}>
                          Justificante
                        </Button>
                      ) : undefined
                    }
                    items={rowItems(e, primary)}
                  />
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        aria-label="Elegir justificante"
        className="hidden"
        onChange={(e) => pickFile(e.target.files)}
      />
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span aria-live="polite">Página {page} de {pages}</span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div>
      )}

      <LedgerRecurring clubId={clubId} categories={categories.data ?? []} today={today} />

      {dialog && categories.data && (
        <LedgerEntryDialog
          clubId={clubId}
          kind={dialog.kind}
          entry={dialog.entry}
          categories={categories.data}
          today={today}
          onClose={() => setDialog(null)}
        />
      )}
      {paying && <LedgerPayDialog clubId={clubId} entry={paying} today={today} onClose={() => setPaying(null)} onDone={refresh} />}
      <ConfirmModal
        open={!!deleting}
        title="¿Borrar este apunte?"
        description={
          deleting?.coachStaffId
            ? "Es un pago a un entrenador: borrarlo lo deshace y vuelve a deberse esa cantidad. Desaparece de listas, caja e informes."
            : "Desaparece de las listas, de la caja y de los informes. El historial lo recuerda."
        }
        confirmLabel="Borrar"
        danger
        loading={remove.isPending}
        onClose={() => { if (!remove.isPending) setDeleting(null); }}
        onConfirm={() => { if (deleting) remove.mutate(deleting); }}
      />
      <ConfirmModal
        open={!!deletingReceipt}
        title="¿Borrar este justificante?"
        description={`Se borra «${deletingReceipt?.fileName ?? ""}» del apunte. No se puede recuperar.`}
        confirmLabel="Borrar justificante"
        danger
        loading={removeReceipt.isPending}
        onClose={() => { if (!removeReceipt.isPending) setDeletingReceipt(null); }}
        onConfirm={() => { if (deletingReceipt) removeReceipt.mutate(deletingReceipt.id); }}
      />
    </section>
  );
}
