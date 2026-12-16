"use client";

import { useClubAccess } from "@/lib/use-club-access";
import { AccountsSettings } from "./accounts-settings";
import { PartPrices } from "./part-prices";
import { Partners } from "./partners";

/**
 * «Ajustes» de Cuentas: los socios (solo aquí cuando la tesorería está apagada,
 * o para quien no lleva las cuentas y por eso no ve «Socios y reparto»: con la
 * tesorería encendida se gestionan en esa pestaña), los precios especiales de
 * las partes y los ajustes de cuentas (plazo y avisos de las deudas, comisión
 * del datáfono y, con la tesorería encendida, su inicio, colchón y fondo). Las
 * categorías del libro no están en este componente: la página las monta aparte.
 */
export function Settings({ clubId, treasuryOn = false }: {
  clubId: string;
  /** La tesorería encendida (la enciende AMT sobre «Cuentas»). */
  treasuryOn?: boolean;
}) {
  const reads = useClubAccess().can("accounts", "read");
  return (
    <div className="space-y-8">
      {(!treasuryOn || !reads) && <Partners clubId={clubId} />}
      <PartPrices clubId={clubId} />
      <AccountsSettings clubId={clubId} treasuryOn={treasuryOn} />
    </div>
  );
}
