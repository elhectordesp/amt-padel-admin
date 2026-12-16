import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la Escuela en el diseño nuevo: «Escuela · AMT Pádel» (R4 E1). */
export const metadata: Metadata = { title: pageTitle("Escuela") };

export default function EscuelaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
