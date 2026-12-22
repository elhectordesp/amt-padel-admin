import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las pistas del club en el diseño nuevo: «Pistas · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Pistas") };

export default function PistasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
