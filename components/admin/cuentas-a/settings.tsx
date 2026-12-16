"use client";

import { AccountsSettings } from "./accounts-settings";
import { PartPrices } from "./part-prices";
import { Partners } from "./partners";

/**
 * «Ajustes» de Cuentas: los socios (solo aquí cuando la tesorería está apagada:
 * con ella encendida se gestionan en la pestaña «Socios y reparto»), los precios especiales de
 * las partes y los ajustes de cuentas (plazo y avisos de las deudas, comisión
 * del datáfono y, con la tesorería encendida, su inicio, colchón y fondo). Las
 * categorías del libro no están en este componente: la página las monta aparte.
 */
export function Settings({ clubId, treasuryOn = false }: {
  clubId: string;
  /** La tesorería encendida (la enciende AMT sobre «Cuentas»). */
  treasuryOn?: boolean;
}) {
  return (
    <div className="space-y-8">
      {!treasuryOn && <Partners clubId={clubId} />}
      <PartPrices clubId={clubId} />
      <AccountsSettings clubId={clubId} treasuryOn={treasuryOn} />
    </div>
  );
}
