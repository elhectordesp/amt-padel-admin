import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

/** La pestaña de las reglas de reserva del club en el diseño nuevo: «Reglas de reserva · AMT Pádel» (R5 E1). */
export const metadata: Metadata = { title: pageTitle("Reglas de reserva") };

export default function ReglasLayout({ children }: { children: React.ReactNode }) {
  return children;
}
