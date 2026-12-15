import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de la lista de reservas en el diseño nuevo: «Reservas · AMT Pádel» (R2a E3). */
export const metadata: Metadata = { title: pageTitle("Reservas") };

export default function BookingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
