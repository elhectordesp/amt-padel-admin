"use client";

import { FinanzasView } from "@/components/admin/amt-a/finanzas-view";

/** /finanzas en A (T6): solo AMT; con un rol de club la ruta la bloquea el middleware. */
export default function FinanzasPage() {
  return <FinanzasView />;
}
