import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la Caja en el diseño nuevo: «Caja · AMT Pádel» (R2b E7). */
export const metadata: Metadata = { title: pageTitle("Caja") };

export default function CajaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
