import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Editar torneo» en el diseño nuevo: «Editar torneo · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Editar torneo") };

export default function EditarTorneoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
