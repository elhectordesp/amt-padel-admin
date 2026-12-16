"use client";

import { SaleList } from "@/components/admin/sale/sale-list";
import { useShopAccess } from "@/lib/use-shop-access";

/**
 * La tienda en la caja del día: las ventas creadas ese día, con «Cobrar» (las
 * pendientes) y «Anular» para corregir una equivocación. Vender es el botón
 * «Vender» de la cabecera. Sin el módulo Cuentas o sin permiso de cobro, no
 * sale: lo que se vende ese día ya está entre los movimientos de arriba.
 */
export function CajaShop({ clubId, date }: { clubId: string; date: string }) {
  const canSell = useShopAccess(clubId);
  if (!canSell) return null;
  return (
    <section aria-label="Tienda del día" className="space-y-3">
      <h2 className="text-base font-semibold">Tienda del día</h2>
      <SaleList clubId={clubId} scope={{ date }} canWrite emptyText="No se ha vendido nada este día." />
    </section>
  );
}
