import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Configuración de AMT en el diseño nuevo: «Configuración · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Configuración") };

export default function ConfiguracionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
