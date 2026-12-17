import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Torneos en el diseño nuevo: «Torneos · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Torneos") };

export default function TorneosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
