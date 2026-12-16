import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las normas del club en el diseño nuevo: «Normas · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Normas") };

export default function NormasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
