import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las opciones de torneo del club en el diseño nuevo: «Opciones de torneo · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Opciones de torneo") };

export default function OpcionesTorneoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
