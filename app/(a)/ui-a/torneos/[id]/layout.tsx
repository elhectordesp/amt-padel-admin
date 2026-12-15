import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de un torneo en el diseño nuevo: «Torneo · AMT Pádel» (R3 E3). */
export const metadata: Metadata = { title: pageTitle("Torneo") };

export default function TournamentLayout({ children }: { children: React.ReactNode }) {
  return children;
}
