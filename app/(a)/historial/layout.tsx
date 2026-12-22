import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña del historial en el diseño nuevo: «Historial · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Historial") };

export default function HistorialLayout({ children }: { children: React.ReactNode }) {
  return children;
}
