import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la ficha de un cliente en el diseño nuevo: «Cliente · AMT Pádel» (R2b E8). */
export const metadata: Metadata = { title: pageTitle("Cliente") };

export default function ClienteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
