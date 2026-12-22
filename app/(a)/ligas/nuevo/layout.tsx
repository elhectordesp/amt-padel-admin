import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Nueva liga» en el diseño nuevo: «Nueva liga · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Nueva liga") };

export default function NuevaLigaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
