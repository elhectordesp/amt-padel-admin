import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la clase de la Escuela en el diseño nuevo: «Pasar lista · AMT Pádel» (R4 E1). */
export const metadata: Metadata = { title: pageTitle("Pasar lista") };

export default function EscuelaClaseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
