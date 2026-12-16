import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de los extras del club en el diseño nuevo: «Extras · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Extras") };

export default function ExtrasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
