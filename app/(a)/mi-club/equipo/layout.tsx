import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña del equipo del club en el diseño nuevo: «Equipo · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Equipo") };

export default function EquipoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
