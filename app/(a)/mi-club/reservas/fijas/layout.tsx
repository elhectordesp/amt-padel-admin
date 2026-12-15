import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las reservas fijas en el diseño nuevo: «Reservas fijas · AMT Pádel» (R2a E3). */
export const metadata: Metadata = { title: pageTitle("Reservas fijas") };

export default function SeriesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
