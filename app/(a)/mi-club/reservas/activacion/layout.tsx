import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las reservas en la app en el diseño nuevo: «Reservas en la app · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Reservas en la app") };

export default function ActivacionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
