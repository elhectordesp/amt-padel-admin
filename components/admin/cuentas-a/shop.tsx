"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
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
import { shopQK, shopService, type ShopProduct } from "@/lib/services/shop";
import { toast } from "@/lib/toast";
import { useClubTimeZone } from "@/lib/use-club-time-zone";
import { shopErrorText } from "@/lib/utils/shop";
import { CountDialog, HistoryDialog, ProductDialog, PurchaseDialog } from "./shop-dialogs";

/**
 * «Tienda» de Cuentas: los productos que vende el club (bolas, grips...) con su
 * stock, que son las cajas compradas menos lo vendido, y el aviso de stock bajo.
 * Se da de alta, se edita, se desactiva y se borra si no se ha usado; las compras
 * de cajas y los recuentos quedan en el historial. Sin control de stock hasta la
 * primera compra o el primer recuento. Los permisos los pone el back (la caja
 * vende; el catálogo es de quien lleva el club).
 */
export function Shop({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { timeZone } = useClubTimeZone(clubId);
  // `null` abre el formulario de un producto nuevo; un producto, el de su edición
  const [editing, setEditing] = useState<ShopProduct | null | undefined>(undefined);
  const [purchase, setPurchase] = useState<ShopProduct | null>(null);
  const [count, setCount] = useState<ShopProduct | null>(null);
  const [history, setHistory] = useState<ShopProduct | null>(null);
  const [removing, setRemoving] = useState<ShopProduct | null>(null);

  const query = useQuery({
    queryKey: shopQK.products(clubId),
    queryFn: () => shopService.products.list(clubId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: shopQK.all(clubId) });

  // Activar o desactivar sin tocar lo demás: el PUT reemplaza, así que se manda el producto entero
  const toggle = useMutation({
    mutationFn: (p: ShopProduct) =>
      shopService.products.update(clubId, p.id, {
        name: p.name, priceCents: p.priceCents, costCents: p.costCents,
        unitsPerBox: p.unitsPerBox, minStock: p.minStock, active: !p.active,
      }),
    onSuccess: () => refresh(),
    onError: (err: unknown) => toast.error(shopErrorText(err)),
  });
  const remove = useMutation({
    mutationFn: (p: ShopProduct) => shopService.products.remove(clubId, p.id),
    onSuccess: () => {
      setRemoving(null);
      toast.success("Producto borrado");
      return refresh();
    },
    onError: (err: unknown) => {
      setRemoving(null);
      toast.error(shopErrorText(err));
    },
  });
  const busy = toggle.isPending || remove.isPending;

  const rowItems = (p: ShopProduct): MenuItem[] => [
    { label: "Recuento", onSelect: () => setCount(p) },
    { label: "Historial", onSelect: () => setHistory(p) },
    { label: "Editar el producto", onSelect: () => setEditing(p) },
    { label: p.active ? "Desactivar" : "Activar", disabled: busy, onSelect: () => toggle.mutate(p) },
    { label: "Borrar el producto", danger: true, disabled: busy, onSelect: () => setRemoving(p) },
  ];

  return (
    <section aria-label="Tienda" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-base font-semibold">Tienda</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Lo que vende el club (bolas, grips...). El stock no se controla hasta que apuntes una compra o un recuento;
            desde entonces son las cajas compradas menos lo vendido, y avisa cuando queda menos de lo que marques o, si no
            marcas nada, de una caja. Se puede vender aunque no quede.
          </p>
        </div>
        <Button variant="primary" size="md" iconStart={Plus} onClick={() => setEditing(null)}>
          Nuevo producto
        </Button>
      </div>

      {query.isError ? (
        <ErrorState title="No se pudieron cargar los productos" onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Skeleton variant="table" rows={4} />
      ) : query.data.length === 0 ? (
        <EmptyState
          kind="first-use"
          title="Todavía no hay ningún producto"
          description="Añade el primero para poder venderlo."
          action={<Button variant="primary" iconStart={Plus} onClick={() => setEditing(null)}>Nuevo producto</Button>}
        />
      ) : (
        <Table label="Productos de la tienda">
          <Table.Head>
            <Table.Col primary>Producto</Table.Col>
            <Table.Col numeric>Precio</Table.Col>
            <Table.Col priority={2}>Caja y coste</Table.Col>
            <Table.Col status>Stock</Table.Col>
            <Table.Col actions>Acciones</Table.Col>
          </Table.Head>
          {query.data.map((p) => (
            <Table.Row key={p.id}>
              <Table.Cell>
                <span className={`block text-sm font-semibold ${p.active ? "" : "text-muted-foreground line-through"}`}>{p.name}</span>
                {!p.active && (
                  <span className="mt-1 block">
                    <StatusChip tone="neutral" icon={null}>Desactivado</StatusChip>
                  </span>
                )}
              </Table.Cell>
              <Table.Cell>{formatAmountCents(p.priceCents)}</Table.Cell>
              <Table.Cell>
                {p.unitsPerBox === null && p.costCents === null
                  ? "—"
                  : [
                      p.unitsPerBox !== null ? `Caja de ${p.unitsPerBox}` : null,
                      p.costCents !== null ? `coste ${formatAmountCents(p.costCents)}` : null,
                    ].filter(Boolean).join(" · ")}
              </Table.Cell>
              <Table.Cell>
                {p.stockTracked && p.stock !== null ? (
                  <StatusChip tone={p.lowStock ? "warning" : "neutral"} icon={p.lowStock ? undefined : null}>
                    Stock {p.stock}{p.lowStock ? " · bajo" : ""}
                  </StatusChip>
                ) : (
                  <span className="flex flex-col items-start gap-1">
                    <StatusChip tone="neutral" icon={null}>Sin control de stock</StatusChip>
                    <Button variant="link" size="sm" onClick={() => setCount(p)}>
                      Empezar a controlar el stock
                    </Button>
                  </span>
                )}
              </Table.Cell>
              <Table.Cell>
                <RowActions
                  menuLabel={`Más acciones de ${p.name}`}
                  primary={
                    <Button variant="secondary" size="sm" aria-label={`Comprar cajas de ${p.name}`} onClick={() => setPurchase(p)}>
                      Comprar cajas
                    </Button>
                  }
                  items={rowItems(p)}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table>
      )}

      {editing !== undefined && <ProductDialog clubId={clubId} product={editing} onClose={() => setEditing(undefined)} />}
      {purchase && <PurchaseDialog clubId={clubId} product={purchase} onClose={() => setPurchase(null)} />}
      {count && <CountDialog clubId={clubId} product={count} onClose={() => setCount(null)} />}
      {history && timeZone && (
        <HistoryDialog clubId={clubId} product={history} timeZone={timeZone} onClose={() => setHistory(null)} />
      )}
      <ConfirmModal
        open={removing !== null}
        title="Borrar el producto"
        description={
          removing ? `${removing.name} se borra del todo. Si ya tiene ventas o movimientos de stock no se puede: desactívalo.` : ""
        }
        confirmLabel="Borrar"
        danger
        loading={remove.isPending}
        onClose={() => {
          if (!remove.isPending) setRemoving(null);
        }}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </section>
  );
}
