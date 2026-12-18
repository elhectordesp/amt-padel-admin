import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Ruedas en el diseño nuevo: «Ruedas · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Ruedas") };

export default function RuedasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
