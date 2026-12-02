"use client";

import { methodLabel } from "@/lib/utils/payment-methods";
import { formatEuros } from "@/lib/utils/registration-amounts";
import { cancelledPayers } from "@/lib/utils/rueda-cancelled";
import type { AdminRegistration } from "@/types";

/**
 * Las inscripciones anuladas en las que alguien pagó: quién, cuánto y cómo. Solo
 * se leen: la rueda no devuelve nada sola, el dinero sigue en la caja y quien
 * lleva el club decide si se devuelve y cómo.
 */
export function RuedaCancelledPayments({ registrations }: { registrations: AdminRegistration[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-border bg-secondary/50">
            {["Inscripción anulada", "Cobrado"].map((c) => (
              <th key={c} className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {registrations.map((reg) => (
            <tr key={reg.id} className="border-b border-border last:border-0">
              <td className="px-5 py-3.5 min-w-0 align-top">
                <p className="text-sm font-medium text-foreground">{reg.user.name}</p>
                {reg.partnerId
                  ? <p className="text-sm text-foreground">{reg.partner?.name ?? "Compañero"}</p>
                  : <p className="text-xs text-muted-foreground italic">Suelto</p>}
              </td>
              <td className="px-5 py-3.5 align-top">
                <ul className="space-y-1">
                  {cancelledPayers(reg).map((payer) => (
                    <li key={payer.player} className="text-xs text-foreground">
                      <span className="font-medium">{payer.name}</span>
                      {" · "}
                      <span className="text-green-400 font-semibold">{formatEuros(payer.cents / 100)}</span>
                      {payer.estimated && <span className="text-muted-foreground"> (importe sin anotar)</span>}
                      {" · "}
                      <span className={payer.method ? "text-muted-foreground" : "text-yellow-400"}>{methodLabel(payer.method)}</span>
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
