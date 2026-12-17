import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Ligas en el diseño nuevo: «Ligas · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Ligas") };

export default function LigasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
