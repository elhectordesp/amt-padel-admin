"use client";

/**
 * «Cuentas» → «Ajustes» → categorías de gastos e ingresos (F8-C1, en A) y el
 * aviso de gastos sin justificante. El club empieza con un juego por defecto (no
 * se borra: se desactiva) y lo edita. Solo propietario y gestor.
 *
 * R4 E3a: lo monta la pestaña «Ajustes» de la página, junto a las secciones de
 * hoy de socios, precios y configuración, que sustituye E3b.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { ErrorState } from "@/components/admin/error-state";
import { LedgerCategoryDialog } from "@/components/admin/cuentas-a/ledger-category-dialog";
import { LedgerReceiptsSetting } from "@/components/admin/cuentas-a/ledger-receipts-setting";
import { Button } from "@/components/ui/button";
import type { MenuItem } from "@/components/ui/menu";
import { RowActions } from "@/components/ui/row-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { Table } from "@/components/ui/table";
import { ledgerQK, ledgerService, type LedgerCategory, type LedgerKind } from "@/lib/services/ledger";
import { toast } from "@/lib/toast";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { ACTIVITY_LABEL } from "@/lib/utils/ledger";

const KIND_LABEL: Record<LedgerKind, string> = { EXPENSE: "Gastos", INCOME: "Ingresos" };

export function LedgerCategories({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<LedgerCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<LedgerCategory | null>(null);
  const categories = useQuery({
    queryKey: ledgerQK.categories(clubId),
    queryFn: () => ledgerService.categories.list(clubId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ledgerQK.categories(clubId) });
  const toggle = useMutation({
    mutationFn: (c: LedgerCategory) => ledgerService.categories.update(clubId, c.id, { active: !c.active }),
    onSuccess: refresh,
    onError: (err: unknown) => toast.error(accountsErrorText(err)),
  });
  const remove = useMutation({
    mutationFn: (c: LedgerCategory) => ledgerService.categories.remove(clubId, c.id),
    onSuccess: () => { setDeleting(null); toast.success("Categoría borrada"); refresh(); },
    onError: (err: unknown) => {
      setDeleting(null);
      toast.error(
        (err as { code?: string }).code === "ACCOUNTS_IN_USE"
          ? "Esta categoría es de serie o ya tiene apuntes: no se borra, desactívala y dejará de ofrecerse."
          : accountsErrorText(err),
      );
    },
  });

  const group = (kind: LedgerKind) => (categories.data ?? []).filter((c) => c.kind === kind);
  // Borrar solo las propias que no se han usado nunca: las demás se desactivan
  const items = (c: LedgerCategory): MenuItem[] => [
    { label: "Editar", icon: Pencil, onSelect: () => setEditing(c) },
    ...(c.systemKey === null && !c.inUse
      ? [{ label: "Borrar", icon: Trash2, danger: true, onSelect: () => setDeleting(c) }]
      : []),
  ];

  return (
    <section aria-label="Categorías de gastos e ingresos" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Categorías de gastos e ingresos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sirven para ordenar los apuntes y para el resumen. Las de serie no se borran: se desactivan.
          </p>
        </div>
        <Button variant="secondary" iconStart={Plus} onClick={() => setEditing("new")}>
          Nueva categoría
        </Button>
      </div>
      {categories.isPending ? (
        <Skeleton variant="table" rows={4} />
      ) : categories.isError ? (
        <ErrorState title="No se pudieron cargar las categorías" onRetry={() => void categories.refetch()} />
      ) : (
        (["EXPENSE", "INCOME"] as const).map((kind) => (
          <Table key={kind} label={`Categorías de ${KIND_LABEL[kind].toLowerCase()}`} title={KIND_LABEL[kind]}>
            <Table.Head>
              <Table.Col primary>Categoría</Table.Col>
              <Table.Col priority={2}>Actividad</Table.Col>
              <Table.Col priority={2}>IVA</Table.Col>
              <Table.Col actions>Acciones</Table.Col>
            </Table.Head>
            {group(kind).map((c) => (
              <Table.Row key={c.id}>
                <Table.Cell>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold">{c.name}</span>
                    {!c.active && <StatusChip tone="neutral" icon={null}>Desactivada</StatusChip>}
                    {c.isFund && <StatusChip tone="info" icon={null}>Fondo</StatusChip>}
                  </span>
                  {/* La actividad y el IVA, aquí cuando sus columnas no caben */}
                  <span className="block text-xs text-muted-foreground lg:hidden">
                    {ACTIVITY_LABEL[c.activity]}{c.vatPercent !== null ? ` · IVA ${c.vatPercent} %` : ""}
                  </span>
                </Table.Cell>
                <Table.Cell>{ACTIVITY_LABEL[c.activity]}</Table.Cell>
                <Table.Cell>{c.vatPercent !== null ? `${c.vatPercent} %` : "—"}</Table.Cell>
                <Table.Cell>
                  <RowActions
                    menuLabel={`Más acciones de ${c.name}`}
                    primary={
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`${c.active ? "Desactivar" : "Activar"} ${c.name}`}
                        disabled={toggle.isPending}
                        onClick={() => toggle.mutate(c)}
                      >
                        {c.active ? "Desactivar" : "Activar"}
                      </Button>
                    }
                    items={items(c)}
                  />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table>
        ))
      )}
      <LedgerReceiptsSetting clubId={clubId} />
      {editing && (
        <LedgerCategoryDialog
          clubId={clubId}
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={refresh}
        />
      )}
      <ConfirmModal
        open={!!deleting}
        title={`¿Borrar «${deleting?.name ?? ""}»?`}
        description="Solo se puede borrar una categoría propia que no se haya usado nunca."
        confirmLabel="Borrar"
        danger
        loading={remove.isPending}
        onClose={() => { if (!remove.isPending) setDeleting(null); }}
        onConfirm={() => { if (deleting) remove.mutate(deleting); }}
      />
    </section>
  );
}
