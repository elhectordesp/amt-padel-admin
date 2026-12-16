import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de los precios del club en el diseño nuevo: «Precios · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Precios") };

export default function PreciosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
