import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Rankings en el diseño nuevo: «Rankings · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Rankings") };

export default function RankingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
