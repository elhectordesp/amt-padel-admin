import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de «Hoy» en el diseño nuevo: «Hoy · AMT Pádel» (spec R1 §3.7 y §7-10). */
export const metadata: Metadata = { title: pageTitle("Hoy") };

export default function TodayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
