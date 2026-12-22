import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Soporte en el diseño nuevo: «Soporte · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Soporte") };

export default function SoporteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
