import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Nueva rueda» en el diseño nuevo: «Nueva rueda · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Nueva rueda") };

export default function NuevaRuedaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
