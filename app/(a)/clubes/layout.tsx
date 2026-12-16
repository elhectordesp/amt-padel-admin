import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Clubes en el diseño nuevo: «Clubes · AMT Pádel» (R5 E2). */
export const metadata: Metadata = { title: pageTitle("Clubes") };

export default function ClubesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
