import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Cuentas en el diseño nuevo: «Cuentas · AMT Pádel» (R4 E3a). */
export const metadata: Metadata = { title: pageTitle("Cuentas") };

export default function CuentasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
