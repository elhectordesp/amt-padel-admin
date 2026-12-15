import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña del calendario en el diseño nuevo: «Calendario · AMT Pádel» (contrato de R2a, E3). */
export const metadata: Metadata = { title: pageTitle("Calendario") };

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
