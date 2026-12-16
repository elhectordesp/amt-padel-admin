import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de un grupo de la Escuela en el diseño nuevo: «Grupo · AMT Pádel» (R4 E1). */
export const metadata: Metadata = { title: pageTitle("Grupo") };

export default function EscuelaGrupoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
