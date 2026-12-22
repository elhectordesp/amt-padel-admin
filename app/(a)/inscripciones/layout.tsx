import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Inscripciones en el diseño nuevo: «Inscripciones · AMT Pádel» (R3 E5). */
export const metadata: Metadata = { title: pageTitle("Inscripciones") };

export default function InscripcionesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
