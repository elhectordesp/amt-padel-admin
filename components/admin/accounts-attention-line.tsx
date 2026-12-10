"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { useAccountsAttention } from "@/lib/use-today-notices";

/**
 * «Cuentas: N avisos» de la portada (F8, C4): cuántas cosas piden atención en
 * las cuentas del club, con enlace al «Resumen». No cuenta las que la portada
 * ya enseña (deudas que avisan, días sin cerrar, poco stock). Solo con el
 * módulo «Cuentas» y para propietario y gestor; sin avisos, no sale
 * (`useAccountsAttention`).
 */
export function AccountsAttentionLine({ clubId }: { clubId: string }) {
  const { visible, count } = useAccountsAttention(clubId);

  if (!visible) return null;
  return (
    <Link
      href="/mi-club/cuentas?tab=resumen"
      className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-foreground hover:bg-amber-500/20"
    >
      <AlertTriangle size={14} className="shrink-0 text-amber-500" />
      <span className="flex-1">Cuentas: {count} {count === 1 ? "aviso" : "avisos"}</span>
      <span className="text-xs text-muted-foreground">Ver el resumen ›</span>
    </Link>
  );
}
