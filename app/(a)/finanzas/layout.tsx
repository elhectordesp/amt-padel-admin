import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Finanzas en el diseño nuevo: «Finanzas · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Finanzas") };

export default function FinanzasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
