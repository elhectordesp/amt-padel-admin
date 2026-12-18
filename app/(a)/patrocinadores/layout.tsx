import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de Patrocinadores en el diseño nuevo: «Patrocinadores · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Patrocinadores") };

export default function PatrocinadoresLayout({ children }: { children: React.ReactNode }) {
  return children;
}
