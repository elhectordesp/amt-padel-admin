import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Jugadores en el diseño nuevo: «Jugadores · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Jugadores") };

export default function JugadoresLayout({ children }: { children: React.ReactNode }) {
  return children;
}
