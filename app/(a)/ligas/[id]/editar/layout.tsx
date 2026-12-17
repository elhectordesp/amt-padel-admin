import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Editar liga» en el diseño nuevo: «Editar liga · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Editar liga") };

export default function EditarLigaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
