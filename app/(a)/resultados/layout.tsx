import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Resultados en el diseño nuevo: «Resultados · AMT Pádel» (R5 E3). */
export const metadata: Metadata = { title: pageTitle("Resultados") };

export default function ResultadosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
