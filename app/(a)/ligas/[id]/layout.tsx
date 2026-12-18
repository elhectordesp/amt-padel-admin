import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de una liga en el diseño nuevo: «Liga · AMT Pádel» (R3 E3). */
export const metadata: Metadata = { title: pageTitle("Liga") };

export default function LeagueLayout({ children }: { children: React.ReactNode }) {
  return children;
}
