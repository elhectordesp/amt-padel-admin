import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de los horarios del club en el diseño nuevo: «Horarios · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Horarios") };

export default function HorariosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
