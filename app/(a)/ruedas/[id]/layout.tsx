import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de una rueda en el diseño nuevo: «Rueda · AMT Pádel» (R3 E5). */
export const metadata: Metadata = { title: pageTitle("Rueda") };

export default function RuedaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
