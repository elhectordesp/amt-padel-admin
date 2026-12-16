import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Estadísticas en el diseño nuevo: «Estadísticas · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Estadísticas") };

export default function EstadisticasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
