import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Nuevo torneo» en el diseño nuevo: «Nuevo torneo · AMT Pádel» (R3 E4). */
export const metadata: Metadata = { title: pageTitle("Nuevo torneo") };

export default function NuevoTorneoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
